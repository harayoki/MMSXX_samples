/**
 * Drum and bass voices in the manner of the arcade game Space Harrier.
 * Addon: gamenotes::harrier (v0.4.0)
 * Needs the subtractive synth (analog), engine 0.75.0 or later.
 *
 * Six drums: the kick, the snare, the closed hi-hat and the high, mid and low toms.
 * Three basses: bassLow, bassMid and bassHigh, one for each bass sample of the game.
 * The original plays short 8-bit recordings at about 16.6 kHz (the snare at about 19.5 kHz) and
 * cuts each one off where the recording ends. These voices rebuild them on the subtractive synth
 * from tones and noise, and stop where the recording stops; a shorter note fades out soon after
 * it ends.
 *
 * The kick is a sine and its octave that start high and drop fast, squashed so that their first
 * cycles are flattened, with a quiet low tail, a short click of noise and a very short snap of
 * bright noise. The snare is two tones for the
 * shell that start high and fall, under a bright hiss of noise. Each tom is a few sines at the
 * measured ratios that slide down a little as they ring, with a short burst of noise on the front
 * (the low tom also has a short high ring at about 2.5 kHz).
 * The hi-hat is two bands of noise. Every voice but the hi-hat also has a faint hiss above 8 kHz,
 * standing in for the grit of the low rate and the 8 bits of the original.
 *
 * Each bass is a stack of sines at the measured harmonics, with their measured starting phases,
 * softly clipped. The 8-bit grit is the images of those harmonics mirrored around the read rate of
 * the chip, which move with the note as in the original, under a thin layer of high-passed noise. The game re-pitches
 * the samples by read speed, so a low note rings longer; write the note lengths accordingly.
 *
 * The levels, lengths, bands and pitch slides were matched to the recordings; the way each voice
 * is built is a guess.
 *
 * Two FM voices of the Theme, leadBright and backing, are rebuilt as well, named as in
 * emunotes::harrier so a song can swap one for the other. They were measured on the FM voices as
 * the engine plays them, not copied from their registers. The lead is sines at the harmonics, each
 * made of two to four slightly detuned sines, so it beats as the original does. The backing sounds
 * an octave below the note, as the original does, and is eight layers of sines with their own
 * envelopes, so its tone moves over the first 4 seconds as the original's does.
 */
import { registerAddon } from '#sound/addon.js';
import { registerAnalogPatch, registerAnalogPreset } from '#sound/analog.js';
import { registerLayer } from '#sound/mml.js';
import { BACKING_FITS, BACKING_FIT_SCALE } from './backing-fits.js';

// ---- 作りの方針 ----
//
// 元は SegaPCM で鳴らす 8 ビットの録音(16.6kHz ほど。スネアだけ 19.5kHz ほど)。
// 録音の終わりで音が切れる(打楽器の録音が 93〜123ms しかなく、切れたところで -14dB ほど残っているものもある)。
// ここでは録音を焼かずに、アナログ音源のサイン波の並び(partials)とノイズで組み直した。
// どの部品も、録音の長さだけ保って(amp.hold)、そこで 3ms で切る。保つあいだに減る速さは amp.holdDecay。
// 録音より短い音符は、離したあと 50ms ほどで消える(下の held)。
//
// 測ったのは、VGM から実機と同じ読み方で 48kHz に書き出した録音(手元だけに置く。リポジトリには入れない)。
// 高さの下がり方は、録音のゼロ交差の間隔から決めた。大きさ・帯・長さ・部品の釣り合いは、
// tool/core/analyze/match.js で、録音との差(compare.js)が小さくなるように探した(2026-11-02)。
//
// 低いレートと 8 ビットの名残(録音の 8kHz より上にある、折り返しの像と量子化の雑音)は、焼かずに、
// 8kHz より上だけを通したノイズの層(grit)で写した。入れると録音との差がタムで 0.4〜1.2 縮んだ。
// ハイハットは全体がノイズなので、この層は入れていない。
// 大きさは、打楽器の決まりどおり、既定で 1 打の山を -6dBFS にそろえる(docs/FILTER.md)

/** 録音に寄せたが作りが元と違うので approx。使っていい音として 1.00 にした(2026-12-06。経緯は notes/design.md) */
const META = {
  role: 'perc', genre: ['drum'], tags: ['approx'], version: '1.00',
};

const PITCH = { vibrato: 0, rate: 5, delay: 0.3, glide: 0 };
/** サイン波の並び。[倍率, 大きさ, 60dB 減る秒] */
const partials = (list) => list.map(([ratio, level, t60]) => ({ ratio, level, attack: 0.0005, t60 }));
/**
 * 録音の長さだけ保って切るエンベロープ。len は録音の長さ(秒)、t60 は保つあいだに 60dB 減る秒。
 * 保つ(hold)のは立ち上がり(attack)が済んでからなので、hold は len から attack を引いた長さにする。
 * 前は len をそのまま書いていて、立ち上がりのぶん録音より長く鳴っていた(ミッドタムは attack 16ms で 17ms 長かった。2026-11-04)。
 * 録音より短い音符は、離したあと 50ms ほどで 60dB 消える(release 0.02)。
 * 保つあいだと同じ速さで減らすと、短い音符のハイハットが録音の 4 倍ほど鳴り残る。
 * 元は録音を最後まで鳴らすが、同じチャンネルの次の音で切れるので、短い音符のあとは次の音が来ることが多い
 */
const held = (attack, len, t60) => ({ attack, hold: Math.max(0, len - attack), holdDecay: t60, decay: 0.003, sustain: 0, release: 0.02 });
/** 短いノイズ(叩いた瞬間) */
const burst = (decay) => ({ attack: 0.0005, decay, sustain: 0, release: decay });

/**
 * 音色ごとの部品。
 * - note: 書く音符。録音の高さで鳴る
 * - len: 録音の長さ(秒)
 * - level: 1 打の山を -6dBFS にする倍率(どの部品にも掛ける)
 * - parts: [部品の名前の後ろ, 部品の大きさ(level に掛ける), パッチ, 説明(英語)]
 *
 * 大きさ・帯・長さ・倍音の大きさと長さ・部品の釣り合いは、自動で探した値を丸めた。
 * 差は compare.js の差に、耳に効く 4 つ(最初の 20ms を 1ms ごとに見た包絡、5ms ごとの包絡、オクターブの帯ごとの 10ms ごとの大きさ、
 * 山と平均の差)を足したもので見た(2026-11-02 の 2 回目。1 回目は compare.js だけで、聞いて 70 点ほどと言われた)。
 *
 * ノイズは、エンジンが音符ごとに種(seed)と書いた高さから始め直すので、打つたびに同じ音になる。元の録音と同じ。
 * それで種も部品ごとに 1〜60 を当たって選んだ(seed)。書く高さを変えると、ノイズの並びも変わる
 */
