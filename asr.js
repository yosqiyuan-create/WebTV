/* Web TV — 字幕のない局のための「音声の聞き取り」
   配信の音声データを受け取り、端末の中で音声認識（Whisper・無料・オープン）して文字にする。
   有料API・ポイント制は使わない。認識のデータ（約40MB）は初回だけ Hugging Face（無料）から取り、以後は端末に保存される。 */

let run = 0, pipe = null, pipeLoading = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function stop() { run++; }

class Fail extends Error {}
const CORS_MSG = '配信元がブラウザからの音声データの読み込みを許可していない（CORS制限）ため、音声を聞き取れません。';

async function get(url, type) {
  let r;
  try { r = await fetch(url, { cache: 'no-store' }); }
  catch { throw new Fail(CORS_MSG); }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { r, data: type === 'text' ? await r.text() : new Uint8Array(await r.arrayBuffer()) };
}

// 音声を取りやすい再生リストを選ぶ（音声が別になっていればそれ、無ければ一番軽い画質）
function pickAudio(txt, base) {
  const lines = txt.split(/\r?\n/);
  for (const l of lines) if (/^#EXT-X-MEDIA:/.test(l) && /TYPE=AUDIO/.test(l)) {
    const u = (l.match(/URI="([^"]+)"/) || [])[1];
    if (u && (/DEFAULT=YES/.test(l) || true)) return new URL(u, base).href;
  }
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
    const bw = +((lines[i].match(/[^-]BANDWIDTH=(\d+)/) || [])[1] || 0);
    for (let j = i + 1; j < lines.length; j++) {
      const u = lines[j].trim();
      if (u && !u.startsWith('#')) { if (!best || bw < best.bw) best = { bw, url: new URL(u, base).href }; break; }
    }
  }
  return best ? best.url : base;
}
function parseMedia(txt, base) {
  let seq = 0, key = null, map = null, end = false, dur = null;
  const segs = [];
  for (const raw of txt.split(/\r?\n/)) {
    const l = raw.trim(); if (!l) continue;
    if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = parseInt(l.split(':')[1], 10) || 0;
    else if (l.startsWith('#EXT-X-KEY:')) { const m = (l.match(/METHOD=([^,\s]+)/) || [])[1]; key = m && m !== 'NONE' ? m : null; }
    else if (l.startsWith('#EXT-X-MAP:')) { const u = (l.match(/URI="([^"]+)"/) || [])[1]; if (u) map = new URL(u, base).href; }
    else if (l.startsWith('#EXT-X-ENDLIST')) end = true;
    else if (l.startsWith('#EXTINF:')) dur = parseFloat(l.slice(8)) || 0;
    else if (!l.startsWith('#') && dur !== null) { segs.push({ sn: seq + segs.length, url: new URL(l, base).href, dur }); dur = null; }
  }
  return { segs, key, map, end };
}

// MPEG-TS から音声（AAC/MP3）だけを取り出す
function tsAudio(b) {
  let pmtPid = -1, aPid = -1;
  const parts = [];
  for (let i = 0; i + 188 <= b.length; i += 188) {
    if (b[i] !== 0x47) continue;
    const pusi = (b[i + 1] & 0x40) !== 0;
    const pid = ((b[i + 1] & 0x1f) << 8) | b[i + 2];
    const afc = (b[i + 3] >> 4) & 3;
    let p = i + 4;
    if (afc === 2 || afc === 0) continue;
    if (afc === 3) p += 1 + b[p];
    if (p >= i + 188) continue;
    if (pid === 0) {
      if (pusi) p += 1 + b[p];
      const secLen = ((b[p + 1] & 0x0f) << 8) | b[p + 2];
      for (let q = p + 8; q < p + 3 + secLen - 4; q += 4) {
        const prog = (b[q] << 8) | b[q + 1];
        if (prog !== 0) { pmtPid = ((b[q + 2] & 0x1f) << 8) | b[q + 3]; break; }
      }
    } else if (pid === pmtPid && aPid < 0) {
      if (pusi) p += 1 + b[p];
      const secLen = ((b[p + 1] & 0x0f) << 8) | b[p + 2];
      const piLen = ((b[p + 10] & 0x0f) << 8) | b[p + 11];
      let q = p + 12 + piLen;
      const end = p + 3 + secLen - 4;
      while (q < end) {
        const st = b[q], ep = ((b[q + 1] & 0x1f) << 8) | b[q + 2], esl = ((b[q + 3] & 0x0f) << 8) | b[q + 4];
        if (st === 0x0f || st === 0x03 || st === 0x04) { aPid = ep; break; }
        q += 5 + esl;
      }
    } else if (pid === aPid) {
      if (pusi) { const hl = b[p + 8]; p += 9 + hl; }
      if (p < i + 188) parts.push(b.subarray(p, i + 188));
    }
  }
  if (!parts.length) return null;
  const n = parts.reduce((a, x) => a + x.length, 0);
  const out = new Uint8Array(n); let o = 0;
  for (const x of parts) { out.set(x, o); o += x.length; }
  return out;
}

let decodeCtx = null;
async function toPcm16k(b, init) {
  let bytes;
  if (b[0] === 0x47) bytes = tsAudio(b);
  else if (init) { bytes = new Uint8Array(init.length + b.length); bytes.set(init, 0); bytes.set(b, init.length); }
  else bytes = b;
  if (!bytes || bytes.length < 1000) return null;
  // 本物の AudioContext を作るとiPhoneでは映像の音が止まることがあるので、音を出さない OfflineAudioContext で解読する
  if (!decodeCtx) { const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext; decodeCtx = new OC(1, 1, 44100); }
  const buf = await new Promise((res, rej) => {
    const p = decodeCtx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), res, rej);
    if (p && p.then) p.then(res, rej);
  });
  // 16kHz・1チャンネルにする
  const len = Math.ceil(buf.duration * 16000);
  try {
    const oc = new OfflineAudioContext(1, len, 16000);
    const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start();
    const r = await oc.startRendering();
    return r.getChannelData(0);
  } catch {
    const ch = buf.getChannelData(0), ratio = buf.sampleRate / 16000, out = new Float32Array(len);
    for (let i = 0; i < len; i++) out[i] = ch[Math.min(ch.length - 1, Math.floor(i * ratio))] || 0;
    return out;
  }
}

