/* Web TV — 音声認識の係（Web Worker）
   映像を出す処理とは別の場所で、音声認識の部品とモデルの読み込み・聞き取りを行う。映像の画面を止めないため。 */
let heavy = false;          // 映像が重い間は読み込みを止めて、映像を先にする
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function yieldToVideo() { await sleep(120); while (heavy) await sleep(500); }
const post = (m, tr) => self.postMessage(m, tr || []);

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
    await yieldToVideo();   // 少しずつ読み込み、映像が重い時は待つ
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

let pipe = null, pipeLoading = null;
async function loadPipe() {
  if (pipe) return pipe;
  if (pipeLoading) return pipeLoading;
  pipeLoading = (async () => {
    await yieldToVideo();
    const T = await import('./vendor/transformers.js');
    T.env.allowLocalModels = false;
    // 部品は1つの入れ物につなぐだけにして、コピーを作らない（iPhoneのメモリを節約）
    T.env.backends.onnx.wasm.wasmBinary = await loadWasm((i, n, cached) => post({ t: 'wasm', i, n, cached }));
    T.env.backends.onnx.wasm.wasmPaths = { mjs: new URL('vendor/ort/ortwasm.mjs', location.href).href };
    T.env.backends.onnx.wasm.numThreads = 1;   // iPhoneで落ちないよう1本だけで動かす
    T.env.backends.onnx.wasm.proxy = false;
    await yieldToVideo();
    const files = {};
    const progress_callback = p => {
      if (p && p.status === 'progress' && p.file) {
        files[p.file] = [p.loaded || 0, p.total || 0];
        let l = 0, t = 0; for (const k in files) { l += files[k][0]; t += files[k][1]; }
        if (t) post({ t: 'prog', p: Math.min(99, Math.floor(l / t * 100)) });
      }
    };
    // 一番軽い whisper-tiny（8ビット・wasm）だけを使う。GPU（WebGPU）や whisper-base は使わない
    try { pipe = await T.pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny', { device: 'wasm', dtype: 'q8', progress_callback }); }
    catch (e) { throw new Error('音声認識の部品は読み込めましたが、無料の音声認識モデル（whisper-tiny、Hugging Face から初回だけ約40MB）を読み込めませんでした：' + ((e && e.message) || e)); }
    finally { T.env.backends.onnx.wasm.wasmBinary = undefined; }   // 準備が終わったら27MBの部品への参照を切ってメモリを空ける
    return pipe;
  })();
  try { return await pipeLoading; } catch (e) { pipeLoading = null; throw e; }
}

self.onmessage = async e => {
  const m = e.data || {};
  if (m.t === 'heavy') { heavy = !!m.v; return; }
  if (m.t === 'load') {
    try { await loadPipe(); post({ t: 'ready' }); }
    catch (err) { post({ t: 'error', msg: (err && err.message) || String(err) }); }
    return;
  }
  if (m.t === 'run') {
    try {
      const model = await loadPipe();
      const opt = { task: 'transcribe', chunk_length_s: 30, return_timestamps: false };
      if (m.lang) opt.language = m.lang;
      const out = await model(m.pcm, opt);
      post({ t: 'text', id: m.id, text: (out && out.text) || '' });
    } catch (err) { post({ t: 'text', id: m.id, text: '', err: (err && err.message) || String(err) }); }
  }
};
