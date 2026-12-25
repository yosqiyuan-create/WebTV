/* Web TV by Urushihara v1.0.40
   局データ: iptv-org（無料・公開）。有料API・ポイント制は使わない。 */
(() => {
  'use strict';
  const VERSION = '1.0.40';
  const SOURCES = [
    'https://iptv-org.github.io/iptv/index.country.m3u',
    'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/index.country.m3u'
  ];
  const CAT_SOURCES = [
    'https://iptv-org.github.io/iptv/index.category.m3u',
    'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/index.category.m3u'
  ];
  // Free-TV/IPTV の無料の住所録（iptv-org に足して使う。差し替えない）
  const FREETV_SOURCES = [
    'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
    'https://cdn.jsdelivr.net/gh/Free-TV/IPTV@master/playlist.m3u8'
  ];
  // Free-TV のアメリカの住所録（全部入りの一覧にも入っているが、念のため別にも読む。同じ局は1つにまとめる）
  const FREETV_US_SOURCES = [
    'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlists/playlist_usa.m3u8',
    'https://cdn.jsdelivr.net/gh/Free-TV/IPTV@master/playlists/playlist_usa.m3u8'
  ];
  const FREETV_KEY = './__webtv_freetv.m3u';
  // iptv-org の言語別の一覧（言語で探すため。国別の一覧と同じ局なので、局ごとの言語だけを取り出して覚える）
  const LANG_SOURCES = [
    'https://iptv-org.github.io/iptv/index.language.m3u',
    'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/index.language.m3u'
  ];
  const LANG_KEY = './__webtv_lang.json';
  // iptv-org の全件・アメリカ・英語の一覧も足す（国別の一覧に無い局だけを取り出して使う。同じ局は1つにまとめる）
  const EXTRA_SOURCES = [
    ['https://iptv-org.github.io/iptv/index.m3u', 'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/index.m3u'],
    ['https://iptv-org.github.io/iptv/countries/us.m3u', 'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/countries/us.m3u'],
    ['https://iptv-org.github.io/iptv/languages/eng.m3u', 'https://raw.githubusercontent.com/iptv-org/iptv/gh-pages/languages/eng.m3u']
  ];
  const EXTRA_KEY = './__webtv_extra.m3u';
  // 追加の公開一覧（今の一覧を先に出してから、後で足す。読めない時は端末に覚えた分か同梱の分を使う）
  const MORE_SOURCES = [
    { id: 'nexonic', name: 'Nexonic IPTV', urls: ['https://nexonic-technologies.github.io/nexonic-iptv/playlists/all.m3u', 'https://raw.githubusercontent.com/nexonic-technologies/nexonic-iptv/main/playlists/all.m3u'] },
    { id: 'freecast', name: 'FreeCastHub Public IPTV', urls: ['https://raw.githubusercontent.com/freecasthub/public-iptv/main/playlist.m3u'] }
  ];
  const moreKey = id => `./__webtv_more_${id}.m3u`;
  const moreTexts = {};   // id → 一覧の文字
  // 国別の一覧に無い局だけを残す（アメリカの一覧から来た局には印 x-us を付ける）
  function filterExtra(texts, countryText) {
    const have = new Set(); for (const l of countryText.split(/\r?\n/)) { const t = l.trim(); if (t && !t.startsWith('#')) have.add(t); }
    const out = ['#EXTM3U']; const got = new Set();
    texts.forEach((text, i) => {
      if (!text) return;
      let inf = [];
      for (const raw of text.split(/\r?\n/)) {
        const l = raw.trim(); if (!l || l.startsWith('#EXTM3U')) continue;
        if (l.startsWith('#')) { inf.push(i === 1 && l.startsWith('#EXTINF') ? l.replace(/^#EXTINF:(-?\d+)/, '#EXTINF:$1 x-us="1"') : l); continue; }
        if (!have.has(l) && !got.has(l) && inf.length) { got.add(l); out.push(...inf, l); }
        inf = [];
      }
    });
    return out.join('\n');
  }
  // 足した一覧を、国別の一覧と同じ形（group-title＝国名）に直す。国は局の名札（tvg-id の .us など）で決める
  function extraToM3U(text) {
    if (!text) return '';
    const byCode = {}; for (const k in countryByName) { const c = countryByName[k]; byCode[c[0].toLowerCase()] = c[1]; }
    const out = []; let head = null, opts = [];
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim(); if (!l || l.startsWith('#EXTM3U')) continue;
      if (l.startsWith('#EXTINF')) { head = l; opts = []; continue; }
      if (l.startsWith('#')) { opts.push(l); continue; }
      if (!head) continue;
      const m = head.match(/^#EXTINF:-?\d+((?:\s+[\w-]+="[^"]*")*)\s*,(.*)$/); if (!m) { head = null; continue; }
      const a = {}; for (const x of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) a[x[1]] = x[2];
      const cc = (String(a['tvg-id'] || '').match(/\.([a-z]{2})(@|$)/i) || [])[1];
      const tc = String(a['tvg-country'] || '').split(/[;,]/)[0].trim().toLowerCase();
      const code = (cc || tc || '').toLowerCase();
      const gc = countryByName[String(a['group-title'] || '').trim().toLowerCase()];
      const country = a['x-us'] ? 'United States' : (code && byCode[code === 'gb' ? 'uk' : code]) || (gc && gc[1]) || 'International';
      const keep = m[1].replace(/\s+group-title="[^"]*"/, '').replace(/\s+x-us="1"/, '');
      out.push(`#EXTINF:-1${keep} group-title="${country}" x-extra="1" x-cat="${(a['group-title'] || '').replace(/"/g, '')}",${m[2]}`, ...opts, l);
      head = null;
    }
    return out.join('\n');
  }
  // Android版（アプリの中）かどうか。Android版では http の局も再生できる
  const ANDROID = !!window.WebTVAndroid;
  const GENRES = [
    { id: 'single', ja: '1番組の専門局', cats: [] },
    { id: 'drama', ja: 'ドラマ', cats: ['Series'] },
    { id: 'movie', ja: '映画', cats: ['Movies'] },
    { id: 'sports', ja: 'スポーツ', cats: ['Sports'] },
    { id: 'music', ja: '音楽', cats: ['Music'] },
    { id: 'variety', ja: 'バラエティ', cats: ['Entertainment', 'Comedy'] },
    { id: 'news', ja: 'ニュース', cats: ['News'] },
    { id: 'other', ja: 'その他', cats: [] }   // 上のどの分け方にも入らない局
  ];
  // 大人向けの局（XXX など）は普段の一覧・数には出さず、一番下の「大人向け」ボタンを押した時だけ別の一覧で出す
  const ALL_GENRES = [...GENRES, { id: 'adult', ja: '大人向け', cats: ['XXX', 'Adult'] }];
  try { localStorage.removeItem('webtv-age18-v1'); } catch {}
  const CAT_TO_GENRE = {}; for (const g of ALL_GENRES) for (const c of g.cats) CAT_TO_GENRE[c] = g.id;
  const genreJa = id => (ALL_GENRES.find(g => g.id === id) || { ja: id }).ja;
  const ADULT_NAME = /\b(xxx|porn|adult|erotic|playboy|hustler|brazzers|private ?tv|18\+)/i;
  const isAdult = ch => ch.genres.has('adult') || (!!ch.more && (ADULT_NAME.test(ch.name) || ADULT_NAME.test(ch.xcat || '')));
  let adultChs = [];
  const chAt = i => i < chs.length ? chs[i] : adultChs[i - chs.length];
  const CAT_KEY = './__webtv_category.m3u';
  const SUB_PREF_KEY = 'webtv-sub-v1';
  const SINGLE_KEY = './__webtv_fast_v2.json';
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
    const byUrl = new Map(), byId = new Map(), seenUrl = new Set();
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
      // iptv-org の Pluto TV の局は、中継サーバーをやめて公式の直接URLに置き換える（専門局の候補と重複しないよう1つにまとまる）
      if (info.attrs['x-extra'] && seenUrl.has(line)) { info = null; continue; }
      seenUrl.add(line);
      const pm = line.match(/^https?:\/\/jmp2\.uk\/plu-([0-9a-f]{24})/i);
      const url = pm ? plutoUrl(pm[1]) : line;
      const groups = (info.attrs['group-title'] || 'Undefined').split(';').map(s => s.trim()).filter(Boolean);
      let title = info.title;
      const labels = [];
      title = title.replace(/\s*\[([^\]]+)\]/g, (_, l) => { labels.push(l); return ''; });
      let quality = '';
      title = title.replace(/\s*\((\d{3,4}[pi])\)/, (_, q) => { quality = q; return ''; }).trim();
      let reason = staticReason(url, info.attrs, labels, title);
      // 探した局・専門局（NFL Channel・CBS Sports HQ・昔のドラマの専門局など）は、Pluto TV 経由でも公式の直接URLで一覧に出す（見れなければ「見れなかった」の印）
      let plutoOk = false;
      if (reason && reason.startsWith('配信元がPluto TV') && /pluto\.tv\//.test(url) && WebTVSingle.targetsOf(title, '', '').length) { reason = staticReason(url, info.attrs, labels, 'x', true); plutoOk = !reason; }
      // 地域制限の印がある局は、ほかに問題がなければ「見れなかった（地域制限）」の印を付けて一覧に残す（確かめはしない。開いて映れば「見れた」に直す）
      let geo = '';
      if (reason === GEO_REASON && !staticReason(url, info.attrs, labels.filter(l => l !== 'Geo-blocked'), title)) { geo = reason; reason = ''; }
      if (!reason && info.attrs['x-vod']) reason = '録画した番組（VOD）の配信で、生放送ではありません。見ている途中で終わるため入れていません。';
      const ft = info.attrs['x-src'] === 'freetv';
      const tid = String(info.attrs['tvg-id'] || '').toLowerCase().replace(/@.*$/, '');
      // Free-TV の局が iptv-org と同じ局（同じ配信URL、または同じ局の名札 tvg-id）なら1つにまとめ、別の配信URLは予備にする
      if (ft && geo && tid && byId.has(tid)) { info = null; continue; }
      if (ft && !reason && !byUrl.has(url) && tid && byId.has(tid)) {
        const ex = byId.get(tid);
        if (!(ex.alts || []).includes(url)) (ex.alts = ex.alts || []).push(url);
        info = null; continue;
      }
      for (const g of groups) {
        let c = map.get(g);
        if (!c) { c = makeCountry(g); map.set(g, c); }
        if (reason) { c.excluded.push({ name: title + (quality ? ` (${quality})` : ''), url, reason }); continue; }
        let ch = byUrl.get(url);
        if (!ch) {
          ch = { i: list.length, url, name: title, logo: info.attrs['tvg-logo'] || '', quality, part: labels.includes('Not 24/7'), countries: [], genres: new Set(), tid, langs: langMap.get(fnv(line)) || [] };
          if (geo) ch.geo = geo;
          if (info.attrs['x-more']) ch.more = 1;
          if (plutoOk) ch.via = 'Pluto TV';
          if (info.attrs['x-cat']) ch.xcat = info.attrs['x-cat'];
          if (ft) { ch.via = 'Free-TV'; ch.ft = true; if (info.attrs['x-genre']) ch.ftg = info.attrs['x-genre']; }
          byUrl.set(url, ch); list.push(ch);
          if (tid && !byId.has(tid)) byId.set(tid, ch);
        }
        if (!ch.countries.includes(c.key)) { ch.countries.push(c.key); c.cands.push(ch); }
      }
      info = null;
    }
    const arr = [...map.values()];
    arr.sort((a, b) => (a.special - b.special) || a.ja.localeCompare(b.ja, 'ja'));
    return { countries: arr, chs: list, byUrl };
  }

  // Free-TV の一覧を、iptv-org と同じ形（group-title＝国名）に直す。国は tvg-country（国コード）で決める
  const FT_GROUP_GENRE = [[/^news|business|weather/i, 'news'], [/^music/i, 'music'], [/movies/i, 'movie'], [/documentar/i, 'variety'], [/sport/i, 'sports']];
  const FT_GROUP_COUNTRY = { 'USA': 'United States', 'UK': 'United Kingdom', 'Korea': 'South Korea', '日本 / Japan': 'Japan', 'Trinidad': 'Trinidad and Tobago', 'Macau': 'Macao' };
  function freetvToM3U(text) {
    if (!text) return '';
    const byCode = {}; for (const k in countryByName) { const c = countryByName[k]; byCode[c[0]] = c[1]; }
    const out = []; let info = null;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim(); if (!line) continue;
      if (line.startsWith('#EXTINF')) {
        const m = line.match(/^#EXTINF:-?\d+((?:\s+[\w-]+="[^"]*")*)\s*,(.*)$/);
        info = { attrs: {}, title: m ? m[2].trim() : '' };
        if (m) for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) info.attrs[a[1]] = a[2];
        continue;
      }
      if (line.startsWith('#') || !info) continue;
      const a = info.attrs, grp = a['group-title'] || '';
      let title = info.title;
      const geo = /\u24BC/.test(title);                       // Ⓖ＝地域制限あり
      title = title.replace(/[\u24B6-\u24E9]/g, '').replace(/\s+/g, ' ').trim();
      if (/^VOD\b/i.test(grp)) { out.push(`#EXTINF:-1 tvg-id="${a['tvg-id'] || ''}" group-title="${FT_GROUP_COUNTRY[grp] || 'International'}" x-src="freetv" x-vod="1",${title}`, line); info = null; continue; }
      const codes = String(a['tvg-country'] || '').split(/[;,\s]+/).map(c => c.toUpperCase()).filter(Boolean).map(c => c === 'GB' ? 'UK' : c);
      let names = codes.map(c => byCode[c]).filter(Boolean);
      if (!names.length) { const gname = FT_GROUP_COUNTRY[grp] || grp; names = countryByName[gname.toLowerCase()] ? [countryByName[gname.toLowerCase()][1]] : ['International']; }
      const gen = (FT_GROUP_GENRE.find(([re]) => re.test(grp)) || [])[1] || '';
      out.push(`#EXTINF:-1 tvg-id="${a['tvg-id'] || ''}" tvg-logo="${a['tvg-logo'] || ''}" group-title="${names.join(';')}" x-src="freetv" x-genre="${gen}",${title}${geo ? ' [Geo-blocked]' : ''}`, line);
      info = null;
    }
    return out.join('\n');
  }
  // 名前から分類をおおまかに決める（Free-TV の局で、iptv-org に分類が無い時だけ使う）
  const KW_GENRE = [[/news|noticias|nachrichten|journal|cnn|bbc world|bloomberg|cnbc|weather|abc news|cbs news|nbc news|fox news|newsmax|c-span/i, 'news'],
    [/sport|espn|golf|tennis|racing|nfl|nba|mlb|nhl|stadium|fight|wrestling/i, 'sports'], [/movie|cinema|film|kino|cine\b|western/i, 'movie'],
    [/music|mtv|hits|radio|vevo|concert|jazz|country music|retro music/i, 'music'], [/drama|series|novela|classic tv|retro tv|tv land|heartland/i, 'drama'],
    [/comedy|entertainment|fun|game show|buzzr|reality|lifestyle|talk/i, 'variety']];
  function parseGenres(text) {
    const map = new Map(); let gs = null, cs = null;
    catMap = new Map();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim(); if (!line) continue;
      if (line.startsWith('#EXTINF')) { const m = line.match(/group-title="([^"]*)"/); cs = m ? m[1].split(';').map(x => x.trim()).filter(x => x && x !== 'Undefined') : []; gs = cs.map(x => CAT_TO_GENRE[x]).filter(Boolean); continue; }
      if (line.startsWith('#')) continue;
      if (gs && gs.length) { let set = map.get(line); if (!set) map.set(line, set = new Set()); gs.forEach(g => set.add(g)); }
      if (cs && cs.length) { const a = catMap.get(line) || []; for (const c of cs) if (!a.includes(c)) a.push(c); catMap.set(line, a); }
      gs = null; cs = null;
    }
    return map;
  }
  let catMap = new Map();   // 配信URL → iptv-org の分類名（局の説明に使う）

  // ---------- 局の日本語の1行説明（番組表ではなく、何の局か） ----------
  const CAT_DESC = [['Kids', '子供向け'], ['Animation', 'アニメ専門'], ['Weather', '天気専門'], ['Business', '経済ニュース専門'], ['News', 'ニュース専門'],
    ['Sports', 'スポーツ専門'], ['Movies', '映画専門'], ['Series', 'ドラマ専門'], ['Music', '音楽専門'], ['Comedy', 'お笑い専門'], ['Documentary', 'ドキュメンタリー専門'],
    ['Cooking', '料理専門'], ['Travel', '旅行専門'], ['Outdoor', 'アウトドア専門'], ['Auto', '車専門'], ['Science', '科学専門'], ['Shop', '通販の局'],
    ['Legislative', '議会中継の局'], ['Religious', '宗教の局'], ['Education', '教育の局'], ['Culture', '文化・芸術の局'], ['Lifestyle', '暮らし・趣味の局'],
    ['Family', '家族向け'], ['Relax', '癒やしの映像の局'], ['Classic', '昔の番組の局'], ['Entertainment', '娯楽の局'], ['Public', '公共放送']];
  const GENRE_DESC = { news: 'ニュース専門', sports: 'スポーツ専門', movie: '映画専門', drama: 'ドラマ専門', music: '音楽専門', variety: '娯楽の局' };
  const OLD_RE = /classic|retro|vintage|nostalg|oldies|golden|antenna tv|metv|me tv|fetv|tv land|decades|cozi|heroes ?& ?icons|rewind|throwback/i;
  const isUsLocal = ch => ch.countries.includes('United States') && (/^[KW][A-Z]{2,3}(-?(DT|TV|CD|LD|CA))?\d*\b/.test(ch.name) || /^[kw][a-z]{2,3}(dt|tv|cd|ld|ca)?\d*\.us$/.test(ch.tid || ''));
  function chDesc(ch) {
    if (ch.show) { const c0 = ch.countries[0]; return `「${ch.show}」専門` + (c0 && c0 !== 'United States' ? `（${countryJa(c0)}向け）` : ''); }
    if (ch.origin) return '昔のドラマを放送する局';
    if (ch.fb) { const c0 = ch.countries[0], w = c0 && c0 !== 'United States' ? `（${countryJa(c0)}向け）` : '';
      return (ch.fb === 'pro' ? 'アメフト（プロ）の局' : ch.fb === 'college' ? '大学スポーツ・アメフトの局' : 'アメフト（プロ・大学）の局') + w; }
    const cats = catMap.get(ch.url) || (ch.xcat ? ch.xcat.split(';').map(x => x.trim()) : []);
    const local = isUsLocal(ch), old = OLD_RE.test(ch.name);
    for (const [c, d] of CAT_DESC) if (cats.includes(c)) {
      if (c === 'News' && local) return 'アメリカの地方ニュース局';
      if (c === 'Movies' && old) return '昔の映画専門';
      if (c === 'Series' && old) return '昔のドラマ専門';
      return d;
    }
    if (local) return 'アメリカの地方局';
    for (const g of ['news', 'sports', 'movie', 'drama', 'music', 'variety']) if (ch.genres.has(g)) return g === 'drama' && old ? '昔のドラマ専門' : g === 'movie' && old ? '昔の映画専門' : GENRE_DESC[g];
    if (old) return '昔の番組の局';
    const cj = ch.countries[0] === 'United States' ? 'アメリカ' : countryJa(ch.countries[0] || '');
    return cats.includes('General') ? `${cj}の総合局` : `${cj}の局`;
  }

  // ---------- 言語 ----------
  // 局の配信URLを短い名札（ハッシュ）にして、言語の一覧と結びつける（同梱データを小さくするため）
  function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
  function langCompact(text) {
    const h = {}; let cur = null;
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim(); if (!l) continue;
      if (l.startsWith('#EXTINF')) { const m = l.match(/group-title="([^"]*)"/); cur = m ? m[1].split(';').map(x => x.trim()).filter(x => x && x !== 'Undefined') : []; continue; }
      if (l.startsWith('#') || !cur) continue;
      const k = fnv(l); for (const g of cur) (h[g] = h[g] || []).push(k);
      cur = null;
    }
    const o = {}; for (const g in h) o[g] = [...new Set(h[g])].join(' ');
    return o;
  }
  let langMap = new Map(), langCodes = {}, langSaved = 0, langData = null;
  function setLangData(j) {
    langData = j; langMap = new Map();
    if (j.names) Object.assign(langCodes, j.names);
    for (const g in (j.h || {})) for (const k of j.h[g].split(' ')) { const a = langMap.get(k); if (a) { if (!a.includes(g)) a.push(g); } else langMap.set(k, [g]); }
  }
  let langJaNames = null; try { langJaNames = new Intl.DisplayNames(['ja'], { type: 'language' }); } catch {}
  const langJa = n => { const c = langCodes[n]; if (c && langJaNames) { try { const j = langJaNames.of(c); if (j && j !== c) return j; } catch {} } return n; };
  function makeCountry(g) {
    const hit = countryByName[g.toLowerCase()];
    let ja = g, flag = '📺', code = '', special = 0;
    if (hit) {
      code = hit[0]; flag = hit[2] || '📺';
      try { ja = (jaNames && jaNames.of(code)) || g; } catch { ja = g; }
    } else if (g === 'International') { ja = '国際（多国向け）'; flag = '🌐'; special = 1; }
    else if (g === 'Undefined') { ja = '国不明'; flag = '❔'; special = 2; }
    if (g === 'United States') special = -1;   // アメリカは国の一覧の先頭に出す
    return { key: g, ja, en: g, flag, code, special, cands: [], excluded: [] };
  }

  // Pluto TV の公式の直接URL（中継サーバーを通さない）
  const PLUTO_DEV = (() => { let d = null; try { d = localStorage.getItem('webtv-dev'); } catch {} if (!d) { d = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); try { localStorage.setItem('webtv-dev', d); } catch {} } return d; })();
  const plutoUrl = id => `https://service-stitcher.clusters.pluto.tv/stitch/hls/channel/${id}/master.m3u8?advertisingId=&appName=web&appVersion=unknown&appStoreUrl=&architecture=&buildVersion=&clientTime=0&deviceDNT=0&deviceId=${PLUTO_DEV}&deviceMake=Chrome&deviceModel=web&deviceType=web&deviceVersion=unknown&includeExtendedEvents=false&sid=${PLUTO_DEV}&userId=&serverSideAds=false`;
  // Pluto TV と Samsung TV Plus は日本向けに配信しておらず、開くと少し映った後に「残念（Så synd!）」の画面で止まる。
  // 局名の横の「· Pluto TV」などの配信元の名前でも、配信アドレスでも、分かる物は全部最初から外す
  const BANNED_REASON = 'Pluto TV と Samsung TV Plus は日本向けに配信しておらず、日本から開くと少し映った後に地域制限の画面（「残念」「Så synd!」）が出て止まるため、最初から入れていません。';
  function bannedSrc(url, name, svc) {
    const u = String(url || ''), n = String(name || ''), v = String(svc || '');
    if (/pluto/i.test(v) || /(^|[\/.])pluto\.tv\b/i.test(u) || /jmp2\.uk\/plu-/i.test(u) || /pluto\s*tv/i.test(n)) return 'Pluto TV';
    if (/samsung/i.test(v) || /samsung|jmp2\.uk\/(stvp|sam)-/i.test(u) || /samsung\s*tv\s*plus/i.test(n)) return 'Samsung TV Plus';
    return '';
  }
  let bannedFast = [], favMoved = [];
  const RELAY_REASON = '中継サーバー（jmp2.uk）を通す配信です。中継サーバーは地域制限をすり抜ける仕組みのため使いません。';
  // 有料の局（ケーブル・衛星・有料配信の契約が必要な局）。無料の一覧に載っていても無断の再配信なので入れない
  const PAID_RE = new RegExp('^(' + [
    'espn\\d?', 'espn ?(news|u|2|deportes|plus|\\+)', 'hbo( \\w+)?', 'showtime( \\w+)?', 'starz( \\w+)?', 'cinemax', 'epix', 'mgm\\+?',
    'fox sports ?[12]', 'fs[12]', 'fox soccer plus', 'sky (sports|cinema|atlantic|one|showcase|max|comedy|crime|witness|nature|history|arts|documentaries)( [\\w+]+)*',
    'bein( sports?)?( [\\w]+)*', 'dazn( \\w+)?', 'bt sport ?\\d?', 'tnt sports? ?\\d?', 'nba tv', 'nfl network', 'nfl redzone', 'mlb network', 'nhl network',
    'golf channel', 'tennis channel', 'sec network', 'acc network', 'big ten network', 'eurosport ?\\d?', 'supersport( \\w+)*', 'premier sports ?\\d?',
    'tsn ?\\d?', 'sportsnet( \\w+)?', 'willow', 'movistar (deportes|liga|laliga|plus|\\+)( \\d)?', 'canal\\+ (sport|cinema|premier|foot)( \\d)?',
    'amc', 'fx', 'fxx', 'fxm', 'tnt', 'tbs', 'usa network', 'hgtv', 'food network', 'discovery( channel)?', 'animal planet', 'history( channel)?', 'a&e', 'lifetime',
    'hallmark (channel|movies (&|and) mysteries|family)', 'national geographic', 'nat geo( wild)?', 'cartoon network', 'disney (channel|junior|xd)', 'nickelodeon', 'nick jr\\.?',
    'mtv', 'vh1', 'comedy central', 'bravo', 'e!', 'syfy', 'paramount network', 'cnn', 'hln', 'msnbc', 'cnbc', 'fox news( channel)?', 'fox business( network)?',
    'tlc', 'travel channel', 'investigation discovery', 'freeform', 'bet', 'own', 'we tv', 'ifc', 'sundance ?tv', 'tcm', 'turner classic movies', 'oxygen'
  ].join('|') + ')( (east|west|hd|usa|us|uk|\\d))*$', 'i');
  // 名前の頭で分かる有料の局（ESPN・FOX Sports・Sky Sports など。無料の「ESPN8: The Ocho」は除く）
  const PAID_PREFIX = /^(espn(?!8)|fox sports(?! news)|fs[12]\b|sky sports|bein|dazn|tnt sports|big ten network|btn( hd)?$|sec network|acc network|nfl network|nfl redzone|cbs sports network|nba tv|mlb network|nhl network)/i;
  const PAID_REASON = '有料の局（ケーブルテレビ・衛星放送・有料配信の契約が必要な局）です。無料の一覧に載っていても、契約者向けの映像を無断で流している配信のため入れていません。';
  // 怪しい配信元（無断の再配信の集まりとして知られる所、IPアドレスだけの配信）
  const SHADY_HOST = /(^|\.)(omxx\.net|thestream\.cyou|vietanhtv\.top|stmify\.com|aynascope\.net|streamtp\d*\.|daddylive|thetvapp|tvpass\.org|moveonjoy\.com|fl\d*\.moveonjoy|cdn\d*\.iptvx|ustvgo|tvguide\.to)/i;
  function shadyReason(url) {
    let h = ''; try { h = new URL(url).hostname; } catch { return ''; }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':') || /^\[/.test(h)) return '配信アドレスが放送局の名前ではなくIPアドレス（' + h + '）だけで、正規の放送局の配信か確かめられません。無断の再配信の可能性があるため入れていません。';
    if (SHADY_HOST.test(h)) return '無断の再配信を集めた所として知られる配信元（' + h + '）のため入れていません。';
    return '';
  }
  const GEO_REASON = '地域制限（Geo-blocked）があり、その国の中からしか見られない局です（住所録に地域制限の印が付いています）。VPNや中継ですり抜ける形にはしていません。';
  function staticReason(url, attrs, labels, title, allowPluto) {
    const bs = allowPluto ? '' : bannedSrc(url, title);
    if (bs) return `配信元が${bs}です。${BANNED_REASON}`;
    { const t0 = String(title || '').replace(/\s*\((\d{3,4}[pi])\)/, '').trim(); if (PAID_RE.test(t0) || PAID_PREFIX.test(t0)) return PAID_REASON; }
    { const sr = shadyReason(url); if (sr) return sr; }
    if (/^https?:\/\/jmp2\.uk\//i.test(url)) return RELAY_REASON;
    if (labels.includes('Geo-blocked')) return GEO_REASON;
    if (/^(rtmp|rtsp|udp|rtp|mms|srt):/i.test(url)) return 'ブラウザで再生できない配信方式（' + url.split(':')[0].toUpperCase() + '）です。';
    if (/^http:\/\//i.test(url) && !ANDROID) return '暗号化されていない http:// の配信です。iPhoneのWebアプリ（https）からは安全上の理由で読み込めません（Android版では再生します）。';
    if (!/^https?:\/\//i.test(url)) return 'URLの形式が不正です。';
    if (attrs['http-referrer']) return '配信元が特別な「参照元（Referer: ' + attrs['http-referrer'] + '）」を要求しています。ブラウザからはこの情報を付けられないため直接見られません。';
    if (attrs['http-user-agent']) return '配信元が特別な「ブラウザ名（User-Agent）」を要求しています。ブラウザからは変更できないため直接見られません。';
    if (/\.mpd(\?|$)/i.test(url) || /format=mpd/i.test(url)) return 'DASH形式（.mpd）の配信です。このアプリの再生の仕組み（HLS）では再生できません。';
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
  // 再生リストに書かれた字幕の言語（LANGUAGE="en" など。無ければ NAME）
  function subLangsOf(txt) {
    const out = [];
    for (const l of txt.split(/\r?\n/)) {
      if (!/^#EXT-X-MEDIA:/.test(l) || !/TYPE=(SUBTITLES|CLOSED-CAPTIONS)/.test(l)) continue;
      const v = (l.match(/LANGUAGE="([^"]+)"/) || [])[1] || (l.match(/NAME="([^"]+)"/) || [])[1] || '';
      const k = v.trim(); if (k && !out.includes(k)) out.push(k);
    }
    return out;
  }
  async function probe(url) {
    try {
      const r = await tfetch(url, { cache: 'no-store' }, 5000);
      if (!r.ok) return { ok: false, r: `配信サーバーがエラーを返しました（HTTP ${r.status}）。配信が止まっているか、配信場所が変わっています。` };
      const txt = (await r.text()).slice(0, 200000);
      if (!txt.includes('#EXTM3U')) return { ok: false, r: '配信先が動画の再生リスト（HLS）ではない内容を返しました。配信が終了しているか、別のページに置き換わっています。' };
      if (!txt.includes('#EXT-X-STREAM-INF') && !txt.includes('#EXTINF')) return { ok: false, r: '再生リストの中に映像がありません（配信休止中）。' };
      const sub = /TYPE=SUBTITLES|TYPE=CLOSED-CAPTIONS|CLOSED-CAPTIONS="/.test(txt);
      const sl = subLangsOf(txt);
      if (txt.includes('#EXT-X-STREAM-INF')) {
        // 中の映像リストまで確かめ、実際に映像の区切りがあるかを見る
        const m = txt.split(/\r?\n/).map(l => l.trim()).find((l, i, a) => l && !l.startsWith('#') && i > 0 && a[i - 1].startsWith('#EXT-X-STREAM-INF'));
        if (m) {
          try {
            const vr = await tfetch(new URL(m, r.url || url).href, { cache: 'no-store' }, 5000);
            if (!vr.ok) return { ok: false, r: `映像の再生リストがエラーを返しました（HTTP ${vr.status}）。この地域では配信されていないか、配信が止まっています。` };
            const vt = (await vr.text()).slice(0, 200000);
            if (!vt.includes('#EXTINF')) return { ok: false, r: '映像の再生リストの中に映像がありません（この地域では配信されていないか、配信休止中）。' };
            if (vt.includes('#EXT-X-ENDLIST')) return { ok: false, r: '生放送ではなく、数秒で終わる映像でした。地域制限の画面（「残念」「Så synd!」など）が流れて止まる局と判断しました。' };
          } catch (e) { if (e instanceof TimeoutErr) return { ok: false, r: '映像の再生リストが5秒以内に届きませんでした（停止中か非常に遅い）。' }; }
        }
      }
      return sub ? { ok: true, sub: true, sl, sc: 1 } : { ok: true, sc: 1 };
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
      // 配信元が中身の読み込みを許可していない局：再生できたかと、端末が見つけた字幕だけを覚える
      const okRes = () => { const tr = [...(v.textTracks || [])].filter(x => x.kind === 'subtitles' || x.kind === 'captions'); const sl = [...new Set(tr.map(x => x.language || x.label).filter(Boolean))]; return tr.length ? { ok: true, sub: true, sl, sc: 1, cors: 1 } : { ok: true, sc: 1, cors: 1 }; };
      v.addEventListener('loadedmetadata', () => setTimeout(() => end(okRes()), 1500));
      v.addEventListener('playing', () => end(okRes()));
      v.addEventListener('error', () => end({ ok: false, r: '試しに再生したところ失敗しました：' + (MEDIA_ERR[v.error && v.error.code] || '原因不明のエラー') + '。' }));
      document.body.appendChild(v);
      v.src = url;
      const p = v.play(); if (p && p.catch) p.catch(() => {});
    }));
  }

  // 同じ局の予備の配信URL（Free-TV と iptv-org で URL が違う時）も確かめ、見れる方を使う
  async function probeAll(ch) {
    const r0 = await probe(ch.url);
    if (r0.ok || !ch.alts || !ch.alts.length) return r0;
    const reasons = [r0.r];
    for (const u of ch.alts) {
      if (bannedSrc(u, ch.name) || staticReason(u, {}, [], ch.name)) continue;
      const r = await probe(u);
      if (r.ok) return { ...r, alt: u };
      reasons.push(`予備の配信（${u}）：${r.r}`);
    }
    return { ok: false, r: reasons.join(' / ') };
  }
  const streamUrl = ch => (probeCache[ch.url] && probeCache[ch.url].alt) || ch.url;
  const inflight = new Map();
  function check(ch, force) {
    // 手で外した局は確かめない。自動で外した局（再生エラー・止まった）は6時間たったら確かめ直す
    { const rm = removed[ch.url]; if (rm && (!force || Date.now() - remLast(ch) < FAIL_TTL)) return Promise.resolve({ ok: false, r: rm.r, t: rm.at }); }
    const c = probeCache[ch.url];
    if (c && !force) return Promise.resolve(c);
    if (inflight.has(ch.url)) return inflight.get(ch.url);
    const p = probeAll(ch).catch(e => ({ ok: false, r: '確認中にエラー：' + ((e && e.message) || e) })).then(res => {
      const rec = { ok: !!res.ok, r: res.r || '', t: Date.now() };
      if (res.alt) rec.alt = res.alt;
      if (res.sub) rec.sub = 1;
      if (res.sl && res.sl.length) rec.sl = res.sl;
      if (res.sc) rec.sc = 1;
      if (res.cors) rec.cors = 1;
      { const o = probeCache[ch.url]; if (o && o.trx && rec.ok) rec.trx = o.trx; }
      probeCache[ch.url] = rec; saveProbe(); inflight.delete(ch.url);
      if (rec.ok) { delete runtimeFail[ch.url]; if (removed[ch.url]) { delete removed[ch.url]; save(REM_KEY, removed); renderRemoved(); scheduleReasons(); } }
      if (!rec.ok) scheduleReasons();
      return rec;
    });
    inflight.set(ch.url, p);
    return p;
  }
  // ---------- 「見れない局」として外した局（iPhoneに理由と日付を覚える。間違って外した時は戻せる） ----------
  // 手で外した局（manual）は戻すまで外したまま。再生エラー・止まったなど自動で外した局は、一時的な通信の不調かも
  // しれないので3日たったら自動で戻して確かめ直す（消えっぱなしにしない）。
  const REM_KEY = 'webtv-removed-v1', REM_AUTO_TTL = 3 * 24 * 3600e3;
  let removed = load(REM_KEY, {});
  try { localStorage.removeItem('webtv-pluto-geo-v1'); localStorage.removeItem('webtv-pluto-seed-v1'); } catch {}
  // 前の版で外した局（手で外した局を含む）は、記録（理由と日付）を残したまま普通の一覧に「見れなかった」の印で戻す
  for (const u in removed) if (removed[u].manual) removed[u].manual = false;
  const remReason = ch => removed[ch.url] ? removed[ch.url].r : '';
  function removeCh(ch, r, manual) {
    if (!ch) return;
    const old = removed[ch.url];
    removed[ch.url] = { n: ch.name, c: ch.countries[0] || '', r, at: Date.now(), manual: !!manual || !!(old && old.manual) };
    save(REM_KEY, removed); renderRemoved();
  }
  function restoreCh(url) {
    delete removed[url]; delete runtimeFail[url]; delete probeCache[url]; saveProbe(); save(REM_KEY, removed);
    renderRemoved(); scheduleReasons(); refreshLists(); renderFavs();
    // 戻した局はすぐ確かめ直し、見れれば一覧に出す
    const ch = chByUrl.get(url);
    if (ch) check(ch, true).then(() => { refreshLists(); renderFavs(); });
  }
  function renderRemoved() {
    const ents = Object.entries(removed).sort((a, b) => b[1].at - a[1].at);
    remKeys = ents.map(([u]) => u);
    if (!$('remList')) return;   // 「外した局」の一覧は画面に出さない
    $('remCount').textContent = `（${ents.length}局）`;
    $('remList').innerHTML = ents.length ? ents.map(([u, e], i) =>
      `<div class="remrow"><div><b>${esc(e.n)}</b>${e.c ? '（' + esc(countryJa(e.c)) + '）' : ''}<br><span class="sub">${fmtDate(e.at)}・${e.manual ? '手で外した' : '自動で外した（3日後に確かめ直し）'}</span></div><button type="button" data-restore="${i}">戻す</button></div>`).join('')
      : '<p class="sub">外した局はありません。</p>';
    remKeys = ents.map(([u]) => u);
  }
  let remKeys = [];
  const fmtDate = t => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const knownCh = ch => !!(probeCache[ch.url] || runtimeFail[ch.url] || remReason(ch) || ch.geo);
  const isOk = ch => !remReason(ch) && !runtimeFail[ch.url] && probeCache[ch.url] && probeCache[ch.url].ok;
  const failReason = ch => remReason(ch) || runtimeFail[ch.url] || (probeCache[ch.url] && !probeCache[ch.url].ok && probeCache[ch.url].r) || (ch.geo && !isOk(ch) ? ch.geo : '') || '';
  // 局の印：見れた（ok）・まだ確かめてない（unk）・見れなかった（ng）。手で外した局（hide）だけは一覧に出さない
  const remLast = ch => Math.max(removed[ch.url] ? removed[ch.url].at : 0, (probeCache[ch.url] && probeCache[ch.url].t) || 0);
  const isManual = ch => false;   // 外して隠す形はやめた（見れなかった局も一覧に出す）
  const chState = ch => isManual(ch) ? 'hide' : isOk(ch) ? 'ok' : failReason(ch) ? 'ng' : 'unk';
  const ST_JA = { ok: '見れた', unk: 'まだ確かめてない', ng: '見れなかった' };
  // ---------- 字幕の表記 ----------
  // 字幕未確認 / 字幕無し / 〇〇語字幕（複数なら全部）/ 翻訳不可
  function subLangJa(k, ch) {
    const code = String(k || '').trim();
    if (/^cc\d$/i.test(code) || !code) { const l = ch && ch.langs && ch.langs[0]; return l ? langJa(l) : ''; }
    try { if (langJaNames && /^[a-z]{2,3}(-[a-z0-9]+)*$/i.test(code)) { const j = langJaNames.of(code); if (j && j !== code) return j; } } catch {}
    const j = langJa(code); return j || code;
  }
  function subLabels(ch) {
    const pc = probeCache[ch.url];
    if (!pc || !pc.ok || !pc.sc) return ['字幕未確認'];
    const out = [];
    if (pc.sub) {
      const names = [...new Set((pc.sl && pc.sl.length ? pc.sl : ['']).map(k => subLangJa(k, ch)))];
      for (const n of names) out.push(n ? `${n.replace(/語$/, '')}語字幕` : '字幕あり（言語不明）');
    } else out.push('字幕無し');
    if (pc.trx || (!pc.sub && pc.cors)) out.push('翻訳不可');
    return out;
  }
  const subBadges = ch => subLabels(ch).concat([trLabel(ch)]).map(t => `<span class="badge sb${t === '翻訳不可' || t === '翻訳✕' ? ' sbx' : t.startsWith('翻訳○') ? ' sbo' : t === '字幕未確認' || t === '翻訳未確認' ? ' sbu' : t === '字幕無し' ? ' sbn' : ''}">${esc(t)}</span>`).join('');
  // ---------- 翻訳できるかの表記：翻訳○ 字幕 / 翻訳○ 音声 / 翻訳✕ / 翻訳未確認 ----------
  // 再生して実際に分かった結果は配信アドレスごとに7日覚える。それ以外は、確かめた配信の中身（字幕・音声を読めるか・言語）から決める
  const TRS_KEY = 'webtv-trs-v1', TRS_TTL = 7 * 24 * 3600e3;
  const trs = load(TRS_KEY, {});
  { const now = Date.now(); let ch = false; for (const u in trs) if (now - trs[u].t > TRS_TTL) { delete trs[u]; ch = true; } if (ch) save(TRS_KEY, trs); }
  // 音声認識（whisper-tiny）が聞き取れる言語（ISO 639-2/3）
  const ASR_LANGS = new Set('eng zho chi cmn yue deu ger spa rus kor fra fre jpn por tur pol cat nld dut ara arb swe ita ind hin fin vie heb ukr ell gre msa zsm may ces cze ron rum dan hun tam nor nob nno tha urd hrv bul lit lat mri mao mal cym wel slk slo tel fas pes per lav ben srp aze slv kan est ekk mkd mac bre eus baq isl ice hye arm nep npi mon khk bos kaz sqi alb swa swh glg mar pan sin khm sna yor som afr oci kat geo bel tgk snd guj amh yid lao uzb uzn fao hat pus tuk mlt san ltz mya bur bod tib tgl fil mlg asm tat haw lin hau bak jav sun'.split(' '));
  function trMark(ch, st) {
    if (!ch) return;
    const o = trs[ch.url]; if (o && o.s === st && Date.now() - o.t < 3600e3) return;
    trs[ch.url] = { s: st, t: Date.now() }; save(TRS_KEY, trs);
    showSubState(); if (openKey) renderChannelsSoon();
  }
  function trState(ch) {
    const r = trs[ch.url]; if (r && Date.now() - r.t < TRS_TTL) return r.s;
    const pc = probeCache[ch.url];
    if (!pc || !pc.ok || !pc.sc) return '';            // まだ確かめていない・確かめられなかった
    if (pc.sub) return 'sub';                           // 字幕がある：無料の翻訳（Google翻訳の公開窓口など）で日本語にできる
    if (pc.cors) return 'x';                            // 字幕が無く、配信元が音声の読み込みを許していない
    const code = langCodes[(ch.langs || [])[0]];
    if (!code) return '';                               // 言語が分からない：決めつけない
    return ASR_LANGS.has(code) ? 'asr' : 'x';
  }
  const trLabel = ch => ({ sub: '翻訳○ 字幕', asr: '翻訳○ 音声', x: '翻訳✕' })[trState(ch)] || '翻訳未確認';
  function showSubState() { const el = $('psub'); if (!el) return; el.innerHTML = current ? subBadges(current) : ''; }
  // ---------- 同じ局をまとめる ----------
  // 同じ国の中で、局名が同じ物（画質表示・国名表示の違いだけの物も含む）は1つにまとめる。国が違えば別の局。
  // 残すのは、見れた局 → https の局 → 画質の高い局 の順（見れたかどうかは確かめるたびに変わるので、出す時に選ぶ）
  const QUAL_WORD = /^(hd|sd|fhd|uhd|4k|8k|\d{3,4}[pi]|hq|lq)$/i;
  let dupGroups = new Map(), countryWords = new Set();
  function setCountryWords() {
    countryWords = new Set(['us', 'usa', 'uk', 'u.s.', 'u.s.a.', 'international', 'intl', 'global', 'world', 'worldwide']);
    for (const k in countryByName) { const c = countryByName[k]; countryWords.add(k.toLowerCase()); if (c[0]) countryWords.add(String(c[0]).toLowerCase()); }
    for (const c of countries) { countryWords.add(String(c.key).toLowerCase()); if (c.en) countryWords.add(String(c.en).toLowerCase()); if (c.code) countryWords.add(String(c.code).toLowerCase()); }
  }
  function dupName(ch) {
    if (ch._dn != null) return ch._dn;
    let n = String(ch.name || '').toLowerCase().replace(/\s*\[[^\]]*\]/g, ' ').trim();
    for (let i = 0; i < 6; i++) {
      const before = n;
      n = n.replace(/\s*[\(（]([^()（）]*)[\)）]\s*$/, (m, x) => { const w = x.trim().toLowerCase(); return QUAL_WORD.test(w) || countryWords.has(w) ? '' : m; });
      n = n.replace(/[\s\-–|:]+([\w.]+)\s*$/, (m, x) => (QUAL_WORD.test(x) || countryWords.has(x.toLowerCase())) && n.trim() !== x ? '' : m);
      n = n.trim(); if (n === before) break;
    }
    return (ch._dn = n.replace(/[^\p{L}\p{N}]+/gu, '') || String(ch.name || '').toLowerCase());
  }
  const dupKey = (ch, c) => (c || '') + '|' + dupName(ch);
  function buildDupGroups() {
    setCountryWords(); dupGroups = new Map();
    for (const ch of [...chs, ...adultChs]) { ch._dn = null; for (const c of (ch.countries.length ? ch.countries : [''])) { const k = dupKey(ch, c); if (!dupGroups.has(k)) dupGroups.set(k, []); dupGroups.get(k).push(ch); } }
  }
  const qualNum = ch => { const q = String(ch.quality || '').match(/(\d{3,4})/); if (q) return +q[1]; const n = ch.name.toLowerCase(); return /\b(4k|uhd)\b/.test(n) ? 2160 : /\bfhd\b/.test(n) ? 1080 : /\bhd\b/.test(n) ? 720 : /\bsd\b/.test(n) ? 480 : 0; };
  function pickRep(members) {
    if (members.length === 1) return members[0];
    return members.slice().sort((a, b) => ((chState(a) === 'ok' ? 0 : 1) - (chState(b) === 'ok' ? 0 : 1)) || ((/^https:/i.test(a.url) ? 0 : 1) - (/^https:/i.test(b.url) ? 0 : 1)) || (qualNum(b) - qualNum(a)) || (ST_RANK[chState(a)] - ST_RANK[chState(b)]) || (a.i - b.i))[0];
  }
  // 一覧を同じ局ごとに1つにする（cOf：その局をどの国として数えるか）
  function dedupe(list, cOf) {
    const inList = new Set(list), seen = new Set(), out = [];
    for (const ch of list) {
      const c = cOf(ch), k = dupKey(ch, c);
      if (seen.has(k)) continue; seen.add(k);
      const g = (dupGroups.get(k) || [ch]).filter(x => inList.has(x));
      out.push(pickRep(g.length ? g : [ch]));
    }
    return out;
  }
  const dispCountry = ch => ch.countries.includes('United States') ? 'United States' : (ch.countries[0] || '');
  // 同じ局としてまとめた仲間（どの国でも）
  function dupMembers(ch) { const set = new Set([ch]); for (const c of (ch.countries.length ? ch.countries : [''])) for (const x of dupGroups.get(dupKey(ch, c)) || []) if (x.countries.includes(c) || !c) set.add(x); return [...set]; }
  const isFavCh = ch => dupMembers(ch).some(x => favs.some(f => f.url === x.url));
  function stCount(list) { const n = { all: 0, ok: 0, unk: 0, ng: 0 }; for (const ch of list) { const s = chState(ch); if (s === 'hide') continue; n.all++; n[s]++; } return n; }
  const stLine = n => `候補${n.all}局・見れた${n.ok}・まだ${n.unk}・見れなかった${n.ng}`;
  // 確かめ直す時期が来たか（見れた局は12時間、見れなかった局は6時間）
  function needRecheck(ch) {
    if (isManual(ch)) return false;
    const rm = removed[ch.url]; if (rm) return Date.now() - remLast(ch) > FAIL_TTL;
    if (ch.geo && !probeCache[ch.url]) return false;   // 地域制限の印の局は確かめない
    return !!probeCache[ch.url] && isStale(probeCache[ch.url]);
  }

  // ---------- 画面: 国一覧 ----------
  function renderTopCountry() {
    const sel = $('topCountry'); if (!sel) return;
    const cur = openKey && openKey.startsWith('c:') ? openKey.slice(2) : '';
    sel.innerHTML = '<option value="">国を選ぶ</option>' + countries.filter(c => c.cands.length).map(c => `<option value="${esc(c.key)}">${esc(c.flag)} ${esc(c.ja)}（${stCount(dedupe(c.cands, () => c.key)).all}局）</option>`).join('');
    sel.value = cur;
  }
  function renderCountries() {
    renderTopCountry();
    const q = $('search').value.trim().toLowerCase();
    const html = countries.filter(c => c.cands.length).filter(c => !q || c.ja.toLowerCase().includes(q) || c.en.toLowerCase().includes(q) || c.code.toLowerCase() === q)
      .map(c => {
        const n = stCount(dedupe(c.cands, () => c.key));
        const cnt = `<span class="cnt">候補${n.all}局</span><span class="cnt st3"><b class="ok">見れた${n.ok}</b>・<b class="unk">まだ${n.unk}</b>・<b class="ng">見れなかった${n.ng}</b></span>`;
        return `<button type="button" data-c="${esc(c.key)}"><span class="flag">${esc(c.flag)}</span><span class="cn">${esc(c.ja)}${cnt}</span></button>`;
      }).join('');
    $('countryList').innerHTML = html || '<p class="muted">見つかりません。</p>';
    renderSummary();
  }

  function chItem(ch, sub) {
    const fav = isFavCh(ch);
    const logo = ch.logo ? `<img class="logo" src="${esc(ch.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : '<span class="logo"></span>';
    const playing = current && current.url === ch.url ? ' playing' : '';
    const st = chState(ch);
    const stb = st === 'hide' ? '' : `<span class="stb st-${st}">${st === 'unk' && inflight.has(ch.url) ? '確認中' : ST_JA[st]}</span>`;
    return `<div class="ch${playing} is-${st}"><button type="button" class="play" data-play="${ch.i}">${logo}<span><span class="nm">${stb}${esc(ch.name)}${subBadges(ch)}</span><span class="sub">${esc(chDesc(ch))}</span></span></button><button type="button" class="icon" data-fav="${ch.i}" aria-label="お気に入り">${fav ? '★' : '☆'}</button></div>`;
  }
  const subText = ch => [ch.show ? '専門局：' + (ch.full && ch.full.length > ch.show.length ? ch.full : ch.show) : (ch.origin ? '元の作品を放送する局' : ''), ch.via || '', [...ch.genres].filter(g => g !== 'single' || !ch.show).map(genreJa).join('・'), ch.quality, ch.part ? '放送時間限定あり' : ''].filter(Boolean).join(' · ') || 'ライブ';
  const countryJa = key => (countries.find(c => c.key === key) || { ja: key }).ja;

  // ---------- 探した作品・局の結果 ----------
  const AUTOSTAR_KEY = 'webtv-autostar-v1';
  let autoStarred = load(AUTOSTAR_KEY, []);
  function targetChannels(id) { return chs.filter(ch => (ch.targets || []).includes(id)); }
  function targetState(t) {
    const list = targetChannels(t.id);
    const nd = noDirect.filter(e => (e.t || []).includes(t.id));
    const bf = bannedFast.filter(e => (e.t || []).includes(t.id));
    const ok = list.filter(isOk), pending = list.filter(ch => !knownCh(ch));
    const bad = list.filter(ch => failReason(ch));
    const ex = exTargets.get(t.id) || [];
    return { list, nd, bf, ok, pending, bad, ex };
  }
  function targetLines(t) {
    const st = targetState(t);
    const lines = [];
    if (st.ok.length) lines.push('見れる局：' + st.ok.map(ch => `${ch.name}（${ch.via || '公開リスト'}・${countryJa(ch.countries[0])}）`).join('、'));
    if (st.pending.length) lines.push(`確認中：${st.pending.length}局`);
    for (const ch of st.bad) lines.push(`見れない：${ch.name}（${ch.via || '公開リスト'}・${countryJa(ch.countries[0])}）理由：${failReason(ch)}`);
    for (const e of st.nd) lines.push(`入れなかった：${e.n}（${e.svc}${e.c.length ? '・' + e.c.join('/') : ''}）理由：公式の直接の配信URLがなく、中継サーバーを通さないと再生できないため。`);
    for (const e of st.bf) lines.push(`外した：${e.n}（${e.svc}${e.c.length ? '・' + e.c.join('/') : ''}）理由：${BANNED_REASON}`);
    for (const e of st.ex) lines.push(`見つかったが入れなかった：${e.n}（${countryJa(e.c)}）理由：${e.r}`);
    if (!st.list.length && !st.nd.length && !st.bf.length && !st.ex.length) lines.push(`見つかりませんでした。理由：無料チャンネル（Pluto TV・Samsung TV Plus・Plex・Roku、専門局一覧の取得日 ${singleSaved ? new Date(singleSaved).toLocaleDateString('ja-JP') : '不明'}）と公開リスト（iptv-org の国別・分類別・言語別、Free-TV/IPTV）に、` + (t.kind === 'show' ? `「${t.en}」だけを流す専門局がありませんでした。` : `「${t.en}」という局がありませんでした。`) + (t.id === 'jeannie' ? '（スペイン語版の「Mi Bella Genio」は元の作品の代わりにしていません）' : ''));
    else if (!st.ok.length && !st.pending.length) lines.unshift('この端末（日本）から映像が出る局はありませんでした。');
    return { st, lines };
  }
  function targetReportText() {
    const rows = WebTVSingle.TARGETS.map(t => `■ ${t.ja}（${t.en}）\n` + targetLines(t).lines.map(l => '  ' + l).join('\n'));
    return `【探した作品・局の結果】\n${rows.join('\n')}`;
  }
  function renderTargets() {
    const el = $('targetList'); if (!el) return;
    // メイン画面には短い結果だけを出す（理由の全文は「エラー」ボタンの中）
    el.innerHTML = WebTVSingle.TARGETS.map(t => { const st = targetState(t);
      const n = stCount(st.list), out = st.nd.length + st.bf.length + st.ex.length;
      const txt = !st.list.length && !out ? '見つかりませんでした' : [n.all ? `一覧に${n.all}局（見れた${n.ok}・まだ${n.unk}・見れなかった${n.ng}）` : '', out ? `入れなかった${out}件` : ''].filter(Boolean).join('・');
      return `<div class="trow${st.ok.length ? ' ok' : ''}"><b>${esc(t.ja)}${t.fb ? `<span class="badge">アメフト・${t.fb === 'pro' ? 'プロ' : t.fb === 'college' ? '大学' : 'プロ／大学'}</span>` : ''}</b><span class="st">${esc(txt)}</span></div>`; }).join('');
  }
  // 探した作品の専門局は、見れる事が確認できたら最初の1回だけ自動で星を付ける（星を消したら二度と付けない）
  function autoStar() {
    let changed = false;
    for (const t of WebTVSingle.TARGETS) {
      if (!t.auto) continue;
      for (const ch of targetChannels(t.id)) {
        if (!isOk(ch) || !ch.show || autoStarred.includes(ch.url)) continue;
        autoStarred.push(ch.url); changed = true;
        if (!favs.some(f => f.url === ch.url)) favs.push({ url: ch.url, name: ch.name, country: ch.countries[0] });
      }
    }
    if (changed) { save(AUTOSTAR_KEY, autoStarred); save(FAV_KEY, favs); renderFavs(); }
  }
  // 探した作品・局だけは、開いた時に裏で確認する（数十局だけ）
  let targetGen = 0;
  function checkTargets() {
    const gen = ++targetGen;
    const list = [...new Set(WebTVSingle.TARGETS.flatMap(t => targetChannels(t.id)))].filter(ch => isStale(probeCache[ch.url]) && !runtimeFail[ch.url] && !remReason(ch));
    const worker = async () => { while (gen === targetGen && list.length) { const ch = list.shift(); await check(ch, true); renderTargetsSoon(); } };
    for (let i = 0; i < Math.min(6, list.length); i++) worker();
    renderTargets(); autoStar();
  }
  let rtTimer = 0;
  const renderTargetsSoon = () => { if (!rtTimer) rtTimer = setTimeout(() => { rtTimer = 0; renderTargets(); autoStar(); scheduleReasons(); }, 400); };

  // ---------- お気に入り ----------
  function renderFavs() {
    // 星の局も、同じ局は1つにまとめて出す（星は残す）
    const items = dedupe(favs.map(f => chByUrl.get(f.url)).filter(Boolean).filter(ch => !isManual(ch)), dispCountry);
    $('favList').innerHTML = items.map(ch => chItem(ch, countryJa(ch.countries[0]) + (ch.quality ? ' · ' + ch.quality : ''))).join('');
    $('favEmpty').hidden = true;
    // 星の局は、まとめた同じ局の仲間も確かめる（見れる方に入れ替えるため）
    for (const ch of [...new Set(items.flatMap(dupMembers))]) if ((needRecheck(ch) || !knownCh(ch)) && !inflight.has(ch.url)) check(ch, true).then(() => renderFavs());
  }
  // 星が付いていても Pluto TV・Samsung TV Plus の局なら外す。同じ番組を別の所で見れる局があれば、そちらに星を付ける
  function moveBannedFavs() {
    const keep = [], moved = [];
    for (const f of favs) {
      if (!bannedSrc(f.url, f.name)) { keep.push(f); continue; }
      const old = bannedFast.find(e => f.url.includes(e.id)) || null;
      const show = WebTVSingle.norm((old && (old.p || old.s)) || f.name.replace(/pluto\s*tv|samsung\s*tv\s*plus/ig, ''));
      const tg = old && old.t ? old.t : [];
      const alt = chs.find(ch => !bannedSrc(ch.url, ch.name) && !favs.some(x => x.url === ch.url) && !keep.some(x => x.url === ch.url) &&
        ((show && ch.show && WebTVSingle.norm(ch.full || ch.show) === show) || (tg.length && (ch.targets || []).some(t => tg.includes(t)) && ch.show)));
      if (alt) { keep.push({ url: alt.url, name: alt.name, country: alt.countries[0] }); moved.push(`・${f.name} → ${alt.name}（星を付け替えました）`); }
      else moved.push(`・${f.name} → 星を外しました（配信元が${bannedSrc(f.url, f.name)}のため。同じ番組を見れる別の局は見つかりませんでした）`);
    }
    if (moved.length) { favs = keep; save(FAV_KEY, favs); favMoved = favMoved.concat(moved); renderFavs(); scheduleReasons(); }
  }
  function toggleFav(ch) {
    // まとめた同じ局のどれかに星があれば星付き。外す時は仲間の星を全部外す
    const urls = new Set(dupMembers(ch).map(x => x.url));
    if (favs.some(f => urls.has(f.url))) favs = favs.filter(f => !urls.has(f.url)); else favs.push({ url: ch.url, name: ch.name, country: ch.countries[0] });
    save(FAV_KEY, favs);
    renderFavs(); if (openKey) renderChannels(); updateFavNow();
  }

  // ---------- 画面: 国の局一覧 / ジャンルの局一覧 ----------
  // openKey: 'c:<国>' または 'g:<ジャンル>'。国の画面では cvGenre でジャンルを絞れる
  let openKey = null, openGen = 0, cvGenre = '';
  let cvQuery = '';
  const matchQ = (ch, q) => !q || ch.name.toLowerCase().includes(q) || (ch.show || '').toLowerCase().includes(q);
  let cvStatus = 'all';
  let cvFb = '';   // スポーツの中の「アメフト」の切り替え：'' / fb（全部）/ pro（プロ）/ college（大学）
  const fbOf = ch => ch.fb || '';
  const fbMatch = (ch, f) => !f || (f === 'fb' ? !!fbOf(ch) : (fbOf(ch) === f || fbOf(ch) === 'both'));   // 一覧の切り替え：全部・見れた局だけ・まだ確かめてない局・見れなかった局（最初は「全部」）
  function viewChannels() {
    if (!openKey) return [];
    return dedupe(viewRaw(), viewCountryOf());
  }
  function viewRaw() {
    if (!openKey) return [];
    return viewAll().filter(ch => matchQ(ch, cvQuery) && chState(ch) !== 'hide');
  }
  function viewCountryOf() {
    if (openKey && openKey.startsWith('c:')) { const k = openKey.slice(2); return () => k; }
    return dispCountry;
  }
  function viewAll() {
    const [t, k] = [openKey.slice(0, 1), openKey.slice(2)];
    if (t === 'c') { const c = countries.find(x => x.key === k); return c ? c.cands.filter(ch => !cvGenre || ch.genres.has(cvGenre)) : []; }
    if (t === 'l') return chs.filter(ch => ch.langs && ch.langs.includes(k) && (!cvGenre || ch.genres.has(cvGenre)));
    if (k === 'fav') return favs.map(f => chByUrl.get(f.url)).filter(Boolean);
    if (k === 'adult') return adultChs;
    if (k === 'sports' && cvFb) return chs.filter(ch => ch.genres.has(k) && fbMatch(ch, cvFb));
    return chs.filter(ch => ch.genres.has(k));
  }
  function openCountry(key) { cvGenre = ''; cvStatus = 'all'; setQ(''); openView('c:' + key); }
  function setQ(q) { cvQuery = q.trim().toLowerCase(); $('cvSearch').value = q; }
  function openLang(name) { cvGenre = ''; cvStatus = 'all'; setQ(''); openView('l:' + name); }
  function openGenre(id, q) { cvStatus = 'all'; if (id !== 'sports') cvFb = ''; setQ(q || ''); openView('g:' + id); }
  const VIEW_KEY = 'webtv-view-v1';
  let viewTimer = 0;
  function saveView() { save(VIEW_KEY, openKey ? { k: openKey, g: cvGenre, fb: cvFb, q: $('cvSearch').value, y: window.scrollY } : { k: null, y: window.scrollY }); }
  window.addEventListener('scroll', () => { if (!viewTimer) viewTimer = setTimeout(() => { viewTimer = 0; if ($('playerBox').hidden) saveView(); }, 500); }, { passive: true });
  function openView(key, keepScroll) {
    openKey = key; const gen = ++openGen;
    { const sel = $('topCountry'); if (sel) sel.value = key.startsWith('c:') ? key.slice(2) : ''; }
    const t = key.slice(0, 1), k = key.slice(2);
    $('home').hidden = true; $('countryView').hidden = false;
    if (t === 'c') {
      const c = countries.find(x => x.key === k); if (!c) return goHome();
      $('cvTitle').textContent = `${c.flag} ${c.ja}`;
      const has = GENRES.filter(g => c.cands.some(ch => ch.genres.has(g.id)));
      $('cvChips').innerHTML = has.length ? [{ id: '', ja: 'すべて' }, ...has].map(g => `<button type="button" data-cg="${g.id}" class="${cvGenre === g.id ? 'on' : ''}">${esc(g.ja)}</button>`).join('') : '';
    } else if (t === 'l') {
      $('cvTitle').textContent = `🗣 ${langJa(k)}${langJa(k) !== k ? ' / ' + k : ''}の局（全部の国）`;
      const all = chs.filter(ch => ch.langs && ch.langs.includes(k));
      const has = GENRES.filter(g => all.some(ch => ch.genres.has(g.id)));
      $('cvChips').innerHTML = has.length ? [{ id: '', ja: 'すべて' }, ...has].map(g => `<button type="button" data-cg="${g.id}" class="${cvGenre === g.id ? 'on' : ''}">${esc(g.ja)}</button>`).join('') : '';
    } else {
      $('cvTitle').textContent = genreJa(k) + '（全部の国）';
      if (k === 'fav') { $('cvTitle').textContent = '★ お気に入り'; $('cvChips').innerHTML = ''; }
      else if (k === 'adult') { $('cvTitle').textContent = `AV（${dedupe(adultChs, dispCountry).length}局）`; $('cvChips').innerHTML = ''; }
      else $('cvChips').innerHTML = GENRES.map(g => `<button type="button" data-g="${g.id}" class="${k === g.id ? 'on' : ''}">${esc(g.ja)}</button>`).join('') +
        (k === 'sports' ? `<div class="fbchips">${[['', 'スポーツ全部'], ['fb', 'アメフト'], ['pro', 'アメフト（プロ）'], ['college', 'アメフト（大学）']].map(([v, t]) => `<button type="button" data-fb="${v}" class="${cvFb === v ? 'on' : ''}">${t}</button>`).join('')}</div>` : '');
      if (k === 'sports' && cvFb) $('cvTitle').textContent = { fb: 'アメフト', pro: 'アメフト（プロ）', college: 'アメフト（大学）' }[cvFb] + '（全部の国）';
    }
    if (location.hash !== '#c') history.pushState({ c: key }, '', '#c');
    if (!keepScroll) window.scrollTo(0, 0);
    renderChannels(); saveView();
    // まだ確認していない局を先に、前回の結果が古い局はその後に（古い結果でも先に一覧に出しておく）
    const list = viewChannels();
    // まとめた同じ局の仲間も確かめる（見れた局を残すため）。確かめるのは選んでいる国・分類だけ
    const all = viewRaw();
    const queue = [...list.filter(ch => !knownCh(ch)), ...all.filter(ch => !list.includes(ch) && !knownCh(ch)), ...all.filter(needRecheck), ...list.filter(ch => probeCache[ch.url] && probeCache[ch.url].ok && !probeCache[ch.url].sc && !needRecheck(ch))];
    const worker = async () => {
      while (gen === openGen && queue.length) {
        const ch = queue.shift();
        await check(ch, true);
        if (gen === openGen) renderChannelsSoon();
      }
    };
    for (let i = 0; i < Math.min(WORKERS, queue.length); i++) worker();
  }
  // 開いた時は、前に見ていた国・分類・一覧の位置のまま出す（印の切り替えは最初は「全部」）
  function restoreView() {
    const v = load(VIEW_KEY, null); if (!v) return;
    if (v.k) {
      const t = v.k.slice(0, 1), k = v.k.slice(2);
      if (t === 'c' && !countries.some(c => c.key === k)) return;
      cvGenre = v.g || ''; cvFb = v.fb || ''; cvStatus = 'all'; setQ(v.q || '');
      openView(v.k, true);
    }
    const y = v.y || 0; requestAnimationFrame(() => window.scrollTo(0, y)); setTimeout(() => window.scrollTo(0, y), 300);
  }
  let rcTimer = 0;
  const renderChannelsSoon = () => { if (!rcTimer) rcTimer = setTimeout(() => { rcTimer = 0; renderChannels(); }, 250); };
  // 日本から映像が出た局を先に、次にまだ確かめてない局、最後に見れなかった局
  const ST_RANK = { ok: 0, unk: 1, ng: 2, hide: 3 };
  const byState = (a, b) => (ST_RANK[chState(a)] - ST_RANK[chState(b)]) || a.name.localeCompare(b.name);
  function renderChannels() {
    if (!openKey) return;
    const isGenre = openKey.startsWith('g:') || openKey.startsWith('l:');
    const list = viewChannels();
    const n = stCount(list);
    const total = list.length, done = n.ok + n.ng;
    let excluded = 0;
    if (!isGenre && !cvGenre) { const c = countries.find(x => x.key === openKey.slice(2)); excluded = c ? c.excluded.length : 0; }
    $('cvBar').style.width = (total ? done / total * 100 : 100) + '%';
    $('cvProgress').hidden = done >= total;
    $('cvInfo').textContent = stLine(n) + (done < total ? '（確かめ中）' : '');
    $('cvStatus').innerHTML = [['all', `全部 ${n.all}`], ['ok', `見れた局だけ ${n.ok}`], ['unk', `まだ確かめてない局 ${n.unk}`], ['ng', `見れなかった局 ${n.ng}`]]
      .map(([k, t]) => `<button type="button" data-st="${k}" class="${cvStatus === k ? 'on' : ''}">${esc(t)}</button>`).join('');
    const shown = cvStatus === 'all' ? list : list.filter(ch => chState(ch) === cvStatus);
    let html;
    if (isGenre) {
      // ジャンル・言語でも国ごとに分けて出す（アメリカを先に）
      const by = new Map();
      for (const ch of shown) { const k = ch.countries.includes('United States') ? 'United States' : ch.countries[0]; if (!by.has(k)) by.set(k, []); by.get(k).push(ch); }
      const keys = [...by.keys()].sort((a, b) => ((b === 'United States') - (a === 'United States')) || countryJa(a).localeCompare(countryJa(b), 'ja'));
      html = keys.map(k => { const c = countries.find(x => x.key === k) || { flag: '', ja: k };
        return `<div class="ghead">${esc(c.flag)} ${esc(c.ja)}</div>` + by.get(k).sort(byState).map(ch => chItem(ch, subText(ch))).join(''); }).join('');
    } else {
      html = shown.slice().sort(byState).map(ch => chItem(ch, subText(ch))).join('');
    }
    $('chList').innerHTML = html || `<p class="muted">${cvStatus === 'all' ? '局がありません。' : '「' + ({ ok: '見れた局', unk: 'まだ確かめてない局', ng: '見れなかった局' }[cvStatus]) + '」はありません。'}</p>`;
  }
  function renderGenres() {
    $('genreList').innerHTML = GENRES.map(g => {
      const list = chs.filter(ch => ch.genres.has(g.id));
      const okN = list.filter(isOk).length;
      const known = list.filter(ch => knownCh(ch)).length;
      const cnt = known ? `見れる${okN}局${known < list.length ? '〜' : ''}` : `候補${list.length}`;
      return `<button type="button" data-g="${g.id}">${esc(g.ja)}<span class="cnt">${cnt}</span></button>`;
    }).join('');
  }
  // 言語で探す：英語を先に、その後は局の多い順
  let langAll = false;
  function renderLangs() {
    const cnt = new Map();
    for (const ch of chs) for (const l of ch.langs || []) cnt.set(l, (cnt.get(l) || 0) + 1);
    const names = [...cnt.keys()].sort((a, b) => ((b === 'English') - (a === 'English')) || cnt.get(b) - cnt.get(a));
    const show = langAll ? names : names.slice(0, 24);
    $('langList').innerHTML = show.map(n => {
      const list = chs.filter(ch => ch.langs && ch.langs.includes(n));
      const okN = list.filter(isOk).length, known = list.filter(knownCh).length;
      return `<button type="button" data-l="${esc(n)}">${esc(langJa(n))}<span class="cnt">${known ? `見れる${okN}局${known < list.length ? '〜' : ''}` : `候補${list.length}`}</span></button>`;
    }).join('') + (names.length > 24 ? `<button type="button" id="langMore" class="more">${langAll ? '少なく表示' : `ほかの言語も出す（全${names.length}言語）`}</button>` : '');
  }
  // メイン画面の最後に、国ごと・アメリカ・専門局の残った局の数を出す
  function renderSummary() {
    const el = $('summary'); if (!el) return;
    const line = (label, list) => {
      const n = stCount(list);
      const ts = list.map(ch => probeCache[ch.url] && probeCache[ch.url].t).filter(Boolean);
      const last = ts.length ? Math.max(...ts) : 0;
      return { label, n, ok: n.ok, known: n.ok + n.ng, last };
    };
    const fmt = r => `${r.label}：${stLine(r.n)}${r.last ? '（最後の確認 ' + fmtDate(r.last) + '）' : ''}`;
    const us = countries.find(c => c.key === 'United States');
    const rows = [];
    if (us) rows.push(fmt(line('🇺🇸 アメリカ合衆国', us.cands)));
    rows.push(fmt(line('1番組の専門局', chs.filter(ch => ch.genres.has('single')))));
    rows.push(fmt(line('探した局・元の作品を放送する局', chs.filter(ch => ch.station || ch.origin))));
    const per = countries.filter(c => c.cands.length && c.key !== 'United States').map(c => ({ c, r: line(`${c.flag} ${c.ja}`, c.cands) }))
      .filter(x => x.r.known).sort((a, b) => b.r.ok - a.r.ok);
    el.innerHTML = `<p class="sumtop">全体：${stLine(stCount(chs))}</p>` + rows.map(r => `<p>${esc(r)}</p>`).join('') +
      `<details${per.length ? '' : ' hidden'}><summary>確かめた国ごとの数（${per.length}か国）</summary>${per.map(x => `<p>${esc(fmt(x.r))}</p>`).join('')}</details>` +
      '';
  }
  function goHome() {
    openKey = null; openGen++;
    $('countryView').hidden = true; $('home').hidden = false;
    renderCountries(); renderGenres(); renderLangs(); renderFavs();
    { const sel = $('topCountry'); if (sel) sel.value = ''; } saveView();
  }

  // ---------- 再生 ----------
  let hls = null, current = null, playTimer = 0;
  function stopMedia() {
    trReset();   // 前の局の字幕と理由はすぐ消す
    clearTimeout(playTimer);
    if (hls) { try { hls.destroy(); } catch {} hls = null; }
    video.pause(); video.removeAttribute('src'); try { video.load(); } catch {}
  }
  // 再生の状態・エラーの理由は映像の上には出さず、映像の下に全文で出す（全文コピーできる）
  function vmsg(t, isErr) {
    $('vmsg').hidden = true;
    $('pInfoText').textContent = t || ''; $('pInfo').hidden = !t;
    $('pInfoCopy').hidden = true;
  }
  function play(ch) {
    if (rec && rec.ch !== ch) stopRec();
    stopMedia();
    current = ch;
    const wasHidden = $('playerBox').hidden;
    $('playerBox').hidden = false;
    document.body.classList.add('watching');
    if (wasHidden) window.scrollBy(0, $('playerBox').getBoundingClientRect().height);
    $('pname').textContent = ch.name;
    $('pcountry').textContent = ch.countries.map(countryJa).join('・') + (ch.quality ? ' · ' + ch.quality : '');
    showSubState();
    // 開いた局の字幕・翻訳の状態がまだ分からなければ、裏で確かめて表記を直す
    { const pc = probeCache[ch.url]; if ((!pc || !pc.sc || isStale(pc)) && !inflight.has(ch.url)) setTimeout(() => check(ch, true).then(() => { if (current === ch) showSubState(); if (openKey) renderChannelsSoon(); }), 1500); }
    updateFavNow();
    { const fr = failReason(ch), t = remLast(ch);
      vmsg(fr ? '読み込み中…（前に「見れなかった」局です。映像が出たら「見れた」に直します）' : '読み込み中…'); }
    wdOk = false;
    subSel = -1; $('subBtn').hidden = true; trReset();
    wdLastT = -1; wdStill = 0; wdPlayed = 0;
    video.muted = false; video.volume = 1;
    const fail = why => {
      if (current !== ch) return;
      runtimeFail[ch.url] = '再生しようとしたところ失敗しました：' + why;
      probeCache[ch.url] = { ok: false, r: runtimeFail[ch.url], t: Date.now() }; saveProbe();
      removeCh(ch, runtimeFail[ch.url], false);
      stopMedia(); dupFallbackSoon(ch);
      vmsg(''); addErr(`再生できなかった局：${ch.name}\n理由：${runtimeFail[ch.url]}\nURL：${ch.url}`);
      scheduleReasons(); refreshLists();
    };
    playTimer = setTimeout(() => fail('20秒待っても映像が始まりませんでした（配信停止中か非常に遅い）。'), 20000);
    if (NATIVE_HLS) {
      video.src = streamUrl(ch);
    } else if (HLSJS) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, renderTextTracksNatively: true, subtitleDisplay: false });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => setTimeout(autoSub, 50));
      hls.on(Hls.Events.ERROR, (_, d) => {
        if (!d.fatal) return;
        const msg = d.type === 'networkError' ? (d.response && d.response.code ? `通信エラー（HTTP ${d.response.code}）` : '通信エラー（接続できないかCORS制限）') : d.type === 'mediaError' ? '映像データを再生できません' : '再生エラー';
        fail(msg + '（' + d.details + '）。');
      });
      hls.loadSource(streamUrl(ch));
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
    removeCh(ch, runtimeFail[ch.url], false);
    stopMedia(); dupFallbackSoon(ch);
    vmsg(''); addErr(`再生できなかった局：${ch.name}\n理由：${runtimeFail[ch.url]}\nURL：${ch.url}`);
    scheduleReasons(); refreshLists();
  });
  // ---------- 同じ局の別の配信へ切り替える ----------
  // 重なっている局（同じ局名・同じ国）を開いて見れなかった時は、見れる方（見れた → まだ確かめてない → 前に見れなかった の順）へ自動で切り替える
  let fbTried = new Set();
  function dupFallbackSoon(ch) {
    if (!ch) return;
    fbTried.add(ch.url);
    const others = dupMembers(ch).filter(x => x !== ch && !fbTried.has(x.url) && !runtimeFail[x.url]);
    if (!others.length) return;
    const rank = x => (chState(x) === 'ok' ? 0 : chState(x) === 'unk' ? 1 : 2);
    const next = others.sort((a, b) => (rank(a) - rank(b)) || ((/^https:/i.test(a.url) ? 0 : 1) - (/^https:/i.test(b.url) ? 0 : 1)) || (qualNum(b) - qualNum(a)))[0];
    addErr(`「${ch.name}」が見れなかったので、同じ局の別の配信「${next.name}」に切り替えました。\nURL：${next.url}`);
    setTimeout(() => { if (current === ch) { fbTried.add(next.url); play(next); } }, 0);
  }
  // ---------- 途中で止まる局の見張り ----------
  // 少し映ってから止まる局（地域制限の「残念」画面など）は、見れた事にしない。止まったら理由を出して一覧から外す
  function stopFail(ch, why) {
    if (!ch || current !== ch) return;
    runtimeFail[ch.url] = why;
    probeCache[ch.url] = { ok: false, r: why, t: Date.now() }; saveProbe();
    removeCh(ch, why, false);
    stopMedia(); dupFallbackSoon(ch);
    vmsg(''); addErr(`途中で止まった局：${ch.name}\n理由：${why}\nURL：${ch.url}`);
    reasonsDirty = true; scheduleReasons(); refreshLists();
  }
  let wdLastT = -1, wdStill = 0, wdPlayed = 0, wdOk = false;
  // 開いて映像が3秒続けて進んだら「見れた」に直す（前に見れなかった局でも）
  function markOk(ch) {
    if (!ch || current !== ch) return;
    wdOk = true; vmsg('');
    const old = probeCache[ch.url] || {};
    probeCache[ch.url] = { ok: true, r: '', t: Date.now(), ...(old.alt ? { alt: old.alt } : {}), ...(old.sub ? { sub: 1 } : {}), ...(old.sl ? { sl: old.sl } : {}), ...(old.sc ? { sc: 1 } : {}), ...(old.cors ? { cors: 1 } : {}), ...(old.trx ? { trx: old.trx } : {}) }; saveProbe(); showSubState();
    delete runtimeFail[ch.url];
    if (removed[ch.url]) { delete removed[ch.url]; save(REM_KEY, removed); renderRemoved(); }
    reasonsDirty = true; scheduleReasons(); refreshLists();
  }
  video.addEventListener('ended', () => { if (current) stopFail(current, '再生を始めて少しで配信が終わりました。生放送が続かず、地域制限の画面（「残念」「Så synd!」など）で止められたと判断しました。'); });
  setInterval(() => {
    if (!current || video.paused || document.hidden) { wdStill = 0; return; }
    if (video.currentTime !== wdLastT) { if (wdLastT >= 0 && video.currentTime > wdLastT) wdPlayed++; wdLastT = video.currentTime; wdStill = 0; if (wdPlayed >= 3 && !wdOk) markOk(current); return; }
    if (++wdStill >= 15 && wdPlayed > 0) { wdStill = 0; stopFail(current, `再生を始めて約${wdPlayed}秒で映像が止まり、15秒たっても動きませんでした。地域制限の画面（「残念」「Så synd!」など）で止められたか、配信が止まったと判断しました。`); }
  }, 1000);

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
    if (current && probeCache[current.url]) { const pc = probeCache[current.url]; const sl = [...new Set(opts.map(o => o.lang).filter(x => x && x !== 'on'))];
      if (!pc.sub || (sl.length && !(pc.sl || []).length)) { pc.sub = 1; if (sl.length) pc.sl = sl; pc.sc = 1; saveProbe(); showSubState(); } }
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

  // ---------- 日本語訳（どの局でも使える。字幕があれば字幕を、無ければ音声を聞き取って訳す。無料・キー不要） ----------
  const TR_KEY = 'webtv-tr-v1';
  let trOn = load(TR_KEY, false), trTrack = null, trMode = '', trLast = null, trWait = 0;
  let cueTimer = 0, trRetryTimer = 0, trFullFails = 0;
  const trCache = new Map();
  // 元の言語：自動判定が最初。間違う時は手で選ぶ（英・西・仏・独・伊・葡・韓・中・露・アラビア語）
  const TRLANG_KEY = 'webtv-trlang-v1';
  const LANG_JA = { en: '英語', es: 'スペイン語', fr: 'フランス語', de: 'ドイツ語', it: 'イタリア語', pt: 'ポルトガル語', ko: '韓国語', zh: '中国語', ru: 'ロシア語', ar: 'アラビア語' };
  let trLang = load(TRLANG_KEY, 'auto'); if (trLang !== 'auto' && !LANG_JA[trLang]) trLang = 'auto';
  // 字幕の言語名（en-US, por, ara など）を2文字にそろえる
  const LANG3 = { eng: 'en', spa: 'es', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it', por: 'pt', kor: 'ko', chi: 'zh', zho: 'zh', rus: 'ru', ara: 'ar', jpn: 'ja' };
  function normLang(l) { l = String(l || '').toLowerCase().split(/[-_]/)[0]; return LANG3[l] || (l.length === 2 ? l : ''); }
  // 文字の種類からおおまかに判定（アラビア文字・ハングル・キリル文字・漢字）
  function guessLang(t) {
    if (/[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/.test(t)) return 'ar';
    if (/[\uac00-\ud7af\u1100-\u11ff]/.test(t)) return 'ko';
    if (/[\u0400-\u04ff]/.test(t)) return 'ru';
    if (/[\u4e00-\u9fff]/.test(t) && !/[\u3040-\u30ff]/.test(t)) return 'zh';
    return '';
  }
  function effLang(trackLang, text) { return trLang !== 'auto' ? trLang : (normLang(trackLang) || guessLang(text) || ''); }
  const trModelNoted = new Set();
  function trClearX(ch) { const pc = ch && probeCache[ch.url]; if (pc && pc.trx) { delete pc.trx; saveProbe(); showSubState(); } }
  const trFail = {};   // 翻訳できない局 url -> 理由（全文をメイン画面に出す）
  let asrMod = null;
  // 映像の上に出すのは日本語字幕だけ。どんな時も8秒たったら必ず消す（出っ放しにしない）
  let trHideTimer = 0;
  function trShow(text) {
    const el = $('trText');
    clearTimeout(trHideTimer);
    if (!text || !trOn || !current) { el.hidden = true; el.innerHTML = ''; return; }
    el.className = 'trtext';
    el.innerHTML = `<span>${esc(text)}</span>`; el.hidden = false;
    trHideTimer = setTimeout(() => { el.hidden = true; el.innerHTML = ''; }, 8000);
  }
  // 字幕の表示：最低4秒、長い文は文字数に応じて最長8秒。次が来ても今の字幕は最低時間まで出し、順番待ちにする
  const capQ = []; let capCur = '', capAt = 0, capMin = 0, capTimer = 0;
  const capDur = t => Math.min(8000, Math.max(4000, 2500 + t.length * 110));
  function splitCap(t) {
    // 2行に収まる長さ（約44文字）ごとに、文の切れ目で分ける
    const parts = t.replace(/\s+/g, ' ').split(/(?<=[。！？!?])\s*/).filter(Boolean);
    const out = []; let cur = '';
    for (const p of parts) { if ((cur + p).length > 44 && cur) { out.push(cur); cur = p; } else cur += p; }
    if (cur) out.push(cur);
    return out.flatMap(x => x.length > 60 ? x.match(/.{1,44}/g) : [x]);
  }
  function capPush(text) {
    for (const t of splitCap(String(text || '').trim())) {
      if (!t || t === capCur || capQ[capQ.length - 1] === t) continue;
      capQ.push(t);
    }
    if (capQ.length > 6) capQ.splice(0, capQ.length - 6);
    capPump();
  }
  function capPump() {
    clearTimeout(capTimer);
    const left = capCur ? capMin - (Date.now() - capAt) : 0;
    if (left > 0) { capTimer = setTimeout(capPump, left); return; }
    if (capQ.length) { capCur = capQ.shift(); capAt = Date.now(); capMin = capDur(capCur); trShow(capCur); capTimer = setTimeout(capPump, capMin); }
    else if (capCur) { capCur = ''; trShow(''); }
  }
  function capReset() { capQ.length = 0; capCur = ''; clearTimeout(capTimer); trShow(''); }
  let noteTimer = 0;
  // 日本語訳の案内（準備中など）は映像の下に出す。映像の上には出さない
  function trNote(msg) {
    if (!trOn || !current) return;
    $('trNote').textContent = msg; $('trNote').hidden = !msg; clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { $('trNote').hidden = true; $('trNote').textContent = ''; }, 8000);
  }
  function trNoteClear() { clearTimeout(noteTimer); $('trNote').hidden = true; $('trNote').textContent = ''; }
  function trSetFail(ch, reason, soft) {
    if (!ch) return;
    trFail[ch.url] = reason; scheduleReasons();
    if (probeCache[ch.url] && !probeCache[ch.url].trx) { probeCache[ch.url].trx = 1; saveProbe(); showSubState(); if (openKey) renderChannelsSoon(); }
    if (current === ch && trOn) {
      // soft：字幕の翻訳だけ失敗した時。理由は映像の下に全文で出す
      if (!soft) capReset();   // 理由は映像の上には出さず、下に全文で出す
      showTrInfo(ch);
    }
  }
  // 再生中の局の「日本語訳ができない理由」を映像の下に全文で出す（全文コピーできる。映像は止めない）
  function showTrInfo(ch) { $('trInfo').hidden = true; renderErrPanel(); }
  function showTrInfoOld(ch) {
    const r = ch && trFail[ch.url];
    $('trInfo').hidden = !(r && trOn && current === ch);
    if (r) $('trInfoText').textContent = `日本語訳ができない理由（${ch.name}）：${r}`;
  }
  async function copyText(t, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch {}
    if (!ok) { try { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch {} }
    btn.textContent = ok ? 'コピーしました' : 'コピーできませんでした';
    setTimeout(() => { btn.textContent = '全文コピー'; }, 3000);
  }
  async function copyTrInfo() {
    const t = $('trInfoText').textContent; let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch {}
    if (!ok) { try { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch {} }
    $('trInfoCopy').textContent = ok ? 'コピーしました' : 'コピーできませんでした';
    setTimeout(() => { $('trInfoCopy').textContent = '全文コピー'; }, 3000);
  }
  // 字幕の切り替わりの知らせが来ない端末もあるので、0.4秒ごとにも確かめる
  setInterval(() => { if (trOn && trTrack && !video.paused) onCue(); }, 400);
  function trReset() {
    trLast = null; if (trWait > 0) clearInterval(trWait); trWait = 0;
    clearTimeout(cueTimer); clearTimeout(trRetryTimer); trRetryTimer = 0; trFullFails = 0;
    $('trInfo').hidden = true; $('trInfoText').textContent = ''; trNoteClear();
    if (trTrack) { trTrack.removeEventListener('cuechange', onCue); trTrack = null; }
    if (asrMod) asrMod.stop();
    try { localStorage.removeItem('webtv-asr-loading'); } catch {}   // 自分で閉じた時は「落ちた」とみなさない
    trMode = '';
    capReset();
  }
  function updateTrBtn() { const b = $('trBtn'); b.textContent = trOn ? '日本語訳：オン' : '日本語訳：オフ'; b.classList.toggle('on', trOn); }
  function toggleTr() {
    trOn = !trOn; save(TR_KEY, trOn); updateTrBtn();
    if (trOn) trAttach(true); else { trReset(); if (subSel >= 0) applySub(subSel); }
  }
  // 端末内の翻訳モデルがまだ入っていない言語：映像は止めず、入れ方の案内を出す（その間は無料のネット翻訳を使う）
  function noteModel(lang, av) {
    const k = lang + av; if (trModelNoted.has(k)) return; trModelNoted.add(k);
    const name = LANG_JA[lang] || lang;
    trNote(av === 'downloading'
      ? `端末内の翻訳モデル（${name}→日本語）を入れています。入るまではネットの無料翻訳で訳します。`
      : `端末内の翻訳モデル（${name}→日本語）はまだ入っていません。今はネットの無料翻訳で訳します。入れるには、言語の選択で「${name}」を選んでください。`);
  }
  // 手で言語を選んだ時：端末内の翻訳モデルが入れられる状態なら、ここで入れ始める（選ぶ操作がきっかけとして必要なため）
  async function installModel(lang) {
    try {
      if (!window.Translator || !Translator.availability || !lang) return;
      const opt = { sourceLanguage: lang, targetLanguage: 'ja' };
      const av = await Translator.availability(opt);
      if (av !== 'downloadable') return;
      trNote(`端末内の翻訳モデル（${LANG_JA[lang]}→日本語）を入れ始めました。入るまではネットの無料翻訳で訳します。`);
      Translator.create(opt).catch(() => {});
    } catch {}
  }
  function setTrLang(v) {
    trLang = LANG_JA[v] ? v : 'auto'; save(TRLANG_KEY, trLang);
    installModel(trLang === 'auto' ? '' : trLang);
    trLast = null;
    if (!trOn || !current) return;
    if (trMode === 'speech' && asrMod) { asrMod.stop(); trMode = ''; startSpeech(current); }
    else if (trMode === 'sub') onCue();
  }
  $('trLang').value = trLang;
  $('trLang').addEventListener('change', e => setTrLang(e.target.value));
  function textTracksList() { const out = []; for (let i = 0; i < video.textTracks.length; i++) { const t = video.textTracks[i]; if (t.kind === 'subtitles' || t.kind === 'captions') out.push(t); } return out; }
  function trAttach(userAction) {
    if (!trOn || !current) return;
    let list = textTracksList();
    if (!list.length && hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      hls.subtitleDisplay = false; hls.subtitleTrack = subSel >= 0 ? subOptions()[subSel].i : 0;
      list = textTracksList();
    }
    if (!list.length) {
      // 字幕が無い局：映像が安定して再生されるまで待ち、それでも字幕が無ければ音声を聞き取って訳す
      if (trMode) return;
      waitSpeech(current);
      return;
    }
    clearInterval(trWait); trWait = 0;
    if (trMode === 'speech' && asrMod) { asrMod.stop(); }
    // 自分で選んだ字幕があればそれを、なければ日本語以外の最初の字幕を訳す
    const sel = subSel >= 0 ? list.find(t => t.mode === 'showing') : null;
    const t = sel || list.find(x => !/^(ja|jpn)/i.test(x.language)) || list[0];
    if (trTrack === t) return;
    if (trTrack) trTrack.removeEventListener('cuechange', onCue);
    trTrack = t; trMode = 'sub'; trLast = null;
    for (const x of list) if (x !== t && x.mode === 'showing') x.mode = 'disabled';
    t.mode = 'hidden';                  // 元の字幕は隠し、日本語だけを出す
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) hls.subtitleDisplay = false;
    t.addEventListener('cuechange', onCue);
    trNote('日本語訳：字幕を訳して出します。');
    onCue();
  }
  // 音声認識の読み込み中にアプリが落ちた時の目印。次に開いた時に見つけたら、この版では音声認識を使わない
  const ASR_LOADING = 'webtv-asr-loading', ASR_CRASH = 'webtv-asr-crash';
  let asrBlocked = '';
  try {
    const lf = localStorage.getItem(ASR_LOADING);
    if (lf) { localStorage.removeItem(ASR_LOADING); if (lf === VERSION) localStorage.setItem(ASR_CRASH, VERSION); }
    if (localStorage.getItem(ASR_CRASH) === VERSION) asrBlocked = '前回、音声認識の読み込み中にアプリが落ちました。映像を守るため、この版（v' + VERSION + '）では字幕のない局の音声認識を止めています。字幕のある局の日本語訳は使えます。';
  } catch {}
  const STABLE_SEC = 12;   // 映像がこの秒数続けて止まらずに再生できてから読み込む
  let stableN = 0, lastT = -1;
  video.addEventListener('waiting', () => { stableN = 0; });
  video.addEventListener('stalled', () => { stableN = 0; });
  // 映像が重い（止まっている・読み込み待ち・コマ落ちが増えている）間は、音声認識の読み込みを止めて映像を先にする
  let dropLast = 0, dropAt = 0;
  function videoBusy() {
    if (video.paused || video.readyState < 3 || video.seeking) return true;
    try {
      const q = video.getVideoPlaybackQuality && video.getVideoPlaybackQuality();
      if (q) { const d = q.droppedVideoFrames || 0; if (d - dropLast > 5) dropAt = Date.now(); dropLast = d; }
    } catch {}
    return Date.now() - dropAt < 3000;
  }
  async function declaredSubs(ch) {
    const pc = probeCache[ch.url];
    if (pc && pc.sub) return true;
    try {
      const r = await tfetch(streamUrl(ch), { cache: 'no-store' }, 5000);
      if (r.ok) return /TYPE=SUBTITLES|TYPE=CLOSED-CAPTIONS|CLOSED-CAPTIONS="/.test((await r.text()).slice(0, 200000));
    } catch {}
    return false;
  }
  async function waitSpeech(ch) {
    if (trWait) return;
    if (asrBlocked) { trSetFail(ch, asrBlocked); return; }
    stableN = 0; lastT = -1;
    trWait = -1;
    const subs = await declaredSubs(ch);
    if (current !== ch || !trOn) { trWait = 0; return; }
    if (subs) {
      // 字幕がある局は字幕の翻訳だけを使う（音声認識は読み込まない）。字幕が届くのを待つ
      trWait = 0; trNote('日本語訳：字幕が届くのを待っています…'); return;
    }
    trNote('日本語訳：映像が安定してから、音声を聞き取る準備をします…');
    trWait = setInterval(() => {
      if (current !== ch || !trOn || trMode) { clearInterval(trWait); trWait = 0; return; }
      if (textTracksList().length) { clearInterval(trWait); trWait = 0; trAttach(false); return; }
      if (videoBusy() || video.currentTime === lastT) { stableN = 0; lastT = video.currentTime; return; }
      lastT = video.currentTime;
      if (++stableN >= STABLE_SEC) { clearInterval(trWait); trWait = 0; startSpeech(ch); }
    }, 1000);
  }
  async function startSpeech(ch) {
    trMode = 'speech';
    try {
      asrMod = asrMod || await import('./asr.js');
    } catch (e) { trMode = ''; return trSetFail(ch, '音声を聞き取る仕組みを読み込めませんでした（' + ((e && e.message) || e) + '）。'); }
    if (current !== ch || !trOn) { trMode = ''; return; }
    try { localStorage.setItem(ASR_LOADING, VERSION); } catch {}
    const done = () => { try { localStorage.removeItem(ASR_LOADING); } catch {} };
    asrMod.start(streamUrl(ch), {
      busy: videoBusy,
      lang: () => (trLang === 'auto' ? '' : trLang),
      onReady: done,
      onStatus: m => { if (current === ch && trOn) trNote(m); },
      onText: async text => {
        if (current !== ch || !trOn) return;
        let ja = text;
        try { ja = await translate(text, effLang('', text)); } catch {}
        if (current === ch && trOn) { capPush(ja); trClearX(ch); trMark(ch, 'asr'); if (trFail[ch.url]) { delete trFail[ch.url]; scheduleReasons(); } }
      },
      onFail: reason => { done(); if (current === ch) { trMode = ''; trSetFail(ch, reason); if (!(probeCache[ch.url] || {}).sub) trMark(ch, 'x'); } }
    });
  }
  // 字幕が変わるたびにすぐ訳すと、少しずつ増える字幕（放送字幕CC）で翻訳先に何度も頼んで断られるので、
  // 字幕が落ち着いてから（文の終わりなら0.15秒、それ以外は0.7秒）1回だけ訳す
  function onCue() {
    if (!trTrack || !trOn) return;
    const cues = trTrack.activeCues ? [...trTrack.activeCues] : [];
    const raw = cues.map(c => (c.text || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')).join(' ').replace(/\s+/g, ' ').trim();
    if (raw === trLast) return;
    trLast = raw;
    if (!raw) return;   // 字幕の切れ目では消さない（表示時間のきまりで消す）
    const ch = current, lang = effLang(trTrack.language, raw);
    clearTimeout(cueTimer);
    cueTimer = setTimeout(() => sendCue(raw, lang, ch), /[.!?。！？」"]$/.test(raw) ? 150 : 700);
  }
  async function sendCue(raw, lang, ch, force) {
    if (current !== ch || !trOn) return;
    // 映像の上には日本語字幕だけを出す（訳せなかった元の字幕は出さない）
    try {
      const ja = await translate(raw, lang, force);
      if (current === ch && trOn) { capPush(ja); trOk(ch); trMark(ch, 'sub'); }
    } catch (e) {
      if (current !== ch || !trOn) return;
      if (e && e.cooling) { if (!trRetryTimer) scheduleTrRetry(ch, raw, e.wait || 5000); return; }   // 全部休ませ中：頼まずに再挑戦を待つ
      trAllFailed(ch, raw, lang, e);
    }
  }
  function trOk(ch) {
    trFullFails = 0; clearTimeout(trRetryTimer); trRetryTimer = 0; trClearX(ch);
    if (trFail[ch.url]) { delete trFail[ch.url]; scheduleReasons(); $('trInfo').hidden = true; }
  }
  // 全部の翻訳先が失敗した時：少し待ってから、最新の字幕で自動でもう一度試す（5→10→20→40→60秒）。
  // 2回続けて全部失敗した時だけ、理由を全文で出す（映像は止めない）
  function trAllFailed(ch, raw, lang, e) {
    trFullFails++;
    const wait = Math.min(60000, 5000 * Math.pow(2, trFullFails - 1));
    if (trFullFails >= 2) trSetFail(ch, `翻訳先がすべてつながりませんでした。${Math.round(wait / 1000)}秒後に自動でもう一度試します。\n${(e && e.message) || e}`, true);
    scheduleTrRetry(ch, raw, wait);
  }
  function scheduleTrRetry(ch, raw, wait) {
    clearTimeout(trRetryTimer);
    trRetryTimer = setTimeout(() => {
      trRetryTimer = 0;
      if (current !== ch || !trOn || trMode !== 'sub') return;
      const cur = trLast || raw;
      sendCue(cur, effLang(trTrack && trTrack.language, cur), ch, true);   // 再挑戦では休ませ中の翻訳先も試す
    }, wait);
  }

  // ---------- 翻訳先（どれも無料・キー不要）。1つつながらなければ次へ切り替える ----------
  // つながらなかった翻訳先は、しばらく（15秒→30秒→…最長5分）休ませて、字幕のたびに失敗を繰り返さない
  const enc = encodeURIComponent;
  const slOf = (lang, text) => !lang ? 'auto' : (lang === 'zh' ? 'zh-CN' : lang);
  async function getJson(url, ms) {
    let r;
    try { r = await tfetch(url, { cache: 'no-store' }, ms || 6000); }
    catch (e) { throw new Error(e instanceof TimeoutErr ? '応答がありません（6秒）' : '接続できません（通信が切れているか、接続を断られました）'); }
    if (!r.ok) throw new Error(r.status === 429 ? '頼む回数が多すぎると断られました（HTTP 429）' : `エラーが返りました（HTTP ${r.status}）`);
    try { return await r.json(); } catch { throw new Error('返事の形が読めませんでした'); }
  }
  const TR_ENGINES = [
    { id: 'g1', name: 'Google翻訳の公開窓口1（translate.googleapis.com）', run: async (t, l) => {
      const j = await getJson(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${slOf(l)}&tl=ja&dt=t&q=${enc(t)}`);
      return (j[0] || []).map(x => x && x[0]).filter(Boolean).join(''); } },
    { id: 'g2', name: 'Google翻訳の公開窓口2（translate.googleapis.com/t）', run: async (t, l) => {
      const j = await getJson(`https://translate.googleapis.com/translate_a/t?client=gtx&sl=${slOf(l)}&tl=ja&q=${enc(t)}`);
      const x = Array.isArray(j) ? j[0] : j; return Array.isArray(x) ? x[0] : x; } },
    { id: 'g3', name: 'Google翻訳の公開窓口3（clients5.google.com）', run: async (t, l) => {
      const j = await getJson(`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${slOf(l)}&tl=ja&q=${enc(t)}`);
      const x = Array.isArray(j) ? j[0] : j; return Array.isArray(x) ? x[0] : (typeof x === 'string' ? x : (j && j.sentences ? j.sentences.map(s => s.trans || '').join('') : '')); } },
    { id: 'mm', name: 'MyMemory（api.mymemory.translated.net）', run: async (t, l) => {
      const src = l === 'zh' ? 'zh-CN' : (l || guessLang(t) || 'en');
      const j = await getJson(`https://api.mymemory.translated.net/get?langpair=${enc(src + '|ja')}&q=${enc(t.slice(0, 480))}`);
      const out = j && j.responseData && j.responseData.translatedText;
      if (!out || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out) || (j.responseStatus && +j.responseStatus !== 200)) throw new Error('無料で使える量を超えたか、訳せませんでした（' + (j.responseDetails || j.responseStatus || '') + '）');
      return out; } },
    { id: 'lv', name: 'Lingva（lingva.ml ほか）', run: async (t, l) => {
      let last = null;
      for (const h of ['lingva.ml', 'lingva.lunar.icu', 'translate.plausibility.cloud']) {
        try { const j = await getJson(`https://${h}/api/v1/${slOf(l)}/ja/${enc(t)}`, 5000); if (j && j.translation) return j.translation; }
        catch (e) { last = e; }
      }
      throw last || new Error('訳が返りませんでした'); } },
  ];
  const engState = {};   // id -> { until, fails, err }
  const trInflight = new Map();
  let devTr = null, devTrLang = '';
  async function translate(text, lang, force) {
    if (/^(ja|jpn)/i.test(lang || '') || /[\u3040-\u30ff]/.test(text)) return text;
    const key = (lang || 'auto') + '|' + text;
    if (trCache.has(key)) return trCache.get(key);            // 同じ字幕は覚えた訳を使い回す
    if (trInflight.has(key)) return trInflight.get(key);      // 同じ字幕を同時に2回頼まない
    const p = (async () => {
      let out = null;
      // 1) Chrome等の端末内翻訳（無料・オフライン）。翻訳データが既にある時だけ使う
      try {
        if (window.Translator && lang && Translator.availability) {
          const opt = { sourceLanguage: lang.slice(0, 2), targetLanguage: 'ja' };
          const av = await Promise.race([Translator.availability(opt), new Promise(r => setTimeout(() => r('timeout'), 1500))]);
          if (av === 'downloadable' || av === 'downloading') noteModel(lang, av);
          if (av === 'available') {
            if (!devTr || devTrLang !== lang) { devTr = await Promise.race([Translator.create(opt), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), 3000))]); devTrLang = lang; }
            out = await Promise.race([devTr.translate(text), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), 3000))]);
          }
        }
      } catch { devTr = null; }
      // 2) ネットの無料の翻訳先を順番に。1つ失敗したら次へ
      const errs = []; let tried = 0, soonest = Infinity;
      if (!out) {
        const now = Date.now();
        for (const en of TR_ENGINES) {
          const st = engState[en.id] || (engState[en.id] = { until: 0, fails: 0, err: '' });
          if (st.until > now && !force) { errs.push(`・${en.name}：休ませ中（前回の失敗：${st.err}）`); soonest = Math.min(soonest, st.until - now); continue; }
          tried++;
          try {
            const r = await en.run(text, lang);
            if (!r || typeof r !== 'string') throw new Error('訳が空でした');
            out = r; st.fails = 0; st.until = 0; st.err = '';
            break;
          } catch (e) {
            st.fails++; st.err = (e && e.message) || String(e);
            st.until = Date.now() + Math.min(300000, 15000 * Math.pow(2, st.fails - 1));
            errs.push(`・${en.name}：${st.err}`);
          }
        }
      }
      if (!out) {
        const err = new Error('試した翻訳先と結果：\n' + errs.join('\n'));
        if (!tried) { err.cooling = true; err.wait = Math.max(3000, Math.min(60000, soonest)); }
        throw err;
      }
      if (trCache.size > 800) trCache.delete(trCache.keys().next().value);
      trCache.set(key, out);
      return out;
    })();
    trInflight.set(key, p);
    try { return await p; } finally { trInflight.delete(key); }
  }
  video.textTracks.addEventListener('addtrack', () => setTimeout(() => trAttach(false), 120));
  video.addEventListener('playing', () => setTimeout(() => trAttach(false), 300));
  updateTrBtn();

  function refreshLists() { if (openKey) renderChannels(); else { renderFavs(); renderCountries(); renderGenres(); renderLangs(); } }
  function closePlayer() { $('trInfo').hidden = true; vmsg(''); setPseudoFs(false); trReset(); if (rec) stopRec(); stopMedia(); current = null; $('playerBox').hidden = true; document.body.classList.remove('watching'); vmsg(''); refreshLists(); restorePos(); if (reasonsDirty) scheduleReasons(); }
  // 局を選んだ時の一覧の位置を覚え、閉じたら同じ位置（選んだ局が見える所）へ戻す
  let returnPos = null;
  function rememberPos(btn) {
    const item = btn.closest('.ch');
    returnPos = { y: window.scrollY, idx: btn.dataset.play, top: item ? item.getBoundingClientRect().top : null, view: openKey, inFav: !!btn.closest('#favList') };
  }
  function restorePos() {
    const p = returnPos; returnPos = null;
    if (!p || p.view !== openKey) return;
    requestAnimationFrame(() => {
      const scope = openKey ? $('chList') : (p.inFav ? $('favList') : document);
      const el = scope.querySelector(`[data-play="${p.idx}"]`);
      const headH = document.querySelector('header').getBoundingClientRect().height;
      if (el && p.top !== null) {
        const top = Math.max(headH + 8, Math.min(p.top, window.innerHeight - 80));
        window.scrollTo(0, window.scrollY + el.closest('.ch').getBoundingClientRect().top - top);
      } else window.scrollTo(0, p.y);
    });
  }
  function updateFavNow() { $('favNow').textContent = current && isFavCh(current) ? '★' : '☆'; }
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
  // 見れない局の理由（長い全文）を作り直すと画面が一瞬止まるので、映像を再生している間は後回しにし、閉じた時・一時停止した時に作る
  let reasonsDirty = false;
  function scheduleReasons() {
    clearTimeout(reasonTimer);
    if (current && !video.paused) { reasonsDirty = true; return; }
    reasonsDirty = false; reasonTimer = setTimeout(renderReasons, 500);
  }
  video.addEventListener('pause', () => { if (reasonsDirty) scheduleReasons(); });
  function renderReasons() {
    let n = 0;
    const blocks = [];
    for (const c of countries) {
      const rows = [];
      for (const e of c.excluded) rows.push(`・${e.name}\n  理由：${e.reason}\n  URL：${e.url}`);
      for (const ch of c.cands) {
        if (remReason(ch)) continue;   // 外した局は、まとめて上に出す
        const r = failReason(ch);
        if (r) rows.push(`・${ch.name}${ch.quality ? ` (${ch.quality})` : ''}${probeCache[ch.url] && probeCache[ch.url].t ? `　確認日 ${fmtDate(probeCache[ch.url].t)}` : ''}\n  理由：${r}\n  URL：${ch.url}`);
      }
      if (rows.length) { n += rows.length; blocks.push(`【${c.ja}${c.ja !== c.en ? ` / ${c.en}` : ''}】${rows.length}局\n${rows.join('\n')}`); }
    }
    // 公式の直接URLがない専門局の候補
    if (noDirect.length) {
      const rows = noDirect.map(e => `・${e.n}（${e.svc}${e.c.length ? '・' + e.c.join('/') : ''}）${e.s ? ' 専門局：' + (e.p || e.s) : ''}\n  理由：${e.svc}は公式の直接の配信URLを公開しておらず、中継サーバー（地域制限をすり抜ける仕組み）を通さないと再生できないため入れていません。`);
      n += rows.length; blocks.unshift(`【専門局の候補のうち入れなかった局】${rows.length}局\n${rows.join('\n')}`);
    }
    // 配信元が Pluto TV・Samsung TV Plus の局（日本向けに配信していないため最初から入れない）
    if (bannedFast.length) {
      const rows = bannedFast.map(e => `・${e.n}（${e.svc}${e.c.length ? '・' + e.c.join('/') : ''}）${e.s ? ' 専門局：' + (e.p || e.s) : ''}`);
      n += rows.length; blocks.unshift(`【配信元が Pluto TV・Samsung TV Plus のため外した専門局の候補】${rows.length}局\n理由：${BANNED_REASON}\n${rows.join('\n')}`);
    }
    // 「見れない局」として外した局（日付つき。下の「外した局」から戻せる）
    { const ents = Object.entries(removed);
      if (ents.length) blocks.unshift(`【「見れない局」として外した局】${ents.length}局（「外した局」の所から戻せます）\n` + ents.map(([u, e]) => `・${e.n}　${fmtDate(e.at)}・${e.manual ? '手で外した' : '自動で外した'}\n  理由：${e.r}\n  URL：${u}`).join('\n')); }
    if (favMoved.length) blocks.unshift(`【星を付け替えた局】\n${favMoved.join('\n')}`);
    // 翻訳できない局

    blocks.unshift(targetReportText());
    // 日本語訳ができない局は上の【日本語訳ができない理由】に出すので、ここでは重ねない
    const head = `Web TV by Urushihara v${VERSION}\n見れない局の理由（全${n}件）\n` +
      `※ 局の住所録は iptv-org（国別・分類別・言語別）と Free-TV/IPTV（全部の国＋アメリカ）を全部足して使い、同じ局は1つにまとめています。Pluto TV・Samsung TV Plus・有料の局・怪しい配信元の局・大人向けの局は入れていません。VPNや中継は使っていません。\n` +
      `※ 一覧には候補の局を全部出し、「見れた」「まだ確かめてない」「見れなかった」の印を付けています。国や分類を開くと、その局を少しずつ確かめ、見れなかった局の理由をここに足します。最初から入れなかった局（Pluto TV・Samsung TV Plus・有料・怪しい配信元・大人向けなど）もここに理由を出しています。\n`;
    reasonsBody = head + '\n' + blocks.join('\n\n'); reasonsN = n;
    renderErrPanel();
  }
  let reasonsBody = '', reasonsN = 0;
  // 「エラー」ボタンの中身：アプリのエラー（新しい版・局リスト・再生）＋日本語訳ができない理由＋見れない局・見つからなかった局の理由
  function renderErrPanel() {
    if ($('errPanel').hidden) return;
    const parts = [];
    if (appErrs.length) parts.push(`【起きたエラー】${appErrs.length}件（新しい順）\n` + appErrs.map(e => `・${fmtDate(e.at)}\n  ${e.t.replace(/\n/g, '\n  ')}`).join('\n'));
    const tr = Object.entries(trFail);
    if (tr.length) parts.push(`【日本語訳ができない理由】${tr.length}局\n` + tr.map(([u, r]) => { const ch = chByUrl.get(u); return `・${ch ? ch.name : u}\n  理由：${r}`; }).join('\n'));
    if (reasonsN || reasonsBody) parts.push(reasonsBody);
    const txt = parts.length ? `Web TV by Urushihara v${VERSION}\n\n` + parts.join('\n\n') : 'エラーはありません';
    $('reasonText').value = txt;
    $('reasonCount').textContent = parts.length ? `（${appErrs.length + tr.length + reasonsN}件）` : '';
    $('copyBtn').hidden = !parts.length;
  }
  function toggleErr() {
    const p = $('errPanel');
    p.hidden = !p.hidden;
    if (!p.hidden) { renderReasons(); renderErrPanel(); p.scrollIntoView({ block: 'start' }); }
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
      const r = await tfetch(streamUrl(ch), { cache: 'no-store' }, 10000);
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
    if (window.WebTVAndroid && WebTVAndroid.saveBegin) { saveAndroid(it.blob, name, it.type); return; }
    let file = null;
    try { file = new File([it.blob], name, { type: it.type }); } catch {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(e => { if (!e || e.name !== 'AbortError') downloadBlob(it.blob, name); });
      return;
    }
    downloadBlob(it.blob, name);
  }
  async function saveAndroid(blob, name, type) {
    // Android版：録画をアプリ経由で「ダウンロード」フォルダへ保存
    try {
      const h = WebTVAndroid.saveBegin(name, type || 'video/mp4');
      if (!h) throw new Error('保存を始められませんでした');
      const step = 384 * 1024;
      for (let i = 0; i < blob.size; i += step) {
        const buf = new Uint8Array(await blob.slice(i, i + step).arrayBuffer());
        let bin = ''; for (let j = 0; j < buf.length; j += 8192) bin += String.fromCharCode.apply(null, buf.subarray(j, j + 8192));
        if (!WebTVAndroid.saveChunk(h, btoa(bin))) throw new Error('書き込みに失敗しました');
      }
      const r = WebTVAndroid.saveEnd(h);
      alertMsg('保存しました：ダウンロード/' + (r || name));
    } catch (e) { alertMsg('保存できませんでした：' + (e && e.message || e)); }
  }
  function alertMsg(t) { try { const el = $('recInfo'); el.hidden = false; el.textContent = t; } catch {} }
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
  // エラーは画面に出さず、「エラー」ボタンの中にためる（新しい順、最大50件）
  const appErrs = [];
  function addErr(t) { if (!t) return; appErrs.unshift({ at: Date.now(), t: String(t) }); if (appErrs.length > 50) appErrs.length = 50; renderErrPanel(); }
  function showStatus(t) { $('status').hidden = true; if (t) addErr(t); }

  // ---------- データ読み込み・更新 ----------
  async function fetchFresh() {
    const c = await fetchList(SOURCES);
    let g = null; try { g = await fetchList(CAT_SOURCES); } catch {}
    let sgl = null; try { sgl = await fetchSingles(); } catch {}
    let f = null; try { f = await fetchList(FREETV_SOURCES); } catch {}
    let fu = null; try { fu = await fetchList(FREETV_US_SOURCES, 1000); } catch {}
    if (f && fu) f = f + '\n' + fu.replace(/^#EXTM3U.*$/m, '');
    let l = null; try { const lt = await fetchList(LANG_SOURCES); l = { saved: Date.now(), h: langCompact(lt) }; } catch {}
    let x = null; try { const xs = []; for (const src of EXTRA_SOURCES) { try { xs.push(await fetchList(src, 1000)); } catch { xs.push(''); } } if (xs.some(Boolean)) x = filterExtra(xs, c); } catch {}
    return { c, g, s: sgl, f, l, x };
  }
  async function fetchList(sources, minLen) {
    const errs = [];
    for (const u of sources) {
      try {
        const r = await tfetch(u + '?t=' + Date.now(), { cache: 'no-store' }, 60000);
        if (!r.ok) { errs.push(`${u} → HTTP ${r.status}`); continue; }
        const t = await r.text();
        if (!t.includes('#EXTM3U') || t.length < (minLen || 10000)) { errs.push(`${u} → 内容が不正`); continue; }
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
      // Free-TV の一覧も、取れた時だけ取った日と一緒に保存（取れない時は前に保存した一覧を使う）
      if (d.f) await c.put(FREETV_KEY, new Response(d.f, { headers: { 'content-type': 'text/plain', 'x-saved': String(now) } }));
      // 専門局の一覧は、取れた時だけ取った日と一緒に保存（取れない時は前の一覧を使い続ける）
      if (d.x) await c.put(EXTRA_KEY, new Response(d.x, { headers: { 'content-type': 'text/plain', 'x-saved': String(now) } }));
      if (d.l && d.l.h) await c.put(LANG_KEY, new Response(JSON.stringify(d.l), { headers: { 'content-type': 'application/json', 'x-saved': String(now) } }));
      if (d.s && d.s.list && d.s.list.length) await c.put(SINGLE_KEY, new Response(JSON.stringify(d.s), { headers: { 'content-type': 'application/json' } }));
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
      fetchErr = '';
      applyData(t, saved, true);
    } catch (e) { fetchErr = (e && e.message) || String(e); fetchErrAt = Date.now(); renderDataInfo(); addErr('新しい局リスト・新しい版を確かめられませんでした。保存した一覧で表示しています。\n理由：' + fetchErr); } finally { autoBusy = false; }
  }
  async function readData() {
    let text = null, saved = 0, g = null, sgl = null, f = null, fSaved = 0, l = null, x = null;
    try {
      const c = await caches.open(DATA_CACHE);
      const r = await c.match(DATA_KEY);
      if (r) { text = await r.text(); saved = +r.headers.get('x-saved') || 0; }
      const rg = await c.match(CAT_KEY);
      if (rg) g = await rg.text();
      const rf = await c.match(FREETV_KEY);
      if (rf) { f = await rf.text(); fSaved = +rf.headers.get('x-saved') || 0; }
      const rx = await c.match(EXTRA_KEY);
      if (rx) x = await rx.text();
      const rl = await c.match(LANG_KEY);
      if (rl) { const j = await rl.json(); if (j && j.h) l = j; }
      const rs = await c.match(SINGLE_KEY);
      if (rs) { const j = await rs.json(); if (j && j.list && j.list.length) sgl = j; }
    } catch {}
    if (!text) text = await bundledParts('country');
    if (!g) { try { g = await bundledParts('category'); } catch {} }
    if (!sgl) { try { const r = await fetch('data/single.json'); if (r.ok) sgl = await r.json(); } catch {} }
    if (!f) { try { f = await bundledParts('freetv'); } catch {} }
    if (x == null) { try { x = await bundledParts('extra'); } catch { x = ''; } }
    // 言語の一覧：同梱の物（言語の名前と国際コードの表も入っている）を先に読み、保存した新しい物があれば上書き
    try { const r = await fetch('data/langs.json'); if (r.ok) { const j = await r.json(); langCodes = j.names || {}; if (!l) { l = j; l.bundled = true; } } } catch {}
    if (partsInfo && partsInfo.saved) bundledAt = partsInfo.saved;
    return { text: { c: text, g, s: sgl, f, fSaved, l, x }, saved };
  }
  // 同梱の局リストは900KB以下に分けてあるので、順番通りにつないで元に戻す
  let partsInfo = null, bundledAt = 0, fetchErr = '', fetchErrAt = 0;
  async function bundledParts(name) {
    if (!partsInfo) { const r = await fetch('data/parts.json'); if (!r.ok) throw new Error('同梱の局リストの目次を読めません（HTTP ' + r.status + '）'); partsInfo = await r.json(); }
    const n = partsInfo[name] || 0;
    const texts = await Promise.all(Array.from({ length: n }, async (_, i) => {
      const r = await fetch(`data/${name}${i + 1}.m3u`);
      if (!r.ok) throw new Error(`同梱の局リスト（${name}${i + 1}）を読めません（HTTP ${r.status}）`);
      return r.text();
    }));
    const all = texts.join('');
    // 同梱の局リストは、配信URLの中の文字が鍵の形に見えて止められないよう、各行を逆さに書いてある。元に戻す
    return partsInfo.rev ? all.split('\n').map(l => Array.from(l).reverse().join('')).join('\n') : all;
  }
  let extraText = '';
  let genreText = null, singleList = null, singleSaved = 0, freetvText = '', freetvSaved = 0;
  let noDirect = [];   // 公式の直接URLがない候補（Samsung TV Plus / Plex / Roku）
  // 専門局の候補を局リストに合わせる（同じ局は1つにまとめ、無い局は足す）
  function integrateSingles(d, list) {
    const N = WebTVSingle.norm;
    const byKey = new Map(d.countries.map(c => [c.key, c]));
    let added = false;
    noDirect = []; bannedFast = [];
    for (const e of list) {
      // Pluto TV・Samsung TV Plus は最初から入れない。ただし探した局・専門局で、Pluto TV の公式の直接URLがある物は一覧に出す
      if (bannedSrc('', e.n, e.svc) && !(e.direct && /pluto/i.test(e.svc) && ((e.t && e.t.length) || e.kind === 'single'))) { bannedFast.push(e); continue; }
      if (!e.direct) { noDirect.push(e); continue; }
      const u = plutoUrl(e.id);
      let ch = d.byUrl.get(u);
      if (!ch) {
        ch = { i: d.chs.length, url: u, name: e.n, logo: e.l || '', quality: '', part: false, countries: [], genres: new Set(), via: e.svc, fast: true };
        d.byUrl.set(u, ch); d.chs.push(ch);
        for (const cn of (e.c.length ? e.c : ['International'])) {
          let c = byKey.get(cn);
          if (!c) { c = makeCountry(cn); byKey.set(cn, c); d.countries.push(c); added = true; }
          if (!ch.countries.includes(c.key)) { ch.countries.push(c.key); c.cands.push(ch); }
        }
      }
      ch.via = e.svc; ch.fast = true;
      if (e.kind === 'single') { ch.genres.add('single'); ch.show = e.s; ch.full = e.p; }
      else if (e.kind === 'news') ch.genres.add('news');
      else if (e.kind === 'station') { ch.genres.add(e.g || 'sports'); ch.station = true; }
      else if (e.kind === 'origin') { ch.genres.add(e.g || 'drama'); ch.origin = true; }
      if (e.t) ch.targets = [...new Set([...(ch.targets || []), ...e.t])];
    }
    // iptv-org の局も、名前で「探した局」（アメフトの局・元の作品を放送する局）に当てる。専門局でない局は専門局にしない
    for (const ch of d.chs) {
      const t = WebTVSingle.targetsOf(ch.name, ch.show, ch.full);
      if (t.length) ch.targets = [...new Set([...(ch.targets || []), ...t])];
      for (const id of t) { const T = WebTVSingle.TARGETS.find(x => x.id === id); if (T && T.fb) ch.fb = ch.fb && ch.fb !== T.fb ? 'both' : T.fb; if (T && T.kind === 'station') { ch.genres.add(T.g); ch.station = true; } if (T && T.kind === 'origin') { ch.genres.add(T.g); ch.origin = true; } }
    }
    if (added) d.countries.sort((a, b) => (a.special - b.special) || a.ja.localeCompare(b.ja, 'ja'));
  }
  // 名前で分かるアメフトの局（NFL・XFL・USFL・UFL＝プロ、NCAA・カレッジフットボール＝大学）
  const FB_PRO = /\bnfl\b|\bxfl\b|\busfl\b|\bufl\b|super ?bowl|american football/i, FB_COL = /\bncaa\b|college football|\bcfb\b|pac-?12|longhorn network/i;
  function tagFootball(d) {
    for (const ch of d.chs) {
      if (/sky sports nfl/i.test(ch.name)) continue;
      const p = FB_PRO.test(ch.name), c = FB_COL.test(ch.name);
      if (!p && !c) continue;
      const f = p && c ? 'both' : p ? 'pro' : 'college';
      ch.fb = ch.fb && ch.fb !== f ? 'both' : f; ch.genres.add('sports');
    }
  }
  // 最初から入れなかった局（有料・Pluto TV など）も、探した局に当たる物は結果に出す
  let exTargets = new Map();
  function collectExTargets(d) {
    exTargets = new Map(); const seen = new Set();
    for (const c of d.countries) for (const e of c.excluded) {
      const nm = e.name.replace(/\s*\((\d{3,4}[pi])\)$/, '').trim();
      for (const id of WebTVSingle.targetsOf(nm, '', '')) {
        const k = id + '|' + e.url; if (seen.has(k)) continue; seen.add(k);
        if (!exTargets.has(id)) exTargets.set(id, []);
        exTargets.get(id).push({ n: e.name, c: c.key, r: e.reason });
      }
    }
  }
  // 無料チャンネル（Pluto TV / Samsung TV Plus / Plex / Roku）の一覧と番組表を取り、専門局の候補を作り直す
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
    const list = WebTVSingle.classify(src, r => byCode[r === 'gb' ? 'uk' : r] || null);
    return list.length ? { saved: Date.now(), list } : null;
  }
  // ---------- 追加の公開一覧（Nexonic IPTV・FreeCastHub） ----------
  let lastApplied = null;
  function moreM3U() {
    // 同じ局（同じ配信アドレス）は、今の一覧の方を残して1つにまとめる（parseM3U で配信アドレスが同じ物は飛ばす）
    return [...MORE_SOURCES.map(src => moreTexts[src.id] || ''), ...lists.added.map(a => userTexts[a.id] || '')].filter(Boolean).join('\n').replace(/^#EXTM3U.*$/gm, '').replace(/^#EXTINF:(-?\d+)/gm, '#EXTINF:$1 x-more="1"');
  }
  function reapplyMore() {
    if (!lastApplied) return;
    const y = window.scrollY;
    applyData(lastApplied.data, lastApplied.saved, false);
    if (!$('countryView').hidden || y) requestAnimationFrame(() => window.scrollTo(0, y));
  }
  async function loadMore() {
    // 1) 端末に覚えた一覧（無ければ同梱の一覧）をすぐ足す
    const stale = [];
    for (const src of MORE_SOURCES) {
      let t = '', at = 0;
      try { const c = await caches.open(DATA_CACHE); const r = await c.match(moreKey(src.id)); if (r) { t = await r.text(); at = +r.headers.get('x-saved') || 0; } } catch {}
      if (!t) { try { t = await bundledParts('more' + src.id); } catch {} }
      if (t) moreTexts[src.id] = t;
      if (!at || Date.now() - at > DATA_MAX_AGE) stale.push(src);
    }
    if (MORE_SOURCES.some(src => moreTexts[src.id])) reapplyMore();
    // 2) 古くなった一覧は裏で新しくする（1つ読めなくても、ほかの一覧はそのまま使う）
    let changed = false;
    for (const src of stale) {
      try {
        const t = await fetchList(src.urls, 1000);
        if (t !== moreTexts[src.id]) { moreTexts[src.id] = t; changed = true; }
        try { const c = await caches.open(DATA_CACHE); await c.put(moreKey(src.id), new Response(t, { headers: { 'content-type': 'text/plain', 'x-saved': String(Date.now()) } })); } catch {}
      } catch (e) { addErr(`追加の一覧「${src.name}」を新しくできませんでした。前に覚えた一覧（無ければアプリに入っている一覧）で表示しています。\n理由：${(e && e.message) || e}`); }
    }
    if (changed) reapplyMore();
  }
  // ---------- M3U一覧を自動で探す（週に1回、GitHub の公開一覧から候補を探す。入れるのは本人が「入れる」を押した物だけ） ----------
  const LISTS_KEY = 'webtv-lists-v1', SCAN_EVERY = 7 * 24 * 3600e3;
  const lists = Object.assign({ scanAt: 0, cands: [], declined: [], added: [], looked: {} }, load(LISTS_KEY, {}));
  if (!lists.looked) lists.looked = {};
  let scanBusy = false;
  const userTexts = {};   // 入れた一覧の id → 一覧の文字
  const saveLists = () => save(LISTS_KEY, lists);
  const userKey = id => `./__webtv_user_${fnv(id)}.m3u`;
  const KNOWN_REPOS = /^(iptv-org\/|free-tv\/iptv$|nexonic-technologies\/|freecasthub\/)/i;
  async function ghJson(url) {
    const r = await tfetch(url, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } }, 20000);
    if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? `GitHub の回数制限に当たりました（HTTP ${r.status}）。1時間ほどたってからもう一度押してください。` : `${url} → HTTP ${r.status}`);
    return r.json();
  }
  // 一覧の中身を調べる：局数・国や分類・除く局の割合（有料局の無断再配信や大人向けが多い一覧は候補に出さない）
  function inspectM3U(text) {
    let n = 0, bad = 0, adult = 0; const groups = {}; let info = null;
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim(); if (!l) continue;
      if (l.startsWith('#EXTINF')) { info = l; continue; }
      if (l.startsWith('#') || !info) continue;
      n++;
      const title = info.split(',').slice(1).join(',').trim();
      const gt = (info.match(/group-title="([^"]*)"/) || [])[1] || '';
      for (const g of gt.split(';')) { const k = g.trim(); if (k) groups[k] = (groups[k] || 0) + 1; }
      const r = staticReason(l, {}, [], title);
      if (r && (r === PAID_REASON || /無断の再配信|IPアドレス/.test(r))) bad++;
      if (/xxx|adult|porn|18\+/i.test(gt) || ADULT_NAME.test(title)) adult++;
      info = null;
    }
    const top = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
    return { n, bad, adult, groups: top };
  }
  async function scanLists(force) {
    if (scanBusy) return -1;
    if (!force && Date.now() - (lists.scanAt || 0) < SCAN_EVERY) return 0;
    scanBusy = true;
    try { return await scanListsRun(force); } finally { scanBusy = false; }
  }
  async function scanListsRun(force) {
    lists.scanAt = Date.now(); saveLists();
    const before = lists.cands.length; let searchFail = '';
    const since = new Date(Date.now() - 60 * 24 * 3600e3).toISOString().slice(0, 10);
    const seen = new Set([...lists.declined, ...lists.cands.map(c => c.id), ...lists.added.map(a => a.id)]);
    const repos = [];
    for (const q of [`topic:iptv pushed:>${since}`, `m3u iptv in:name,description pushed:>${since}`, `topic:m3u pushed:>${since}`, `iptv playlist in:name,description pushed:>${since}`]) {
      try { const j = await ghJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&per_page=40`); for (const r of j.items || []) if (!r.fork && !r.archived && !KNOWN_REPOS.test(r.full_name) && !repos.some(x => x.full_name === r.full_name)) repos.push(r); }
      catch (e) { searchFail = (e && e.message) || String(e); addErr('新しい一覧の候補を探せませんでした（GitHub の検索）。今の一覧はそのまま使えます。\n理由：' + searchFail); }
    }
    let looked = 0;
    for (const r of repos) {
      if (looked >= (force ? 12 : 8)) break;
      if ([...seen].some(id => id.startsWith(r.full_name + '/'))) continue;
      if (lists.looked[r.full_name] === r.pushed_at) continue;   // 前に調べて、その後更新のない所は飛ばす
      looked++; lists.looked[r.full_name] = r.pushed_at;
      try {
        const t = await ghJson(`https://api.github.com/repos/${r.full_name}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`);
        const files = (t.tree || []).filter(f => f.type === 'blob' && /\.m3u8?$/i.test(f.path) && f.size > 2000 && f.size < 8e6).sort((a, b) => b.size - a.size);
        const f = files[0]; if (!f) continue;
        const id = `${r.full_name}/${f.path}`; if (seen.has(id)) continue;
        const url = `https://raw.githubusercontent.com/${r.full_name}/${r.default_branch}/${f.path.split('/').map(encodeURIComponent).join('/')}`;
        const text = await (await tfetch(url, { cache: 'no-store' }, 30000)).text();
        if (!text.includes('#EXTINF')) continue;
        const st = inspectM3U(text);
        if (st.n < 5) continue;
        if (st.bad / st.n > 0.1) { addErr(`一覧「${id}」は候補に出しませんでした。理由：有料局の無断の再配信らしい局や大人向けの局が多く（${st.n}局中 ${st.bad + st.adult}局）、怪しい一覧と判断したため。`); seen.add(id); lists.declined.push(id); continue; }
        lists.cands.push({ id, name: `${r.full_name} / ${f.path.split('/').pop()}`, url, n: st.n, at: r.pushed_at, groups: st.groups });
        seen.add(id); saveLists(); renderLists();
      } catch (e) { addErr(`一覧の候補「${r.full_name}」を調べられませんでした。今の一覧はそのまま使えます。\n理由：${(e && e.message) || e}`); }
    }
    saveLists(); renderLists();
    if (searchFail && !looked) throw new Error(searchFail);
    return lists.cands.length - before;
  }
  // 「M3Uを探す」ボタン：今入っていない一覧を、すぐ探す
  async function scanNow() {
    const msg = t => { $('m3uMsg').textContent = t; $('m3uMsg').hidden = !t; };
    const b = $('m3uScanBtn'); b.disabled = true; msg('GitHub で今入っていないM3U一覧を探しています…');
    try {
      const n = await scanLists(true);
      if (n === -1) msg('今探しているところです。少し待ってください。');
      else msg(n > 0 ? `新しい一覧の候補が${n}件見つかりました。上の「新しい一覧の候補」から入れられます。` : '新しい一覧の候補は見つかりませんでした（今入っている一覧、入れないにした一覧、前に調べた一覧は除いています）。');
    } catch (e) { msg('探せませんでした。' + ((e && e.message) || e) + ' 今の一覧はそのまま使えます。'); }
    finally { b.disabled = false; }
  }
  async function loadUserLists() {
    const stale = [];
    for (const a of lists.added) {
      try { const c = await caches.open(DATA_CACHE); const r = await c.match(userKey(a.id)); if (r) { userTexts[a.id] = await r.text(); if (Date.now() - (+r.headers.get('x-saved') || 0) > DATA_MAX_AGE) stale.push(a); } else stale.push(a); } catch { stale.push(a); }
    }
    if (lists.added.some(a => userTexts[a.id])) reapplyMore();
    let changed = false;
    for (const a of stale) if (await fetchUserList(a)) changed = true;
    if (changed) reapplyMore();
  }
  async function fetchUserList(a) {
    try {
      const t = await fetchList([a.url], 200);
      userTexts[a.id] = t; a.n = inspectM3U(t).n; saveLists(); renderLists();
      try { const c = await caches.open(DATA_CACHE); await c.put(userKey(a.id), new Response(t, { headers: { 'content-type': 'text/plain', 'x-saved': String(Date.now()) } })); } catch {}
      return true;
    } catch (e) { addErr(`入れた一覧「${a.name}」を新しくできませんでした。前に覚えた分で表示しています。\n理由：${(e && e.message) || e}`); return false; }
  }
  // 自分でM3Uの住所を入れて取り込む（GitHub の外の一覧も可）
  async function addOwnList() {
    const msg = t => { $('m3uMsg').textContent = t; $('m3uMsg').hidden = !t; };
    let url = $('m3uUrl').value.trim();
    if (!url) return msg('M3Uの住所を入れてください。');
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    try { url = new URL(url).href; } catch { return msg('住所の形が正しくありません：' + url); }
    if (lists.added.some(a => a.url === url)) return msg('この一覧はもう入っています。');
    if (!ANDROID && /^http:/i.test(url)) msg('http の住所です。iPhone では読み込めないことがあります。読み込んでいます…'); else msg('読み込んでいます…');
    $('m3uGo').disabled = true;
    try {
      let r;
      try { r = await tfetch(url, { cache: 'no-store' }, 30000); }
      catch (e) { throw new Error(e instanceof TimeoutErr ? '30秒待っても読み込めませんでした。' : '読み込めませんでした。住所が間違っているか、配信元がアプリからの読み込みを許していません（CORS制限）。'); }
      if (!r.ok) throw new Error(`読み込めませんでした（HTTP ${r.status}）。住所が間違っているか、一覧が消えています。`);
      const t = await r.text();
      if (!t.includes('#EXTINF')) throw new Error('M3Uの一覧ではありませんでした（局の行 #EXTINF がありません）。');
      const st = inspectM3U(t);
      const name = decodeURIComponent((new URL(url).pathname.split('/').filter(Boolean).pop()) || new URL(url).hostname);
      const id = 'own:' + url;
      const a = { id, name: `${new URL(url).hostname} / ${name}`, url, n: st.n, at: Date.now(), groups: st.groups, added: Date.now(), own: 1 };
      lists.added.push(a); lists.declined = lists.declined.filter(x => x !== id);
      userTexts[id] = t;
      try { const c = await caches.open(DATA_CACHE); await c.put(userKey(id), new Response(t, { headers: { 'content-type': 'text/plain', 'x-saved': String(Date.now()) } })); } catch {}
      saveLists(); renderLists(); reapplyMore();
      $('m3uUrl').value = ''; $('m3uForm').hidden = true;
      msg(`「${a.name}」を入れました（${st.n}局。重なった局はまとめ、入れない決まりの局は除いています）。`);
    } catch (e) { msg('入れられませんでした。' + ((e && e.message) || e) + ' 今の一覧はそのまま使えます。'); }
    finally { $('m3uGo').disabled = false; }
  }
  async function addList(id) {
    const c = lists.cands.find(x => x.id === id); if (!c) return;
    lists.cands = lists.cands.filter(x => x.id !== id);
    lists.added.push({ id: c.id, name: c.name, url: c.url, n: c.n, at: c.at, groups: c.groups, added: Date.now() });
    saveLists(); renderLists();
    if (await fetchUserList(lists.added[lists.added.length - 1])) reapplyMore();
  }
  function declineList(id) {
    lists.cands = lists.cands.filter(x => x.id !== id);
    if (!lists.declined.includes(id)) lists.declined.push(id);
    saveLists(); renderLists();
  }
  async function dropList(id) {
    lists.added = lists.added.filter(x => x.id !== id);
    if (!lists.declined.includes(id)) lists.declined.push(id);   // 消した一覧は候補にも出さない
    delete userTexts[id];
    try { const c = await caches.open(DATA_CACHE); await c.delete(userKey(id)); } catch {}
    saveLists(); renderLists(); reapplyMore();
  }
  const fmtDay = t => { const d = new Date(t); return isNaN(d) ? '' : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
  function renderAdultBtn() {
    const w = $('adultWrap'); if (!w) return;
    const n = adultChs.length ? dedupe(adultChs, dispCountry).length : 0;
    w.hidden = !n; if (n) $('adultBtn').textContent = `AV（${n}局）`;
  }
  function renderLists() {
    const sec = $('listSection'); if (!sec) return;
    const row = (x, btns) => `<div class="lrow"><div><b>${esc(x.name)}</b><br><span class="sub">${x.n}局・最終更新 ${esc(fmtDay(x.at))}${x.groups && x.groups.length ? '・' + esc(x.groups.join('、')) : ''}</span></div><div class="lbtns">${btns}</div></div>`;
    $('candWrap').hidden = !lists.cands.length;
    $('candList').innerHTML = lists.cands.map(c => row(c, `<button type="button" data-ladd="${esc(c.id)}">入れる</button><button type="button" data-lno="${esc(c.id)}">入れない</button>`)).join('');
    $('addedList').innerHTML = lists.added.map(a => row(a, `<button type="button" data-ldrop="${esc(a.id)}">消す</button>`)).join('');
  }
  function applyData(data, saved, fresh) {
    if (data.l && data.l.h) { setLangData(data.l); langSaved = data.l.bundled ? 0 : (data.l.saved || 0); }
    if (data.f) { freetvText = data.f; freetvSaved = data.fSaved != null ? data.fSaved : saved; }
    if (data.x != null) extraText = data.x;
    lastApplied = { data, saved };
    const d = parseM3U(data.c + '\n' + extraToM3U(extraText + '\n' + moreM3U()) + '\n' + freetvToM3U(freetvText));
    if (data.g) genreText = data.g;
    if (genreText) { const gm = parseGenres(genreText); for (const ch of d.chs) { const s2 = gm.get(ch.url); if (s2) ch.genres = s2; } }
    // Free-TV の局の分類：同じ局名札の iptv-org の分類 → Free-TV の分類名 → 局名の言葉、の順で決める（映画・ドラマ・ニュース・スポーツ・バラエティ・音楽で探せるように）
    { const idG = new Map(); for (const ch of d.chs) if (!ch.ft && ch.tid && ch.genres.size) idG.set(ch.tid, ch.genres);
      for (const ch of d.chs) if (ch.xcat && !ch.genres.size) for (const x of ch.xcat.split(';')) { const g = CAT_TO_GENRE[x.trim()]; if (g) ch.genres.add(g); }
      for (const ch of d.chs) {
        if (ch.genres.size) continue;
        const g0 = ch.tid && idG.get(ch.tid); if (g0) g0.forEach(x => ch.genres.add(x));
        if (ch.ftg) ch.genres.add(ch.ftg);
        if (!ch.genres.size) for (const [re, g] of KW_GENRE) if (re.test(ch.name)) { ch.genres.add(g); break; }
      } }
    if (data.s && data.s.list && data.s.list.length) { singleList = data.s.list; singleSaved = data.s.saved || 0; }
    if (singleList) integrateSingles(d, singleList);
    // ドラマ・映画・音楽は、局名で分かる物を全部足す（ほかの分類が付いていても足す）
    { const ADD = [[/drama|series|novela|sitcom|classic tv|retro tv|tv land|heartland|mystery|detective|westerns?\b|soap/i, 'drama'],
        [/movie|cinema|film|kino|\bcine\b|pel[ií]culas|filmes|westerns?\b|hollywood|flix/i, 'movie'],
        [/music|musica|música|musique|musik|\bmtv\b|\bvh1\b|hits\b|vevo|concert|jazz|\bkpop\b|k-pop|country music|retro music|clubbing|dance\b/i, 'music']];
      for (const ch of d.chs) for (const [re, g] of ADD) if (re.test(ch.name) && !isAdult(ch)) ch.genres.add(g); }
    tagFootball(d); collectExTargets(d);
    // 言語が分からない局（Free-TV だけに載っている局など）は、同じ国の局で一番多い言語にする
    { const top = new Map();
      for (const c of d.countries) { const cnt = {}; for (const ch of c.cands) for (const l of ch.langs || []) cnt[l] = (cnt[l] || 0) + 1; const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; if (best) top.set(c.key, best[0]); }
      for (const ch of d.chs) { if (!ch.langs) ch.langs = []; if (!ch.langs.length) { const l = top.get(ch.countries[0]); if (l) { ch.langs = [l]; ch.langGuess = true; } } } }
    // どの分け方にも入らない局は「その他」にする
    { const main = GENRES.filter(g => g.id !== 'other').map(g => g.id);
      for (const ch of d.chs) { ch.genres.delete('other'); if (!main.some(g => ch.genres.has(g))) ch.genres.add('other'); } }
    // 大人向けの局は普段の一覧から分けて、別の一覧（一番下のボタン）にだけ出す
    for (const c of d.countries) c.cands = c.cands.filter(ch => !isAdult(ch));
    const adults = d.chs.filter(isAdult);
    d.chs = d.chs.filter(ch => !isAdult(ch)); d.chs.forEach((ch, i) => { ch.i = i; });
    adults.forEach((ch, i) => { ch.i = d.chs.length + i; ch.adult = true; });
    d.adults = adults;
    const info = load(DATAINFO_KEY, {});
    if (fresh && chByUrl.size) {
      let added = 0, removed = 0;
      for (const u of d.byUrl.keys()) if (!chByUrl.has(u)) added++;
      for (const u of chByUrl.keys()) if (!d.byUrl.has(u)) removed++;
      info.added = added; info.removed = removed; info.at = saved;
      save(DATAINFO_KEY, info);
    }
    dataTimes = { saved, info, n: d.chs.length };
    countries = d.countries; chs = d.chs; chByUrl = d.byUrl; adultChs = d.adults || [];
    renderAdultBtn();
    buildDupGroups();
    renderDataInfo();
    renderCountries(); renderGenres(); renderLangs(); renderFavs(); renderReasons();
    if (openKey) renderChannels();
    moveBannedFavs();
    renderRemoved();
    checkTargets();
  }

  let dataTimes = { saved: 0, info: {}, n: 0 };
  const fmtWhen = t => new Date(t).toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function renderDataInfo() {
    const { saved, info, n } = dataTimes;
    const when = saved ? fmtWhen(saved) + ' 取得' : '同梱データ' + (bundledAt ? `（${fmtWhen(bundledAt)} 取得）` : '');
    const sWhen = singleSaved ? fmtWhen(singleSaved) : '不明';
    const fWhen = freetvSaved ? fmtWhen(freetvSaved) + ' 取得' : '同梱データ' + (bundledAt ? `（${fmtWhen(bundledAt)} 取得）` : '');
    const lWhen = langSaved ? fmtWhen(langSaved) + ' 取得' : '同梱データ' + (bundledAt ? `（${fmtWhen(bundledAt)} 取得）` : '');
    let t = `局リスト（iptv-org 国別・分類別）：${when}・言語別：${lWhen}・Free-TV：${fWhen}・専門局の候補一覧：${sWhen} 取得・候補${n}局` +
      (info && info.at === saved && saved && info.added != null ? `・前回から新しく増えた局 ${info.added}局 / なくなった局 ${info.removed}局` : '') +
      '。6時間ごとに自動で最新にし、見れなかった局も6時間ごとに確認し直します。';
    if (fetchErr) t = `端末に保存した一覧（${when}）で表示しています。\n` + t;
    $('dataInfo').textContent = ''; $('dataInfo').hidden = true;   // 長い表記は画面に出さない
  }
  async function updateAll() {
    const btn = $('updateBtn');
    btn.disabled = true; btn.textContent = '更新中…';
    showStatus('');
    try {
      const text = await fetchFresh();
      const saved = await storeData(text);
      { if (text.l && text.l.h) setLangData(text.l); const d = parseM3U(text.c + '\n' + extraToM3U(text.x != null ? text.x : extraText) + '\n' + freetvToM3U(text.f || freetvText)); let added = 0, removed = 0;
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
      fetchErr = (e && e.message) || String(e); fetchErrAt = Date.now(); renderDataInfo();
      addErr('「更新」で新しい版・新しい局リストを確かめられませんでした。保存した一覧で表示しています。\n理由：' + ((e && e.message) || e));
      btn.disabled = false; btn.textContent = '更新';
    }
  }

  // ---------- 操作 ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    let r;
    if (t.dataset.c) return openCountry(t.dataset.c);
    if (t.dataset.l) return openLang(t.dataset.l);
    if (t.dataset.st) { cvStatus = t.dataset.st; return renderChannels(); }
    if (t.dataset.fb !== undefined) { cvFb = t.dataset.fb; history.replaceState({ c: 'g:sports' }, '', '#c'); return openView('g:sports'); }
    if (t.dataset.g) return openKey && openKey.startsWith('g:') ? (history.replaceState({ c: 'g:' + t.dataset.g }, '', '#c'), openView('g:' + t.dataset.g)) : openGenre(t.dataset.g);
    if (t.dataset.cg !== undefined) { cvGenre = t.dataset.cg; history.replaceState({ c: openKey }, '', '#c'); return openView(openKey); }
    if (t.dataset.play) { const ch = chAt(+t.dataset.play); if (ch) { fbTried = new Set(); rememberPos(t); play(ch); } return; }
    if (t.dataset.fav) { const ch = chAt(+t.dataset.fav); if (ch) toggleFav(ch); return; }
    if (t.id === 'adultBtn') { cvStatus = 'all'; cvFb = ''; setQ(''); return openView('g:adult'); }
    if (t.id === 'm3uScanBtn') return scanNow();
    if (t.id === 'm3uAddBtn') { $('m3uForm').hidden = !$('m3uForm').hidden; if (!$('m3uForm').hidden) $('m3uUrl').focus(); return; }
    if (t.id === 'm3uGo') return addOwnList();
    if (t.dataset.ladd) return addList(t.dataset.ladd);
    if (t.dataset.lno) return declineList(t.dataset.lno);
    if (t.dataset.ldrop) return dropList(t.dataset.ldrop);
    if (t.dataset.restore !== undefined) { const u = remKeys[+t.dataset.restore]; if (u) restoreCh(u); return; }
    if (t.dataset.save) return saveRecording(+t.dataset.save);
    if (t.dataset.del) return deleteRecording(+t.dataset.del);
    switch (t.id) {
      case 'updateBtn': return updateAll();
      case 'backBtn': return history.state && history.state.c ? history.back() : goHome();
      case 'closeBtn': return closePlayer();
      case 'fullBtn': return fullscreen();
      case 'favNow': return current && toggleFav(current);
      case 'copyBtn': return copyReasons();
      case 'errBtn': return toggleErr();
      case 'recBtn': return rec ? stopRec() : startRec();
      case 'subBtn': r = cycleSub(); if (trOn) { trReset(); trAttach(false); } return r;
      case 'trBtn': return toggleTr();
      case 'dropBtn': if (current) { const ch = current; removeCh(ch, '「見れなかった印を付ける」ボタンで見れなかったにしました（止められた画面などで見られなかったため）。', false); scheduleReasons(); closePlayer(); } return;
      case 'trInfoCopy': return copyTrInfo();
      case 'pInfoCopy': return copyText($('pInfoText').textContent, $('pInfoCopy'));
      case 'fsExit': return setPseudoFs(false);
      case 'showHitBtn': return openGenre('single', $('search').value);
      case 'favView': return openGenre('fav');
      case 'langMore': langAll = !langAll; return renderLangs();
    }
  });
  $('m3uUrl').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addOwnList(); } });
  $('topCountry').addEventListener('change', e => { const k = e.target.value; if (!k) return goHome(); if (openKey) history.replaceState({ c: 'c:' + k }, '', '#c'); openCountry(k); });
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
    const n = chs.filter(ch => (ch.show || ch.genres.has('single')) && matchQ(ch, ql)).length;
    box.innerHTML = n ? `<button type="button" id="showHitBtn" class="adultbtn">「${esc(q)}」の専門局を見る<span class="cnt">候補${n}局</span></button>` : '';
  }
  window.addEventListener('popstate', () => { if (openKey) goHome(); });
  window.addEventListener('error', e => showStatus('エラー：' + (e.message || e)));

  // ---------- 起動 ----------
  async function start() {
    $('reasonText').value = 'エラーはありません';
    try {
      const cj = await (await fetch('data/countries.json')).json();
      for (const c of cj) countryByName[c[1].toLowerCase()] = c;
    } catch {}
    try {
      const { text, saved } = await readData();
      dataSaved = saved;
      applyData(text, saved, false);
      restoreView();
      autoUpdate();
      setTimeout(() => { loadMore(); renderLists(); loadUserLists(); }, 0);
      setTimeout(() => { scanLists(false).catch(() => {}); }, 8000);
    } catch (e) {
      showStatus('局リストを読み込めませんでした。\n' + ((e && e.message) || e));
    }
    if (location.hash === '#c') history.replaceState(null, '', location.pathname);
    renderRecordings();
  }
  // Android版はアプリの中に画面の部品が入っているので、保存用の仕組み（Service Worker）は使わない。
  // 前の版の保存分が残っていると古い版が出るため、見つけたら消す
  if (ANDROID && 'serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
    if (window.caches) caches.keys().then(ks => ks.filter(k => k.startsWith('webtv-v')).forEach(k => caches.delete(k))).catch(() => {});
  } else if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !current) { reloaded = true; location.reload(); } });
  }
  start();
})();