const KIT = {
  // バスドラム(録音 s04、93ms)。録音は最初の 35ms ほどが頭打ちで、四角に近い波が 2 周半ほど鳴り、
  // そこで -15dB ほどへ下がって、40Hz あたりの低い揺れが残る。
  // 胴は、書いた高さの 4 倍(140Hz ほど)から下がるサイン波とその 2 倍を押さえ(squash)、18ms 保って 50ms ほどで消す。
  // 尾は同じ高さの低いサイン波で、録音の長さだけ鳴らす。
  // 押さえを強くして録音のように頭打ちにすると、叩いた瞬間の帯の釣り合いは録音に寄るが、ほかの内訳が離れて差が増えた
  // (8.5 から 13〜18)。録音の 0〜30ms の高い帯は頭打ちの角から出ているが、こちらはクリック(44ms)と、
  // ごく短い明るいノイズ(Snap、7ms)で代わりにしている。
  // 2026-11-04 に寄せ直した。30〜100ms のいちばん強い山が、録音の 88Hz に対してこちらは 48Hz だった。
  // 胴の 2 倍の音を 0.14 から 0.6 に上げて 85Hz にした。山を直に 88Hz へ動かす作り(胴を 2.5 倍で鳴らす)も試したが、差が増えた
  kick: {
    note: 'o1 c+', len: 0.093, level: 0.745,
    desc: 'Kick. A sine and its octave that start about four times higher and fall within a few tens of milliseconds, settling around 85 Hz, squashed so that their first cycles are flattened; after about 25 ms it falls away to a quiet, low tail, with a click of noise and a very short snap of bright noise on the front, and a faint hiss above 8 kHz for the grit of the original. It sounds the same every time, as the recording does. It stops after about 93 ms, where the recording of the original ends; a shorter note fades out soon after it ends. Write o1 c+.',
    parts: [
      ['Body', 1, {
        wave: 'partials', octave: 0,
        osc: { partials: partials([[1.0037, 1, 3600], [2.018, 0.6, 0.477], [3, 0.229, 1.25]]) },
        filter: { kind: 'lowpass', cutoff: 8270, resonance: 0, drive: 0 }, squash: 1.63,
        amp: { attack: 0.0037, hold: 0.0182, holdDecay: 0.501, decay: 0.0541, sustain: 0, release: 0.0541 },
        pitch: { ...PITCH, drop: 23.6, dropHold: 0, dropTime: 0.0223 },
      }, 'The squashed thump of the kick on its own. Use kick.'],
      ['Tail', 0.076, {
        wave: 'partials', octave: 0,
        osc: { partials: partials([[1, 1, 3600]]) },
        filter: { kind: 'lowpass', cutoff: 7900, resonance: 0, drive: 0 },
        amp: held(0.013, 0.093, 0.629),
        pitch: { ...PITCH, drop: 7.79, dropHold: 0.02, dropTime: 0.0068 },
      }, 'The low tail of the kick on its own. Use kick.'],
      ['Click', 0.28, {
        wave: 'noise', octave: 0, seed: 35,
        filter: { kind: 'bandpass', cutoff: 1830, resonance: 0, drive: 0 },
        amp: burst(0.044),
      }, 'The click of noise on the front of the kick on its own. Use kick.'],
      ['Snap', 0.166, {
        wave: 'noise', octave: 0, seed: 35,
        filter: { kind: 'highpass', cutoff: 1580, resonance: 0, drive: 0 },
        amp: burst(0.0069),
      }, 'The very short snap of bright noise on the front of the kick on its own. Use kick.'],
      ['Grit', 0.0066, {
        wave: 'noise', octave: 0, seed: 35,
        filter: { kind: 'highpass', cutoff: 8980, resonance: 0, drive: 0 },
        amp: held(0.0013, 0.093, 0.555),
      }, 'The faint hiss above 8 kHz of the kick on its own. Use kick.'],
    ],
  },
  // スネア(録音 s06、118ms)。胴は 138Hz と 205Hz(1.48 倍)が強く、叩いた瞬間は 180Hz を越えたところから 15ms ほどで下がる。
  // ノイズは 1〜16kHz に平らに近く広がり、5kHz あたりがいちばん強い。
  // 胴の 2 つ目の音の比は録音のまま。下がり方(8 半音上から 10ms)は、ゼロ交差の間隔から決めた。
  // 録音は山と平均の差が 6.7dB で、こちらは 9dB。胴を強く押さえても、ほかの内訳が離れて差が増えた
  snare: {
    note: 'o3 c', len: 0.118, level: 0.644,
    desc: 'Snare. Two tones for the shell, the upper about 1.49 times the lower, that start well above their pitch and fall to it within about 15 ms, softly squashed, under a bright hiss of noise from about 800 Hz to 6 kHz and a faint hiss above 8 kHz for the grit of the original. It sounds the same every time, as the recording does. It stops after about 118 ms, where the recording of the original ends; a shorter note fades out soon after it ends. Write o3 c.',
    parts: [
      ['Body', 1, {
        wave: 'partials', octave: 0,
        osc: { partials: partials([[1.0096, 1, 3600], [1.4931, 0.521, 0.104], [1.9959, 0.258, 1.17]]) },
        filter: { kind: 'lowpass', cutoff: 9520, resonance: 0, drive: 0 }, squash: 1.65,
        amp: held(0.0012, 0.118, 0.333),
        pitch: { ...PITCH, drop: 8, dropHold: 0.002, dropTime: 0.01 },
      }, 'The shell of the snare on its own. Use snare.'],
      ['Noise', 0.3, {
        wave: 'noise', octave: 0, seed: 1,
        filter: { kind: 'lowpass', cutoff: 5950, resonance: 0.512, drive: 0 },
        filter2: { kind: 'highpass', cutoff: 797, resonance: 0 },
        amp: held(0.0009, 0.118, 0.604),
      }, 'The hiss of the snare on its own. Use snare.'],
      ['Grit', 0.0525, {
        wave: 'noise', octave: 0, seed: 1,
        filter: { kind: 'highpass', cutoff: 10200, resonance: 0, drive: 0 },
        amp: held(0.0056, 0.118, 1.27),
      }, 'The faint hiss above 8 kHz of the snare on its own. Use snare.'],
    ],
  },
  // 閉じたハイハット(録音 s05、77ms)。山は 5.5k・5.95k・3.3kHz と 490・715Hz。8.3kHz より上は、その折り返しの像。
  // 録音の山は録音の中でも -7dBFS で、ほかの 5 つより小さい。
  // ノイズの帯 2 つで組んだ。4kHz を中心にした広い帯と、400Hz あたりの低い帯。
  // 折り返しの像(10.6〜11.1kHz)に当てる 3 つ目の帯も試したが、自動で探すと大きさが 0.06 ほどに寄り、
  // 抜いても差が 6.49 から 6.53 にしか変わらなかったので入れていない
  closedHihat: {
    note: 'o4 g+', len: 0.077, level: 0.558,
    desc: 'Closed hi-hat. Two bands of noise, a wide one around 4 kHz and a low one around 400 Hz, that fade a little and stop after about 77 ms, where the recording of the original ends; a shorter note fades out soon after it ends. It sounds the same every time, as the recording does. The note you write changes only which noise it is, not its colour; write o4 g+.',
    parts: [
      ['Band', 1, {
        wave: 'noise', octave: 0, seed: 1,
        filter: { kind: 'bandpass', cutoff: 4240, resonance: 0.382, drive: 0 },
        amp: held(0.011, 0.077, 0.292),
      }, 'The bright band of the closed hi-hat on its own. Use closedHihat.'],
      ['Low', 2.23, {
        wave: 'noise', octave: 0, seed: 1,
        filter: { kind: 'bandpass', cutoff: 436, resonance: 0, drive: 0 },
        amp: held(0.0011, 0.077, 0.171),
      }, 'The low band of the closed hi-hat on its own. Use closedHihat.'],
    ],
  },
  // タム(録音 s07・s08・s09、どれも 123ms)。録音の終わりで、まだ -14〜-19dB 鳴っているところで切れる。
  // 高さは鳴っているあいだずっと少しずつ下がる(ハイ 155→137Hz、ミッド 136→110Hz、ロー 119→85Hz)。
  // 下がり方は、ゼロ交差の間隔に 1 本の指数を当てて決めた(ハイとミッドは 0.1 秒ほど、ローは 20ms で大きく下がる)。
  // 倍音の比は録音のスペクトルの山のまま(基音の位置だけ ±3% で探した)。叩いた瞬間に 1.3〜2kHz あたりの短いノイズが乗る。
  // ロータムの録音は、叩いた瞬間に 3kHz の帯が強い。ノイズを 2.5〜4.5kHz・30ms より短くして寄せると、差が 9.3 から 11.3 に増えたのでやめた。
  // 代わりに、録音の 2541Hz の山を、短く消えるサイン波 1 本(Ping)で足した(2026-11-04)。1.5〜4kHz の帯の不足が 10dB から 6dB になった。
  // ロータムとミッドタムは、2026-11-04 に倍音の比・大きさ・立ち上がりを寄せ直した。物差しは compare.js の差(0.06 秒までと全長)に、
  // diff-voice の 0〜30ms と 30〜100ms の帯の差を足したもの。倍音の比は録音の山から動かさない(±4% だけ探した)。
  // 自由に探させると、帯の差は縮むが山の位置が 17% ずれたので、やめた。
  // ロータムは 2 つ目の山を、録音の 181Hz に置き直した(1.911 倍から 2.04 倍。基音が書いた高さより低く落ち着くため)。
  // ミッドタムは 3 倍の山(0.18、録音より 12dB 強かった)を 0.021 に下げ、2 倍の山を 0.051 から 0.157 に上げ、
  // 立ち上がりを 16ms から 4ms にした(録音の 250〜600Hz の頂点に 12ms 遅れていた)
  hiTom: {
    note: 'o3 c', len: 0.123, level: 0.37,
    label: 'High tom',
    tom: 'start at about 155 Hz and slide down to about 138 Hz',
    parts: [
      ['Body', 1, {
        wave: 'partials', octave: 0,
        osc: { partials: partials([[1.0119, 1, 3600], [1.7476, 0.443, 0.111], [2.4135, 0.0893, 0.615], [2.9781, 0.025, 2.43]]) },
        filter: { kind: 'lowpass', cutoff: 20000, resonance: 0, drive: 0 }, squash: 0.578,
        amp: held(0.0022, 0.123, 1.08),
        pitch: { ...PITCH, drop: 2.94, dropHold: 0, dropTime: 0.1 },
      }],
      ['Click', 1.23, {
        wave: 'noise', octave: 0, seed: 51,
        filter: { kind: 'bandpass', cutoff: 1500, resonance: 0.135, drive: 0 },
        amp: burst(0.0661),
      }],
      ['Grit', 0.0294, {
        wave: 'noise', octave: 0, seed: 51,
        filter: { kind: 'highpass', cutoff: 8000, resonance: 0, drive: 0 },
        amp: held(0.0007, 0.123, 3.88),
      }],
    ],
  },
  midTom: {
    note: 'o2 g+', len: 0.123, level: 1.06,
    label: 'Mid tom',
    tom: 'start at about 137 Hz and slide down to about 113 Hz',
    parts: [
      ['Body', 1, {
        wave: 'partials', octave: 0,
        osc: { partials: partials([[1.0207, 1, 3600], [1.9185, 0.157, 3], [2.4537, 0.0349, 0.0343], [2.9421, 0.0213, 2.07]]) },
        filter: { kind: 'lowpass', cutoff: 20000, resonance: 0, drive: 0 }, squash: 3.33,
        amp: held(0.00383, 0.123, 0.307),
        pitch: { ...PITCH, drop: 2.07, dropHold: 0, dropTime: 0.15 },
      }],
      ['Click', 0.32, {
        wave: 'noise', octave: 0, seed: 5,
        filter: { kind: 'bandpass', cutoff: 1140, resonance: 0, drive: 0 },
        amp: burst(0.0676),
      }],
      ['Grit', 0.00613, {
        wave: 'noise', octave: 0, seed: 53,
        filter: { kind: 'highpass', cutoff: 13700, resonance: 0, drive: 0 },
        amp: held(0.0007, 0.123, 4.67),
      }],
    ],
  },
  lowTom: {
    note: 'o2 f', len: 0.123, level: 0.701,
    label: 'Low tom',
    tom: 'drop from about 120 Hz to about 90 Hz within the first 50 ms and slide on down to about 84 Hz',
    ping: ' and a short high ring at about 2.5 kHz',
    parts: [
      ['Body', 1, {
        wave: 'partials', octave: 0,
        osc: { partials: partials([[0.95536, 1, 3600], [2.0378, 0.266, 0.582], [3.6661, 0.413, 0.056]]) },
        filter: { kind: 'lowpass', cutoff: 8850, resonance: 0, drive: 0 }, squash: 1.77,
        amp: held(0.00351, 0.123, 0.546),
        pitch: { ...PITCH, drop: 4.98, dropHold: 0, dropTime: 0.0286 },
      }],
      ['Click', 0.535, {
        wave: 'noise', octave: 0, seed: 15,
        filter: { kind: 'bandpass', cutoff: 1813, resonance: 0.473, drive: 0 },
        amp: burst(0.0542),
      }],
      ['Grit', 0.0247, {
        wave: 'noise', octave: 0, seed: 15,
        filter: { kind: 'highpass', cutoff: 13900, resonance: 0, drive: 0 },
        amp: held(0.0008, 0.123, 0.524),
      }],
      ['Ping', 0.12, {
        wave: 'partials', octave: 0,
        osc: { partials: partials([[29.104, 1, 0.0432]]) },
        filter: { kind: 'lowpass', cutoff: 20000, resonance: 0, drive: 0 },
        amp: held(0.0005, 0.123, 3600),
      }],
    ],
  },
};

