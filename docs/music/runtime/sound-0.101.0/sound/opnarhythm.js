// OPNA(YM2608)のリズム音源。6 つの打楽器の録音を、4 ビットの ADPCM-A で鳴らす。
//
// ---- 何を鳴らしているか ----
//
// 実機は ROM に入ったヤマハの録音を鳴らしている。それは配れないので、こちらで描き直した
// 6 音を入れてある(tool/opna-rhythm/)。録音の中身は違うが、鳴らし方は実機と同じ —
// 4 ビットの ADPCM-A を、BD・SD・TOP・HH は約 18.5kHz、TOM・RIM は約 9.2kHz で読む。
// 粗さはこの作りから出るので、似せた音でも OPNA らしく聞こえる(2026-10-05)。
//
// ---- 出どころ ----
//
// どのエミュレータも移していない。ADPCM-A の復号は公開されている仕組み
// (OKI の ADPCM と同じ表。刻みは 16 × 1.1^n の 49 段、上位 4 ビットが先)。
// 速さと長さは、実機の ROM の番地の表から出した値に合わせてある。
//
// ---- 決めたこと ----
//
// - OPLL のリズムと同じく、ふつうの音色として音符で鳴らす。o4c なら元の速さで、
//   ほかの高さを書けば比で速さを変える。実機は高さを変えられないので、ここは
//   実機に無い鳴らし方(書き出すときに見る)
// - 録音は終わりまで鳴る。音符の長さでは止めない(実機も止めずに鳴らしきる)
// - 同じ打楽器が重なったら、チップを足して両方鳴らす(数は縛らない)
// - 音量は打楽器ごとの 5 ビット(1 段 0.75dB)。全体の 6 ビットは最大のまま

import { registerChipKind, snapVol, volAt, ampFor } from './audio.js';
import { DRUM_FREQ, sealPresets } from './mml.js';
import { registerDefaultLayers } from './layerpresets.js';
import { registerOPNARhythm } from './mml.js';

/** チップのクロック(PC-8801FA / PC-9801-86 の 7.9872MHz) */
export const OPNA_CLOCK = 7987200;

/**
 * 出口の大きさ。`opna::kick` を `v15` で鳴らしたときの実効値が、`opll::kick` と揃う数
 * (鳴らして測った。2026-10-05)。ほかの 5 音もおおむね OPLL の同じ打楽器と並ぶ。
 * 最初は HH を `pulse(50)` に揃えたが、それだと OPLL の打楽器より 9dB 大きかった
 */
export const OPNA_RHYTHM_OUT_GAIN = 0.36;

/** 打楽器の並び。レジスタのビットの順(0x10 の bit0 が BD) */
export const OPNA_RHYTHM_KEYS = ['bd', 'sd', 'top', 'hh', 'tom', 'rim'];

/**
 * 最初から入れておく音色。説明は英語だけ持つ(日本語はデータに入れない)。
 */
export const OPNA_RHYTHM_PRESETS = [
  ['opna::kick', 'bd', 'The OPNA rhythm bass drum. A short thump that drops from about 125Hz to 50Hz.'],
  ['opna::snare', 'sd', 'The OPNA rhythm snare. A drum body at 200 and 306Hz, then noise takes over.'],
  ['opna::cymbal', 'top', 'The OPNA rhythm top cymbal. The longest of the six, with a ring that stays to the end.'],
  ['opna::hat', 'hh', 'The OPNA rhythm hi-hat. Short bright noise with a metallic ring.'],
  ['opna::tom', 'tom', 'The OPNA rhythm tom. Falls from about 206Hz to 135Hz, with a little noise on the hit.'],
  ['opna::rim', 'rim', 'The OPNA rhythm rim shot. A dry click under 30ms.'],
];

/**
 * 6 音に共通の説明。録音は描き直したもので、ROM の中身ではない。
 * いずれ作り直して近づけるかもしれないので、音が変わることも書いておく
 */
const REDRAWN = ' Redrawn to sound like the YM2608 rhythm ROM, not the ROM data itself; '
  + 'played as 4-bit ADPCM-A at the chip\'s own rate. o4c plays it as recorded. '
  + 'The recording may be redrawn closer to the real chip later, so the sound can change.';

/**
 * 最初から入れておく音色を登録する(エンジンが読み込まれるときに走る)。
 * 二度呼ばれても止まらない(ほかの register* と同じ)。
 */
export function registerOPNARhythmPresets() {
  for (const [name, key, desc] of OPNA_RHYTHM_PRESETS) {
    try {
      registerOPNARhythm(name, { key },
        // OPNA を積んだ機械(PC-88FA / MA と PC-98 の 86 ボード)でだけ鳴る。
        // 描き直した録音なので、実機と同じとは言えない(approx。sound/mml.js の metaOf)
        { role: 'perc', desc: desc + REDRAWN, version: '1.00',
          tags: ['opna', 'pc88', 'pc98', 'drum', 'approx'] });
    }
    catch (e) { /* すでに入っている */ }
  }
}

