/* Web TV by Urushihara v1.0.7
   局データ: iptv-org（無料・公開）。有料API・ポイント制は使わない。 */
(() => {
  'use strict';
  const VERSION = '1.0.7';
  const SOURCES = [
    'https://iptv-org.github.io/iptv/index.country.m3u',
    'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/index.country.m3u'
  ];
  const CAT_SOURCES = [
    'https://iptv-org.github.io/iptv/index.category.m3u',
    'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/index.category.m3u'
  ];
  const GENRES = [
    { id: 'single', ja: '1番組の専門局', cats: [] },
    { id: 'drama', ja: 'ドラマ', cats: ['Series'] },
    { id: 'movie', ja: '映画', cats: ['Movies'] },
    { id: 'sports', ja: 'スポーツ', cats: ['Sports'] },
    { id: 'music', ja: '音楽', cats: ['Music'] },
    { id: 'variety', ja: 'バラエティ', cats: ['Entertainment', 'Comedy'] },
    { id: 'news', ja: 'ニュース', cats: ['News'] }
  ];
  // 大人向けは他の分類と分けて扱う（国の一覧・他のジャンルには出さない）
  const ADULT = { id: 'adult', ja: '大人向け', cats: ['XXX', 'Adult'] };
  const ADULT_SOURCES = ['https://iptv-org.github.io/iptv/categories/xxx.m3u', 'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/categories/xxx.m3u'];
  const AGE_KEY = 'webtv-age18-v1';
  const ALL_GENRES = [...GENRES, ADULT];
  const CAT_TO_GENRE = {}; for (const g of ALL_GENRES) for (const c of g.cats) CAT_TO_GENRE[c] = g.id;
  const genreJa = id => (ALL_GENRES.find(g => g.id === id) || { ja: id }).ja;
  const isAdult = ch => ch.genres.has('adult');
  const CAT_KEY = './__webtv_category.m3u';
  const SUB_PREF_KEY = 'webtv-sub-v1';
  const SINGLE_KEY = './__webtv_single.json';
  const FAST_BASE = 'https://raw.githubusercontent.com/matthuisman/i.mjh.nz/master/';
  const DATA_CACHE = 'webtv-data';
  const DATA_KEY = './__webtv_index.m3u';
  const PROBE_KEY = 'webtv-probe-v1';
  const FAV_KEY = 'webtv-fav-v1';
  const PROBE_TTL = 12 * 3600 * 1000;      // 見れた局：12時間たったら裏で確認し直す（その間も前回の結果ですぐ出す）
  const FAIL_TTL = 6 * 3600 * 1000;        // 見れなかった局：6時間たったら裏で確認し直す
  const KEEP_MAX = 30 * 24 * 3600 * 1000;  // 確認結果は30日まで覚えておく
  const WORKERS = 20;                       // 同時に確認する局の数
  const DATA_MAX_AGE = 6 * 3600 * 1000;    // 局リストは6時間ごとに自動で取り直す
  const DATAINFO_KEY = 'webtv-datainfo-v1';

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
  { const now = Date.now(); for (const u in probeCache) if (now - probeCache[u].t > KEEP_MAX) delete probeCache[u]; }
  const isStale = rec => !rec || Date.now() - rec.t > (rec.ok ? PROBE_TTL : FAIL_TTL);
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
          ch = { i: list.length, url, name: title, logo: info.attrs['tvg-logo'] || '', quality, part: labels.includes('Not 24/7'), countries: [], genres: new Set() };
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

  function parseGenres(text) {
    const map = new Map(); let gs = null;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim(); if (!line) continue;
      if (line.startsWith('#EXTINF')) { const m = line.match(/group-title="([^"]*)"/); gs = m ? m[1].split(';').map(x => CAT_TO_GENRE[x.trim()]).filter(Boolean) : []; continue; }
      if (line.startsWith('#')) continue;
      if (gs && gs.length) { let set = map.get(line); if (!set) map.set(line, set = new Set()); gs.forEach(g => set.add(g)); }
      gs = null;
    }
    return map;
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
  const videoSlot = sem(4);

  const FAIL_CORS = '配信元がブラウザからの読み込みを許可していない（CORS制限）ため、この端末のブラウザでは再生できません。';
  async function probe(url) {
    try {
      const r = await tfetch(url, { cache: 'no-store' }, 5000);
      if (!r.ok) return { ok: false, r: `配信サーバーがエラーを返しました（HTTP ${r.status}）。配信が止まっているか、配信場所が変わっています。` };
      const txt = (await r.text()).slice(0, 200000);
      if (!txt.includes('#EXTM3U')) return { ok: false, r: '配信先が動画の再生リスト（HLS）ではない内容を返しました。配信が終了しているか、別のページに置き換わっています。' };
      if (!txt.includes('#EXT-X-STREAM-INF') && !txt.includes('#EXTINF')) return { ok: false, r: '再生リストの中に映像がありません（配信休止中）。' };
      if (/TYPE=SUBTITLES|TYPE=CLOSED-CAPTIONS|CLOSED-CAPTIONS="/.test(txt)) return { ok: true, sub: true };
      return { ok: true };
    } catch (e) {
      if (e instanceof TimeoutErr) return { ok: false, r: '配信サーバーが5秒以内に応答しませんでした（停止中か非常に遅い）。' };
      let reachable = false;
      try { await tfetch(url, { mode: 'no-cors', cache: 'no-store' }, 4000); reachable = true; } catch {}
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
      const t = setTimeout(() => end({ ok: false, r: '10秒待っても映像が始まりませんでした（配信停止中か非常に遅い）。' }), 10000);
      v.addEventListener('loadedmetadata', () => end({ ok: true }));
      v.addEventListener('playing', () => end({ ok: true }));
      v.addEventListener('error', () => end({ ok: false, r: '試しに再生したところ失敗しました：' + (MEDIA_ERR[v.error && v.error.code] || '原因不明のエラー') + '。' }));
      document.body.appendChild(v);
      v.src = url;
      const p = v.play(); if (p && p.catch) p.catch(() => {});
    }));
  }

  const inflight = new Map();
  function check(ch, force) {
    const c = probeCache[ch.url];
    if (c && !force) return Promise.resolve(c);
    if (inflight.has(ch.url)) return inflight.get(ch.url);
    const p = probe(ch.url).catch(e => ({ ok: false, r: '確認中にエラー：' + ((e && e.message) || e) })).then(res => {
      const rec = { ok: !!res.ok, r: res.r || '', t: Date.now() };
      if (res.sub) rec.sub = 1;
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
    return `<div class="ch${playing}"><button type="button" class="play" data-play="${ch.i}">${logo}<span><span class="nm">${esc(ch.name)}${probeCache[ch.url] && probeCache[ch.url].sub ? '<span class="badge">字幕</span>' : ''}</span><span class="sub">${esc(sub)}</span></span></button><button type="button" class="icon" data-fav="${ch.i}" aria-label="お気に入り">${fav ? '★' : '☆'}</button></div>`;
  }
  const subText = ch => [ch.show ? '専門：' + ch.show : '', ch.via || '', [...ch.genres].filter(g => g !== 'single' || !ch.show).map(genreJa).join('・'), ch.quality, ch.part ? '放送時間限定あり' : ''].filter(Boolean).join(' · ') || 'ライブ';
  const countryJa = key => (countries.find(c => c.key === key) || { ja: key }).ja;

  // ---------- お気に入り ----------
  function renderFavs() {
    const items = favs.map(f => chByUrl.get(f.url)).filter(Boolean).filter(ch => !failReason(ch));
    $('favList').innerHTML = items.map(ch => chItem(ch, countryJa(ch.countries[0]) + (ch.quality ? ' · ' + ch.quality : ''))).join('');
    $('favEmpty').hidden = items.length > 0;
    for (const ch of items) if (isStale(probeCache[ch.url]) && !inflight.has(ch.url)) check(ch, true).then(() => { if (failReason(ch)) renderFavs(); });
  }
  function toggleFav(ch) {
    const i = favs.findIndex(f => f.url === ch.url);
    if (i >= 0) favs.splice(i, 1); else favs.push({ url: ch.url, name: ch.name, country: ch.countries[0] });
    save(FAV_KEY, favs);
    renderFavs(); if (openKey) renderChannels(); updateFavNow();
  }

  // ---------- 画面: 国の局一覧 / ジャンルの局一覧 ----------
  // openKey: 'c:<国>' または 'g:<ジャンル>'。国の画面では cvGenre でジャンルを絞れる
  let openKey = null, openGen = 0, cvGenre = '';
  let cvQuery = '';
  const matchQ = (ch, q) => !q || ch.name.toLowerCase().includes(q) || (ch.show || '').toLowerCase().includes(q);
  function viewChannels() {
    if (!openKey) return [];
    return viewAll().filter(ch => matchQ(ch, cvQuery));
  }
  function viewAll() {
    const [t, k] = [openKey.slice(0, 1), openKey.slice(2)];
    if (t === 'c') { const c = countries.find(x => x.key === k); return c ? c.cands.filter(ch => !cvGenre || ch.genres.has(cvGenre)) : []; }
    if (k === 'adult') return localStorage.getItem(AGE_KEY) === '1' ? chs.filter(isAdult) : [];
    return chs.filter(ch => ch.genres.has(k) && !isAdult(ch));
  }
  function openCountry(key) { cvGenre = ''; setQ(''); openView('c:' + key); }
  function setQ(q) { cvQuery = q.trim().toLowerCase(); $('cvSearch').value = q; }
  function openGenre(id, q) { setQ(q || ''); openView('g:' + id); }
  function openView(key, keepScroll) {
    openKey = key; const gen = ++openGen;
    const t = key.slice(0, 1), k = key.slice(2);
    $('home').hidden = true; $('countryView').hidden = false;
    if (t === 'c') {
      const c = countries.find(x => x.key === k); if (!c) return goHome();
      $('cvTitle').textContent = `${c.flag} ${c.ja}`;
      const has = GENRES.filter(g => c.cands.some(ch => ch.genres.has(g.id)));
      $('cvChips').innerHTML = has.length ? [{ id: '', ja: 'すべて' }, ...has].map(g => `<button type="button" data-cg="${g.id}" class="${cvGenre === g.id ? 'on' : ''}">${esc(g.ja)}</button>`).join('') : '';
    } else {
      $('cvTitle').textContent = genreJa(k) + '（全部の国）';
      if (k === 'adult') $('cvChips').innerHTML = '';
      else $('cvChips').innerHTML = GENRES.map(g => `<button type="button" data-g="${g.id}" class="${k === g.id ? 'on' : ''}">${esc(g.ja)}</button>`).join('');
    }
    if (location.hash !== '#c') history.pushState({ c: key }, '', '#c');
    if (!keepScroll) window.scrollTo(0, 0);
    renderChannels();
    // まだ確認していない局を先に、前回の結果が古い局はその後に（古い結果でも先に一覧に出しておく）
    const list = viewChannels();
    const queue = [...list.filter(ch => !probeCache[ch.url] && !runtimeFail[ch.url]),
                   ...list.filter(ch => probeCache[ch.url] && isStale(probeCache[ch.url]) && !runtimeFail[ch.url])];
    const worker = async () => {
      while (gen === openGen && queue.length) {
        const ch = queue.shift();
        await check(ch, true);
        if (gen === openGen) renderChannelsSoon();
      }
    };
    for (let i = 0; i < Math.min(WORKERS, queue.length); i++) worker();
  }
  let rcTimer = 0;
  const renderChannelsSoon = () => { if (!rcTimer) rcTimer = setTimeout(() => { rcTimer = 0; renderChannels(); }, 250); };
  function renderChannels() {
    if (!openKey) return;
    const isGenre = openKey.startsWith('g:');
    const list = viewChannels();
    const total = list.length;
    const done = list.filter(ch => probeCache[ch.url] || runtimeFail[ch.url]).length;
    const ok = list.filter(isOk);
    let excluded = 0;
    if (!isGenre && !cvGenre) { const c = countries.find(x => x.key === openKey.slice(2)); excluded = c ? c.excluded.length : 0; }
    $('cvBar').style.width = (total ? done / total * 100 : 100) + '%';
    $('cvProgress').hidden = done >= total;
    $('cvInfo').textContent = done < total
      ? `見れる局 ${ok.length}局（確認中 ${done}/${total}。見れた局から順に足していきます）`
      : `見れる局 ${ok.length}局。見れない ${total - ok.length + excluded}局の理由は下に出ています。`;
    let html;
    if (isGenre) {
      // ジャンルでも国ごとに分けて出す
      const by = new Map();
      for (const ch of ok) { const k = ch.countries[0]; if (!by.has(k)) by.set(k, []); by.get(k).push(ch); }
      const keys = [...by.keys()].sort((a, b) => countryJa(a).localeCompare(countryJa(b), 'ja'));
      html = keys.map(k => { const c = countries.find(x => x.key === k) || { flag: '', ja: k };
        return `<div class="ghead">${esc(c.flag)} ${esc(c.ja)}</div>` + by.get(k).sort((a, b) => a.name.localeCompare(b.name)).map(ch => chItem(ch, subText(ch))).join(''); }).join('');
    } else {
      html = ok.sort((a, b) => a.name.localeCompare(b.name)).map(ch => chItem(ch, subText(ch))).join('');
    }
    $('chList').innerHTML = html || (done >= total ? '<p class="muted">今ここで見られる局はありません。</p>' : '');
  }
  function renderGenres() {
    renderAdult();
    $('genreList').innerHTML = GENRES.map(g => {
      const list = chs.filter(ch => ch.genres.has(g.id) && !isAdult(ch));
      const okN = list.filter(isOk).length;
      const known = list.filter(ch => probeCache[ch.url] || runtimeFail[ch.url]).length;
      const cnt = known ? `見れる${okN}局${known < list.length ? '〜' : ''}` : `候補${list.length}`;
      return `<button type="button" data-g="${g.id}">${esc(g.ja)}<span class="cnt">${cnt}</span></button>`;
    }).join('');
  }
  function renderAdult() {
    const list = chs.filter(isAdult);
    const okAge = localStorage.getItem(AGE_KEY) === '1';
    const okN = list.filter(isOk).length, known = list.filter(ch => probeCache[ch.url] || runtimeFail[ch.url]).length;
    $('adultBox').innerHTML = !okAge
      ? `<p class="muted">18歳以上の方向けの局です。</p><button type="button" id="ageYes">18歳以上なので表示する</button>`
      : `<button type="button" data-g="adult" class="adultbtn">大人向けの局を見る<span class="cnt">${list.length ? (known ? `見れる${okN}局${known < list.length ? '〜' : ''}` : `候補${list.length}`) : '今は公開データに無料の局がありません'}</span></button>` +
        `<button type="button" id="ageNo" class="small">表示をやめる</button>`;
  }
  function goHome() {
    openKey = null; openGen++;
    $('countryView').hidden = true; $('home').hidden = false;
    renderCountries(); renderGenres(); renderFavs();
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
    if (rec && rec.ch !== ch) stopRec();
    stopMedia();
    current = ch;
    $('playerBox').hidden = false;
    document.body.classList.add('watching');
    $('pname').textContent = ch.name;
    $('pcountry').textContent = ch.countries.map(countryJa).join('・') + (ch.quality ? ' · ' + ch.quality : '');
    updateFavNow();
    vmsg('読み込み中…');
    subSel = -1; $('subBtn').hidden = true; trReset();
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
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, renderTextTracksNatively: true, subtitleDisplay: false });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => setTimeout(autoSub, 50));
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
  // ---------- 字幕 ----------
  // 選べる字幕：hls.js の字幕トラック（パソコン等）か、動画の textTracks（iPhone、放送字幕CC含む）
  let subSel = -1;
  function subOptions() {
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) return hls.subtitleTracks.map((t, i) => ({ i, hls: true, label: t.name || t.lang || `字幕${i + 1}`, lang: t.lang || '' }));
    const out = [];
    for (let i = 0; i < video.textTracks.length; i++) {
      const t = video.textTracks[i];
      if (t.kind === 'subtitles' || t.kind === 'captions') out.push({ i, hls: false, label: t.label || t.language || `字幕${out.length + 1}`, lang: t.language || '' });
    }
    return out;
  }
  function applySub(idx) {
    const opts = subOptions();
    subSel = idx;
    const o = opts[idx];
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) { hls.subtitleDisplay = !!o; hls.subtitleTrack = o ? o.i : -1; }
    else for (let i = 0; i < video.textTracks.length; i++) {
      const t = video.textTracks[i];
      if (t.kind !== 'subtitles' && t.kind !== 'captions') continue;
      t.mode = o && o.i === i ? 'showing' : 'disabled';
    }
    updateSubBtn();
  }
  function updateSubBtn() {
    const opts = subOptions(), b = $('subBtn');
    b.hidden = !opts.length;
    if (!opts.length) return;
    if (current && probeCache[current.url] && !probeCache[current.url].sub) { probeCache[current.url].sub = 1; saveProbe(); }
    const o = opts[subSel];
    b.textContent = o ? '字幕：' + o.label : '字幕：オフ';
    b.classList.toggle('on', !!o);
  }
  function cycleSub() {
    const opts = subOptions(); if (!opts.length) return;
    const next = subSel + 1 >= opts.length ? -1 : subSel + 1;
    applySub(next);
    save(SUB_PREF_KEY, next >= 0 ? (opts[next].lang || 'on') : '');
  }
  function autoSub() {
    // 前に字幕をオンにしていたら、同じ言語（なければ日本語、最初の字幕）を自動で出す
    const pref = load(SUB_PREF_KEY, ''); const opts = subOptions();
    if (!opts.length) return updateSubBtn();
    if (pref && subSel < 0) {
      let idx = opts.findIndex(o => o.lang && o.lang === pref);
      if (idx < 0) idx = opts.findIndex(o => /^(ja|jpn)/i.test(o.lang));
      if (idx < 0) idx = 0;
      applySub(idx);
    } else updateSubBtn();
  }
  video.textTracks.addEventListener('addtrack', () => setTimeout(autoSub, 50));
  video.textTracks.addEventListener('removetrack', updateSubBtn);

  // ---------- 同時翻訳（字幕の文字を日本語にして映像の上に出す。無料・キー不要） ----------
  const TR_KEY = 'webtv-tr-v1';
  let trOn = load(TR_KEY, false), trTrack = null, trSeq = 0, trNoteTimer = 0;
  const trCache = new Map();
  function trShow(text, note) {
    const el = $('trText');
    if (!text) { el.hidden = true; el.innerHTML = ''; return; }
    el.className = 'trtext' + (note ? ' note' : '');
    el.innerHTML = `<span>${esc(text)}</span>`; el.hidden = false;
  }
  // 字幕の切り替わりの知らせが来ない端末もあるので、0.4秒ごとにも確かめる
  setInterval(() => { if (trOn && trTrack && !video.paused) onCue(); }, 400);
  function trReset() {
    trLast = null;
    if (trTrack) { trTrack.removeEventListener('cuechange', onCue); trTrack = null; }
    clearTimeout(trNoteTimer); trShow('');
  }
  function updateTrBtn() { const b = $('trBtn'); b.textContent = trOn ? '翻訳：オン' : '翻訳：オフ'; b.classList.toggle('on', trOn); }
  function toggleTr() {
    trOn = !trOn; save(TR_KEY, trOn); updateTrBtn();
    if (trOn) trAttach(true); else { trReset(); if (subSel >= 0) applySub(subSel); }
  }
  function textTracksList() { const out = []; for (let i = 0; i < video.textTracks.length; i++) { const t = video.textTracks[i]; if (t.kind === 'subtitles' || t.kind === 'captions') out.push(t); } return out; }
  function trAttach(userAction) {
    if (!trOn || !current) return;
    let list = textTracksList();
    if (!list.length && hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      // パソコン等：字幕を読み込ませる（画面には出さず、翻訳だけ出す）
      hls.subtitleDisplay = false; hls.subtitleTrack = subSel >= 0 ? subOptions()[subSel].i : 0;
      list = textTracksList();
    }
    if (!list.length) {
      if (userAction || !trNoteTimer) { trShow('この局には字幕の文字データがないため翻訳できません。「字幕」の印がある局で使えます。', true); clearTimeout(trNoteTimer); trNoteTimer = setTimeout(() => trShow(''), 6000); }
      return;
    }
    // 自分で選んだ字幕があればそれを、なければ日本語以外の最初の字幕を訳す
    const sel = subSel >= 0 ? list.find(t => t.mode === 'showing') : null;
    const t = sel || list.find(x => !/^(ja|jpn)/i.test(x.language)) || list[0];
    if (trTrack === t) return;
    trReset();
    trTrack = t;
    for (const x of list) if (x !== t && x.mode === 'showing') x.mode = 'disabled';
    t.mode = 'hidden';                  // 元の字幕は隠し、日本語だけを出す
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) hls.subtitleDisplay = false;
    t.addEventListener('cuechange', onCue);
    trShow('翻訳の準備ができました。字幕が出ると日本語で表示します。', true);
    clearTimeout(trNoteTimer); trNoteTimer = setTimeout(() => { if (trTrack === t && $('trText').classList.contains('note')) trShow(''); }, 4000);
    onCue();
  }
  let trLast = null;
  function onCue() {
    if (!trTrack || !trOn) return;
    const cues = trTrack.activeCues ? [...trTrack.activeCues] : [];
    const raw = cues.map(c => (c.text || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')).join('\n').trim();
    if (raw === trLast) return;
    trLast = raw;
    if (!raw) { if (!$('trText').classList.contains('note')) trShow(''); return; }
    const seq = ++trSeq;
    translate(raw, trTrack.language).then(ja => { if (seq === trSeq && trOn) trShow(ja); }).catch(() => { if (seq === trSeq && trOn) trShow(raw); });
  }
  async function translate(text, lang) {
    if (/^(ja|jpn)/i.test(lang || '') || /[\u3040-\u30ff]/.test(text)) return text;
    const key = text;
    if (trCache.has(key)) return trCache.get(key);
    let out = null;
    // 1) Chrome等の端末内翻訳（無料・オフライン）
    try {
      // 端末に翻訳データが既にある時だけ使う（無ければダウンロード待ちで止まるため使わない）
      if (window.Translator && lang && Translator.availability) {
        const opt = { sourceLanguage: lang.slice(0, 2), targetLanguage: 'ja' };
        const av = await Promise.race([Translator.availability(opt), new Promise(r => setTimeout(() => r('timeout'), 1500))]);
        if (av === 'available') {
          const tr = await Promise.race([Translator.create(opt), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), 3000))]);
          out = await Promise.race([tr.translate(text), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), 3000))]);
        }
      }
    } catch {}
    // 2) Google翻訳の無料の公開窓口（キー・登録不要）
    if (!out) {
      try {
        const r = await tfetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ja&dt=t&q=' + encodeURIComponent(text), {}, 6000);
        if (r.ok) { const j = await r.json(); out = (j[0] || []).map(x => x[0]).join(''); }
      } catch {}
    }
    // 3) MyMemory の無料窓口（予備）
    if (!out) {
      try {
        const src = (lang || 'en').slice(0, 2);
        const r = await tfetch('https://api.mymemory.translated.net/get?langpair=' + encodeURIComponent(src + '|ja') + '&q=' + encodeURIComponent(text.slice(0, 480)), {}, 6000);
        if (r.ok) { const j = await r.json(); out = j.responseData && j.responseData.translatedText; }
      } catch {}
    }
    if (!out) throw new Error('翻訳できませんでした');
    if (trCache.size > 500) trCache.delete(trCache.keys().next().value);
    trCache.set(key, out);
    return out;
  }
  video.textTracks.addEventListener('addtrack', () => setTimeout(() => trAttach(false), 120));
  video.addEventListener('playing', () => setTimeout(() => trAttach(false), 300));
  updateTrBtn();

  function refreshLists() { if (openKey) renderChannels(); else { renderFavs(); renderCountries(); renderGenres(); } }
  function closePlayer() { setPseudoFs(false); trReset(); if (rec) stopRec(); stopMedia(); current = null; $('playerBox').hidden = true; document.body.classList.remove('watching'); vmsg(''); refreshLists(); }
  function updateFavNow() { $('favNow').textContent = current && favs.some(f => f.url === current.url) ? '★' : '☆'; }
  function setPseudoFs(on) {
    document.body.classList.toggle('pseudofs', on);
    $('fsExit').hidden = !on;
    if (on) { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch {} }
  }
  function fullscreen() {
    const w = $('vwrap');
    try {
      if (document.body.classList.contains('pseudofs')) return setPseudoFs(false);
      if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      if (w.requestFullscreen && document.fullscreenEnabled) { w.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => video.webkitEnterFullscreen && video.webkitEnterFullscreen()); return; }
      if (w.webkitRequestFullscreen && document.webkitFullscreenEnabled) { w.webkitRequestFullscreen(); return; }
      // iPhone：映像だけの全画面だと翻訳の文字が隠れるので、画面いっぱい表示にする
      setPseudoFs(true); return;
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
      for (const ch of [...c.cands, ...(c.adult || [])]) {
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

  // ---------- 録画（配信の映像データをそのまま受け取ってファイルにする） ----------
  let rec = null;
  const recItems = new Map();
  class RecErr extends Error {}
  const fmtDur = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const fmtSize = b => b > 1e9 ? (b / 1e9).toFixed(2) + 'GB' : (b / 1e6).toFixed(1) + 'MB';
  function recMsg(html) { $('recInfo').innerHTML = html; $('recInfo').hidden = !html; }
  const recExplain = e => e instanceof TimeoutErr ? '配信サーバーの応答が遅すぎます。'
    : (e instanceof TypeError ? '配信元がブラウザからのデータ取得を許可していない（CORS制限）ため、この局は録画できません（見ることはできます）。' : (e && e.message) || String(e));

  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('webtv-rec', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('rec', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idbDo(mode, fn) {
    const d = await idb();
    return new Promise((res, rej) => {
      const tx = d.transaction('rec', mode); const req = fn(tx.objectStore('rec'));
      tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    });
  }

  function pickVariant(txt, base) {
    const lines = txt.split(/\r?\n/);
    let best = null;
    const audioUris = {};
    for (const l of lines) if (/^#EXT-X-MEDIA:/.test(l) && /TYPE=AUDIO/.test(l) && /URI="/.test(l)) {
      const g = (l.match(/GROUP-ID="([^"]+)"/) || [])[1]; if (g) audioUris[g] = true;
    }
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
      const bw = +((lines[i].match(/[^-]BANDWIDTH=(\d+)/) || [])[1] || 0);
      const ag = (lines[i].match(/AUDIO="([^"]+)"/) || [])[1];
      for (let j = i + 1; j < lines.length; j++) {
        const u = lines[j].trim();
        if (u && !u.startsWith('#')) { if (!best || bw > best.bw) best = { bw, url: new URL(u, base).href, sepAudio: !!(ag && audioUris[ag]) }; break; }
      }
    }
    return best;
  }
  function parseMedia(txt, base) {
    let seq = 0, target = 4, key = null, map = null, end = false, dur = null;
    const segs = [];
    for (const raw of txt.split(/\r?\n/)) {
      const l = raw.trim(); if (!l) continue;
      if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = parseInt(l.split(':')[1], 10) || 0;
      else if (l.startsWith('#EXT-X-TARGETDURATION:')) target = parseFloat(l.split(':')[1]) || 4;
      else if (l.startsWith('#EXT-X-KEY:')) { const m = (l.match(/METHOD=([^,\s]+)/) || [])[1]; key = m && m !== 'NONE' ? m : null; }
      else if (l.startsWith('#EXT-X-MAP:')) { const u = (l.match(/URI="([^"]+)"/) || [])[1]; if (u) map = new URL(u, base).href; }
      else if (l.startsWith('#EXT-X-ENDLIST')) end = true;
      else if (l.startsWith('#EXTINF:')) dur = parseFloat(l.slice(8)) || 0;
      else if (!l.startsWith('#') && dur !== null) { segs.push({ sn: seq + segs.length, url: new URL(l, base).href, dur }); dur = null; }
    }
    return { segs, target, key, map, end };
  }

  // 録画ファイルが0秒から始まるよう、各トラックの時刻（tfdt）を録画開始時点からに直す
  function shiftTfdt(b, r) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (!r.base) r.base = {};
    const walk = (start, end, path) => {
      let pos = start, track = 0;
      while (pos + 8 <= end) {
        let size = dv.getUint32(pos); const type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
        let hdr = 8;
        if (size === 1) { size = Number(dv.getBigUint64(pos + 8)); hdr = 16; } else if (size === 0) size = end - pos;
        if (size < hdr || pos + size > end) return;
        if (type === 'moof' || type === 'traf') walk(pos + hdr, pos + size, type);
        else if (type === 'sidx' && path === '') { b[pos + 4] = 0x66; b[pos + 5] = 0x72; b[pos + 6] = 0x65; b[pos + 7] = 0x65; } // 古い時刻の索引は無効化（free）
        else if (type === 'tfhd' && path === 'traf') track = dv.getUint32(pos + hdr + 4);
        else if (type === 'tfdt' && path === 'traf') {
          const v = b[pos + hdr], o = pos + hdr + 4;
          const t = v === 1 ? dv.getBigUint64(o) : BigInt(dv.getUint32(o));
          if (r.base[track] === undefined) r.base[track] = t;
          const n = t - r.base[track] < 0n ? 0n : t - r.base[track];
          if (v === 1) dv.setBigUint64(o, n); else dv.setUint32(o, Number(n));
        }
        pos += size;
      }
    };
    walk(0, b.length, '');
  }

  async function startRec() {
    if (!current || rec) return;
    const ch = current, btn = $('recBtn');
    btn.disabled = true; recMsg('録画の準備中…');
    try {
      const r = await tfetch(ch.url, { cache: 'no-store' }, 10000);
      if (!r.ok) throw new RecErr(`配信サーバーがエラーを返しました（HTTP ${r.status}）。`);
      const txt = await r.text();
      let mediaUrl = r.url || ch.url, note = '';
      if (txt.includes('#EXT-X-STREAM-INF')) {
        const v = pickVariant(txt, mediaUrl);
        if (!v) throw new RecErr('配信の中身を読み取れませんでした。');
        mediaUrl = v.url;
        if (v.sepAudio) note = '\n※ この局は音声が別の配信になっているため、映像だけの録画になる場合があります。';
      }
      rec = { ch, mediaUrl, lastSn: -1, parts: [], raw: [], bytes: 0, dur: 0, started: Date.now(), kind: null, init: null, tm: null, timer: 0, note, errors: 0, target: 4 };
      btn.classList.add('on'); btn.textContent = '■ 録画停止'; $('recDot').hidden = false;
      recMsg('● 録画中 0:00' + esc(note));
      recTick(true);
    } catch (e) {
      rec = null;
      recMsg('録画できません：' + esc(recExplain(e)));
    } finally { btn.disabled = false; }
  }

  function addSeg(r, b) {
    r.bytes += b.length;
    if (r.kind === 'fmp4') { try { shiftTfdt(b, r); } catch {} r.parts.push(b); return; }
    if (r.kind === 'ts' && b[0] === 0x47 && window.muxjs) {
      if (!r.tm) {
        r.tm = new muxjs.mp4.Transmuxer();
        r.tm.on('data', seg => {
          if (!r.init && seg.initSegment && seg.initSegment.length) r.init = new Uint8Array(seg.initSegment);
          if (seg.data && seg.data.length) r.parts.push(new Uint8Array(seg.data));
        });
      }
      if (r.raw) r.raw.push(b);
      try { r.tm.push(b); r.tm.flush(); } catch { r.kind = 'raw'; }
      if (r.init && r.raw) r.raw = null; // MP4にできたので元データは捨てる（メモリ節約）
      return;
    }
    r.kind = 'raw';
    if (!r.raw) r.raw = [];
    r.raw.push(b);
  }

  async function recTick(first) {
    const r = rec; if (!r) return;
    try {
      const res = await tfetch(r.mediaUrl, { cache: 'no-store' }, 10000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const pl = parseMedia(await res.text(), res.url || r.mediaUrl);
      if (pl.key) throw new RecErr(`この局の配信は暗号化（${pl.key}）されているため録画できません（見ることはできます）。`);
      r.target = pl.target;
      if (first) {
        r.kind = pl.map ? 'fmp4' : 'ts';
        if (pl.map) {
          const ir = await tfetch(pl.map, {}, 15000);
          if (!ir.ok) throw new RecErr('録画の準備データを取得できませんでした。');
          r.init = new Uint8Array(await ir.arrayBuffer());
        }
        r.lastSn = pl.segs.length ? pl.segs[Math.max(0, pl.segs.length - 2)].sn - 1 : -1;
      }
      if (pl.segs.length && pl.segs[pl.segs.length - 1].sn < r.lastSn - 5) r.lastSn = pl.segs[0].sn - 1; // 配信が再開し番号が戻った
      for (const sg of pl.segs) {
        if (sg.sn <= r.lastSn) continue;
        if (rec !== r) return;
        const sr = await tfetch(sg.url, {}, 20000);
        if (!sr.ok) throw new Error(`HTTP ${sr.status}`);
        addSeg(r, new Uint8Array(await sr.arrayBuffer()));
        r.lastSn = sg.sn; r.dur += sg.dur;
      }
      r.errors = 0;
      if (rec === r) recMsg(`● 録画中 ${fmtDur(r.dur)}・${fmtSize(r.bytes)}` + esc(r.note));
      if (pl.end) { stopRec('配信が終わったので録画を止めました。'); return; }
    } catch (e) {
      if (rec !== r) return;
      if (e instanceof RecErr || first) { stopRec('録画できません：' + recExplain(e)); return; }
      if (++r.errors >= 5) { stopRec('配信の取得に5回続けて失敗したため、録画を止めました：' + recExplain(e)); return; }
    }
    if (rec === r) r.timer = setTimeout(() => recTick(false), Math.max(1000, r.target * 500));
  }

  async function stopRec(reason) {
    const r = rec; if (!r) return;
    rec = null; clearTimeout(r.timer);
    const btn = $('recBtn'); btn.classList.remove('on'); btn.textContent = '● 録画開始'; $('recDot').hidden = true;
    const pre = reason ? esc(reason) + '\n' : '';
    let blob, ext;
    if (r.init && r.parts.length && r.kind !== 'raw') { blob = new Blob([r.init, ...r.parts], { type: 'video/mp4' }); ext = 'mp4'; }
    else if (r.raw && r.raw.length) { blob = new Blob(r.raw, { type: 'video/mp2t' }); ext = 'ts'; }
    if (!blob) { recMsg(pre + '録画できたデータがないため、ファイルは作りませんでした。'); return; }
    const item = { id: Date.now(), name: r.ch.name, country: countryJa(r.ch.countries[0]), date: r.started, dur: Math.round(r.dur), size: blob.size, ext, type: blob.type, blob };
    recItems.set(item.id, item);
    try { await idbDo('readwrite', st => st.put(item)); }
    catch { item.memOnly = true; }
    recMsg(pre + `録画を保存しました（${fmtDur(item.dur)}・${fmtSize(item.size)}）。 <button type="button" data-save="${item.id}">ファイルに保存</button>` +
      (item.memOnly ? '\n※ 端末の保存領域に入れられなかったため、アプリを閉じると消えます。今すぐ「ファイルに保存」してください。' : '\nメイン画面の「録画したもの」からも保存できます。'));
    renderRecordings();
  }

  async function renderRecordings() {
    try { const all = await idbDo('readonly', st => st.getAll()); for (const it of all || []) recItems.set(it.id, it); } catch {}
    const items = [...recItems.values()].sort((a, b) => b.id - a.id);
    $('recSection').hidden = !items.length;
    $('recList').innerHTML = items.map(it => `<div class="recitem"><div class="ri"><b>${esc(it.name)}</b><span>${esc(it.country)}・${esc(new Date(it.date).toLocaleString('ja-JP'))}・${fmtDur(it.dur)}・${fmtSize(it.size)}・${esc(it.ext.toUpperCase())}</span></div><button type="button" data-save="${it.id}">ファイルに保存</button><button type="button" data-del="${it.id}">削除</button></div>`).join('');
  }
  function recFileName(it) {
    const d = new Date(it.date), p = n => String(n).padStart(2, '0');
    return `WebTV_${it.name.replace(/[\\/:*?"<>|\s]+/g, '_')}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${it.ext}`;
  }
  function saveRecording(id) {
    const it = recItems.get(id); if (!it) return;
    const name = recFileName(it);
    let file = null;
    try { file = new File([it.blob], name, { type: it.type }); } catch {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(e => { if (!e || e.name !== 'AbortError') downloadBlob(it.blob, name); });
      return;
    }
    downloadBlob(it.blob, name);
  }
  function downloadBlob(blob, name) {
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  async function deleteRecording(id) {
    const b = document.querySelector(`[data-del="${id}"]`);
    if (b && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'もう一度押すと削除'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '削除'; } }, 4000); return; }
    recItems.delete(id);
    try { await idbDo('readwrite', st => st.delete(id)); } catch {}
    renderRecordings();
  }

  // ---------- 状態表示 ----------
  function showStatus(t) { $('status').textContent = t; $('status').hidden = !t; }

  // ---------- データ読み込み・更新 ----------
  async function fetchFresh() {
    const c = await fetchList(SOURCES);
    let g = null; try { g = await fetchList(CAT_SOURCES); } catch {}
    let x = null;
    for (const u of ADULT_SOURCES) { try { const r = await tfetch(u + '?t=' + Date.now(), { cache: 'no-store' }, 30000); if (r.ok) { x = await r.text(); break; } } catch {} }
    if (x !== null && g) g += '\n' + x.replace(/group-title="[^"]*"/g, 'group-title="XXX"');
    // 大人向けリストにだけある局は「国不明」として局リストにも入れる
    if (x) { const have = new Set(c.split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => l.trim()));
      const lines = x.split(/\r?\n/); let block = [];
      for (const l of lines) { if (l.startsWith('#EXTM3U')) continue; block.push(l); if (l.trim() && !l.startsWith('#')) { if (!have.has(l.trim())) c += '\n' + block.join('\n').replace(/group-title="[^"]*"/, 'group-title="Undefined"'); block = []; } } }
    let sgl = null; try { sgl = await fetchSingles(); } catch {}
    return { c, g, s: sgl };
  }
  async function fetchList(sources) {
    const errs = [];
    for (const u of sources) {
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
  async function storeData(d) {
    const now = Date.now();
    try {
      const c = await caches.open(DATA_CACHE);
      await c.put(DATA_KEY, new Response(d.c, { headers: { 'content-type': 'text/plain', 'x-saved': String(now) } }));
      if (d.g) await c.put(CAT_KEY, new Response(d.g, { headers: { 'content-type': 'text/plain', 'x-saved': String(now) } }));
      if (d.s && d.s.length) await c.put(SINGLE_KEY, new Response(JSON.stringify(d.s), { headers: { 'content-type': 'application/json' } }));
    } catch {}
    return now;
  }
  let dataSaved = 0, autoBusy = false;
  async function autoUpdate() {
    if (autoBusy || Date.now() - dataSaved < DATA_MAX_AGE) return;
    autoBusy = true;
    try {
      const t = await fetchFresh();
      const saved = await storeData(t);
      dataSaved = saved;
      applyData(t, saved, true);
    } catch {} finally { autoBusy = false; }
  }
  async function readData() {
    let text = null, saved = 0, g = null, sgl = null;
    try {
      const c = await caches.open(DATA_CACHE);
      const r = await c.match(DATA_KEY);
      if (r) { text = await r.text(); saved = +r.headers.get('x-saved') || 0; }
      const rg = await c.match(CAT_KEY);
      if (rg) g = await rg.text();
      const rs = await c.match(SINGLE_KEY);
      if (rs) sgl = await rs.json();
    } catch {}
    if (!text) {
      const r = await fetch('data/index.country.m3u');
      if (!r.ok) throw new Error('同梱の局リストを読めません（HTTP ' + r.status + '）');
      text = await r.text();
    }
    if (!g) { try { const r = await fetch('data/index.category.m3u'); if (r.ok) g = await r.text(); } catch {} }
    if (!sgl) { try { const r = await fetch('data/single.json'); if (r.ok) sgl = await r.json(); } catch {} }
    return { text: { c: text, g, s: sgl }, saved };
  }
  let genreText = null, singleList = null;
  // 1番組の専門局を局リストに合わせる（同じ局は印を付け、無い局は足す）
  function integrateSingles(d, list) {
    const N = WebTVSingle.norm;
    const nameMap = new Map();
    for (const e of list) if (e.s) nameMap.set(N(e.n.replace(/^pluto tv\s+/i, '')), e.s);
    const byKey = new Map(d.countries.map(c => [c.key, c]));
    let added = false;
    for (const e of list) {
      let ch = d.byUrl.get(e.u);
      if (!ch) {
        ch = { i: d.chs.length, url: e.u, name: e.n, logo: e.l || '', quality: '', part: false, countries: [], genres: new Set(), via: e.v };
        d.byUrl.set(e.u, ch); d.chs.push(ch);
        for (const cn of (e.c.length ? e.c : ['International'])) {
          let c = byKey.get(cn);
          if (!c) { c = makeCountry(cn); byKey.set(cn, c); d.countries.push(c); added = true; }
          if (!ch.countries.includes(c.key)) { ch.countries.push(c.key); c.cands.push(ch); }
        }
      }
      if (e.g === 'news') ch.genres.add('news');
      else { ch.genres.add('single'); ch.show = e.s; }
    }
    for (const ch of d.chs) {
      if (ch.show) continue;
      const sh = nameMap.get(N(ch.name.replace(/^pluto tv\s+/i, '')));
      if (sh) { ch.genres.add('single'); ch.show = sh; }
    }
    if (added) d.countries.sort((a, b) => (a.special - b.special) || a.ja.localeCompare(b.ja, 'ja'));
  }
  // 無料チャンネル（Pluto TV / Samsung TV Plus / Roku）の一覧と番組表を取り、専門局を見分け直す
  async function fetchSingles() {
    const src = {};
    for (const s of WebTVSingle.SERVICES) {
      try {
        const r = await tfetch(FAST_BASE + s.key + '/.channels.json.gz?t=' + Date.now(), { cache: 'no-store' }, 60000);
        if (!r.ok || !window.DecompressionStream) continue;
        const txt = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
        src[s.key] = JSON.parse(txt);
      } catch {}
    }
    if (!Object.keys(src).length) return null;
    const byCode = {}; for (const k in countryByName) { const c = countryByName[k]; byCode[c[0].toLowerCase()] = c[1]; }
    return WebTVSingle.classify(src, r => byCode[r === 'uk' ? 'gb' : r] || null);
  }
  function applyData(data, saved, fresh) {
    const d = parseM3U(data.c);
    if (data.g) genreText = data.g;
    if (genreText) { const gm = parseGenres(genreText); for (const ch of d.chs) { const s2 = gm.get(ch.url); if (s2) ch.genres = s2; } }
    if (data.s) singleList = data.s;
    if (singleList) integrateSingles(d, singleList);
    for (const c of d.countries) { c.adult = c.cands.filter(isAdult); c.cands = c.cands.filter(ch => !isAdult(ch)); }
    const info = load(DATAINFO_KEY, {});
    if (fresh && chByUrl.size) {
      let added = 0, removed = 0;
      for (const u of d.byUrl.keys()) if (!chByUrl.has(u)) added++;
      for (const u of chByUrl.keys()) if (!d.byUrl.has(u)) removed++;
      info.added = added; info.removed = removed; info.at = saved;
      save(DATAINFO_KEY, info);
    }
    const when = saved ? new Date(saved).toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '同梱データ';
    $('dataInfo').textContent = `局リスト：${when}・候補${d.chs.length}局` +
      (info.at === saved && saved && info.added != null ? `・前回から新しく増えた局 ${info.added}局 / なくなった局 ${info.removed}局` : '') +
      '。6時間ごとに自動で最新にし、見れなかった局も6時間ごとに確認し直します。';
    countries = d.countries; chs = d.chs; chByUrl = d.byUrl;
    renderCountries(); renderGenres(); renderFavs(); renderReasons();
    if (openKey) renderChannels();
  }

  async function updateAll() {
    const btn = $('updateBtn');
    btn.disabled = true; btn.textContent = '更新中…';
    showStatus('');
    try {
      const text = await fetchFresh();
      const saved = await storeData(text);
      { const d = parseM3U(text.c); let added = 0, removed = 0;
        for (const u of d.byUrl.keys()) if (!chByUrl.has(u)) added++;
        for (const u of chByUrl.keys()) if (!d.byUrl.has(u)) removed++;
        save(DATAINFO_KEY, { added, removed, at: saved }); }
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
    let r;
    if (t.dataset.c) return openCountry(t.dataset.c);
    if (t.dataset.g) return openKey && openKey.startsWith('g:') ? (history.replaceState({ c: 'g:' + t.dataset.g }, '', '#c'), openView('g:' + t.dataset.g)) : openGenre(t.dataset.g);
    if (t.dataset.cg !== undefined) { cvGenre = t.dataset.cg; history.replaceState({ c: openKey }, '', '#c'); return openView(openKey); }
    if (t.dataset.play) { const ch = chs[+t.dataset.play]; if (ch) play(ch); return; }
    if (t.dataset.fav) { const ch = chs[+t.dataset.fav]; if (ch) toggleFav(ch); return; }
    if (t.dataset.save) return saveRecording(+t.dataset.save);
    if (t.dataset.del) return deleteRecording(+t.dataset.del);
    switch (t.id) {
      case 'updateBtn': return updateAll();
      case 'backBtn': return history.state && history.state.c ? history.back() : goHome();
      case 'closeBtn': return closePlayer();
      case 'fullBtn': return fullscreen();
      case 'favNow': return current && toggleFav(current);
      case 'copyBtn': return copyReasons();
      case 'recBtn': return rec ? stopRec() : startRec();
      case 'subBtn': r = cycleSub(); if (trOn) { trReset(); trAttach(false); } return r;
      case 'trBtn': return toggleTr();
      case 'fsExit': return setPseudoFs(false);
      case 'showHitBtn': return openGenre('single', $('search').value);
      case 'ageYes': try { localStorage.setItem(AGE_KEY, '1'); } catch {} return renderAdult();
      case 'ageNo': try { localStorage.removeItem(AGE_KEY); } catch {} return renderAdult();
    }
  });
  $('search').addEventListener('input', () => { renderCountries(); renderShowHit(); });
  let cvsTimer = 0;
  $('cvSearch').addEventListener('input', e => {
    cvQuery = e.target.value.trim().toLowerCase(); renderChannels();
    // 絞り込んだ局から先に確認する
    clearTimeout(cvsTimer); cvsTimer = setTimeout(() => { if (openKey) openView(openKey, true); }, 400);
  });
  // メイン画面の検索で番組名に当たったら、専門局へ飛べるボタンを出す
  function renderShowHit() {
    const q = $('search').value.trim();
    const box = $('showHit');
    if (q.length < 2) { box.innerHTML = ''; return; }
    const ql = q.toLowerCase();
    const n = chs.filter(ch => !isAdult(ch) && (ch.show || ch.genres.has('single')) && matchQ(ch, ql)).length;
    box.innerHTML = n ? `<button type="button" id="showHitBtn" class="adultbtn">「${esc(q)}」の専門局を見る<span class="cnt">候補${n}局</span></button>` : '';
  }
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
      dataSaved = saved;
      applyData(text, saved, false);
      autoUpdate();
      setInterval(autoUpdate, 15 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) autoUpdate(); });
    } catch (e) {
      showStatus('局リストを読み込めませんでした。\n' + ((e && e.message) || e));
    }
    if (location.hash === '#c') history.replaceState(null, '', location.pathname);
    renderRecordings();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !current) { reloaded = true; location.reload(); } });
  }
  start();
})();