/** タムの部品の説明。3 つとも同じ形 */
const TOM_PART = {
  Body: (k) => `The tones of the ${k} on their own. Use ${k}.`,
  Click: (k) => `The burst of noise on the front of the ${k} on its own. Use ${k}.`,
  Grit: (k) => `The faint hiss above 8 kHz of the ${k} on its own. Use ${k}.`,
  Ping: (k) => `The short high ring on the front of the ${k} on its own. Use ${k}.`,
};

// ---- ベース(2026-11-02) ----
//
// partials の phase を使うので、エンジンは 0.74.0 から(アドオンの engine は、ほかの変更も入れて 0.75.0 から)
//
// 元はサンプル 3 つ(s10・s11・s12)。どれも 2048 バイト、標準の速さ(delta 68、16.6kHz)で 123ms。
// Theme では読む速さを変えて高さを作る。
//   s10: C1〜C2(33〜66Hz)、677 回。低い音と、C のときだけ 1 オクターブ上
//   s11: D2〜A2(73〜110Hz)、411 回。1 オクターブ上
//   s12: B♭2(118Hz)、49 回
// 低い音と 1 オクターブ上を 0.19 秒ごとに交互に鳴らし、2 つのチャンネルに振っている。
//
// 音色の中身は、3 つともほぼ同じ形をしている。
// - 2 倍音がいちばん強い。基音はそれより 1〜5dB 小さく、3・4 倍音が続く
// - 5 倍音から上は、鳴らしたそばから減る(0.3〜0.7 秒で 60dB)。2 倍音は減らない
// - バイトの 5〜14% が -128 / 127 に張り付いている(振り切れ)
// - 1kHz から上が、山から 35〜45dB 下で平らに続く。チップが読んだ 1 バイトを次まで持つ
//   (階段になる)ので、読む速さの整数倍のまわりに低い倍音が鏡写しで並ぶ。
//   同じバイトをなめらかにつないだものと比べると、2kHz より上が 3〜9dB 多い(低い音ほど多い)
//
// そこで、サンプル 1 つにつき 2 枚を重ねた。
// - 本体: サイン波を倍音の位置に並べる(partials)。大きさと減り方は録音から測り、
//   scripts/match-sound.mjs と同じ物差しで寄せた。振り切れは squash(tanh)で丸く押さえる
// - ざらつき: 白色雑音をハイパスに通す。本体と同じ音量の形で鳴らす
// のこぎり波をフィルタに通す作り(ラダー・バンドパス・シンク)も試したが、
// 2 倍音が強い形と、上の平らな雑音を同時に作れず、差が 21〜25 で止まった(こちらは 11〜15)。
//
// サンプルは遅く読むほど長くなる(9〜25 周期ぶんで終わる)。ここは音色では作れないので、
// 音符の長さで書く。C1 なら 280ms、C2 なら 140ms。長さを Theme の間隔(0.19 秒)で切ると、
// C1・D1 だけ差がはっきり開いた(C1 で 20.8 → 33.7)。ほかの高さはほとんど変わらない。
//
// 高さは書いた音符どおり。Theme は delta が整数なので、音によって 20 セントほどずれている(C1 は +16 セント)。
//
// 1〜4 倍音は、あとから録音に直接合わせ直した(2026-11-02、「低い部分が音が違う」と言われて)。
// match-sound の差だけで寄せると、帯や窓の平均に紛れて、低い倍音が数 dB〜15dB ずれたまま止まっていた
// (s10 の 3 倍音が 10〜15dB 小さい、s11 の基音が 3〜4dB 大きいなど)。周期で区切った窓ごとに
// 1〜4 倍音の大きさを比べる物差しで寄せ、差は平均 2〜3.6dB から 0.5〜0.9dB になった。
// 代わりに match-sound の差は s10 で 14.5 → 16.0 に増えた(頭の尖り方と落ち方)。
//
// 倍音ごとの鳴りはじめの位相(partials の phase。エンジン 0.74.0 から)も録音から測って書いた。
// 0.5〜2.5 周期の窓で倍音ごとの位相を取ったもの。サンプルは速さを変えても周期の中の形が同じなので、
// delta 68 の録音 1 本で足りる。位相 0 のままでは頭 60ms の波形の重なり(相関)が 0.4 ほど
// (s11・s12 は向きも逆)で、倍音の山がそろって頭が尖っていた。位相を書くと 0.96〜0.98 になり、
// match-sound の差も 13〜16 から 8〜10 へ下がった。C1 は 26.1 → 13.1。
//
// 大きさ(level)は、Theme でいちばん多い高さの 1 音を、analog::seqBass と同じラウドネスにした
// (Node の中で同じ処理器を回して比べた。ブラウザでは測っていない)。
//
// 2026-11-04 に、diff-voice と analyze-sound(サンプルを曲と同じ高さ・長さで鳴らす口)で測り直した。
// 倍音がまるごと抜けていた(bassLow の 6・7・11・12 倍音、bassMid の 7・12 倍音、bassHigh の 9 倍音)。
// 11 倍音は録音では 2 倍音から -19dB あるのに、こちらは -50dB を下回っていた。録音で -48dB より大きい倍音は全部置き、
// 1〜32 倍音の大きさを、チップの読み方で鳴らした録音に合わせ直した。足した倍音の位相も、前と同じ窓で録音から測った。
// サンプルは速く読むほど短くなるので、上の倍音の減り方は高さで変わる。t60 は秒で決まるので、合わせる高さを
// Theme で鳴る回数で重みを付けて平均した(bassLow は C1・F1・A1・C2、bassMid は D2・F2・A2)。
//
// 8 ビットのざらつきの正体は、雑音より先に、倍音が読む速さ R(基音の約 222 / 140 / 83 倍)の両側に映った山だった。
// 録音には C1 で 6.6〜7.95kHz に 33Hz おきの山が並ぶ。高さに付いて動くので、高いところを通した雑音では作れず、
// どの高さでもその帯だけ 6〜14dB 足りなかった。そこで、R ± k の位置にサイン波を置いた層(Alias)を足した(aliasParts)。
// partials の倍率は 32 までなので、3 オクターブ上で鳴らして倍率を 8 で割っている。
// 雑音の層は残した。外すと差(compare.js)が bassLow で 8.7 → 15.9 と増えた。大きさは当たって、前の 0.36〜0.6 倍にした。

/** 録音に寄せたが作りが元と違うので approx。使っていい音として 1.00 にした(2026-12-06。経緯は notes/design.md) */
const BASS_META = {
  role: 'bass', genre: ['arcade'], tags: ['approx'], version: '1.00',
};

/** 折り返しの層を鳴らす高さ。3 オクターブ上で鳴らし、倍率を 8 で割る(partials の倍率は 32 まで) */
const ALIAS_SEMI = 36;
/**
 * 折り返しの山の並び。チップが読んだ 1 バイトを次まで持つ(階段になる)ので、k 倍音は
 * 読む速さ R(基音の何倍か)の両側、R − k と R + k に映る。大きさは k 倍音の大きさに、
 * 持つことで掛かる sinc(|sin(πk/R)| / π(1 ± k/R))を掛けたもの。位相は、標本にした像の位相
 * (R + k は半周ずれ、R − k は向きが逆)から、持つあいだの遅れ(半標本)を引いたもの。
 * c は本体の押さえ(squash)のぶんの補正で、録音の山の平均に合わせた。2 倍音から -62dB より小さいものは置かない
 */
function aliasParts(parts, { R, c }) {
  const lv2 = parts.find(([h]) => h === 2)[1];
  const out = [];
  for (const [h, lv, t60, ph] of parts) {
    if (h > 24) continue;
    for (const k of [-h, h]) {
      const level = lv * c * Math.abs(Math.sin(Math.PI * k / R)) / (Math.PI * Math.abs(1 + k / R));
      if (level < lv2 * 10 ** (-62 / 20)) continue;
      const p0 = k > 0 ? ph + 0.5 : 0.5 - ph;
      const phase = ((p0 - (R + k) / (2 * R)) % 1 + 1) % 1;
      out.push({ ratio: (R + k) / 2 ** (ALIAS_SEMI / 12), level, attack: 0, t60, phase });
    }
  }
  return out;
}

/**
 * 1 つぶんを登録する。
 * parts は [何倍音, 大きさ, 60dB 減るまでの秒, 鳴りはじめの位相(周)]。grit はざらつきの雑音の層のハイパスと大きさ。
 * alias は折り返しの山の層(aliasParts)の、読む速さ R と補正 c
 */