// ---- データここから(tool/opna-rhythm/to-js.mjs が書く。手で直さない) ----
export const OPNA_RHYTHM_DATA = {
  bd: { rate: 18488.889, gain: 0.761, data:
    '777c72a13912a95189921078f820928c028a9921c81b92ca20d9089989e829c0091ad12ca31a99042bd130a84181822a' +
    '070942a34aa35080328830873d85199209218029838a42900904a949d0209d911bb0889eb8889ca8be00bd819d80a918' +
    'ca9908c929e90a81aa08c09b80a919b8ac11ca70c830920a34a078933923826814284103314411315401310520231421' +
    '1422322327200320341122320242023419030911020aa88019c909b988cc88cb88cbabcaaccb9adc90bd99ab9ada9abb' +
    'cbaadaabbcbbacbbdaaacaaacbbabda9bbbbcabbbbbbbabbaab99aaa99899a8880890880000001101111112112221222' +
    '223232232234232422423423342342343233432342343234224234233332332333223322323222222322122212122111' +
    '121111011010100010800080808808898888998989999999a999aa9aa9aaaaaaaaaaabaaaabaababaababaababaababa' +
    'abaaabaaabaaaaaaaaaaa9aaa9aa9aa99a9a999a99999999989998998989889889888888888808808808080080008000' +
    '000010001010101011011111111111111211211212121212122122122122212212222121112110110101000000080808' +
    '888888888989899899998990' },
  sd: { rate: 18488.889, gain: 0.796, data:
    '777770880889009b988889bb00cb038cc91429b9141ad271a919a151911fa030901ab89a268a019929f051801bd15180' +
    '9b271a921b8339049f91288018bd921a921cb89b260da118810ba32bf1519808b8729a131ba802628c9229b831b078ca' +
    '03189a910a819e158c821a11bd15199099238a139d8328da031002afb020128d932cc902538cb108022022da11a271da' +
    '368a991429d818823be821899800189a933dd140ba23089da2729aa01220ab8339841dc0418a88122abeb1629a01bc13' +
    '9c0428b989c8730d9138ca340ab120912cd141ab022ab268da248a129a89c053099ab1288449c038a81ac372bb049b06' +
    '0c9339aaa052be030981ac130b832ab149fa440aa018810121db1318139fa02320cc039c070ca349a81aa2689809921b' +
    '9348a09d8358a9120ba141cc161ab020a80440dd83289809810812ac82419c820a171ca229932ba10919f278b920a13e' +
    'b458d828a030900bb148820c821a82ad378b8309828c8428908cb2729a9801209998019d061bb128830fc23289bc8123' +
    '40db01111bf8418918cb231922bc03af924189b835be8428a820ab8340b9539d9100129c8328aaba2719901ad8018924' +
    '0bc81cb373bc01090128ba23aa749d8118118b019851ca248909809a272cb130ca252ad912109a9139b140a899129950' +
    'fb459b831bc0338cb120912afa2428a9a982620a9899450a980073ae8219920a030d9109248ca019922ac168cb248a80' +
    '111cc018072bc0209008140cb1220ad0529b9021ad1619b880218909b558e821a840c932ab8330da150aa11890882199' +
    '8ae8209378da229a138b912109ba13350b860b961d9240900ab03090538ab9fb0720a88aa821130ba9ca440b92289a81' +
    '19139e0429c801029a8218980080' },
  top: { rate: 18488.889, gain: 0.871, data:
    '77ff08f71aaaf1b1926c0a0c1cd18aa7749b288d481f3b34b9021dea0888019910882a19100b2188ac789a4b021a9481' +
    '900c084a92b27e3b209a5880a28b219d39208b14b2f13b802d599008004c1b59810e281900a3b21b0088a7880d3a3a90' +
    '5c281c21c0119a40b4a094b0b79801901a812d129c2b799829859903ba5a3ab31a109881a1237e00082b90a1329c4f4a' +
    '11b096b2809991970a90580a82b3c1298f4891a29108094bb480c80079a1118a839e20181fa42a0d2181a10b813d4b93' +
    '95b0903c2811d003aa1f30098814d00801b0590a8020d19590910b11c048e2191c100090a780980880b408a2803bbc27' +
    'a04a8b592bc4a2188818c490a2b592b1a28d878a5a0080a2809903a38f01923d805c10898a33a1a0b71c119b69008a00' +
    '11d2810a5d3988a1108c122d8111c9692b1a830c2a3091c5099b7909108991820c8688828b8a17a89021c491c2958a1b' +
    '130ab5d2019a3a820a91a017c09285b82a4b86a0a030ab3097c110b281a2c82000e38a40ba481d8599930a0a5928a6b2' +
    '993d20b285c083990a42d1a21c009388a50c4c3a0939c309188a25d392a80080c4f102990810a111f8490999396b9384' +
    'b2b100b813e2939a85d139a87a0809a38b418ab7080d01180a18a15a891034bb0813d0d3808499d21800b1a682d90831' +
    'a8d40090a2a9178899050c88319a2819c8030f1011a888a7a8100b6a29b2196c2928a1b308d878890108a82a13e0193f' +
    '003b93810b2b5b088690b23c2b1849a03989ab079923c97909089021d812a9c79008110b941f1893a03d028983d118a3' +
    '9b09491ad1791993980a2a6d020a1a02189886c208c299590b0580aa221d081985b8100949a3081c096d289288a2921b' +
    'a07a18089a4b3b13f21a1c7999488808a6990029b580900a08298894a821e82a0680d01000ac41983a93f12909987a19' +
    '84c00001a93b0102fa401c20d11881991201c0b7a3c2902a95b1b318b95008d289011a809868a1b4b2499b4982a185f1' +
    '13c8882a69a82895b091a408d3910b038b88709991158f0289290a82830f08210c883a21f108b35c80011d292a1913bb' +
    '287a3e0100a83d2928b2a0384e89482c09102b3e109391b828010c00212f1a16a8983908b849092e3d28599a4b40b088' +
    '2108c108a61b9a6199a113e1a58a18081a933f811a2b80025b18b241ac96c22a0a1b418b82a22a22fc5880a2a4a180a0' +
    '0b788a49098398811884f23f1a208901b83e58a91380b9184a28a3f0408aa03001cb304e4a89104b3e82009880d400c0' +
    '82819b854ba18218d280a3089b18079a8843bc020f3881b192109c182b70d00012c883918190b22997be48a3a1b2922f' +
    '108a490b5a3c3b1101e01921ba39185aa1a252f81802c3a909590b112f1191b007a81a218a0181b97a2aa493f182a1a1' +
    '000999699101c28a6a0a3091b841d8014b0813d2a83d8285bb284a89868b318d85b2891a50b00081908029b4c20a8049' +
    '4ab493af398a31f3a093a92186aa2913c9a693c11a1d32b8a0692bc2298a34d29820c91208f3880a183a9216d2b48a81' +
    '92b6992a9319d8492c3a93a00924b915a91f39000a488c05b100a380c30ad287a929082c02b0025ac112a0d22a3c11d3' +
    'd2098028a5c2a11b2b59921ac391028aa238d0b05a042d92a79981191b04b9195a1a3939f110c85981a096a1a129092a' +
    '9291ac3825a8d23a2c1d4808a913c9385d0200bb5199b7890921a098419a191c12a2d907888a12913f088201f19021b8' +
    '39b339c08a46aa8101a13d02c50a99834bc21c68a93880388f282b09a50808983c489a3d239bc49288904b128d00b681' +
    'c011a839d38192a0b5a192da6198a013c083b95b38ae221aa0211ad2099041ba1978ba790081901d0288b0359b8086b0' +
    '29884a199989700a8294d298a1142f90128bb682d3981a09498a132c9b54d81009080190e2280c2b7a2a9108010a0a03' +
    '02f00119a190a4b4a4b0814af21b841c01b3b5b2a48982a2e0028a28091a1c7b14b8869a1a30c480c1101c88381b022f' +
    '9130ba8700a0b03b34d90050b90113e000911b903d69911aa59090820989820904ab8521af02c699813d2b20a1181c08' +
    '30b982058c979901091f380992889210a2f0409c81283e0189a4189f2280c19288812b9a610bd868888109a31a993940' +
    '9c849a308903f49a3e13a92a58c00003e0100b12999907a18088914ab017a3e1809018093aa78b0298208b5aa22b9a70' +
    '93b029c08294c21c28a07b849001e11a1d22909923ba080887a091a040bc37a018a92a15a99349d1929298209929f29a' +
    '42d1191a3c0019e788a8282aa20293c2ba2a70d1082c292c28119a21e019a58b4a49a100a22e12c1880808830805ad14' +
    'd198399090391d30a4a280f933c88c788092c101199a015ac4a2a3920d9493aa884a1909d6901a108895b0810a4b11a3' +
    'bb360b3d10a3d3a0a2599009a5098893829f83a21a00a419c9860918e112c098223d1f118808a11292ae1a609880010a' +
    '0ad2380ac50892b108a52aa8c68a00a70a8003ba834d00189a0211f102b2a28d1811a2c22f2099038920ac7b8101a922' +
    '2e2b03b0201b8a27c9823b4d5b02a810b21b68a913a902086c2989b34a991325f9218a0219d1019aa40290e40b0839d2' +
    '20d18018c1201c1812f080019a40a914a2f2920ab690900009987899004d119089020b4e209003e01b33d081891b7a81' +
    'a509a0290081ab117a0a812b408b94028bbb5498b4e1290080a13b5f181a18805b008948898a5b5a1d02081a181b33ac' +
    'c1350d8884a11a089278c902019c38199288b5a6a88291e012a008012f2a0802b58c0010982b8709891c31a1a941a3c9' +
    '9691893b3f2988a6901989482f01800a2a813ac1b619092d02a3b29b3799984a28a189480f1081891092b28d392189c0' +
    '51bf30b3896c1886b8002a2b8121f838b05980a02088d033c81c139803f804988b1041d1a18128ba88708991b7891a3b' +
    '112e839913e1918290b120d1a3a7c2098813ba1f48090b5890180b027a9a211a8002ac2590d0113bc2b33bb003997900' +
    'f2080b845c080802c1198139c8b2792f010080c398292c0001a882a97088983a988044db339a3f28932d08a1280f1194' +
    '99099383e010a2a011f0490883d1919081912ad318c9495989895b811b39307c8938088b12085d81b608892b28888ab2' +
    '70b2a295b0003d13f00092a80581b2d0118a929590a91828390d14ba2f292099598902903b849f14ab082314f818190a' +
    '8a51898b9609082c2498e1800819895089a1040b887a89109a2593ca394d0093a028a8b054e1802980d38a823a0f2188' +
    'b021a07b84b0b598811a20c4c3a9308883c1a2b14f3092b3e2982a1809029b0e34b8858b4d101b9222c9202e0038c118' +
    '3e8000091a5a2a1a83b9297b3f289191011c13a8d2818a8509a5c12a8823ca381d19933cc68a1808081a13c85c192091' +
    '04f11a83c12b915a80a21a912b79a87aa2083ba131d0822f1820bb60981b40a94918c038b3a8098214fb217a81a200b3' +
    'a808068ae2039a08840c96a89409aa429a2a1801a7ac05908a122aa8249d149b01018f8380a9688b32abb7190c0308aa' +
    '3290914ae0048d1821a1c28931a9b4b588d81110c1968a18a2a13b59d204d081190802d8831d8028190a01a06b3d8381' +
    'c8915a21c821909e3a4a4a0981089a4a40989c5b290083a288be6981920c3a1d2905b110983d00c302d1019d388a21a0' +
    '30d800b123c58a958b28b0152a9e2002d1a2111d0a1096a9003a2bd12880191a878b99504c921982a9a24e59980011c8' +
    '941880b1a111c82a582ad1a2380b21c4980bc2252da4981a3f2920a2bc5809a493c3890b12809a69190988048810aa68' +
    'cb50a183b398f3891882c139f39a87918b32a80bc709098209a399006a2b8917ba3a2012e04b923bd4a0389d2802b2c4' +
    '88915bd3928b18488c13ab222d1a048ab01588904c0120f92840ba0112b8d12100a9aa370bb0528a098a5938c120bb14' +
    '9a3f409818aa1114e084a29d00100c3108e0209a31a5c209aa6a3a0001b281cd4a33d099480b8833b7b0b228b084a3a7' +
    '9a8196b118902bb4b2a698805b10d1011b82a48a99010798928803f893292f181929b395b3a8c3b31c08142d1c111898' +
    '08a1799b04868c9132c8a2c500a88970a098283ba80022b9aa7292ae0212acc411a900b332cb90070bb41a0110c0a709' +
    '8c31a4d2b31c195a801a208b3918e5a009103d91180b942c2920b1887c4c208990289b79829080a280091c41cb60b182' +
    '939c3a2e8488a12082bd4a3b2a29928abb171d213e10a84a9291c50b2b3c699181900b2a1c52b0838a1d13c82929c200' +
    '0aa1173d894a1b2090b72bb290599094a2990c139040d3a818aa1588c25b8892003f4a80108e29025d009289882c4819' +
    '99284a989412af029881a1102b2f88339f18059a09184a03e1913bc9303a09886919b4d3912e00819884c30c39a2a5a8' +
    '09400d01092a193aa38e00097a1a22b2b22f828918081b9055d0019190d3a20992003b1af200a02c968994ab378a9282' +
    'a0a9398259b1e2599a112890e291010bb3313df8488a30bb60098b3200b00b2a7b2b8153db40902d2982880c113c894a' +
    '2890b9580a10b682a980138e20c131f09023d0002f2b49809208a959088001aa210af498012b007c10a2a101990d5981' +
    'b4909281f29198195992c389883b3e383e810819a3094e3ab24b82b2020d1b86908818010bb403c4c887991a1a31981e' +
    '4a3d29800810b2a859902c395a8904f288190811980aa5198b859a48a949838b6c18002e18950ba580a102a9a7890901' +
    '0a2a3a3e288a19178d0118a0019118b5a9111aac27a2a01b3a40f3b1109a083903d3ab043d9b49790a9131b0c3011b2d' +
    '1a3089a11b7d2809100900a8798908842f08101c193b3808aa680b4b06a803b8b258ab105b10b3b21a7b0048b4d002a9' +
    '493f2880a3c59891189808818201f011aaa792a801a4c83180d30a11c8088284f291911c82a491ab49a079a13c228bc3' +
    '08a6988294b0a032ad5890a1c5a8183ac690a1094a08a492b28d4a208992921bda7810b1828e282ab349aa9279a822a8' +
    '3ba12a963e94910c3c1288b30c193a29f338d9210c1a38aa62b0b2140f0839a39888283e180018ab102ab232f0b278ad' +
    '5098092909039bb7800b5a209882c12b5a99408b11c220f01a489b060a03e182b209a041a1f013a90a20008a98c620d8' +
    '29108b28b5958c804a2b81128c859c229898481c0895b1a4b11914f8038b2928a3998d397908921b3f2090a41abb7888' +
    '0000908938e829394d0189195a003c11f101b02912c1092e039a83090d1a4a1190194b00f926a1a0129a85b1a259b082' +
    '92c9971a1b31be2180c2039c8129b2078a9140ca83598a12aa049d29140cc3008a1a509291e8858a00022d0911b28091' +
    '92098f1021c849a1a81ab073ab26c190194d391c19490b2499a33baf391098838a1f5a088498a1008a0827a0819094b0' +
    '0a314f808194b3c2001f2b2912d83b4a1909104b9293ab3d2c790930a819a22f38a28a913f21a810013fa10209e0300c' +
    '101b2a789a105aa831c2a218bc331dc310ab688a2b608a0823bb20c8583bc0212b0f2118c00b400a0d036aa88211a9a2' +
    '0582f88204b8904892c9a404b98a332d980284b2d1b32a0d18688908083a1d111a2b2f202e2a13a8ac5a3a82a1c402f0' +
    '1818098829009d16a1892c5a189082099c592a0901839c093982ac017880c02834bbc7893ba04a282e932a8a8318994b' +
    'b415cd20209c03881c18190599b060a5c0108882c810808c032a93c30c393bc38a7b49901a268ad2029a9a79181c0288' +
    '29a8022d910c599281a223e09942be210c10911b9519b069b499192d409983a2a94b69b219d3090209a798801c119893' +
    '98a94d48008c159980b233af0398198920a78b810a22c927a181c08916a9002b892905c249b85a18b2129c220e938198' +
    '049aa4c1d38182c2a4b8188b411ab0c50b0078911098d05b2092b2b808b484895a0c4d181a3a18219f100812b802f02c' +
    '1002f5980919019082a9180e20b50881991a021d0200a87ab32a48c195a908a115a812c00b5a1b339c0a8105d1048b11' +
    '09f2189198490f181884b28b292c881026c83a0932f930928f1928a488094a29b184b81d308aa38c179198950b8b4839' +
    '80d381983da5081c88200b86a1180d2a101a912b198993887a3c7a080903d281a011b0a488b26aaaa72b895809018ba9' +
    '708a194a2b807a80219b2b4b2881d482b5ca3080b293c2b6b2b21499b030c1b34e013bc4997a802889910b6b021c218d' +
    '190001a81103c92b79b70a882a29a9340d3b3b00a7a80003bb9250a904b5c3c1a04899028589a02a249e080094d08491' +
    '991b383bc09511cb24810c923c18b2a14d5a8814999880409bc2853e901194aa1a2020f002800b186aa599002c00a106' +
    'b082893c84c1829a9955b098480c28a18294ac0402c81a30d10a92896a8a402a919938a97bc250b1a311aa26b8a12b01' +
    '95099c708a18a490d00a1392c6b3929a80012aa902187e108490c1a3899b482095c08203f9110a9083a1025a932999f9' +
    '33d00911c39099117a8a04b0904c32c12a9b8709901091ba5a1213c3e3b1a85a2e13c0939c49181a00088d301f308899' +
    '4899103bb150ac0879882991928d29185c2a2b02ba71b11880a13f39948c930929c300881a8e8592ba581b83c4a8121a' +
    'd122e00082ab53e1880080b590a85a099338cb7908819190825d9112b09058b005b8922b29a287c8110a9392c9122f81' +
    '38a8a2798c58981912c90409983b12b1a1f14990b303bc102904b3f1094bb692a1893a3d03c2a21b1e1109928909600e' +
    '93188c0139c4919b6818a8a6892b812981a83c1195c0811c1b0493b12b7a0189d32b8c5819a1840c5b000888a10a792a' +
    '91a79a10820c03a88b709821ab1111e896880a12d18288a18118f80288293da311f000288a02c02181ac0709b013bc68' +
    '88a23a9e00699081088920d1048b8181898010114f80100c2a940b10c850891a408b811f2289c285989082923c98e283' +
    'a0f13a38c0c691a08019182b8c5188982a0028b9187a18c409902a0d6a0198803c3c2a209a1299a134e008194d20a5c2' +
    '800c28093b95a1a20b6c2a128a939a790a3a1821d93d300c003b01994ab700c00193e813ba409b5a1190b2799a38008b' +
    '5898138f191109c01129bb78a122d0a2291f0029920b39a359f1118a089308e4a0080090a215e082099094b1012d8282' +
    'abc5028e2091b590994a5a9810881c392b07b0082b6b0001a8183c8318d8112d1b23a8e409994099c6880a102c01a498' +
    'a210ac41880b061f10091881b29823f818019b41c0209b294a19805c8281b3d22a9848d29294c08119b49909031bc139' +
    '49ab519a0290d32b5c280881a80959a91041c1a8382a99b708b09418a9149a04b999531ea11291c298023c9f1281ba25' +
    '08b82808b381a1a20ac17880a30990e21a112f000190a93108b985b0308b20b7980a011d4991a220c82a408b3e0838b3' +
    'f391880891b3a49c389810829b59499a00931bc23018a8893109c048a88001b23990b50a89103ac0508a810804a89a80' +
    '30c08032a98838882b0a013bc0301a82109a281c028808940aa9580a0292c8101d8214c90309b38908003b9003b9182a' +
    '10a4a0b28949188a00920b0a328a01b18129901811bc4a1110d4b2089a2b0301c298001aa4a590a18a0913b1a7909008' +
    '0902b281a09a2210d193918f108182a8083b2981b6a20d810910a3004d188a13c109108a10b184199a22a9d218820892' +
    'a181a8128990908b1382b4880a0a3a9490a288881a011829a82b09200801080a81090082b8801c288698080919800081' +
    '908a0100890128a88081800a02008aa218080909101c09213aa828891092b4090c1838c2912a80099113a9a1490ca310' +
    '8080992029ba4288b0828810a8005a988010b289182a1891010b00000b940a19180984a8884a8098000828b101809900' +
    '08818892091808089288a00009181888029891189880090018800088809800009080000b308880088929090119880009' +
    '881080800a0011c18288890009820988028981800a1080890008000888000a8003a880080910808081998100a1829800' +
    '089191880808089290008819009080829809010888008008980000900800090880080809108880008808188880080808' +
    '800009800008900880080918188881888008090000900088080090818808080091880800888000900808008088080808' +
    '009188080800808088088008080800880808008808008808008800908008080080880088080800880800808808080808' +
    '080088080088080808080808080808008808080808080800880808080808080808080808080808080808080808080808' +
    '08' },
  hh: { rate: 18488.889, gain: 1, data:
    '27f7f032f727a802df8911eda80367c96d0536b2b49bc1c9a20b4a192a010f7192b4c5135406d9b65f92c39af512cf8a' +
    'f612ecc12dea000a4a956f982b4a8465b000a49a5b12d38b56f900902ed611b292c5701a04649929829818a39a48e6ce' +
    '7fbfb3b3c3a18800a4d4a01a11b14fd5280b6611b3982b4c39a66f9009180893b05e3a00808081982b21e5c3981a1808' +
    '01c5b20b4b4d3b20a11c4a01a3d4b11b3993b101d39920f5a01c4a10a3c20b4a008818a5a84d28918092996c3a1a4b28' +
    'a399290091a4b04d11b4b3e5b20b3993a803f3a018b6a01a02b280b6b20a2a2a10b59928a23f5b85c28808094c28a399' +
    '29939801b15f4b2a3c3a1a3b20b4a2c5b13f28a4b28894b10a3a193e3b3a03f3a00894b10a291911e5b291a39c7b20a1' +
    '1b20b38c4994a82a10a2b5a83d39883e20c4993b2a4d3993a94b03d11b21c39920c5b288093c3c4b12e4b10882c3a192' +
    'a84c289290a5b13f4b1091901c5b291a4b29093b05f3a10908081a2a2a2a290800918a7b2982b398080080' },
  tom: { rate: 9244.444, gain: 0.486, data:
    'f777781b4b3c2008b81d2c2d809000a983e82a21a148410832824a9085a39b0a3e3d890e91899930c89014b069111031' +
    '3b322a33991183f39aacbf9ca89891a8b380a01a5197221403171082800088099abd8bdabc0bbaa2ab4990d9b4030461' +
    '1432036818800a00901b8a8f8ad8c8bb8b9a80a0124b6101216842211430218308a88ab8afacbcada9c9a990982921a4' +
    '1922843724252232220188bd8aaaa9a1f08a8abdc9bb9c90001226211380100124a721323322193c9ea98bb88c1a10b8' +
    'b0f9ca0ac009a09880c980d82805397121314111312414511410000b8dbbbdbca9aaab9dabaeaab9b8a1144534343233' +
    '313222151134131199eadbccbcabbba9a989990999a99135637234423332321090a9baaaaac9bdadcbdbbcbbbbb99012' +
    '336223122101234633623342211099bdacaaaa888012808accdbd9baaa88113342308add9bbba9a14543443413121008' +
    '181136233422109cebdbbccabab9b9a98a9999cab88137444443343233221108999a9b9bacdbbfbcbcbdaabaa9a88112' +
    '2433324232425335343343312109aadbcac9aaa8909099abdcacbca9a90113522411089bcbdaa9811453523342120008' +
    '8001324524221289bdcdbbccaabaa9a99999abacbba992364444343342321218088998a9989abbebdbccbcbbbaba9900' +
    '2334342312121334534434334211189abccbbbaa9800201098abcbdbbbb9991113221188acbdbbaba900254243334222' +
    '1110212343443333108acdbdbbcbbbbbbbaaabaabababa980135363352334222211010889889899abacccbdabcbabbaa' +
    'a9801121221201111112133343343222100888899888081011001008889998a99a9a9aaaaabbacaaa989000022223222' +
    '3121100080' },
  rim: { rate: 9244.444, gain: 0.596, data:
    '77977f38b32f80892619dfa892001f19a51828b812e288a80c51181c800828ae28101893c0a132f891a321989b5b211d' +
    '90215b88108a287c1c110882910e108289b2b411c813b00a830fa236c802b499390a92092c22b002f082b4d5a0091808' +
    '291c01d389381e11800a1aa9581009823f00a100880918092928b01080' },
};
// ---- データここまで ----