// 音声認識の部品（約27MB）はZIPの中に800KB以下で分けて入れてある。
// 順番通りに全部読み込んでつなぎ直し、iPhoneの中（Cache Storage）に残して次からはすぐ使う。
const ORT_DIR = 'vendor/ort/';
const ASR_CACHE = 'webtv-asr';
async function sha256hex(buf) {
  try { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch { return ''; }
}
async function loadWasm(onProg) {
  const r0 = await fetch(ORT_DIR + 'wasmparts.json', { cache: 'no-cache' });
  if (!r0.ok) throw new Error(`音声認識の部品の目次（${ORT_DIR}wasmparts.json）を読めませんでした（HTTP ${r0.status}）`);
  const info = await r0.json();
  const key = new URL(`./__webtv_ort_${info.sha256 || info.size}.wasm`, location.href).href;
  let cache = null;
  try { cache = await caches.open(ASR_CACHE); } catch {}
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) { const buf = await hit.arrayBuffer(); if (buf.byteLength === info.size) { onProg(info.parts, info.parts, true); return buf; } }
    } catch {}
  }
  const out = new Uint8Array(info.size);
  let pos = 0;
  for (let i = 1; i <= info.parts; i++) {
    let r, last;
    for (let k = 0; k < 3; k++) {   // 一時的な通信切れは3回まで試す
      try { r = await fetch(`${ORT_DIR}wasm${i}.bin`); if (r.ok) break; last = `HTTP ${r.status}`; }
      catch (e) { last = (e && e.message) || String(e); }
      r = null; await new Promise(res => setTimeout(res, 800));
    }
    if (!r) throw new Error(`音声認識の部品 ${i}/${info.parts}（${ORT_DIR}wasm${i}.bin）を読めませんでした（${last}）`);
    const part = new Uint8Array(await r.arrayBuffer());
    if (pos + part.length > info.size) throw new Error(`音声認識の部品 ${i}/${info.parts} の大きさが合いません（ファイルが壊れているか、別の版の部品が混ざっています）`);
    out.set(part, pos); pos += part.length;
    onProg(i, info.parts, false);
    await new Promise(res => setTimeout(res, 120));   // 少しずつ読み込み、映像の通信と画面を止めない
  }
  if (pos !== info.size) throw new Error(`音声認識の部品をつないだ大きさが合いません（${pos} / ${info.size} バイト）。部品が足りないか壊れています`);
  if (info.sha256) {
    const h = await sha256hex(out.buffer);
    if (h && h !== info.sha256) throw new Error('音声認識の部品をつないだ中身が元と一致しません（部品が壊れているか、別の版の部品が混ざっています）');
  }
  if (cache) {
    try {
      for (const k of await cache.keys()) if (k.url !== key) await cache.delete(k);
      await cache.put(key, new Response(out.buffer, { headers: { 'Content-Type': 'application/wasm' } }));
    } catch {}   // 保存できなくても今回は使える
  }
  return out.buffer;
}

