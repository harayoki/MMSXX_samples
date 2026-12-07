// アドオン(音色セットを外から足す)の口。
//
// 外で作った音色のまとまりを、1 ファイルで配れるようにする。読み込むと自分を
// 登録する(音源の pack と同じ作り)。
//
// ---- 名前空間がアドオンの名前 ----
//
// 音色の名前は `アドオンの名前::音色`。`id` がそのまま名前空間で、`::` を
// 含んでよい(`gamenotes::grdsSt1` の音色は `gamenotes::grdsSt1::lead`)。
//
// 頭 1 段だけを `id` にしない。同じ出し元がセットを増やしていくと、全部を
// 1 つのアドオンに入れることになり、版も依存もセットごとに持てない
// (2026-10-20 に決め直した)。
//
// 音源セットの名前空間(`analog::` `opll::`)とは別に立てる。1 つのアドオンが
// アナログと OPN の両方に頼ることがあるので、名前空間で音源を言えない。
// 何で鳴るのかは音色の `kind` に出る。曲を書く人には見えないが、書き出しと
// ドライバはそこを見る。
//
// ---- 依存を先に確かめる ----
//
// 要る音源が読み込まれていないまま音色を足すと、名前だけ並んで鳴らない。
// 読み込んだ時点で止めて、何が足りないかを言う。

import { findWave, WAVEFORMS, warn } from './mml.js';
import { registerDynPCM } from './dynpcm.js';
import { hasChipKind } from './audio.js';
import { SOUND_VERSION } from './version.js';

/**
 * 音源セットの名前 → 読み込まれているかを見る `kind`。
 *
 * `core` はいつも付いてくるぶん(ファミコン・MSX の PSG と SCC・PC エンジン)。
 * `opn` と `opm` は同じ処理器で鳴るので、どちらの名前でも同じところを見る
 */
const SOURCES = {
  analog: ['analog'],
  acoustic: ['modal', 'brass'],
  electric: ['modal', 'brass'],
  opll: ['opll'],
  opl: ['opl'],
  opm: ['opm'],
  opn: ['opm'],
  opna: ['opnaRhythm'],
  // いつも付いてくるぶん。書いてよいが、確かめるものが無い
  core: [],
  ay: [],
  nes: [],
  fds: [],
  scc: [],
  pce: [],
};

/** 入っているアドオン。名前 → 覚え書き。名前がそのまま名前空間になる */
const ADDONS = new Map();

/** `>=0.41.0` の形だけ読む。版の比べ方は 1 つに絞る */
function engineOK(want) {
  if (!want) return true;
  const m = /^>=\s*(\d+)\.(\d+)\.(\d+)$/.exec(String(want).trim());
  if (!m) throw new Error(`[ChpTnSnd] アドオンの engine "${want}" は ">=0.41.0" の形で書きます`);
  const need = m.slice(1, 4).map(Number);
  const have = String(SOUND_VERSION).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((have[i] || 0) !== need[i]) return (have[i] || 0) > need[i];
  }
  return true;
}

/**
 * アドオンを登録する。
 *
 * `install` の中で音色を足す(`registerAnalogPatch` `registerLayer` など)。
 * 足し終わったあとに、名乗った音色がそろっているかを突き合わせる。
 *
 * 音色の名前は `id::音色`。`id` で始まらないものを入れたら知らせる
 * (どのアドオンの音色なのかが名前から分からなくなるため)。
 *
 * ```js
 * registerAddon({
 *   id: 'gamenotes::grdsSt1',
 *   version: '1.0.0',
 *   desc: 'MGSDRV voices rebuilt on the subtractive synth.',
 *   needs: ['analog'],
 *   engine: '>=0.41.0',
 *   voices: ['gamenotes::grdsSt1::lead', 'gamenotes::grdsSt1::bass'],
 * }, () => {
 *   registerAnalogPatch('gamenotes::grdsSt1::lead', { … });
 *   registerAnalogPatch('gamenotes::grdsSt1::bass', { … });
 * });
 * ```
 *
 * `build: false` を書くと、リリースの zip(`pack:js`)に入れない。作業中のものを
 * 配らないため。読み込めばこれまでどおり登録されて鳴る(2026-10-31)。
 *
 * `bake` と `bakeParams` を書くと、そのアドオンの音色を焼くときの焼き方を持てる
 * (`bakedOf`。docs/TODO.md の 60 番)。`bake(voice, opts, ctx)` は焼いた音色の名前を返す。
 * 既定の焼き方は `ctx.bake(opts)` で呼べるので、お勧めの値を足してそこへ渡せばよい。
 * `bakeParams` は `opts.extra` に書ける値の名乗りで、形はエフェクトのパラメータと同じ
 * (`{ min, max, default, desc }`。desc は英語)。
 *
 * @param {{id:string, version:string, desc?:string, needs?:string[],
 *          engine?:string, voices?:string[], build?:boolean,
 *          bake?:(voice:string, opts:object, ctx:object) => string,
 *          bakeParams?:Object<string,{min?:number, max?:number, default?:number, desc:string}>}} spec アドオンの名乗り
 * @param {() => void} install 音色を足す関数
 * @returns {string[]} 入った音色の名前
 */