/**
 * 処理器の中身(文字列から作るのでファイルは増えない)。
 *
 * レジスタの番号は YM2608 のリズムの並び。0x10 が鳴らす打楽器のビット、0x11 が全体の音量、
 * 0x18〜0x1D が打楽器ごとの左右と音量。
 */
export const OPNA_RHYTHM_CODE = `
const CLK = ${OPNA_CLOCK};
const OUT_GAIN = ${OPNA_RHYTHM_OUT_GAIN};
const KEYS = ${JSON.stringify(OPNA_RHYTHM_KEYS)};
const DATA = ${JSON.stringify(Object.fromEntries(OPNA_RHYTHM_KEYS.map((k) => [k, OPNA_RHYTHM_DATA[k] || null])))};
const STEPS = Array.from({ length: 49 }, (_, i) => Math.floor(16 * Math.pow(1.1, i)));
const ADJ = [-1, -1, -1, -1, 2, 5, 7, 9];

/** 16 進の文字列を、4 ビットずつの並びへ(上位が先) */
function nibbles(hex) {
  const out = new Uint8Array(hex.length);
  for (let i = 0; i < hex.length; i++) out[i] = parseInt(hex[i], 16);
  return out;
}
const SRC = KEYS.map((k) => DATA[k] ? { nib: nibbles(DATA[k].data), rate: DATA[k].rate, gain: DATA[k].gain } : null);

/**
 * チップ 1 個。打楽器ごとに 1 本ずつ、6 本の読み手を持つ。
 * 1 つ前と今の値のあいだをつないで出す(折り返しの余計な音を抑える)。
 */
class Rhythm {
  constructor(rate) {
    this.out = 1 / rate;
    this.reg = new Uint8Array(0x20);
    this.tl = 63;
    this.s = KEYS.map(() => ({ on: false, pos: 0, acc: 0, idx: 0, prev: 0, cur: 0, frac: 0, il: 31, ratio: 1 }));
  }

  writeReg(r, v) {
    if (r >= 0x20) return;
    this.reg[r] = v;
    if (r === 0x10) {
      for (let i = 0; i < 6; i++) {
        if (!(v & (1 << i))) continue;
        const s = this.s[i];
        if (v & 0x80) { s.on = false; continue; }   // 止める(ダンプ)
        s.on = !!SRC[i]; s.pos = 0; s.acc = 0; s.idx = 0; s.prev = 0; s.cur = 0; s.frac = 0;
      }
      return;
    }
    if (r === 0x11) { this.tl = v & 63; return; }
    if (r >= 0x18 && r <= 0x1d) this.s[r - 0x18].il = v & 31;
  }

  /** 実機に無いもの。読む速さを比で変える(音符の高さから) */
  setRatio(i, ratio) { this.s[i].ratio = ratio > 0 ? ratio : 1; }

  /** 1 つ読み進める。終わりまで来たら止める */
  next(s, src) {
    if (s.pos >= src.nib.length) { s.on = false; return; }
    const n = src.nib[s.pos++];
    const st = STEPS[s.idx];
    let d = ((2 * (n & 7) + 1) * st) >> 3;
    if (n & 8) d = -d;
    let a = (s.acc + d) & 0xfff;
    if (a & 0x800) a -= 0x1000;
    s.acc = a;
    s.idx = Math.min(48, Math.max(0, s.idx + ADJ[n & 7]));
    s.prev = s.cur;
    s.cur = a / 2048;
  }

  live() {
    for (const s of this.s) if (s.on) return true;
    return false;
  }

  /** 出口の 1 サンプル(およそ -1..1) */
  calc() {
    let mix = 0;
    const tl = (63 - this.tl) * 0.75;
    for (let i = 0; i < 6; i++) {
      const s = this.s[i];
      if (!s.on) continue;
      const src = SRC[i];
      s.frac += src.rate * s.ratio * this.out;
      while (s.frac >= 1 && s.on) { s.frac -= 1; this.next(s, src); }
      if (!s.on) continue;
      const v = s.prev + (s.cur - s.prev) * s.frac;
      mix += v * src.gain * Math.pow(10, -(tl + (31 - s.il) * 0.75) / 20);
    }
    return mix * OUT_GAIN;
  }
}

/**
 * 行き先 1 つぶんの処理器。中にチップを何個でも持つ(sound/ay.js と同じ考え方)。
 */
class OpnaRhythmBank extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const q = o.processorOptions || {};
    this.events = (q.events || []).slice().sort((a, b) => a.t - b.t);
    this.at = 0;
    this.pool = [];
    // 音符の終わりで切る音(@cut{on})の、止める時刻の並び。[時刻, チップ, 打楽器の番号, 鳴らした回]。
    // 実機のダンプ(0x10 の bit7)で止める。書き出しにもそのまま載る(2026-11-13)
    this.dumps = [];
    this.log = !!q.log;
    this.logNow = 0;
    this.cutAt = -1;
    this.cutLen = Math.max(1, Math.round(sampleRate * 0.01));
    this.alive = true;
    this.port.onmessage = (e) => {
      // 片付けの合図。つないでいない処理器も、true を返すあいだ回り続けるので、
      // 外しただけでは止まらない(sound/filter.js と同じ決めごと)
      if (e.data && e.data.stop) { this.alive = false; return; }
      if (e.data && e.data.cut) { this.cut(); return; }
      const add = e.data && e.data.add;
      if (!add || !add.length) return;
      this.cutAt = -1;
      for (let i = 0; i < add.length; i++) this.events.push(add[i]);
    };
  }

  grow() {
    const c = new Rhythm(sampleRate);
    const chip = { c, log: null };
    if (this.log) {
      const raw = c.writeReg.bind(c);
      chip.log = [];
      c.writeReg = (r, d) => { chip.log.push(this.logNow, r & 0xff, d & 0xff); raw(r, d); };
    }
    c.writeReg(0x11, 63);
    this.pool.push(chip);
    return chip;
  }

  cut() {
    this.events.length = 0;
    this.at = 0;
    for (const chip of this.pool) if (chip.c.live()) chip.c.writeReg(0x10, 0x80 | 0x3f);
    this.dumps.length = 0;
    if (this.cutAt < 0) this.cutAt = 0;
  }

  start(ev) {
    const i = KEYS.indexOf(ev.key);
    // 音量 0 は鳴らさない。実機の 0 は消音ではなく -23dB なので、書かずに飛ばす
    if (i < 0 || !(ev.v > 0)) return;
    let chip = this.pool.find((p) => !p.c.s[i].on);
    if (!chip) chip = this.grow();
    const c = chip.c;
    c.writeReg(0x18 + i, 0xc0 | (ev.v & 31));
    c.setRatio(i, ev.rp || 1);
    c.writeReg(0x10, 1 << i);
    // 鳴らした回を数える。止める前に同じ打楽器が鳴り直していたら、新しいほうは止めない
    chip.gen = chip.gen || new Uint32Array(6);
    chip.gen[i]++;
    if (ev.cut) this.dumps.push([ev.t + ev.dur, chip, i, chip.gen[i]]);
  }

  process(inputs, outputs) {
    const out = outputs[0][0];
    const n = out.length;
    const base = currentTime;
    const next = this.at < this.events.length ? this.events[this.at].t : Infinity;
    if (!this.pool.some((p) => p.c.live()) && next >= base + n / sampleRate) {
      out.fill(0);
      return true;
    }
    for (let i = 0; i < n; i++) {
      const now = base + i / sampleRate;
      if (this.log) this.logNow = now;
      while (this.at < this.events.length && this.events[this.at].t <= now) {
        this.start(this.events[this.at++]);
      }
      for (let k = this.dumps.length - 1; k >= 0; k--) {
        const [t, chip, di, g] = this.dumps[k];
        if (t > now) continue;
        if (chip.gen[di] === g && chip.c.s[di].on) chip.c.writeReg(0x10, 0x80 | (1 << di));
        this.dumps.splice(k, 1);
      }
      let v = 0;
      for (const chip of this.pool) if (chip.c.live()) v += chip.c.calc();
      if (this.cutAt >= 0) {
        v *= Math.max(0, 1 - this.cutAt / this.cutLen);
        this.cutAt++;
        if (this.cutAt > this.cutLen) { this.cutAt = this.cutLen; v = 0; }
      }
      out[i] = v;
    }
    if (this.log) {
      for (let k = 0; k < this.pool.length; k++) {
        const chip = this.pool[k];
        if (!chip.log.length) continue;
        this.port.postMessage({ regs: chip.log, chip: k, type: 0 });
        chip.log = [];
      }
    }
    return this.alive;
  }
}
registerProcessor('mmsxx-opna-rhythm', OpnaRhythmBank);
`;


