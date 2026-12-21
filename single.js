/* Web TV — 無料チャンネル（Pluto TV / Samsung TV Plus / Plex / Roku）の一覧と番組表から
   「専門局の候補」を作る。
   - 番組表の8割以上が同じ番組の局 → 1番組の専門局
   - ニュースの局 → ニュース
   - 探してほしいと頼まれた局（アメフトの局、元の作品を放送する局）→ 名前で探す
   データ: i.mjh.nz（無料・公開）。再生には各サービスの公式の直接URLだけを使い、
   中継サーバー（地域制限をすり抜ける仕組み）は使わない。 */
(function (root) {
  'use strict';
  const SKIP_GROUPS = /news|noticias|nachrichten|sport|music|música|musik|shop|weather|local|relig|faith|radio|podcast|holiday|xmas|christmas|trending|spotlight|adult|xxx/i;
  const SKIP_TITLES = /^(movie|movies|película|peliculas|películas|film|films|paid programming|off air|sign off|tba|to be announced|programa|programación|news|live|en vivo|sports?|episode \d+)$/i;
  const SKIP_SHOW = /fireplace|blizzard|aquarium|^bloomberg|^bbc |\blive$|\bLT$|pluto tv|^azteca|^caras tv|^allocin|^adoro cinema|ab \d+:\d+ uhr|startet um/i;
  const NEWS = /news|noticias|nachrichten|nouvelles|notizie|notícias|nyheter|nyheder|뉴스|समाचार/i;
  const ADULT = /adult|xxx|erotic|playboy|hustler|brazzers|\b18\+/i;
  const SERVICES = [
    { key: 'PlutoTV', label: 'Pluto TV', direct: true },
    { key: 'SamsungTVPlus', label: 'Samsung TV Plus', direct: false },
    { key: 'Plex', label: 'Plex', direct: false },
    { key: 'Roku', label: 'Roku', direct: false }
  ];

  // 探してほしいと頼まれた作品・局
  // kind: show=1つの作品の専門局 / station=アメフト等の局 / origin=元の作品を放送している局（専門局ではない）
  const TARGETS = [
    { id: 'batman', ja: 'バットマン', en: 'Batman', kind: 'show', re: /batman/i },
    { id: 'pawn', ja: 'ポーンスターズ', en: 'Pawn Stars', kind: 'show', re: /pawn stars/i },
    { id: 'twd', ja: 'ウォーキング・デッド', en: 'The Walking Dead', kind: 'show', re: /walking dead/i },
    { id: 'xfiles', ja: 'Xファイル', en: 'The X-Files', kind: 'show', re: /x-files/i },
    { id: 'jeannie', ja: 'かわいい魔女ジニー', en: 'I Dream of Jeannie', kind: 'show', re: /i dream of jeannie/i, not: /bella genio/i, auto: true },
    { id: 'bionic', ja: 'バイオニック・ジェミー', en: 'The Bionic Woman', kind: 'show', re: /bionic woman/i, auto: true },
    { id: 'lucy', ja: 'アイ・ラブ・ルーシー', en: 'I Love Lucy', kind: 'show', re: /i love lucy/i, auto: true },
    { id: 'hitchcock', ja: 'ヒッチコック劇場', en: 'Alfred Hitchcock Presents', kind: 'show', re: /alfred hitchcock presents/i, auto: true },
    { id: 'twilight', ja: 'ミステリー・ゾーン', en: 'The Twilight Zone', kind: 'show', re: /twilight zone/i, auto: true },
    { id: 'outer', ja: 'アウター・リミッツ', en: 'The Outer Limits', kind: 'show', re: /outer limits/i, auto: true },
    { id: 'addams', ja: 'アダムス・ファミリー', en: 'The Addams Family', kind: 'show', re: /addams family/i, auto: true },
    { id: 'mi', ja: 'スパイ大作戦', en: 'Mission: Impossible', kind: 'show', re: /mission:? impossible/i, auto: true },
    { id: 'tos', ja: '宇宙大作戦', en: 'Star Trek (The Original Series)', kind: 'show', re: /star trek:? the original series/i, auto: true },
    { id: 'sixmil', ja: '600万ドルの男', en: 'The Six Million Dollar Man', kind: 'show', re: /six million dollar man/i, auto: true },
    // アメリカンフットボールの局（fb: pro＝プロ / college＝大学 / both＝両方）
    { id: 'nfl', ja: 'NFL Channel', en: 'NFL Channel', kind: 'station', g: 'sports', fb: 'pro', re: /^nfl channel$/i },
    { id: 'sbc', ja: 'NFL Super Bowl Classics', en: 'NFL Super Bowl Classics', kind: 'station', g: 'sports', fb: 'pro', re: /super bowl classics/i },
    { id: 'cbshq', ja: 'CBS Sports HQ', en: 'CBS Sports HQ', kind: 'station', g: 'sports', fb: 'pro', re: /^cbs sports hq$/i },
    { id: 'foxs', ja: 'FOX Sports（FOX Sports系の局）', en: 'FOX Sports', kind: 'station', g: 'sports', fb: 'both', re: /^(fox sports|fs[12])\b(?! news)/i },
    { id: 'nbcs', ja: 'NBC Sports NOW', en: 'NBC Sports NOW', kind: 'station', g: 'sports', fb: 'pro', re: /^nbc sports now$/i },
    { id: 'stadium', ja: 'Stadium', en: 'Stadium', kind: 'station', g: 'sports', fb: 'both', re: /^stadium$/i },
    { id: 'fubo', ja: 'Fubo Sports Network', en: 'Fubo Sports Network', kind: 'station', g: 'sports', fb: 'pro', re: /^fubo sports( network)?( hd)?$/i },
    { id: 'sgrid', ja: 'SportsGrid', en: 'SportsGrid', kind: 'station', g: 'sports', fb: 'pro', re: /^sportsgrid$/i },
    { id: 'accdn', ja: 'ACC Digital Network', en: 'ACC Digital Network', kind: 'station', g: 'sports', fb: 'college', re: /^acc digital network\b/i },
    { id: 'acc', ja: 'ACC Network', en: 'ACC Network', kind: 'station', g: 'sports', fb: 'college', re: /^acc network\b/i },
    { id: 'btn', ja: 'Big Ten Network', en: 'Big Ten Network', kind: 'station', g: 'sports', fb: 'college', re: /^big ten network\b|^btn( hd)?$/i },
    { id: 'sec', ja: 'SEC Network', en: 'SEC Network', kind: 'station', g: 'sports', fb: 'college', re: /^sec network\b/i },
    { id: 'espn', ja: 'ESPN系の局', en: 'ESPN', kind: 'station', g: 'sports', fb: 'college', re: /^espn/i },
    { id: 'cbssn', ja: 'CBS Sports Network', en: 'CBS Sports Network', kind: 'station', g: 'sports', fb: 'college', re: /^cbs sports network\b/i },
    { id: 'pac12', ja: 'Pac-12（大学スポーツの局）', en: 'Pac-12', kind: 'station', g: 'sports', fb: 'college', re: /^pac-?12\b/i },
    { id: 'antenna', ja: 'Antenna TV（元の作品を放送する局）', en: 'Antenna TV', kind: 'origin', g: 'drama', re: /^antenna tv$/i },
    { id: 'fetv', ja: 'FETV（元の作品を放送する局）', en: 'FETV', kind: 'origin', g: 'drama', re: /^fetv$/i }
  ];

  const base = t => String(t || '')
    .replace(/\s*[:|–—]\s.*$/, '')
    .replace(/\s*-\s+(s\d+|season|ep|episode|\d).*$/i, '')
    .replace(/\s*\(?\b(s\d+\s*e\d+|season \d+|episode \d+|ep\.? ?\d+)\b\)?.*$/i, '')
    .replace(/[“”"']/g, '').trim();
  const norm = t => base(t).toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function channelsOf(json) {
    const out = [];
    if (json.regions && Object.values(json.regions).some(r => r.channels)) {
      for (const [rk, r] of Object.entries(json.regions)) for (const [id, c] of Object.entries(r.channels || {})) out.push({ regions: [rk], id, c });
    } else if (json.channels) {
      for (const [id, c] of Object.entries(json.channels)) out.push({ regions: c.regions && c.regions.length ? c.regions : ['us'], id, c });
    }
    return out;
  }

  // 番組表の大半（80%以上）が同じ番組なら「1番組の専門局」。full は元の番組名（例：Star Trek: The Original Series）
  function showOf(c) {
    const progs = (c.programs || []).map(p => p[1]).filter(Boolean);
    if (progs.length < 2) return null;
    const groups = [c.group, ...(c.groups || [])].filter(Boolean).join(' ');
    if (SKIP_GROUPS.test(groups) || SKIP_GROUPS.test(c.name || '')) return null;
    const cnt = new Map();
    for (const t of progs) { const k = norm(t); if (k) cnt.set(k, (cnt.get(k) || 0) + 1); }
    let top = null, n = 0;
    for (const [k, v] of cnt) if (v > n) { top = k; n = v; }
    if (!top || n / progs.length < 0.8 || top.length < 2) return null;
    const title = base(progs.find(t => norm(t) === top));
    if (SKIP_TITLES.test(title) || SKIP_SHOW.test(title)) return null;
    // 「Pluto TV ○○」のような寄せ集めの局は、局名に番組名が入っている時だけ専門局とみなす
    if (/^pluto tv\b/i.test(c.name) && !norm(c.name).includes(top.split(' ')[0])) return null;
    const fc = new Map();
    for (const t of progs) if (norm(t) === top) { const f = t.replace(/\s*\(.*$/, '').trim(); fc.set(f, (fc.get(f) || 0) + 1); }
    let full = title, fn = 0; for (const [k, v] of fc) if (v > fn) { full = k; fn = v; }
    return { show: title, full };
  }

  // 局名・番組名が「探した作品・局」に当たるか
  // 名前を合わせる前に、後ろの画質表示「(1080p)」「(720p)」や「[Not 24/7]」などの印を取る（専門局・探した局の全部に効く）
  const clean = t => String(t || '').replace(/\s*\[[^\]]*\]/g, '').replace(/\s*\((\d{3,4}[pi]|\d{3,4}p\d*|HD|SD|FHD|UHD|4K)\)/gi, '').replace(/\s+/g, ' ').trim();
  function targetsOf(name, show, full) {
    name = clean(name); show = clean(show); full = clean(full);
    const out = [];
    for (const t of TARGETS) {
      if (t.not && t.not.test(name)) continue;
      if (t.kind === 'show') {
        if (!show) continue; // 専門局でない局は作品の専門局として扱わない
        if (t.re.test(name) || t.re.test(full || '') || t.re.test(show || '')) out.push(t.id);
      } else if (t.re.test(String(name).trim())) out.push(t.id);
    }
    return out;
  }

  // 返す要素: { n 局名, l ロゴ, svc サービス, id, direct 公式の直接URLあり, c 国名[], kind, s 番組, p 元の番組名, g ジャンル, t 探した作品ID[] }
  function classify(sources, regionName) {
    const byKey = new Map();
    for (const s of SERVICES) {
      const json = sources[s.key]; if (!json) continue;
      for (const { regions, id, c } of channelsOf(json)) {
        const gs = [c.group, ...(c.groups || [])].filter(Boolean).join(' ');
        if (ADULT.test(c.name || '') || ADULT.test(gs)) continue;
        let sh = showOf(c);
        // 番組表では見分けにくくても、局名が作品名そのものの局（例：The Outer Limits）は専門局とみなす
        if (!sh) {
          const nn = norm(c.name || '');
          const t = TARGETS.find(t => t.kind === 'show' && !(t.not && t.not.test(c.name)) && t.re.test(c.name || '') && nn.startsWith(norm(t.en)));
          if (t) sh = { show: t.en, full: t.en };
        }
        const tg = targetsOf(c.name || '', sh && sh.show, sh && sh.full);
        const isNews = !sh && NEWS.test(gs);
        const station = !sh && tg.length ? TARGETS.find(t => t.id === tg[0]) : null;
        if (!sh && !isNews && !station) continue;
        const key = s.key + ':' + id;
        let e = byKey.get(key);
        if (!e) {
          e = { n: c.name, l: c.logo || '', svc: s.label, id, direct: s.direct, c: [] };
          if (sh) { e.kind = 'single'; e.s = sh.show; e.p = sh.full; }
          else if (station) { e.kind = station.kind; e.g = station.g; }
          else { e.kind = 'news'; e.g = 'news'; }
          if (tg.length) e.t = tg;
          byKey.set(key, e);
        }
        for (const r of regions) { const cn = regionName(r); if (cn && !e.c.includes(cn)) e.c.push(cn); }
      }
    }
    return [...byKey.values()];
  }

  root.WebTVSingle = { classify, norm, targetsOf, TARGETS, SERVICES, clean };
  if (typeof module !== 'undefined') module.exports = root.WebTVSingle;
})(typeof window !== 'undefined' ? window : globalThis);