async function loadPipe(onProg, onWasm) {
  if (pipe) return pipe;
  if (pipeLoading) return pipeLoading;
  pipeLoading = (async () => {
    const T = await import('./vendor/transformers.js');
    T.env.allowLocalModels = false;
    // 部品は1つの入れ物につなぐだけにして、コピーを作らない（iPhoneのメモリを節約）
    T.env.backends.onnx.wasm.wasmBinary = await loadWasm(onWasm);
    T.env.backends.onnx.wasm.wasmPaths = { mjs: new URL('vendor/ort/ortwasm.mjs', location.href).href };
    T.env.backends.onnx.wasm.numThreads = 1;   // iPhoneで落ちないよう1本だけで動かす
    T.env.backends.onnx.wasm.proxy = false;
    const files = {};
    const progress_callback = p => {
      if (p && p.status === 'progress' && p.file) {
        files[p.file] = [p.loaded || 0, p.total || 0];
        let l = 0, t = 0; for (const k in files) { l += files[k][0]; t += files[k][1]; }
        if (t) onProg(Math.min(99, Math.floor(l / t * 100)));
      }
    };
    // iPhoneで落ちないよう、一番軽い whisper-tiny（8ビット）だけを使う。GPU（WebGPU）は大きな領域を使うので使わない
    try { pipe = await T.pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny', { device: 'wasm', dtype: 'q8', progress_callback }); }
    catch (e) { throw new Error('音声認識の部品は読み込めましたが、無料の音声認識モデル（whisper-tiny、Hugging Face から初回だけ約40MB）を読み込めませんでした：' + ((e && e.message) || e)); }
    finally { T.env.backends.onnx.wasm.wasmBinary = undefined; }   // 準備が終わったら27MBの部品への参照を切ってメモリを空ける
    return pipe;
  })();
  try { return await pipeLoading; } catch (e) { pipeLoading = null; throw e; }
}

// 無音や音楽の時に出がちな決まり文句は捨てる
const JUNK = /^(thank you\.?|thanks for watching!?|you|bye\.?|\.+|music|ご視聴ありがとうございました。?|字幕.*|subtitles by.*|amara\.org.*)$/i;
function clean(t) {
  t = String(t || '').replace(/\[[^\]]*\]|\([^)]*\)|♪+|♫+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < 2 || JUNK.test(t)) return '';
  return t;
}

const WHISPER_LANG = { en: 'english', es: 'spanish', fr: 'french', de: 'german', it: 'italian', pt: 'portuguese', ko: 'korean', zh: 'chinese', ru: 'russian', ar: 'arabic' };

export async function start(url, cb) {
  const my = ++run;
  try {
    const { r, data: txt } = await get(url, 'text');
    let media = r.url || url;
    if (/#EXT-X-STREAM-INF/.test(txt)) media = pickAudio(txt, media);
    cb.onStatus('日本語訳の準備中：音声を聞き取る仕組みを読み込んでいます…');
    let model;
    try {
      model = await loadPipe(
        p => { if (my === run) cb.onStatus(`日本語訳の準備中：音声認識のデータを読み込み中 ${p}%（初回だけ）`); },
        (i, n, cached) => { if (my === run) cb.onStatus(cached ? '日本語訳の準備中：音声認識の部品はiPhoneに保存済みです' : `日本語訳の準備中：音声認識の部品を読み込み中 ${i}/${n}（${Math.floor(i / n * 100)}%・初回だけ）`); }
      );
    }
    catch (e) { throw new Fail('音声認識のデータを読み込めませんでした（' + ((e && e.message) || e) + '）。通信できる場所で、もう一度オンにしてください。'); }
    if (my !== run) return;
    if (cb.onReady) cb.onReady();
    cb.onStatus('音声を聞き取っています。話し声が入ると日本語で出ます（数秒遅れます）。');
    let last = -1, first = true, init = null, lastText = '';
    while (my === run) {
      const { r: pr, data: ptxt } = await get(media, 'text');
      const pl = parseMedia(ptxt, pr.url || media);
      if (pl.key) throw new Fail('配信が暗号化されているため、音声を聞き取れません。');
      if (pl.map && !init) init = (await get(pl.map)).data;
      if (first) { last = pl.segs.length ? pl.segs[pl.segs.length - 1].sn - 1 : -1; first = false; }
      const fresh = pl.segs.filter(s => s.sn > last);
      // 遅れないよう、新しい分の最後の2つだけ聞き取る
      for (const sg of fresh.slice(-2)) {
        if (my !== run) return;
        while (my === run && cb.busy && cb.busy()) await sleep(1000);   // 映像が止まっている・読み込み中の間は待つ
        if (my !== run) return;
        const { data } = await get(sg.url);
        last = sg.sn;
        let pcm = null;
        try { pcm = await toPcm16k(data, init); } catch {}
        if (!pcm || pcm.length < 8000) continue;
        if (pcm.length > 16000 * 12) pcm = pcm.subarray(pcm.length - 16000 * 12);   // 1回に聞き取るのは最大12秒
        const lc = cb.lang ? cb.lang() : '';
        const opt = { task: 'transcribe', chunk_length_s: 30, return_timestamps: false };
        if (WHISPER_LANG[lc]) opt.language = WHISPER_LANG[lc];   // 手で選んだ言語。自動の時は音声から判定
        const out = await model(pcm, opt);
        const text = clean(out && out.text);
        if (text && text !== lastText && my === run) { lastText = text; cb.onText(text); }
      }
      if (fresh.length) last = Math.max(last, fresh[fresh.length - 1].sn);
      if (pl.end) break;
      await sleep(1500);
    }
  } catch (e) {
    if (my !== run) return;
    cb.onFail(e instanceof Fail ? e.message : '音声を聞き取れませんでした：' + ((e && e.message) || e));
  }
}