function bass(name, { desc, bodyDesc, amp, squash, level, parts, grit, alias }) {
  registerAnalogPatch(`${name}Body`, {
    wave: 'partials', octave: 0,
    osc: { partials: parts.map(([ratio, lv, t60, phase]) => ({ ratio, level: lv, attack: 0, t60, phase })) },
    amp, squash, level,
  }, { ...BASS_META, desc: bodyDesc });
  registerAnalogPatch(`${name}Alias`, {
    wave: 'partials', octave: 0,
    osc: { partials: aliasParts(parts, alias) },
    amp, level,
  }, { ...BASS_META,
    desc: 'Images of the harmonics mirrored around the read rate of the chip, the tonal part of the 8-bit grit of the bass. Sounds three octaves above the note. Use the stacked voice instead.' });
  registerAnalogPatch(`${name}Grit`, {
    wave: 'noise', octave: 0,
    filter: { kind: 'highpass', ...grit.filter },
    amp, level: grit.level,
  }, { ...BASS_META,
    desc: 'High-passed noise for the 8-bit grit of the bass. Use the stacked voice instead.' });
  registerLayer(name, {
    ...BASS_META, desc,
    layers: [{ wave: `${name}Body`, gain: 1 }, { wave: `${name}Alias`, gain: 1, semi: ALIAS_SEMI },
      { wave: `${name}Grit`, gain: 1 }],
  });
}

/** ベース 3 つを登録する。アドオンの中で呼ぶ */
function registerHarrierBass() {
  // s10。C1〜C2 の低い線。いちばん多く鳴る
  bass('gamenotes::harrier::bassLow', {
    desc: 'Bass, low: the sample the game plays from C1 to C2. Strong second harmonic, a quick fade of the upper harmonics, and 8-bit grit on top. The game lets it ring 280 ms at C1 and 140 ms at C2, so write long notes low and short notes high.',
    bodyDesc: 'Tonal part of gamenotes::harrier::bassLow: sines at the measured harmonics, softly clipped. Use the stacked voice instead.',
    amp: { attack: 0.00271, decay: 0.0418, sustain: 0.847, release: 0.005 },
    squash: 1.02, level: 0.299,
    parts: [[1, 0.487, 6.3, 0.652], [2, 0.882, 5.87, 0.872], [3, 0.341, 30, 0.752], [4, 0.3, 2.84, 0.628],
      [5, 0.018, 30, 0.516], [6, 0.028, 30, 0.422], [7, 0.0114, 17.5, 0.296], [8, 0.00258, 0.979, 0.485],
      [9, 0.173, 0.979, 0.175], [10, 0.0685, 0.639, 0.618], [11, 0.143, 1.29, 0.138],
      [12, 0.0533, 0.523, 0.674], [13, 0.0379, 0.748, 0.75], [14, 0.0234, 0.626, 0.57],
      [15, 0.00219, 1.2, 0.558], [16, 0.0329, 0.571, 0.185], [17, 0.0131, 4.48, 0.055],
      [18, 0.0305, 0.734, 0.033], [19, 0.0978, 0.503, 0.687], [21, 0.094, 0.394, 0.206],
      [22, 0.0182, 0.49, 0.926], [24, 0.0287, 0.394, 0.722], [26, 0.0402, 0.272, 0.559],
      [29, 0.00966, 0.49, 0.241], [31, 0.0237, 0.326, 0.18], [32, 0.0092, 0.19, 0.823]],
    grit: { filter: { cutoff: 276, resonance: 0.696, drive: 0.0601 }, level: 0.00255 },
    alias: { R: 221.86, c: 0.847 },
  });
  // s11。D2〜A2、1 オクターブ上の線
  bass('gamenotes::harrier::bassMid', {
    desc: 'Bass, middle: the sample the game plays from D2 to A2, the octave above the low line. Fuller fundamental than bassLow, with the same quick fade on top and 8-bit grit. The game lets it ring 200 ms at D2 and 133 ms at A2.',
    bodyDesc: 'Tonal part of gamenotes::harrier::bassMid: sines at the measured harmonics, softly clipped. Use the stacked voice instead.',
    amp: { attack: 0.00184, decay: 0.00845, sustain: 0.613, release: 0.005 },
    squash: 1.02, level: 0.4,
    parts: [[1, 0.605, 2.64, 0.388], [2, 0.873, 30, 0.71], [3, 0.467, 6.08, 0.613], [4, 0.298, 1.51, 0.539],
      [5, 0.201, 0.583, 0.498], [6, 0.193, 0.237, 0.518], [7, 0.0081, 2.5, 0.832],
      [8, 0.00299, 18.4, 0.18], [9, 0.0839, 0.702, 0.968], [10, 0.0793, 0.637, 0.532],
      [11, 0.0924, 0.669, 0.852], [12, 0.143, 0.44, 0.552], [13, 0.0323, 0.702, 0.539],
      [14, 0.0407, 0.799, 0.465], [15, 0.0147, 1.03, 0.374], [16, 0.0153, 1.26, 0.648],
      [17, 0.0174, 0.777, 0.635], [18, 0.0227, 0.507, 0.7], [19, 0.0353, 0.421, 0.367],
      [21, 0.0393, 0.313, 0.858], [22, 0.0195, 0.302, 0.596], [23, 0.029, 0.302, 0.554],
      [24, 0.0197, 0.399, 0.592]],
    grit: { filter: { cutoff: 1520, resonance: 0.856, drive: 0.0195 }, level: 0.00486 },
    alias: { R: 139.74, c: 0.947 },
  });
  // s12。B♭2 だけ。録音が 1 つの高さしか無いので、寄せた先もそこだけ
  bass('gamenotes::harrier::bassHigh', {
    desc: 'Bass, high: the sample the game plays only on B flat 2. The brightest of the three, with more of the 5th to 8th harmonics, and 8-bit grit. The game lets it ring 210 ms there.',
    bodyDesc: 'Tonal part of gamenotes::harrier::bassHigh: sines at the measured harmonics, softly clipped. Use the stacked voice instead.',
    amp: { attack: 0.00213, decay: 0.144, sustain: 0.969, release: 0.005 },
    squash: 0.5, level: 0.167,
    parts: [[1, 1, 1.49, 0.225], [2, 1, 28.2, 0.598], [3, 0.558, 7.93, 0.547], [4, 0.473, 2.14, 0.475],
      [5, 0.162, 0.952, 0.427], [6, 0.186, 0.527, 0.33], [7, 0.138, 0.442, 0.366], [8, 0.26, 0.493, 0.326],
      [9, 0.0429, 0.586, 0.765], [10, 0.111, 0.629, 0.36], [11, 0.105, 0.578, 0.711],
      [12, 0.14, 0.51, 0.336], [13, 0.0719, 0.476, 0.228], [14, 0.0782, 0.561, 0.265],
      [15, 0.0397, 0.442, 0.077], [16, 0.0045, 0.782, 0.612], [17, 0.0328, 0.289, 0.035],
      [18, 0.01, 0.493, 0.265], [19, 0.097, 0.323, 0.075], [20, 0.01, 0.391, 0.209],
      [21, 0.07, 0.306, 0.59], [24, 0.033, 0.34, 0.073], [25, 0.0075, 0.408, 0.996]],
    grit: { filter: { cutoff: 3530, resonance: 0.633, drive: 0.0965 }, level: 0.00612 },
    alias: { R: 83.08, c: 1.01 },
  });
}

// ---- FM のリードと伴奏(2026-12-03) ----
//
// Theme の FM の 2 つを、アナログ音源で組み直した。元は emunotes::harrier の leadBright と backing
// (YM2203 のレジスタを写したもの)。レジスタの値は使っていない。FM の計算もしていない。
// エンジンで鳴らした元の音を測り、サイン波の並び(partials)とエンベロープで合わせた。
// 名前は元と同じにした。曲の中で頭(emunotes:: と gamenotes::)を替えるだけで載せ替えられる。
//
// 測った音は、どちらもエンジンが OPM のチップで鳴らしたもの(v15、48kHz)。測り方と残った差は notes/fm.md。

/** 寄せたが作りが元と違うので approx。使っていい音として 1.00 にした(2026-12-06。経緯は notes/design.md) */
const FM_META = { genre: ['arcade'], tags: ['approx'], version: '1.00' };

