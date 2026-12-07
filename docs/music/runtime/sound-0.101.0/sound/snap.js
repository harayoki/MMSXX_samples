// 実機の 1 フレーム(1/60 秒)へ、音の切れ目を吸着させる(2026-11-17)。
//
// ---- なぜ要るか ----
//
// MML の長さは全音符の何分の 1 かで書くので、テンポによってはフレームで
// 割り切れない。t180 の 32 分は 2.5 フレーム、3 連の 24 分は 3.33 フレーム。
// 実機のドライバはフレームしか持たないので、どこかで整数へ寄せることになる。
//
// 寄せるのは書き出し(`scripts/song-json.mjs`)がやっていたが、ページは
// 正味の秒で鳴らしていた。だからエミュレータで聞いた音と実機で鳴る長さが違い、
// 作る側は実機に合わせるために長さを手で並べることになっていた
// (Killing Time (MSX) 1.0.7 の `40&80` は 3 フレーム、`40` は 2 フレーム)。
// テンポを変えると全部書き直しになる。
//
// ---- 長さではなく切れ目を寄せる ----
//
// 1 つずつの長さを丸めると、ずれが積もって小節の頭が合わなくなる。
// 切れ目(音の始まる時刻)を寄せて、長さはその差として出す。こうすると
// どのテンポでも区切りでちょうど合い、ずれは積もらない。
// 並びは周期がそろう — t180 の 32 分は 3 2 3 2、3 連の 24 分は 3 4 3 のくり返し。
//
// ---- 3 つの寄せ方 ----
//
// 寄せる向きだけが違う。どれも区切りで合い、ずれは積もらない。
//
//              正味      near      front     back
//   t180 32分   2.500     3 2 3 2   3 2 3 2   2 3 2 3
//   t180 3連    3.333     3 4 3     4 3 3     3 3 4
//   t168 16分   5.357     5 6 5 5   6 5 6 5   5 5 6 5
//
// ---- ちょうど半分のとき ----
//
// 2.5 フレームの累積は、浮動小数で 12.499999… になる。`Math.round` だけでは
// 並びが崩れて 3 2 3 2 2 3 2 3 になった。寄せる前に髪の毛ほど足して、
// 半分はいつも同じ側へ倒れるようにしてある。

import { TONE_FRAME } from './tones.js';

/** 浮動小数の屑を吸う幅。1 フレームの 10 億分の 1 なので、音には出ない */
const DUST = 1e-9;

/**
 * 寄せ方。`desc` は英語(道具と相棒が読む)。
 *
 * `at` は秒を受けてフレームの番号(整数)を返す
 */
export const SNAP_WAYS = {
  near: {
    desc: 'Rounds each note boundary to the nearest 1/60 s frame. The default, and what the exported JSON has always done.',
    at: (sec) => Math.round(sec / TONE_FRAME + DUST),
  },
  front: {
    desc: 'Pushes each boundary to the next frame, so the earlier note of an uneven pair gets the longer one (32nds at 180 BPM become 3 2 3 2).',
    at: (sec) => Math.ceil(sec / TONE_FRAME - DUST),
  },
  back: {
    desc: 'Pulls each boundary back to the previous frame, so the later note of an uneven pair gets the longer one (triplets at 180 BPM become 3 3 4).',
    at: (sec) => Math.floor(sec / TONE_FRAME + DUST),
  },
};

/** 書ける寄せ方の名前 */
export const SNAP_NAMES = Object.keys(SNAP_WAYS);

/**
 * 秒を、その寄せ方でのフレームの番号にする。
 * @param {number} sec 曲の頭からの秒
 * @param {string} way `SNAP_WAYS` の名前
 * @returns {number} フレームの番号(整数)
 */
export function snapFrame(sec, way) {
  const w = SNAP_WAYS[way];
  return w ? w.at(sec) : Math.round(sec / TONE_FRAME + DUST);
}

/**
 * 音 1 つの切れ目を寄せる。
 *
 * 長さではなく切れ目を寄せるので、`dur` と `gate` は寄せた差として出る。
 * `ev.t` は動かさず、動いたぶんを `shift` に足して返す — 呼ぶ側は
 * 揺らぎ(`#humanize`)と同じ形で `ev.t + shift` を使う。
 *
 * 揺らぎのあとに掛ける。ドライバはフレームしか持たないので、揺らぎもフレームへ乗る。
 * 書き出し(`scripts/song-json.mjs`)も同じ順で掛けるので、同じ数が出る。
 * @param {object} ev 音符(`t` `dur` `gate` を持つ)
 * @param {string} way 寄せ方。知らない名前と null はそのまま返す
 * @param {number} [shift] 揺らぎで動いたぶん(秒)
 * @returns {{ev:object, shift:number}}
 */
export function snapEvent(ev, way, shift = 0) {
  if (!way || !SNAP_WAYS[way]) return { ev, shift };
  const at = SNAP_WAYS[way].at;
  const t0 = at(ev.t + shift) * TONE_FRAME;
  const dur = at(ev.t + shift + ev.dur) * TONE_FRAME - t0;
  const gate = at(ev.t + shift + (ev.gate ?? ev.dur)) * TONE_FRAME - t0;
  return {
    // 切れ目が重なるほど短い音は、1 フレームだけ残す。0 にすると鳴らない音ができる
    ev: { ...ev, dur: Math.max(TONE_FRAME, dur), gate: Math.max(TONE_FRAME, gate) },
    shift: shift + (t0 - (ev.t + shift)),
  };
}