export function registerAddon(spec = {}, install) {
  // 名前がそのまま名前空間になるので、名前空間に書ける形に限る。
  // `::` を含んでよい(`gamenotes::grdsSt1`)
  const id = String(spec.id ?? '');
  if (!/^[a-z][A-Za-z0-9]*(?:::[a-z][A-Za-z0-9]*)*$/.test(id)) {
    throw new Error(`[ChpTnSnd] アドオンの id "${spec.id}" は小文字の英数字と`
      + ' `::` で書きます(音色の名前の頭になるので、`-` や `_` は使えません)。'
      + '各段は小文字で始めます(`gamenotes::grdsSt1`)');
  }
  if (ADDONS.has(id)) {
    throw new Error(`[ChpTnSnd] アドオン "${id}" はもう入っています`);
  }
  // 頭が音源セットと同じだと、名前と鳴り方が食い違う
  const head = id.split('::')[0];
  if (SOURCES[head]) {
    throw new Error(`[ChpTnSnd] "${head}" は音源セットの名前です。`
      + 'アドオンは別の名前を使ってください');
  }
  // 入れ子は許す(`gamenotes::grdsSt1` と `gamenotes::grdsSt1::extra` が
  // どちらもアドオン)。音色の出どころは登録のときに付けるタグで持っているので、
  // 名前の前方一致には頼っていない
  if (typeof install !== 'function') {
    throw new Error(`[ChpTnSnd] アドオン "${id}" に音色を足す関数がありません`);
  }
  // 要る音源。読み込まれていなければ、ここで止める
  const needs = (spec.needs || []).map(String);
  const missing = [];
  for (const n of needs) {
    const kinds = SOURCES[n];
    if (!kinds) {
      throw new Error(`[ChpTnSnd] アドオン "${id}" が要ると言う "${n}" は音源セットの名前ではありません`
        + `(あるのは ${Object.keys(SOURCES).join(' / ')})`);
    }
    if (kinds.length && !kinds.some((k) => hasChipKind(k))) missing.push(n);
  }
  if (missing.length) {
    throw new Error(`[ChpTnSnd] アドオン "${id}" は ${missing.join(' / ')} を要ります。`
      + 'その音源を読み込んでから、このアドオンを読み込んでください');
  }
  if (spec.bake !== undefined && typeof spec.bake !== 'function') {
    throw new Error(`[ChpTnSnd] アドオン "${id}" の bake は関数で書きます(焼いた音色の名前を返す)`);
  }
  const bakeParams = spec.bakeParams || {};
  for (const [k, d] of Object.entries(bakeParams)) {
    if (!d || typeof d.desc !== 'string') {
      throw new Error(`[ChpTnSnd] アドオン "${id}" の bakeParams.${k} に desc(英語の説明)がありません`);
    }
  }
  if (!engineOK(spec.engine)) {
    throw new Error(`[ChpTnSnd] アドオン "${id}" は engine ${spec.engine} を要ります`
      + `(いまは ${SOUND_VERSION})`);
  }

  const before = WAVEFORMS.length;
  install();
  // 足された音色に出どころを付ける。一覧から引けるようにするため
  const added = [];
  for (let i = before; i < WAVEFORMS.length; i++) {
    WAVEFORMS[i].addon = id;
    added.push(WAVEFORMS[i].name);
  }
  // 名乗った音色がそろっているか。書いてあるのに無ければ言う(黙って通すと、
  // 鳴らない名前が一覧に並ぶ)
  for (const n of spec.voices || []) {
    if (findWave(n) < 0) warn(`[ChpTnSnd] アドオン "${id}" は ${n} を名乗っていますが、登録されていません`);
  }
  // 名前空間の外へ出した音色は言う。どのアドオンのものかが名前から分からなくなる
  for (const n of added) {
    if (!n.startsWith(`${id}::`)) {
      warn(`[ChpTnSnd] アドオン "${id}" が ${n} を入れました`
        + `(音色の名前は "${id}::" で始めます)`);
    }
  }
  ADDONS.set(id, { id, version: String(spec.version ?? ''),
    desc: spec.desc ?? null, needs, engine: spec.engine ?? null, voices: added,
    // リリースの zip に入れるか。書かなければ入れる
    build: spec.build !== false,
    // 焼き方(bakedOf)。一覧(listAddons)には出さない
    bake: spec.bake || null, bakeParams });
  return added;
}