// ---- エンジンへ自分を登録する ----
//
// このファイルを読み込むとリズム音源が使えるようになる。読み込まなければ
// エンジンには入らない(docs/SOUND_TOOL.md「音源ごとに分けて配る」)

/**
 * リズム音源で鳴らす音符を、常駐の処理器へ渡す形にする。
 *
 * 録音は終わりまで鳴りきるので、渡すのは鳴らしはじめの音量と速さだけ。
 * 音量は打楽器ごとの 5 ビット(0〜31)で 1 段 0.75dB。v15 が 31 になるよう比で直し、
 * 重ねる音で下げた比は 0.75dB の段で引く。
 * 速さは OPLL の打楽器と同じく、書いた高さ ÷ o4c(`DRUM_FREQ`)。o4c なら渡さない
 */
function opnaRhythmEvent(ev, wf, freq, amp, t0, t1) {
  const steps = ev.vsteps ?? wf.vsteps;
  const top = ampFor(ev);
  const down = top > 0 && amp < top * 0.999
    ? Math.round(-20 * Math.log10(Math.max(1e-6, amp / top)) / 0.75) : 0;
  const il = Math.round(snapVol(volAt(ev, 0), steps) * 31 / 15);
  const v = il > 0 ? Math.max(0, Math.min(31, il - down)) : 0;
  return { t: t0, dur: Math.max(0.01, t1 - t0), key: wf.key, v,
    // 音符の終わりで切る(`@cut{on}`)。処理器がダンプで止める
    ...(ev.cut ? { cut: 1 } : {}),
    ...(Math.abs(freq / DRUM_FREQ - 1) > 1e-6 ? { rp: freq / DRUM_FREQ } : {}) };
}

/** 処理器の登録に渡すもの。打楽器なので高さは寄せない */
export const OPNA_RHYTHM_CHIP = {
  // 1 音の中で動く音量(`@fade` とタイの途中の `v`)を、自分で扱える(2026-12-02)
  fade: true,
  kind: 'opnaRhythm',
  // ポルタメント(`*`)。リズム音源なので、動かす高さが無い
  glide: 'none',
  node: 'mmsxx-opna-rhythm',
  code: OPNA_RHYTHM_CODE,
  event: opnaRhythmEvent,
};

registerChipKind(OPNA_RHYTHM_CHIP.kind, OPNA_RHYTHM_CHIP);
registerOPNARhythmPresets();
// 重ねる相手が増えたので、合成音色を並べ直す。組み合わせによっては、この音源が
// 入っていないと作れないものがある(`layerKickAir` は OPLL のバスドラを使う)
registerDefaultLayers();
// 分けて読み込んでも、エンジンのプリセットとして並ぶようにする
sealPresets();
