/* Web TV by Urushihara v1.0.0
   局データ: iptv-org（無料・公開）。有料API・ポイント制は使わない。 */
(() => {
  'use strict';
  const VERSION = '1.0.0';
  const SOURCES = [
    'https://iptv-org.github.io/iptv/index.country.m3u',
    'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/index.country.m3u'
  ];
  const DATA_CACHE = 'webtv-data';
  const DATA_KEY = './__webtv_index.m3u';
  const PROBE_KEY = 'webtv-probe-v1';
  const FAV_KEY = 'webtv-fav-v1';
  const PROBE_TTL = 12 * 3600 * 1000;

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const video = $('video');
  const HLSJS = !!(window.Hls && window.Hls.isSupported && window.Hls.isSupported());
  const UA = navigator.userAgent;
  const APPLE = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && /Safari/.test(UA) && !/Chrome|Chromium|Edg|Firefox/.test(UA));
  const NATIVE_HLS = !!video.canPlayType('application/vnd.apple.mpegurl') && (APPLE || !HLSJS);

  // ---------- 保存 ----------
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let probeCache = load(PROBE_KEY, {});
  { const now = Date.now(); for (const u in probeCache) if (now - probeCache[u].t > PROBE_TTL) delete probeCache[u]; }
  let favs = load(FAV_KEY, []);
  let saveProbeTimer = 0;
  const saveProbe = () => { clearTimeout(saveProbeTimer); saveProbeTimer = setTimeout(() => save(PROBE_KEY, probeCache), 400); };

  // ---------- 国名 ----------
  let jaNames = null;
  try { jaNames = new Intl.DisplayNames(['ja'], { type: 'region' }); } catch {}
  let countryByName = {};

  // ---------- データ ----------
  let countries = [];      // {key, ja, en, flag, code, cands:[ch], excluded:[{name,url,reason}]}
  let chs = [];            // 全候補局
  let chByUrl = new Map();
  const runtimeFail = {};  // url -> 理由（再生時の失敗）

  function parseM3U(text) {
    const map = new Map();
    const list = [];
    const byUrl = new Map();
    const lines = text.split(/\r?\n/);
    let info = null;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF')) {
        const m = line.match(/^#EXTINF:-?\d+((?:\s+[\w-]+="[^"]*")*)\s*,(.*)$/);
        info = { attrs: {}, title: m ? m[2].trim() : line.replace(/^#EXTINF:[^,]*,/, '') };
        if (m) for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) info.attrs[a[1]] = a[2];
        continue;
      }
      if (line.startsWith('#EXTVLCOPT')) {
        if (info) {
          if (/http-referrer=/.test(line)) info.attrs['http-referrer'] = info.attrs['http-referrer'] || line.split('=').slice(1).join('=');
          if (/http-user-agent=/.test(line)) info.attrs['http-user-agent'] = info.attrs['http-user-agent'] || line.split('=').slice(1).join('=');
        }
        continue;
      }
      if (line.startsWith('#')) continue;
      if (!info) continue;
      const url = line;
      const groups = (info.attrs['group-title'] || 'Undefined').split(';').map(s => s.trim()).filter(Boolean);
      let title = info.title;
      const labels = [];
      title = title.replace(/\s*\[([^\]]+)\]/g, (_, l) => { labels.push(l); return ''; });
      let quality = '';
      title = title.replace(/\s*\((\d{3,4}[pi])\)/, (_, q) => { quality = q; return ''; }).trim();
      const reason = staticReason(url, info.attrs, labels);
      for (const g of groups) {
        let c = map.get(g);
        if (!c) { c = makeCountry(g); map.set(g, c); }
        if (reason) { c.excluded.push({ name: title + (quality ? ` (${quality})` : ''), url, reason }); continue; }
        let ch = byUrl.get(url);
        if (!ch) {
          ch = { i: list.length, url, name: title, logo: info.attrs['tvg-logo'] || '', quality, part: labels.includes('Not 24/7'), countries: [] };
          byUrl.set(url, ch); list.push(ch);
        }
        if (!ch.countries.includes(c.key)) { ch.countries.push(c.key); c.cands.push(ch); }
      }
      info = null;
    }
    const arr = [...map.values()];
    arr.sort((a, b) => (a.special - b.special) || a.ja.localeCompare(b.ja, 'ja'));
    return { countries: arr, chs: list, byUrl };
  }

  function makeCountry(g) {
    const hit = countryByName[g.toLowerCase()];
    let ja = g, flag = '📺', code = '', special = 0;
    if (hit) {
      code = hit[0]; flag = hit[2] || '📺';
      try { ja = (jaNames && jaNames.of(code)) || g; } catch { ja = g; }
    } else if (g === 'International') { ja = '国際（多国向け）'; flag = '🌐'; special = 1; }
    else if (g === 'Undefined') { ja = '国不明'; flag = '❔'; special = 2; }
    return { key: g, ja, en: g, flag, code, special, cands: [], excluded: [] };
  }

  function staticReason(url, attrs, labels) {
    if (labels.includes('Geo-blocked')) return '地域制限（Geo-blocked）があり、その国の中からしか見られない局です。';
    if (/^(rtmp|rtsp|udp|rtp|mms|srt):/i.test(url)) return 'ブラウザで再生できない配信方式（' + url.split(':')[0].toUpperCase() + '）です。';
    if (/^http:\/\//i.test(url)) return '暗号化されていない http:// の配信です。iPhoneのWebアプリ（https）からは安全上の理由で読み込めません。';
    if (!/^https:\/\//i.test(url)) return 'URLの形式が不正です。';
    if (attrs['http-referrer']) return '配信元が特別な「参照元（Referer: ' + attrs['http-referrer'] + '）」を要求しています。ブラウザからはこの情報を付けられないため直接見られません。';
    if (attrs['http-user-agent']) return '配信元が特別な「ブラウザ名（User-Agent）」を要求しています。ブラウザからは変更できないため直接見られません。';
    if (/\.mpd(\?|$)/i.test(url) || /format=mpd/i.test(url)) return 'DASH形式（.mpd）の配信です。iPhoneのSafariはDASHを再生できません。';
    if (/youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com\/video/i.test(url)) return '動画サイトのページで、映像を直接受け取れない形式です。';
    if (/\.(mp3|aac|ogg)(\?|$)/i.test(url)) return '音声だけの配信で、映像がありません。';
    return '';
  }

  // ---------- 動作確認（見れるかどうか） ----------
  class TimeoutErr extends Error { constructor() { super('timeout'); this.name = 'TimeoutErr'; } }
  function tfetch(url, opts, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    return fetch(url, { ...opts, signal: ctl.signal })
      .catch(e => { if (ctl.signal.aborted) throw new TimeoutErr(); throw e; })
      .finally(() => clearTimeout(t));
  }
  function firstVariant(txt, base) {
    const lines = txt.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
        for (let j = i + 1; j < lines.length; j++) {
          const l = lines[j].trim();
          if (l && !l.startsWith('#')) { try { return new URL(l, base).href; } catch { return null; } }
        }
      }
    }
    return null;
  }

  const sem = n => { let a = 0; const q = []; return async fn => { if (a >= n) await new Promise(r => q.push(r)); a++; try { return await fn(); } finally { a--; q.length && q.shift()(); } }; };
  const fetchSlot = sem(6);
  const videoSlot = sem(2);

  const FAIL_CORS = '配信元がブラウザからの読み込みを許可していない（CORS制限）ため、この端末のブラウザでは再生できません。';
  async function probe(url) {
    try {
      const r = await tfetch(url, { cache: 'no-store' }, 9000);
      if (!r.ok) return { ok: false, r: `配信サーバーがエラーを返しました（HTTP ${r.status}）。配信が止まっているか、配信場所が変わっています。` };
      const txt = (await r.text()).slice(0, 200000);
      if (!txt.includes('#EXTM3U')) return { ok: false, r: '配信先が動画の再生リスト（HLS）ではない内容を返しました。配信が終了しているか、別のページに置き換わっています。' };
      if (txt.includes('#EXT-X-STREAM-INF')) {
        const v = firstVariant(txt, r.url || url);
        if (v) {
          try {
            const r2 = await tfetch(v, { cache: 'no-store' }, 9000);
            if (!r2.ok) return { ok: false, r: `再生リストはありますが、中の映像リストが見つかりません（HTTP ${r2.status}）。配信が止まっています。` };
            const t2 = await r2.text();
            if (!t2.includes('#EXTINF') && !t2.includes('#EXT-X-STREAM-INF') && !t2.includes('#EXT-X-PART')) return { ok: false, r: '再生リストの中に映像がありません（配信休止中）。' };
          } catch (e) {
            if (e instanceof TimeoutErr) return { ok: false, r: '映像リストの読み込みが9秒以内に終わりませんでした（配信サーバーが停止中か非常に遅い）。' };
            return videoProbe(url);
          }
        }
      } else if (!txt.includes('#EXTINF')) {
        return { ok: false, r: '再生リストの中に映像がありません（配信休止中）。' };
      }
      return { ok: true };
    } catch (e) {
      if (e instanceof TimeoutErr) return { ok: false, r: '配信サーバーが9秒以内に応答しませんでした（停止中か非常に遅い）。' };
      let reachable = false;
      try { await tfetch(url, { mode: 'no-cors', cache: 'no-store' }, 9000); reachable = true; } catch {}
      if (!reachable) return { ok: false, r: '配信サーバーに接続できません（停止中、存在しない、またはこの地域からの接続を拒否しています）。' };
      return videoProbe(url);
    }
  }

  const MEDIA_ERR = { 1: '読み込みが中断されました', 2: '通信エラーで映像を受け取れません', 3: '映像を解読できません（壊れたデータ）', 4: 'この端末では再生できない形式か、配信が拒否されました' };
  function videoProbe(url) {
    if (!NATIVE_HLS) return { ok: false, r: FAIL_CORS };
    return videoSlot(() => new Promise(resolve => {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto';
      v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
      let done = false;
      const end = res => {
        if (done) return; done = true; clearTimeout(t);
        v.removeAttribute('src'); try { v.load(); } catch {} v.remove(); resolve(res);
      };
      const t = setTimeout(() => end({ ok: false, r: '15秒待っても映像が始まりませんでした（配信停止中か非常に遅い）。' }), 15000);
      v.addEventListener('loadedmetadata', () => end({ ok: true }));
      v.addEventListener('playing', () => end({ ok: true }));
      v.addEventListener('error', () => end({ ok: false, r: '試しに再生したところ失敗しました：' + (MEDIA_ERR[v.error && v.error.code] || '原因不明のエラー') + '。' }));
      document.body.appendChild(v);
      v.src = url;
      const p = v.play(); if (p && p.catch) p.catch(() => {});
    }));
  }

  const inflight = new Map();
  function check(ch) {
    const c = probeCache[ch.url];
    if (c) return Promise.resolve(c);
    if (inflight.has(ch.url)) return inflight.get(ch.url);
    const p = fetchSlot(() => probe(ch.url)).then(res => {
      const rec = { ok: !!res.ok, r: res.r || '', t: Date.now() };
      probeCache[ch.url] = rec; saveProbe(); inflight.delete(ch.url);
      if (!rec.ok) scheduleReasons();
      return rec;
    });
    inflight.set(ch.url, p);
    return p;
  }
  const failReason = ch => runtimeFail[ch.url] || (probeCache[ch.url] && !probeCache[ch.url].ok && probeCache[ch.url].r) || '';
  const isOk = ch => !runtimeFail[ch.url] && probeCache[ch.url] && probeCache[ch.url].ok;

  // ---------- 画面: 国一覧 ----------
  function renderCountries() {
    const q = $('search').value.trim().toLowerCase();
    const html = countries.filter(c => c.cands.length).filter(c => !q || c.ja.toLowerCase().includes(q) || c.en.toLowerCase().includes(q) || c.code.toLowerCase() === q)
      .map(c => {
        const okN = c.cands.filter(isOk).length;
        const known = c.cands.filter(ch => probeCache[ch.url] || runtimeFail[ch.url]).length;
        const cnt = known === c.cands.length ? `<span class="cnt ok">${okN}局</span>` : known ? `<span class="cnt ok">${okN}局〜</span>` : `<span class="cnt">候補${c.cands.length}</span>`;
        return `<button type="button" data-c="${esc(c.key)}"><span class="flag">${esc(c.flag)}</span><span class="cn">${esc(c.ja)}${cnt}</span></button>`;
      }).join('');
    $('countryList').innerHTML = html || '<p class="muted">見つかりません。</p>';
  }

  function chItem(ch, sub) {
    const fav = favs.some(f => f.url === ch.url);
    const logo = ch.logo ? `<img class="logo" src="${esc(ch.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : '<span class="logo"></span>';
    const playing = current && current.url === ch.url ? ' playing' : '';
    return `<div class="ch${playing}"><button type="button" class="play" data-play="${ch.i}">${logo}<span><span class="nm">${esc(ch.name)}</span><span class="sub">${esc(sub)}</span></span></button><button type="button" class="icon" data-fav="${ch.i}" aria-label="お気に入り">${fav ? '★' : '☆'}</button></div>`;
  }
  const subText = ch => [ch.quality, ch.part ? '放送時間限定あり' : ''].filter(Boolean).join(' · ') || 'ライブ';
  const countryJa = key => (countries.find(c => c.key === key) || { ja: key }).ja;

  // ---------- お気に入り ----------
  function renderFavs() {
    const items = favs.map(f => chByUrl.get(f.url)).filter(Boolean).filter(ch => !failReason(ch));
    $('favList').innerHTML = items.map(ch => chItem(ch, countryJa(ch.countries[0]) + (ch.quality ? ' · ' + ch.quality : ''))).join('');
    $('favEmpty').hidden = items.length > 0;
    for (const ch of items) if (!probeCache[ch.url]) check(ch).then(() => { if (failReason(ch)) renderFavs(); });
  }
  function toggleFav(ch) {
    const i = favs.findIndex(f => f.url === ch.url);
    if (i >= 0) favs.splice(i, 1); else favs.push({ url: ch.url, name: ch.name, country: ch.countries[0] });
    save(FAV_KEY, favs);
    renderFavs(); if (openKey) renderChannels(); updateFavNow();
  }

  // ---------- 画面: 国の局一覧 ----------
  let openKey = null, openGen = 0;
  function openCountry(key) {
    const c = countries.find(x => x.key === key); if (!c) return;
    openKey = key; const gen = ++openGen;
    $('home').hidden = true; $('countryView').hidden = false;
    $('cvTitle').textContent = `${c.flag} ${c.ja}`;
    if (location.hash !== '#c') history.pushState({ c: key }, '', '#c');
    window.scrollTo(0, 0);
    renderChannels();
    const todo = c.cands.filter(ch => !probeCache[ch.url]);
    for (const ch of todo) {
      if (gen !== openGen) break;
      fetchSlot(async () => { if (gen !== openGen) return; await check(ch); }).then(() => { if (gen === openGen) renderChannelsSoon(); });
    }
  }
  let rcTimer = 0;
  const renderChannelsSoon = () => { if (!rcTimer) rcTimer = setTimeout(() => { rcTimer = 0; renderChannels(); }, 250); };
  function renderChannels() {
    const c = countries.find(x => x.key === openKey); if (!c) return;
    const total = c.cands.length;
    const done = c.cands.filter(ch => probeCache[ch.url] || runtimeFail[ch.url]).length;
    const ok = c.cands.filter(isOk).sort((a, b) => a.name.localeCompare(b.name));
    $('cvBar').style.width = (total ? done / total * 100 : 100) + '%';
    $('cvProgress').hidden = done >= total;
    $('cvInfo').textContent = done < total
      ? `見れるか確認中… ${done}/${total}（見れた局から順に出ます）`
      : `見れる局 ${ok.length}局。見れない ${total - ok.length + c.excluded.length}局の理由は下に出ています。`;
    $('chList').innerHTML = ok.map(ch => chItem(ch, subText(ch))).join('') || (done >= total ? '<p class="muted">今この国で見られる局はありません。</p>' : '');
  }
  function goHome() {
    openKey = null; openGen++;
    $('countryView').hidden = true; $('home').hidden = false;
    renderCountries(); renderFavs();
  }

  // ---------- 再生 ----------
  let hls = null, current = null, playTimer = 0;
  function stopMedia() {
    clearTimeout(playTimer);
    if (hls) { try { hls.destroy(); } catch {} hls = null; }
    video.pause(); video.removeAttribute('src'); try { video.load(); } catch {}
  }
  function vmsg(t) { $('vmsg').textContent = t; $('vmsg').hidden = !t; }
  function play(ch) {
    stopMedia();
    current = ch;
    $('playerBox').hidden = false;
    $('pname').textContent = ch.name;
    $('pcountry').textContent = ch.countries.map(countryJa).join('・') + (ch.quality ? ' · ' + ch.quality : '');
    updateFavNow();
    vmsg('読み込み中…');
    video.muted = false; video.volume = 1;
    const fail = why => {
      if (current !== ch) return;
      runtimeFail[ch.url] = '再生しようとしたところ失敗しました：' + why;
      probeCache[ch.url] = { ok: false, r: runtimeFail[ch.url], t: Date.now() }; saveProbe();
      stopMedia();
      vmsg('この局は今見られません。理由は「見れない局の理由」に追加し、一覧から外しました。\n' + runtimeFail[ch.url]);
      scheduleReasons(); refreshLists();
    };
    playTimer = setTimeout(() => fail('20秒待っても映像が始まりませんでした（配信停止中か非常に遅い）。'), 20000);
    if (NATIVE_HLS) {
      video.src = ch.url;
    } else if (HLSJS) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hls.on(Hls.Events.ERROR, (_, d) => {
        if (!d.fatal) return;
        const msg = d.type === 'networkError' ? (d.response && d.response.code ? `通信エラー（HTTP ${d.response.code}）` : '通信エラー（接続できないかCORS制限）') : d.type === 'mediaError' ? '映像データを再生できません' : '再生エラー';
        fail(msg + '（' + d.details + '）。');
      });
      hls.loadSource(ch.url);
      hls.attachMedia(video);
    } else {
      fail('このブラウザはライブ配信（HLS）に対応していません。');
      return;
    }
    const p = video.play();
    if (p && p.catch) p.catch(e => { if (e && e.name === 'NotAllowedError') vmsg('▶ を押すと再生します'); });
    refreshLists();
  }
  video.addEventListener('playing', () => { clearTimeout(playTimer); vmsg(''); });
  video.addEventListener('waiting', () => { if (current) vmsg('読み込み中…'); });
  video.addEventListener('error', () => {
    if (!current || hls || !video.getAttribute('src')) return;
    const ch = current;
    clearTimeout(playTimer);
    runtimeFail[ch.url] = '再生しようとしたところ失敗しました：' + (MEDIA_ERR[video.error && video.error.code] || '原因不明のエラー') + '。';
    probeCache[ch.url] = { ok: false, r: runtimeFail[ch.url], t: Date.now() }; saveProbe();
    stopMedia();
    vmsg('この局は今見られません。理由は「見れない局の理由」に追加し、一覧から外しました。\n' + runtimeFail[ch.url]);
    scheduleReasons(); refreshLists();
  });
  function refreshLists() { if (openKey) renderChannels(); else { renderFavs(); renderCountries(); } }
  function closePlayer() { stopMedia(); current = null; $('playerBox').hidden = true; vmsg(''); refreshLists(); }
  function updateFavNow() { $('favNow').textContent = current && favs.some(f => f.url === current.url) ? '★' : '☆'; }
  function fullscreen() {
    const w = $('vwrap');
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      if (w.requestFullscreen && document.fullscreenEnabled) { w.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => video.webkitEnterFullscreen && video.webkitEnterFullscreen()); return; }
      if (w.webkitRequestFullscreen && document.webkitFullscreenEnabled) { w.webkitRequestFullscreen(); return; }
      if (video.webkitEnterFullscreen) { video.webkitEnterFullscreen(); return; }
    } catch (e) { showStatus('全画面にできませんでした：' + (e && e.message || e)); }
  }

  // ---------- 見れない局の理由（全文） ----------
  let reasonTimer = 0;
  function scheduleReasons() { clearTimeout(reasonTimer); reasonTimer = setTimeout(renderReasons, 500); }
  function renderReasons() {
    let n = 0;
    const blocks = [];
    for (const c of countries) {
      const rows = [];
      for (const e of c.excluded) rows.push(`・${e.name}\n  理由：${e.reason}\n  URL：${e.url}`);
      for (const ch of c.cands) {
        const r = failReason(ch);
        if (r) rows.push(`・${ch.name}${ch.quality ? ` (${ch.quality})` : ''}\n  理由：${r}\n  URL：${ch.url}`);
      }
      if (rows.length) { n += rows.length; blocks.push(`【${c.ja}${c.ja !== c.en ? ` / ${c.en}` : ''}】${rows.length}局\n${rows.join('\n')}`); }
    }
    const head = `Web TV by Urushihara v${VERSION}\n見れない局の理由（全${n}件）\n` +
      `※ 一覧には、無料で直接見られる局だけを出しています。国を開くと、その国の局を1つずつ確認し、見られなかった局をここに足します。\n`;
    $('reasonText').value = head + '\n' + blocks.join('\n\n');
    $('reasonCount').textContent = `（${n}件）`;
  }
  async function copyReasons() {
    const ta = $('reasonText');
    let ok = false;
    try { await navigator.clipboard.writeText(ta.value); ok = true; } catch {}
    if (!ok) {
      try { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); ok = document.execCommand('copy'); } catch {}
      ta.blur();
    }
    $('copyDone').textContent = ok ? 'コピーしました' : 'コピーできませんでした。枠の中を長押しして「すべてを選択」→「コピー」してください。';
    $('copyDone').hidden = false;
    setTimeout(() => { $('copyDone').hidden = true; }, 4000);
  }

  // ---------- 状態表示 ----------
  function showStatus(t) { $('status').textContent = t; $('status').hidden = !t; }

  // ---------- データ読み込み・更新 ----------
  async function fetchFresh() {
    const errs = [];
    for (const u of SOURCES) {
      try {
        const r = await tfetch(u + '?t=' + Date.now(), { cache: 'no-store' }, 60000);
        if (!r.ok) { errs.push(`${u} → HTTP ${r.status}`); continue; }
        const t = await r.text();
        if (!t.includes('#EXTM3U') || t.length < 10000) { errs.push(`${u} → 内容が不正`); continue; }
        return t;
      } catch (e) { errs.push(`${u} → ${e instanceof TimeoutErr ? '60秒以内に読み込めませんでした' : (e && e.message) || e}`); }
    }
    throw new Error('局リストを取得できませんでした。\n' + errs.join('\n'));
  }
  async function storeData(text) {
    try { const c = await caches.open(DATA_CACHE); await c.put(DATA_KEY, new Response(text, { headers: { 'content-type': 'text/plain', 'x-saved': String(Date.now()) } })); } catch {}
  }
  async function readData() {
    try {
      const c = await caches.open(DATA_CACHE);
      const r = await c.match(DATA_KEY);
      if (r) return { text: await r.text(), saved: +r.headers.get('x-saved') || 0 };
    } catch {}
    const r = await fetch('data/index.country.m3u');
    if (!r.ok) throw new Error('同梱の局リストを読めません（HTTP ' + r.status + '）');
    return { text: await r.text(), saved: 0 };
  }
  function applyData(text) {
    const d = parseM3U(text);
    countries = d.countries; chs = d.chs; chByUrl = d.byUrl;
    renderCountries(); renderFavs(); renderReasons();
    if (openKey) renderChannels();
  }

  async function updateAll() {
    const btn = $('updateBtn');
    btn.disabled = true; btn.textContent = '更新中…';
    showStatus('');
    try {
      const text = await fetchFresh();
      await storeData(text);
      probeCache = {}; save(PROBE_KEY, probeCache);
      for (const k in runtimeFail) delete runtimeFail[k];
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) { await reg.update(); if (reg.waiting) reg.waiting.postMessage('skipWaiting'); }
        } catch {}
      }
      location.reload();
    } catch (e) {
      showStatus('更新に失敗しました。\n' + ((e && e.message) || e));
      btn.disabled = false; btn.textContent = '更新';
    }
  }

  // ---------- 操作 ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.c) return openCountry(t.dataset.c);
    if (t.dataset.play) { const ch = chs[+t.dataset.play]; if (ch) play(ch); return; }
    if (t.dataset.fav) { const ch = chs[+t.dataset.fav]; if (ch) toggleFav(ch); return; }
    switch (t.id) {
      case 'updateBtn': return updateAll();
      case 'backBtn': return history.state && history.state.c ? history.back() : goHome();
      case 'closeBtn': return closePlayer();
      case 'fullBtn': return fullscreen();
      case 'favNow': return current && toggleFav(current);
      case 'copyBtn': return copyReasons();
    }
  });
  $('search').addEventListener('input', renderCountries);
  window.addEventListener('popstate', () => { if (openKey) goHome(); });
  window.addEventListener('error', e => showStatus('エラー：' + (e.message || e)));

  // ---------- 起動 ----------
  async function start() {
    $('reasonText').value = '読み込み中…';
    try {
      const cj = await (await fetch('data/countries.json')).json();
      for (const c of cj) countryByName[c[1].toLowerCase()] = c;
    } catch {}
    try {
      const { text, saved } = await readData();
      applyData(text);
      if (Date.now() - saved > 24 * 3600 * 1000) {
        fetchFresh().then(async t => { await storeData(t); if (!current && !openKey) applyData(t); }).catch(() => {});
      }
    } catch (e) {
      showStatus('局リストを読み込めませんでした。\n' + ((e && e.message) || e));
    }
    if (location.hash === '#c') history.replaceState(null, '', location.pathname);
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !current) { reloaded = true; location.reload(); } });
  }
  start();
})();