/**
 * 入っているアドオンの一覧。`id` がそのまま音色の名前空間。
 * `build` は、リリースの zip に入れるか(`build: false` と書いたものだけ false)。
 * @returns {{id:string, version:string, desc:string|null,
 *            needs:string[], engine:string|null, voices:string[], build:boolean}[]}
 */
export function listAddons() {
  return [...ADDONS.values()].map(({ bake, bakeParams, ...a }) => ({ ...a, voices: [...a.voices] }));
}

// ---- 焼き方(docs/TODO.md の 60 番) ----

/** 焼くときに、どの音色にも書ける値。アドオンのものは `extra` の中に分ける */
const BAKE_COMMON = {
  notes: { desc: 'Pitches to bake, written as MML note names (o2 c c+ d e o3 g). Each one is baked; other pitches play the nearest at another speed. Leave it out for the voice\'s own advice, or o4 c.' },
  hold: { unit: 's', min: 0, max: 4, desc: 'Seconds the note is held before it is released, so the release is baked in. Leave it out to bake a held note with no release.' },
  length: { unit: 's', min: 0.01, max: 8, desc: 'Seconds of sound to bake in all. Leave it out to bake until the sound has died away (with hold) or 1 second.' },
  rate: { unit: 'Hz', min: 3000, max: 48000, default: 44100, desc: 'Samples per second of the baked sound. Lower it when the voice has no high harmonics.' },
};

/** 焼いた音色。同じ音色を同じ値で焼けば、同じ名前を返す(焼き直さない) */
const BAKED = new Map();