// リード(leadBright)。
// 元の倍音はほぼ動かない形で、全体が頭の 0.1 秒ほどで 6dB 下がって、そのまま伸びる。
// ただ、どの倍音も 2〜4 本の、0.4〜4Hz ずつずれた山でできていて、うなりながら鳴る(G5 で 4Hz ほどのうねり)。
// 伸ばした G5 の 6.5 秒を細かく(0.09Hz おき)見て、倍音ごとに、山の高さのずれ・大きさ・鳴りはじめの位相を拾った。
// その山を、ずらした倍率のサイン波 1 本ずつに置いている。倍音より 22dB 以上小さい山と、-72dBFS より小さい山は置いていない。
// ずれは倍率で書くので、高さに比例して広がる。元のずれは高さの 0.6 乗ほどでしか広がらない
// (C5 の 1 倍音で元 3.2Hz・こちら 2.7Hz、G6 で元 6.1Hz・こちら 8.2Hz)。
//
// [何倍音, G5 で測った山の高さのずれ(Hz), 大きさ, 鳴りはじめの位相(周)]
const LEAD_REF_HZ = 783.99;
const LEAD_PARTS = [
  [1, -2.41, 0.595, 0.526], [1, 1.75, 0.385, 0.436], [2, -1.54, 0.143, 0.230], [2, -1.08, 1.00, 0.534], [2, -0.23, 0.493, 0.465],
  [2, 0.19, 0.392, 0.469], [3, -3.07, 0.148, 0.143], [3, 1.09, 0.288, 0.486], [4, -2.16, 0.0538, 0.016], [4, -1.74, 0.249, 0.154],
  [4, -0.88, 0.252, 0.506], [4, -0.46, 0.291, 0.504], [5, -3.72, 0.0517, 0.066], [5, 0.44, 0.147, 0.539], [6, -2.82, 0.0366, 0.931],
  [6, -2.40, 0.0869, 0.074], [6, -1.54, 0.153, 0.634], [6, -1.12, 0.148, 0.562], [7, -4.38, 0.0361, 0.943], [7, -0.22, 0.0892, 0.653],
  [8, -3.48, 0.0288, 0.797], [8, -3.06, 0.0611, 0.954], [8, -2.20, 0.171, 0.713], [8, -1.79, 0.0909, 0.696], [9, -5.04, 0.0285, 0.809],
  [9, -0.88, 0.100, 0.732], [10, -4.14, 0.0244, 0.655], [10, -3.71, 0.0483, 0.819], [10, -2.86, 0.198, 0.719], [10, -2.44, 0.102, 0.758],
  [11, -5.70, 0.0242, 0.671], [11, -1.54, 0.116, 0.737], [12, -4.80, 0.0218, 0.508], [12, -4.37, 0.0410, 0.680], [12, -3.52, 0.212, 0.702],
  [12, -3.10, 0.118, 0.767], [13, -6.35, 0.0217, 0.519], [13, -2.19, 0.125, 0.716], [14, -5.45, 0.0200, 0.345], [14, -5.03, 0.0365, 0.532],
  [14, -4.17, 0.219, 0.657], [14, -3.75, 0.126, 0.743], [15, -7.01, 0.0199, 0.361], [15, -2.85, 0.129, 0.674], [16, -6.11, 0.0185, 0.179],
  [16, -5.69, 0.0332, 0.371], [16, -4.83, 0.221, 0.602], [16, -4.41, 0.130, 0.693], [17, -7.67, 0.0184, 0.191], [17, -3.51, 0.129, 0.614],
  [17, 3.06, 0.0110, 0.884], [18, -6.77, 0.0172, 0.006], [18, -6.34, 0.0305, 0.202], [18, -5.49, 0.215, 0.529], [18, -5.07, 0.130, 0.643],
  [19, -8.33, 0.0170, 0.010], [19, -4.17, 0.126, 0.542], [19, 1.97, 0.0117, 0.673], [19, 2.40, 0.0142, 0.801], [20, -7.43, 0.0152, 0.811],
  [20, -7.00, 0.0282, 0.018], [20, -6.15, 0.189, 0.434], [20, -5.72, 0.126, 0.559], [21, -8.98, 0.0151, 0.807], [21, -4.82, 0.111, 0.449],
  [21, 1.32, 0.0113, 0.554], [21, 1.74, 0.0181, 0.700], [22, -7.66, 0.0249, 0.815], [22, -6.80, 0.152, 0.350], [22, -6.38, 0.110, 0.464],
  [23, -9.64, 0.0106, 0.602], [23, -5.48, 0.0888, 0.360], [23, 0.67, 0.00773, 0.470], [23, 1.08, 0.0174, 0.574], [24, -8.32, 0.0177, 0.614],
  [24, -7.46, 0.120, 0.261], [24, -7.04, 0.0886, 0.384], [25, -10.30, 0.00686, 0.438], [25, -6.14, 0.0703, 0.275], [25, 0.00, 0.00733, 0.483],
  [25, 0.42, 0.0113, 0.512],
];

/**
 * リードのパッチ。leadBright の形で作り、兄弟(leadSoft・leadSwell)はつまみの既定を変えて作る(LEAD_KNOBS)。
 * 元の兄弟は、搬送の 3 本のエンベロープと大きさだけが leadBright と違う。倍音の並びは同じ
 */
const LEAD_AMP = { attack: 0.001, hold: 0.12, holdDecay: 1.2, decay: 0.01, sustain: 0.55, release: 0.008, keyScale: 1 };
const LEAD_LEVEL = 0.164;
const leadPatch = () => ({
  wave: 'partials', octave: 0,
  osc: { partials: LEAD_PARTS.map(([h, off, lv, phase]) => ({ ratio: h + off / LEAD_REF_HZ, level: lv, attack: 0, t60: 3600, phase })) },
  amp: { ...LEAD_AMP }, level: LEAD_LEVEL,
});

/** dB を掛け目に */
const fromDb = (d) => 10 ** (d / 20);

/** 耳の感度(A 特性)を掛け目で。1kHz で 1 */
function aGain(f) {
  const f2 = f * f;
  const ra = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
  return ra * 1.2589;
}

/**
 * light で残すサイン波の線(docs/TODO.md の 43 番)。耳への効きの大きい順に残す。
 * 効きは、大きさに、基準の高さ(refHz、曲でよく鳴るあたり)で鳴ったときの耳の感度(A 特性)を掛けたもの。
 * 前は大きさだけで外していて、耳の敏感な 2〜5kHz の倍音が先に抜け、1kHz のあたりが前に出て響きが詰まった(2026-12-05)。
 * 残す本数は、0 で nMin、1 で nDef(聞いて決めた既定)、2 で全部。あいだは直線。
 * 返すのは効きの線で、これより効きの大きいものを残す
 * @param {{ratio:number, level:number}[]} all 元の音の全部のサイン波
 */
function lightFloor(all, refHz, nMin, nDef, v) {
  const x = Math.max(0, Math.min(2, v));
  const n = Math.round(x <= 1 ? nMin + (nDef - nMin) * x : nDef + (all.length - nDef) * (x - 1));
  const s = all.map((q) => q.level * aGain(q.ratio * refHz)).sort((a, b) => b - a);
  return s[Math.max(1, Math.min(s.length, n)) - 1];
}
/** light で、p のサイン波を線より効きの大きいものだけにする。1 本は残す。残した本数(元の音のうち)を返す */
function lightKeep(p, all, refHz, nMin, nDef, v) {
  const floor = lightFloor(all, refHz, nMin, nDef, v);
  const eff = (q) => q.level * aGain(q.ratio * refHz);
  const kept = p.osc.partials.filter((q) => eff(q) >= floor);
  p.osc.partials = kept.length ? kept : [p.osc.partials.reduce((a, b) => (eff(b) > eff(a) ? b : a))];
  return all.filter((q) => eff(q) >= floor).length;
}

/**
 * light と lightBase は 2 つで 1 つの決まり方をする(1 で残す本数が lightBase)。
 * つまみは 1 つずつ呼ばれるので、両方の値がそろったところで 1 度だけ外す。
 * 値はパッチの上に一時的に置き、外したら消す
 */
function lightBoth(p, key, v, prune) {
  p.__light = { ...(p.__light || {}), [key]: v };
  if (p.__light.light === undefined || p.__light.base === undefined) return p;
  const { light, base } = p.__light;
  delete p.__light;
  prune(p, light, base);
  return p;
}

/**
 * リードのつまみ。既定が leadBright。兄弟はこの既定を変えたもの(registerAnalogPreset)。
 * 呼ぶときに渡しても効く
 */
/** リードの light。基準の高さは C5 */
function leadPrune(p, light, base) {
  lightKeep(p, LEAD_PARTS.map(([h, off, lv]) => ({ ratio: h + off / LEAD_REF_HZ, level: lv })), 523.25, 8, base, light);
}

const LEAD_KNOBS = {
  attack: { min: 0.001, max: 0.5, default: LEAD_AMP.attack, unit: 's',
    desc: 'Seconds to full volume.',
    apply: (p, v) => { p.amp.attack = v; return p; } },
  fall: { min: 0, max: 12, default: -20 * Math.log10(LEAD_AMP.sustain), unit: 'dB',
    desc: 'How far the volume falls about 0.12 s after the attack, in dB; it then holds there. 0 holds the attack level.',
    apply: (p, v) => { p.amp.sustain = fromDb(-v); if (v <= 0) p.amp.hold = 0; return p; } },
  keyScale: { min: 0, max: 8, default: LEAD_AMP.keyScale,
    desc: 'How much higher notes shorten the attack, decay and release, as key scaling does on the FM chip. The times are for A4; each octave up divides them by 2 to this power. 1 is about KS 3 of the original, 0.5 KS 2, 0.125 KS 0.',
    apply: (p, v) => { p.amp.keyScale = v; return p; } },
  release: { min: 0.001, max: 8, default: LEAD_AMP.release, unit: 's',
    desc: 'Seconds to fade after the note ends at A4, roughly. keyScale shortens it on higher notes.',
    apply: (p, v) => { p.amp.release = v; return p; } },
  // 元の FM は 1 チャンネルに 1 音なので、次の音が前の音の余韻を切る。leadBright は余韻がすぐ消えるので気にならないが、
  // 余韻の長い leadSwell と leadSoft では、前の音が次の音の下に残って和音のように濁っていた(2026-12-03、聞いて「ちがうかんじ」と言われた)
  mono: { min: 0, max: 1, default: 0,
    desc: 'Set to 1 to play one note at a time, as the FM channel does: a new note on the same channel cuts the fading tail of the one before within 10 ms. 0 lets the tails overlap.',
    // チョークで切る(同じチャンネルの、同じ組の鳴っている音を 10ms で落とす)。afterFilter にすると 1 つの音量で切れるが、
    // そちらは amp.holdDecay が効かず、頭の 0.12 秒の下がり方が変わって 1.2dB ほど大きくなった
    apply: (p, v) => { if (v >= 0.5) { p.choke = 'gamenotes::harrier::lead'; p.chokes = 'gamenotes::harrier::lead'; } return p; } },
  gain: { min: -12, max: 12, default: 0, unit: 'dB',
    desc: 'Loudness, in dB from leadBright.',
    apply: (p, v) => { p.level *= fromDb(v); return p; } },
  // 軽くする値(docs/TODO.md の 43 番)。backing の light と同じ作りで、耳への効きの小さいサイン波から外す(lightKeep)。
  // 1 が既定の音(42 本)で、2 が測って作った元の音(81 本)。1 より上は推奨範囲の外(元へ寄せたいときだけ)。
  // 前は元の音を 1 にして、既定を 0.3 にしていた。聞いて 0.3 でも許せると言われ、そこを 1 にした(2026-12-05)。
  // leadSoft と leadSwell は、元の音だと tomitaBell の 1.9 倍あり、重いの線(1.5 倍)を越えていた。
  // 測った値(leadBright、o5 c〜o6 e の単音 4 つ。1/3 オクターブの帯ごとの差に A 特性を掛けて重み付け):
  // 1 は差 0.07dB、0.6 は 0.3dB、0.2 は 1.3dB、0 は 7.9dB。重さは leadSoft で、1 のとき元の音の 0.63 倍。
  // 大きさは 0.4 まで 0.3dB も動かないので、backing のような打ち消しはしない
  light: { min: 0, max: 2, default: 1,
    desc: 'How heavy the voice is to compute. 1, the default, keeps lightBase of the 81 sines measured from the original, set for each voice so that it sits just under the engine\'s heavy line (1.5 times analog::tomitaBell): all 81 for leadBright, 42 for leadSoft and leadSwell. 2 is the full sound, outside the recommended range. 0 keeps 8. Lower values drop first the sines the ear notices least (quiet ones, and ones far from 2 to 5 kHz); with 42 sines it differs from the full sound by under 0.1 dB, weighted as the ear hears, and with 8 by about 8 dB.',
    // 基準の高さは C5(リードは書いた高さで鳴る。曲では o5〜o6)。残す本数は 0 で 8、1 で lightBase、2 で 81
    apply: (p, v) => lightBoth(p, 'light', v, leadPrune) },
  // 1 で残す本数。音色ごとに、重いの線(tomitaBell の 1.5 倍)にぎりぎり収まる本数にした(2026-12-05。
  // tomitaBell が 267ms の回で、leadBright は 81 本でも 281ms で線の下、leadSoft は 52 本、leadSwell は 54 本で 400ms)。
  // 全部の音色を 1 巡ずつ 9 巡回す測り方(notes/measure-siblings.mjs)で測り直すと、leadSoft の 52 本は 1.60 倍、leadSwell の 54 本は 1.70 倍で
  // 線を越えていた。46 本は 1.44〜1.52 倍で、回によって線を越えたので、42 本にした(40 本で 1.32〜1.34 倍)。
  // 81 本との差は、46 本で diff-voice --score 0.16〜0.23、大きさは 0.01dB。leadBright の 81 本は 1.38〜1.45 倍で線の下(2026-12-06)
  lightBase: { min: 8, max: 81, default: 81,
    desc: 'How many of the 81 sines light 1 keeps. Each voice sets it so that light 1 sits just under the engine\'s heavy line (1.5 times analog::tomitaBell); leave it as it is unless you want light 1 itself to be lighter or heavier.',
    apply: (p, v) => lightBoth(p, 'base', Math.round(v), leadPrune) },
};

