/* Web TV — 字幕のない局のための「音声の聞き取り」
   配信の音声データを受け取り、端末の中で音声認識（Whisper・無料・オープン）して文字にする。
   有料API・ポイント制は使わない。認識のデータ（約40MB）は初回だけ Hugging Face（無料）から取り、以後は端末に保存される。 */

let run = 0;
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

// 音声認識の読み込みと聞き取りは、映像を出す処理と別の場所（Web Worker：asrworker.js）で行う
let worker = null, ready = null, reqId = 0;
const pending = new Map();
let onWasmCb = null, onProgCb = null, readyRes = null, readyRej = null;
function failAll(msg) {
  for (const [, f] of pending) f.rej(new Error(msg)); pending.clear();
  if (readyRej) readyRej(new Error(msg));
  readyRes = readyRej = null; ready = null;
  try { worker && worker.terminate(); } catch {}
  worker = null;
}
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('asrworker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => {
    const m = e.data || {};
    if (m.t === 'wasm') { onWasmCb && onWasmCb(m.i, m.n, m.cached); }
    else if (m.t === 'prog') { onProgCb && onProgCb(m.p); }
    else if (m.t === 'ready') { readyRes && readyRes(true); readyRes = readyRej = null; }
    else if (m.t === 'error') { const r = readyRej; readyRes = readyRej = null; ready = null; r && r(new Error(m.msg)); }
    else if (m.t === 'text') { const f = pending.get(m.id); if (f) { pending.delete(m.id); m.err ? f.rej(new Error(m.err)) : f.res(m.text); } }
  };
  worker.onerror = e => { e.preventDefault && e.preventDefault(); failAll('音声認識の係（Web Worker）が止まりました：' + ((e && e.message) || '原因不明')); };
  return worker;
}
export function setHeavy(v) { if (worker) worker.postMessage({ t: 'heavy', v: !!v }); }
function loadPipe(onProg, onWasm) {
  onProgCb = onProg; onWasmCb = onWasm;
  if (ready) return ready;
  ready = new Promise((res, rej) => { readyRes = res; readyRej = rej; });
  try { getWorker().postMessage({ t: 'load' }); }
  catch (e) { const r = ready; failAll('この端末では音声認識の係（Web Worker）を作れません：' + ((e && e.message) || e)); return r; }
  return ready;
}
function transcribe(pcm, lang) {
  return new Promise((res, rej) => {
    const id = ++reqId; pending.set(id, { res, rej });
    const copy = new Float32Array(pcm);   // 送る分だけの入れ物にして、Worker に渡す（コピーを持ち続けない）
    getWorker().postMessage({ t: 'run', id, pcm: copy, lang }, [copy.buffer]);
  });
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
    const beat = setInterval(() => { if (my !== run) clearInterval(beat); else setHeavy(cb.busy && cb.busy()); }, 700);
    try {
      await loadPipe(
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
      // 処理が追いつかない時は古い音声を飛ばし、今の場面に近い最後の1つだけを聞き取る
      for (const sg of fresh.slice(fresh.length > 2 ? -1 : -2)) {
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
        // 手で選んだ言語。自動の時は音声から判定
        let raw = '';
        try { raw = await transcribe(pcm, WHISPER_LANG[lc] || ''); } catch (e) { if (!worker) throw new Fail((e && e.message) || String(e)); }
        const text = clean(raw);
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