/** 文字列を短い 16 進に(名前を決めるため。どの環境でも同じ値になる) */
function hash32(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** その音色を持っているアドオン(無ければ null) */
function addonOf(voice) {
  const at = findWave(voice);
  if (at < 0) throw new Error(`[ChpTnSnd] 焼く音色 "${voice}" がありません`);
  const id = WAVEFORMS[at].addon;
  return id ? ADDONS.get(id) || null : null;
}

/** 書いてきた値を確かめて、共通の値と extra に分けて揃える */
function bakeOpts(voice, addon, opts) {
  const known = [...Object.keys(BAKE_COMMON), 'extra'];
  for (const k of Object.keys(opts || {})) {
    if (!known.includes(k)) {
      throw new Error(`[ChpTnSnd] 焼くときに "${k}" は書けません(書けるのは ${known.join(' / ')})`);
    }
  }
  const params = addon ? addon.bakeParams : {};
  const extra = {};
  for (const [k, v] of Object.entries(opts.extra || {})) {
    const d = params[k];
    if (!d) {
      const names = Object.keys(params);
      throw new Error(`[ChpTnSnd] "${voice}" を焼くときの extra に "${k}" は書けません`
        + (names.length ? `(書けるのは ${names.join(' / ')})` : '(このアドオンは extra を受けません)'));
    }
    const n = Number(v);
    extra[k] = Math.max(d.min ?? -Infinity, Math.min(d.max ?? Infinity, n));
  }
  for (const [k, d] of Object.entries(params)) if (extra[k] === undefined && d.default !== undefined) extra[k] = d.default;
  const out = { extra };
  for (const k of Object.keys(BAKE_COMMON)) if (opts[k] !== undefined && opts[k] !== null) out[k] = opts[k];
  return out;
}

/** 既定の焼き方。`@dynpcm` と同じ焼き方で、高さ・離す時刻・長さ・細かさだけを書いたとおりにする */
function defaultBake(voice, o) {
  const key = JSON.stringify([voice, o.notes ?? null, o.hold ?? null, o.length ?? null, o.rate ?? null]);
  if (BAKED.has(key)) return BAKED.get(key);
  const name = `${voice}Baked${hash32(key)}`;
  if (findWave(name) < 0) {
    registerDynPCM(name, {
      from: voice,
      ...(o.notes ? { notes: o.notes } : {}),
      ...(o.hold > 0 ? { hold: Number(o.hold) } : {}),
      ...(o.length > 0 ? { length: Number(o.length) } : {}),
      ...(o.rate ? { rate: Number(o.rate) } : {}),
    });
    const src = WAVEFORMS[findWave(voice)];
    WAVEFORMS[findWave(name)].addon = src.addon;
  }
  BAKED.set(key, name);
  return name;
}

/**
 * 音色を焼いて、焼いた音色の名前を返す。曲では `@{名前}` と書く。JS だけの口(MML には出さない)。
 *
 * その音色のアドオンが焼き方(`bake`)を持っていれば、それに任せる。持っていなければ既定の焼き方。
 * 同じ音色を同じ値で焼けば、同じ名前を返す。名前は値から決まるので、別のところ
 * (曲を作る道具と、鳴らすページ)で同じ値を渡せば同じ名前になる。
 *
 * ```js
 * const kick = bakedOf('gamenotes::harrier::kick');
 * const bass = bakedOf('gamenotes::foo::bass', { notes: 'o2 c c+ d e o3 g', hold: 0.5 });
 * ```
 *
 * @param {string} voice 焼く音色の名前
 * @param {{notes?:string, hold?:number, length?:number, rate?:number, extra?:object}} [opts]
 * @returns {string} 焼いた音色の名前
 */
export function bakedOf(voice, opts = {}) {
  const addon = addonOf(voice);
  const o = bakeOpts(voice, addon, opts);
  if (!addon || !addon.bake) return defaultBake(voice, o);
  const name = addon.bake(voice, o, { bake: (x) => defaultBake(voice, { ...o, ...x }) });
  if (typeof name !== 'string' || findWave(name) < 0) {
    throw new Error(`[ChpTnSnd] アドオン "${addon.id}" の bake が、鳴らせる音色の名前を返しませんでした(${voice})`);
  }
  return name;
}

/**
 * その音色を焼くときに書ける値。共通の値(`common`)と、アドオンのもの(`extra`)。
 * @param {string} voice 音色の名前
 * @returns {{common:object, extra:object, advice:boolean}} advice は、アドオンが焼き方を持っているか
 */
export function bakeOptionsOf(voice) {
  const addon = addonOf(voice);
  return {
    common: JSON.parse(JSON.stringify(BAKE_COMMON)),
    extra: JSON.parse(JSON.stringify(addon ? addon.bakeParams : {})),
    advice: !!(addon && addon.bake),
  };
}

/**
 * その音源セットが読み込まれているか。アドオンが自分で確かめるために開けてある。
 * @param {string} name 音源セットの名前(`analog` `opll` `acoustic` など)
 */
export function hasSource(name) {
  const kinds = SOURCES[String(name)];
  if (!kinds) return false;
  return kinds.length === 0 || kinds.some((k) => hasChipKind(k));
}

/** 名前の分かる音源セットの一覧。アドオンの `needs` に書ける語 */
export function sourceNames() {
  return Object.keys(SOURCES);
}