// 伴奏(backing)。
// 元は 4 本が 1 列に並ぶ FM で、どれも半分の速さなので、書いた音の 1 オクターブ下で鳴る。ここも octave -1 で同じにした。
// 頭の 1 本が数秒かけて消えていくので、倍音の並びが 4 秒ほどかけて大きく動く(0.3 秒で明るい山が引き、1〜2 秒で
// 10〜20 倍音が戻り、2 秒ほどで全体が 5dB ほど沈んでまた戻る)。4.5 秒より先は動かない。
// これを、倍音ごとに立ち上がりと減り方の違うサイン波を何本か重ねて写した(backing-fits.mjs。作り方は notes/refit-backing.mjs)。
// もとにしたのは、元を測ってサイン波 177 本に当てた表(notes/backing-parts.mjs)。177 本は tomitaBell の 3.5 倍ほど重く、
// 曲では使わないので、ここには置かず、当て直したものだけを鳴らす(2026-12-06)。
//
// 前は、エンベロープの違う 8 枚の層(パッチ)を重ねていた(2026-12-03 の 1 回目)。単音では合っていたが、
// アナログ音源は 1 チャンネルに声が 16 しかないので、3 音の和音で 24 声になり、層が取り上げられて消えていた。
// 打ち消し合うはずの層が欠けて、特定の倍音(Cm の和音で C4 の 7・8 倍音、1831Hz と 2093Hz)が元より 20dB 強く出ていた
// (聞いてもらって「特定の音が目立ってる」と言われた)。いまは 2 枚(1 音 2 声)なので、3 音の和音でも 6 声で収まる。
// 音量はサブチャンネルに 1 つ(amp.position afterFilter)にした。同じサブチャンネルに次の音が来ると、前の音の余韻をそこで切る。
// 元の FM も、次の音が同じチャンネルの音を切る。切らないと、前の和音の余韻(-29dB ほど)が次の和音に 1 秒ほど重なっていた。
// 2 枚に分けたのは、partials が 1 枚に 96 本までのため。低い倍音のほうと高い倍音のほうで分けた。
//
// 元の兄弟(punch・punchShort・punchTight・hit・hitShort)は、最後の 1 本(出口)の大きさとエンベロープだけが違う。
// 出口は音全体に掛かるだけなので、倍音の並びの動きは同じ。だから兄弟は、つまみ(BACKING_KNOBS)の既定を変えて作った(FM_VARIANTS)。
//
/** 元の表(notes/backing-parts.mjs)の大きさの掛け目。当て直した大きさは、この表の大きさで書いてある */
const BACKING_LEVEL_TOP = 1.033;

/**
 * 伴奏の大きさの掛け目。当てた値のままだと、4 つの高さの平均で元より 0.3dB 小さかった(C3 で 0.7dB)。
 * 倍音どうしの釣り合いは変えずに、全部へ同じだけ掛ける
 */
const BACKING_LEVEL = 1.025;
/** 伴奏の音量の形。backing のもの。兄弟はつまみで変える */
const BACKING_AMP = { attack: 0.001, decay: 0.01, sustain: 1, release: 0.415, keyScale: 1, position: 'afterFilter' };

/**
 * 伴奏を n 本で当て直した並び。[何倍音, 大きさ, 立ち上がり, 60dB 減る秒, 位相] を、倍音の低い順に。
 * 大きさは、当て直した全部でいちばん大きいものを 1 にしたもの。元の表の大きさへ戻す掛け目(BACKING_FIT_SCALE、1.3)は、
 * 層の大きさ(level)のほうへ掛ける。サイン波 1 本の大きさは 1 までで切られるので、そちらへ掛けると大きいものが削れる
 * (掛けていて、v15 で元より 5.5dB 小さかった。2026-12-06)。層の大きさも 4 までで切られるので、当てるときに係数の大きさを
 * 元の表の 1.5 倍までにしている(上限なしでは掛け目が 2 になり、punch で 4 を超えて 1.5dB 小さかった)
 *
 * もとにした表(notes/backing-parts.mjs、177 本)は、同じ倍音に立ち上がりと減り方の違うサイン波を何本も重ね、足し合わせで倍音ごとの動きを作っている。
 * 打ち消し合う組(位相が 0 と 0.5)があるので、小さいものから外すと、相手を失ってその倍音の動きが崩れる。
 * 前は外していて、68 本で 1〜2kHz が 6dB 強く、4kHz より上が 5dB 弱かった(聞いて「詰まって低く聞こえる」と言われた。2026-12-05)。
 * いまは外さずに当て直す。元の FM はずれ(デチューン)を持たないので、同じ倍音のサイン波は 1 本の複素数の振幅にまとまる。
 * その動きを、倍音ごとに 1〜8 本で当て直したもの(backing-fits.mjs。作り方は notes/refit-backing.mjs)を持っておき、
 * 本数が決まったら、耳の重みを掛けた差が小さくなるように倍音へ本数を配る(動的計画)。
 * 合計の動きを当てているので、本数を変えても大きさはほぼ変わらない(足りないぶんは 0.7dB まで。BACKING_FIT_GAIN で足す)
 */
/**
 * 当て直した音が、もとにした表(177 本)の音より小さいぶん(dB)を、本数ごとに。あいだは直線でつなぐ。
 * 書いた o3 g・o5 c・o6 c の全音符を v15 で鳴らし、0〜1.7 秒の実効値で比べた(高さでは 0.02dB しか変わらない。2026-12-06)。
 * 頭に重みを寄せて当てたぶん、胴がわずかに小さく当たっている。前の外し方の LIGHT_GAIN(7dB まで)よりずっと小さい
 */
const BACKING_FIT_GAIN = [[12, 0.68], [18, 0.45], [24, 0.43], [30, 0.42], [38, 0.51], [44, 0.13], [52, 0.1], [60, 0.08], [68, 0.06], [80, 0], [149, 0]];
function backingFitGain(n) {
  for (let i = 1; i < BACKING_FIT_GAIN.length; i++) {
    const [x0, g0] = BACKING_FIT_GAIN[i - 1], [x1, g1] = BACKING_FIT_GAIN[i];
    if (n <= x1) return g0 + (g1 - g0) * (Math.max(n, x0) - x0) / (x1 - x0);
  }
  return 0;
}
const backingFitMemo = new Map();
function backingFit(n) {
  if (backingFitMemo.has(n)) return backingFitMemo.get(n);
  const K = BACKING_FITS.length;
  const max = BACKING_FITS.reduce((s, [, costs]) => s + costs.length - 1, 0);
  const B = Math.min(n, max);
  // best[k][b]: 倍音 0..k-1 に b 本使ったときの差の和
  const best = Array.from({ length: K + 1 }, () => new Float64Array(B + 1).fill(Infinity));
  const pick = Array.from({ length: K + 1 }, () => new Uint8Array(B + 1));
  best[0][0] = 0;
  for (let k = 0; k < K; k++) {
    const costs = BACKING_FITS[k][1];
    for (let b = 0; b <= B; b++) {
      if (best[k][b] === Infinity) continue;
      for (let m = 0; m < costs.length && b + m <= B; m++) {
        const v = best[k][b] + costs[m];
        if (v < best[k + 1][b + m]) { best[k + 1][b + m] = v; pick[k + 1][b + m] = m; }
      }
    }
  }
  let b = 0;
  for (let i = 0; i <= B; i++) if (best[K][i] < best[K][b]) b = i;
  const rows = [];
  for (let k = K; k > 0; k--) {
    const m = pick[k][b];
    b -= m;
    const [h, , sets] = BACKING_FITS[k - 1];
    if (m) for (const [lv, attack, t60, phase] of sets[m - 1]) rows.unshift([h, lv, attack, t60, phase]);
  }
  backingFitMemo.set(n, rows);
  return rows;
}

