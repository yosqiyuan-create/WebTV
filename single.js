/* Web TV — 1つの番組・1つの作品だけを流す「専門局」を番組表から見分ける
   データ: i.mjh.nz（Pluto TV / Samsung TV Plus / Roku の無料チャンネル一覧と番組表、無料・公開） */
(function (root) {
  'use strict';
  const SKIP_GROUPS = /news|noticias|nachrichten|sport|music|música|musik|shop|weather|local|relig|faith|radio|podcast|holiday|xmas|christmas|trending|spotlight/i;
  const SKIP_TITLES = /^(movie|movies|película|peliculas|películas|film|films|paid programming|off air|sign off|tba|to be announced|programa|programación|news|live|en vivo|sports?)$/i;
  const SKIP_SHOW = /fireplace|blizzard|aquarium|^bloomberg|^bbc |\blive$|\bLT$|pluto tv|^azteca|^caras tv|^allocin|^adoro cinema|ab \d+:\d+ uhr|startet um/i;
  // ニュース専門の無料チャンネル（番組表のジャンルで見分ける）
  const NEWS = /news|noticias|nachrichten|nouvelles|notizie|notícias|nyheter|nyheder|뉴스|समाचार/i;
  const SERVICES = [
    { key: 'PlutoTV', prefix: 'plu', label: 'Pluto TV' },
    { key: 'SamsungTVPlus', prefix: 'stvp', label: 'Samsung TV Plus' },
    { key: 'Roku', prefix: 'rok', label: 'Roku' }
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
      for (const [rk, r] of Object.entries(json.regions)) for (const [id, c] of Object.entries(r.channels || {})) out.push({ region: rk, id, c });
    } else if (json.channels) {
      for (const [id, c] of Object.entries(json.channels)) out.push({ region: 'us', id, c });
    }
    return out;
  }

  // 番組表の大半（80%以上）が同じ番組なら「1番組の専門局」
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
    // 局名そのままが番組名になっている「ニュース・生放送」型は、局名に番組名が含まれない時だけ除く
    return title;
  }

  // sources: { PlutoTV: json, SamsungTVPlus: json, Roku: json }  regionName: 'us' -> 'United States'
  function classify(sources, regionName) {
    const byUrl = new Map();
    for (const s of SERVICES) {
      const json = sources[s.key]; if (!json) continue;
      for (const { region, id, c } of channelsOf(json)) {
        const show = showOf(c);
        const news = !show && NEWS.test([c.group, ...(c.groups || [])].filter(Boolean).join(' '));
        if (!show && !news) continue;
        const u = `https://jmp2.uk/${s.prefix}-${id}.m3u8`;
        let e = byUrl.get(u);
        if (!e) { e = show ? { n: c.name, l: c.logo || '', u, s: show, v: s.label, c: [] } : { n: c.name, l: c.logo || '', u, g: 'news', v: s.label, c: [] }; byUrl.set(u, e); }
        const cn = regionName(region);
        if (cn && !e.c.includes(cn)) e.c.push(cn);
      }
    }
    return [...byUrl.values()];
  }

  root.WebTVSingle = { classify, norm, SERVICES };
  if (typeof module !== 'undefined') module.exports = root.WebTVSingle;
})(typeof window !== 'undefined' ? window : globalThis);