/**
 * 伴奏の light。使う本数を決め、その本数で当て直した並びに替える。
 * 2 枚(backingLow・backingHigh)は同じ並びを前と後ろで分け合う。どちらの枚かは、1 倍音を持っているかで見分ける
 * (元の表は倍音の低い順で、1 倍音は前の枚にしかない)
 */
function backingPrune(p, light, base) {
  const x = Math.max(0, Math.min(2, light));
  const n = Math.round(x <= 1 ? 12 + (base - 12) * x : base + (BACKING_FIT_MAX - base) * (x - 1));
  const low = p.osc.partials.some((q) => q.ratio === 1);
  p.osc.partials = backingSheet(n, low);
  p.level *= fromDb(backingFitGain(n));
}
/** 当て直しの材料が持てるいちばん多い本数。light 2 の本数 */
const BACKING_FIT_MAX = BACKING_FITS.reduce((s, [, costs]) => s + costs.length - 1, 0);
/** n 本で当て直した並びのうち、前の枚(low)か後ろの枚のぶん。partials は 1 枚に 96 本までなので、2 枚に分ける */
function backingSheet(n, low) {
  const rows = backingFit(n);
  const cut = Math.ceil(rows.length / 2);
  return (low ? rows.slice(0, cut) : rows.slice(cut))
    .map(([ratio, level, attack, t60, phase]) => ({ ratio, level, attack, t60, phase }));
}

/**
 * 伴奏のつまみ。既定が backing。部品(backingLow・backingHigh)が持ち、重ねた backing が両方へ渡す。
 * 兄弟はこの既定を変えたもの(registerAnalogPreset)。呼ぶときに渡しても効く
 */
const BACKING_KNOBS = {
  // 音量はサブチャンネルに 1 つ(afterFilter)なので、保つあいだの減りは decay を sustain 0 へ向けて書く。
  // decay は 60dB 減るまでの秒の 3/6.91。decay の上限 8 秒が 18.4 秒にあたる
  fade: { min: 0, max: 18, default: 0, unit: 's',
    desc: 'Seconds for a held note to fall by 60 dB, for a note sounding at A4 (written o5 a). keyScale shortens it on higher notes. 0 holds it at full volume.',
    apply: (p, v) => { if (v > 0) { p.amp.decay = v * 3 / 6.91; p.amp.sustain = 0; } return p; } },
  keyScale: { min: 0, max: 8, default: BACKING_AMP.keyScale,
    desc: 'How much higher notes shorten the attack, decay and release, as key scaling does on the FM chip. The times are for A4; each octave up divides them by 2 to this power. 1 is about KS 3 of the original, 0.5 KS 2, 0.125 KS 0.',
    apply: (p, v) => { p.amp.keyScale = v; return p; } },
  release: { min: 0.001, max: 20, default: BACKING_AMP.release, unit: 's',
    desc: 'Seconds to fade after the note ends, roughly, for a note sounding at A4 (written o5 a). keyScale shortens it on higher notes. The next note on the same voice cuts the fade.',
    apply: (p, v) => { p.amp.release = v; return p; } },
  gain: { min: -12, max: 12, default: 0, unit: 'dB',
    desc: 'Loudness, in dB from backing.',
    apply: (p, v) => { p.level *= fromDb(v); return p; } },
  // 軽くする値(docs/TODO.md の 43 番)。下げると、少ない本数で当て直した並びに替える(backingPrune)。
  // 1 が既定の音(lightBase 本)で、2 が当て直しの全部(149 本)。1 より上は推奨範囲の外(元へ寄せたいときだけ)。
  // 前は 2 が、もとにした表の 177 本だった。重く、149 本との差も測れないほど小さい(下)ので、外した(2026-12-06)。
  // 前は元の音を 1 にして、既定を 0.5 にしていた。6 つの音色をどれも 0.5 で聞いて許せると言われ、そこを 1 にした(2026-12-05)。
  // 149 本は tomitaBell の 3.3 倍(177 本は 3.5 倍)で、重いの線(1.5 倍)を越えている。
  // 測った値(backing、書いた o5 c〜o6 e の単音 10 と 3 音の和音 4 つを、元の音と diff-voice --score で比べた。重さは tomitaBell との比。2026-12-06):
  // 24 本で差 4.7(単音)・3.4(和音)・1.15 倍、38 本で 2.2・2.3・1.48 倍、52 本で 0.8・1.0・1.73 倍、
  // 100 本で 0.14・0.13・2.6 倍、149 本で 0.01・0.04・3.3 倍。
  // 前の外し方の 68 本は 8.7・7.6・1.85 倍だった
  light: { min: 0, max: 2, default: 1,
    desc: 'How heavy the voice is to compute. 1, the default, uses lightBase sines, set for each voice so that it sits just under the engine\'s heavy line (1.5 times analog::tomitaBell). 2 uses all 149 sines, the closest to the original FM voice and about 3.3 times the cost of analog::tomitaBell, outside the recommended range. 0 uses 12. Below 2 each harmonic is refitted with fewer sines, so that its rise and fall over the first seconds stays close to the original, and the sines go to the harmonics the ear notices most. Fewer sines smooth the movement of the tone and dull the top; loudness stays the same at every value.',
    // 本数は 0 で 12、1 で lightBase、2 で 149。あいだは直線
    apply: (p, v) => lightBoth(p, 'light', v, backingPrune) },
  // 1 で使う本数。音色ごとに、重いの線(tomitaBell の 1.5 倍)にぎりぎり収まる本数にした。
  // 全部の音色を 1 巡ずつ 9 巡回し、音色ごとにいちばん短い時間を取って比べた(notes/measure-refit.mjs --cost-only。2026-12-06)。
  // 同じ音色を 3 回続けて測ると、マシンが混んだ時間に当たった音色だけが重く出た。
  // 兄弟は離したあとの長さで重さが違う(notes/measure-siblings.mjs)。1.5 倍の下に収まる本数と、そのときの比:
  // backing 38(1.46)、punch 60(1.47)、punchShort 54(56 で 1.50)、punchTight 38(1.51)、hit 38(1.49)、hitShort 76(1.49)。
  // 2 回測って、同じ本数で 0.05 倍ほど揺れた。線の上に出た回があったものは、本数を 2 本減らした
  lightBase: { min: 12, max: 149, default: 38,
    desc: 'How many sines light 1 uses, out of the 149 of light 2. Each voice sets it so that light 1 sits just under the engine\'s heavy line (1.5 times analog::tomitaBell); leave it as it is unless you want light 1 itself to be lighter or heavier.',
    apply: (p, v) => lightBoth(p, 'base', Math.round(v), backingPrune) },
};

/**
 * 兄弟。元の兄弟と同じ名前で、leadBright か backing のつまみの既定だけを変えたもの。
 * 倍音の並びは持たない。元の兄弟の違いが、搬送(出口)の大きさとエンベロープだけだから。
 * 値は、元を v15 で鳴らして包絡を測り、合わせたもの(notes/fm.md)。
 *
 * 作り分けた音色にせず、registerAnalogPreset(元の音色のつまみの既定だけを変えて名前を付ける口)で足した。
 * 倍音の表は leadBright と backing の 1 つずつで、兄弟は値の小さな組だけを持つ。
 * 元は高い音ほど早く消える(キースケーリング)。出口のオペレーターの KS に合わせて amp.keyScale を置いた
 * (リードと backing は KS 3 なので 1、hitShort は KS 2 なので 0.5、punch の 3 つと hit は KS 0 なので 0.125)。
 * keyScale を置くと、release などの秒は A4 で鳴る音のものになる(伴奏は書いた o5 a)。
 * release は、元を o3 g〜o6 c(リードは o4 g〜o6 g)で鳴らし、離したあと 30dB 下がるまでの減り方に合わせた(2026-12-03)。
 * 伴奏の系統は 2026-12-06 に合わせ直した。エンジンに、離したら倍音ごとの減り方を止める切り替え(osc.partialsRelease freeze)と、
 * 20 秒までの release が入ったため。前は、離したあとも倍音ごとの減りが続いて、離した直後だけ速く落ち、そのあと遅くなっていた
 * (hit は 10dB 下がるのに元の 4 分の 1 の時間、punchTight は 30dB までが元の 1.7 倍)。hit は release の上限 8 で、60dB まで 21 秒だった。
 * 合わせ方: 書いた o4 g・o5 c・o6 c・o7 c を 1 秒押さえて離し、10・20・30dB 下がるまでの秒を元の FM(emunotes)と比べて、
 * 比の幾何平均を release に掛けた。合わせたあとは、どの音色も 30dB までが元と数 % 以内。hit は 60dB まで 23〜28 秒(元は 23〜29 秒)。
 * 30dB より下は、元より少しゆっくり消える(backing の o4 g で、60dB まで 2.1 秒。元は 1.6 秒)
 * 元の名前(punchShort・punchTight)とは逆に、離したあとは punch より長く伸びる。元の値(RR)がそうなっているので、そのとおりにした
 * [名前, 元にする音色, つまみの既定, 説明]
 */
const FM_VARIANTS = [
  ['leadSoft', 'leadBright', { attack: 0.003, fall: 0, release: 1.59, gain: -3.2, mono: 1, lightBase: 42 },
    'leadBright that holds its level after the attack instead of falling, about 3 dB quieter at the attack,'
    + ' and fades out after the note ends instead of stopping at once: over about 4 seconds at o4 g and 1 second at o6 g, sooner on higher notes as in the original.'
    + ' One note at a time, as on the FM channel: the next note cuts that fade.'],
  ['leadSwell', 'leadBright', { release: 1.58, gain: 0.3, mono: 1, lightBase: 42 },
    'leadBright, a little louder, that fades out after the note ends instead of stopping at once: over about 4 seconds at o4 g and 1 second at o6 g.'
    + ' One note at a time, as on the FM channel: the next note cuts that fade.'],
  ['punch', 'backing', { fade: 17, release: 0.217, gain: 6.7, keyScale: 0.125, lightBase: 60 },
    'backing about 7 dB louder, fading slowly while held (60 dB in about 17 s), and gone about 0.5 s after the note ends.'],
  ['punchShort', 'backing', { fade: 17, release: 0.43, gain: 6.7, keyScale: 0.125, lightBase: 54 },
    'punch with a longer release: gone about 1 s after the note ends.'],
  ['punchTight', 'backing', { fade: 17, release: 1.56, gain: 6, keyScale: 0.125, lightBase: 38 },
    'punch, a little quieter, with a long release: it fades over about 4 s after the note ends.'],
  // 前は小さいサイン波から外していて、hit は長く残るサイン波が外れて余韻が半分になったので、本数を足していた。
  // 当て直してからは、38 本でも余韻は元の音の 9 割ほど残る(書いた o5 c を 2 秒鳴らして離し、20dB 下がるまで 7.7 秒。元の音は 8.5 秒。2026-12-06)
  ['hit', 'backing', { release: 11.1, gain: 2.3, keyScale: 0.125, lightBase: 38 },
    'backing about 2 dB louder, with a very long release: it falls by 60 dB in about 25 to 28 s after the note ends, as the original does.'],
  ['hitShort', 'backing', { release: 0.025, gain: 2, keyScale: 0.5, lightBase: 76 },
    'hit with a short release: gone within 0.1 s of the note ending, a little sooner on higher notes.'],
];

/** リードと伴奏と、その兄弟を登録する。アドオンの中で呼ぶ */
function registerHarrierFM() {
  registerAnalogPatch('gamenotes::harrier::leadBright', leadPatch(), {
    ...FM_META, role: 'lead',
    desc: 'Lead, rebuilt from the FM lead of the Theme (emunotes::harrier::leadBright) on the subtractive synth.'
      + ' Sines at the harmonics of the note, each made of two to four slightly detuned sines measured from the original, so it beats and shimmers'
      + ' as the FM voice does. It drops by about 6 dB over the first 0.12 s and then holds; it stops at once when the note ends.'
      + ' Written and sounding at the same pitch as the original. Matched from o5 c to o6 c; at o6 g it is darker than the original.'
      + ' leadSoft and leadSwell are this voice with other knob settings.',
    knobs: LEAD_KNOBS,
  });
  // 登録するのは light 2 の並び(当て直しの全部)。light のつまみが、鳴らすときに本数ぶんの並びへ替える
  const layers = ['Low', 'High'].map((part) => {
    const name = `gamenotes::harrier::backing${part}`;
    registerAnalogPatch(name, {
      wave: 'partials', octave: -1,
      // 離したら、倍音ごとの減り方を止めて release だけで消す。元の FM は、離した瞬間にどのオペレータも
      // 同じ減り方(RR)へ切り替わる。止めないと、離した直後だけ速く落ち、そのあと遅くなっていた(2026-12-06)
      osc: { partials: backingSheet(BACKING_FIT_MAX, part === 'Low'), partialsRelease: 'freeze' },
      amp: { ...BACKING_AMP },
      level: BACKING_LEVEL_TOP * BACKING_LEVEL * BACKING_FIT_SCALE,
    }, { ...FM_META, role: 'chord',
      desc: `The ${part === 'Low' ? 'lower' : 'upper'} harmonics of gamenotes::harrier::backing, each made of a few sines that rise and fade at their own pace. Sounds an octave below the note. Use backing instead.`,
      knobs: BACKING_KNOBS });
    return { wave: name, gain: 1 };
  });
  registerLayer('gamenotes::harrier::backing', {
    ...FM_META, role: 'chord',
    desc: 'Backing, rebuilt from the FM backing of the Theme (emunotes::harrier::backing) on the subtractive synth.'
      + ' It sounds an octave below the written note, as the original does, so a song can swap one for the other.'
      + ' Sines at the harmonics, a few to each harmonic, each rising and fading at its own pace, so the tone moves as the FM voice does over the first 4 seconds:'
      + ' bright at the attack, hollow after about 0.3 s, buzzing again from about 1 s, and settled from about 4.5 s.'
      + ' After the note ends it fades over about 4 seconds at o3 g and under 1 second at o6 c, sooner on higher notes as the original does.'
      + ' punch, punchShort, punchTight, hit and hitShort are this voice with other knob settings.',
    layers,
    knobs: BACKING_KNOBS,
  });
  for (const [name, base, values, desc] of FM_VARIANTS) {
    registerAnalogPreset(`gamenotes::harrier::${name}`, `gamenotes::harrier::${base}`, values, {
      desc: `${name}, rebuilt from emunotes::harrier::${name}: gamenotes::harrier::${desc}`
        + ` Only the knobs of gamenotes::harrier::${base} differ (${Object.entries(values).map(([k, v]) => `${k} ${v}`).join(', ')}).`,
    });
  }
}

/** 名乗る音色。部品(kickBody・backingLow など)は名乗らない */
const VOICES = ['gamenotes::harrier::kick', 'gamenotes::harrier::snare', 'gamenotes::harrier::closedHihat', 'gamenotes::harrier::hiTom', 'gamenotes::harrier::midTom', 'gamenotes::harrier::lowTom',
  'gamenotes::harrier::bassLow', 'gamenotes::harrier::bassMid', 'gamenotes::harrier::bassHigh',
  'gamenotes::harrier::leadBright', 'gamenotes::harrier::backing',
  ...FM_VARIANTS.map(([name]) => `gamenotes::harrier::${name}`)];

/**
 * 焼くときのお勧めの高さ(bakedOf。docs/TODO.md の 60 番)。ドラムとタムは表の高さ 1 つ、
 * ベースはそのサンプルを使う高さ全部(ゲームが読む速さで高さを作る範囲)。
 * FM から組み直した 9 音色は、曲で使う高さが決まらないので、お勧めを持たない(書かなければ o4 c)
 */
const BAKE_NOTES = {
  ...Object.fromEntries(Object.entries(KIT).map(([k, v]) => [k, v.note])),
  bassLow: 'o1 c c+ d d+ e f f+ g g+ a a+ b o2 c c+',
  bassMid: 'o2 d d+ e f f+ g g+ a',
  bassHigh: 'o2 a+',
};

registerAddon({
  id: 'gamenotes::harrier',
  version: '1.0.0',
  desc: 'Drum and bass voices in the manner of the arcade game Space Harrier: the kick, the snare, the closed hi-hat, three toms and three basses.'
    + ' The original plays short 8-bit recordings; these rebuild them on the subtractive synth from tones and noise,'
    + ' matched to the recordings, and stop where the recordings stop.'
    + ' A faint hiss above 8 kHz stands in for the grit of the low rate and the 8 bits.'
    + ' Each bass is sines at the measured harmonics and starting phases, softly clipped, with the images of those harmonics around the read rate of the chip and a thin layer of high-passed noise for the grit.'
    + ' Also the FM lead and backing of the Theme, rebuilt from sines measured on the FM voices and named as they are in emunotes::harrier,'
    + ' so a song can swap one set for the other, with their seven siblings (leadSoft, leadSwell, punch, punchShort, punchTight, hit, hitShort),'
    + ' which are the lead or the backing with other knob settings.'
    + ' It covers the main theme (Theme) only. The other songs of the game use voices that are not here.',
  needs: ['analog'],
  // ベースが partials の phase(0.74.0)を使う。リードが partials を 81 本並べる(96 本まで並べられるのは 0.84.0 から。
  // 前は 48 本で切られる)。FM から組み直したものが amp.keyScale(0.96.0)を使う。
  // 伴奏の系統が osc.partialsRelease freeze と、8 秒を超える amp.release(11.1 秒)を使う。どちらも 0.100.0 から。
  // それより古いエンジンでも読み込めてしまうと、freeze が黙って落ち、release が 8 で頭打ちになる。
  // 鳴ることは鳴るが、別の音になる(2026-12-06 に 0.96.0 から上げた)
  engine: '>=0.100.0',
  voices: VOICES,
  // 焼き方。高さを書かなければ、お勧めの高さ(BAKE_NOTES)で焼く。ほかは既定の焼き方のまま
  bake: (voice, opts, ctx) => {
    const key = voice.slice('gamenotes::harrier::'.length);
    return ctx.bake(opts.notes || !BAKE_NOTES[key] ? {} : { notes: BAKE_NOTES[key] });
  },
}, () => {
  for (const [key, v] of Object.entries(KIT)) {
    const id = `gamenotes::harrier::${key}`;
    const desc = v.desc || `${v.label}. A few sines at the ratios measured on the recording of the original, which ${v.tom} as they ring, softly squashed, with a short burst of noise${v.ping || ''} on the front and a faint hiss above 8 kHz for the grit of the original. It sounds the same every time, as the recording does. It stops after about 123 ms, where the recording ends while the drum is still ringing; a shorter note fades out soon after it ends. Write ${v.note}.`;
    // 部品どうしの釣り合いは、層の gain ではなくパッチの level に入れる。層の gain は 1 までで、
    // ハイハットの低い帯(2)とハイタムのノイズ(1.23)が 1 に切られていた
    const layers = v.parts.map(([part, gain, patch, partDesc]) => {
      registerAnalogPatch(`${id}${part}`, { ...patch, level: v.level * gain }, {
        ...META, desc: partDesc || TOM_PART[part](key),
      });
      return { wave: `${id}${part}`, gain: 1, semi: 0, cents: 0 };
    });
    registerLayer(id, { ...META, desc, layers });
  }
  registerHarrierBass();
  registerHarrierFM();
});
