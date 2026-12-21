// Recherche quotidienne de TOUS les appels d'offres publiés au Tchad.
// Lancé chaque matin par GitHub Actions ; écrit data/tenders.json, lu par l'application iPad.
// Aucune dépendance : Node 20+ (fetch intégré).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const OUT = 'data/tenders.json';
const KEEP_DAYS = 150; // historique conservé
const UA = 'Mozilla/5.0 (compatible; STRATUS-AO/1.0; veille appels d\'offres Tchad)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Outils texte ---------- */
const norm = (s) => (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const decode = (s) => (s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'");
const strip = (s) => decode(decode(s).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? decode(m[1]).trim() : ''; };

const MONTHS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
function iso(y, m, d) {
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && d >= 1 && y >= 2020 && y <= 2035 ? dt.toISOString().slice(0, 10) : null;
}
function dates(text) {
  const t = norm(text); const out = []; let m;
  const r1 = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g;
  while ((m = r1.exec(t))) { const v = iso(+m[3], +m[2], +m[1]); if (v) out.push({ v, i: m.index }); }
  const r2 = /\b(\d{1,2})(?:er)?\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\b/g;
  while ((m = r2.exec(t))) { const v = iso(+m[3], MONTHS[m[2]], +m[1]); if (v) out.push({ v, i: m.index }); }
  return out.sort((a, b) => a.i - b.i);
}
function deadline(text) {
  const t = norm(text); const ds = dates(t);
  for (const k of ['date limite', 'au plus tard', 'deadline', 'closing date', 'avant le', 'depot des offres', 'remise des offres', 'soumission des offres', 'reception des offres', 'submission']) {
    let p = t.indexOf(k);
    while (p >= 0) { const d = ds.find((x) => x.i >= p && x.i - p < 220); if (d) return d.v; p = t.indexOf(k, p + 1); }
  }
  return null;
}
const ORG_RE = [/\b(Minist[èe]re (?:de |du |des |de l'|de la )[^,.;:\n()]{3,70})/i, /\b(Agence [^,.;:\n()]{3,60})/i, /\b(Soci[ée]t[ée] [^,.;:\n()]{3,60})/i,
  /\b(Office [^,.;:\n()]{3,60})/i, /\b(Projet [^,.;:\n()]{3,80})/i, /\b(Programme [^,.;:\n()]{3,80})/i, /\b(Universit[ée] [^,.;:\n()]{3,60})/i, /\b(Mairie [^,.;:\n()]{3,50})/i,
  /\b(PNUD|UNICEF|UNHCR|HCR|PAM|WFP|OMS|FAO|OIM|IOM|UNFPA|Banque mondiale|BAD|BEAC|BID|Union europ[ée]enne|D[ée]l[ée]gation de l'Union europ[ée]enne)\b/i];
function organization(text) {
  const s = strip(text);
  for (const re of ORG_RE) { const m = s.match(re); if (m) return m[1].trim().replace(/\s+/g, ' ').slice(0, 110); }
  return null;
}
const TENDER_RE = /appel d.?offres?|avis d.?appel|\baao\b|\bdao\b|\bami\b|manifestation d.?int[ée]r[êe]t|demande de (?:cotation|prix|propositions?|devis)|consultation (?:restreinte|ouverte|de fournisseurs)|sollicitation de manifestation|recrutement d.?un (?:cabinet|bureau|consultant)|avis (?:g[ée]n[ée]ral|sp[ée]cifique) de passation|invitation (?:to bid|for bids)|request for (?:bids|quotations?|proposals?|expressions? of interest)|expression of interest|\btender\b|\brfq\b|\brfp\b|\bitb\b/i;
const CHAD_RE = /tchad|\bchad\b|n.?dj[ae]m[ée]na|ab[ée]ch[ée]|moundou|sarh|bongor|mongo|doba|am.?timan|ati\b|mao\b|faya|koumra|pala\b|ndjamena/i;

/** Catégories pour les filtres de l'application */
function categories(text) {
  const t = norm(text); const c = [];
  if (/informatique|logiciel|numerique|digital|reseau|telecom|fibre|internet|wifi|serveur|ordinateur|site web|plateforme|cyber|video ?surveillance|data ?center|systeme d.?information|\bict\b|\btic\b|\bit\b|software|computer|network|e-?gouvernement|biometri/.test(t)) c.push('informatique');
  if (/travaux|construction|rehabilitation|refection|forage|route|piste|batiment|genie civil|amenagement|bitumage|ouvrage|centrale|adduction|\bworks\b|civil works/.test(t)) c.push('travaux');
  if (/fourniture|acquisition|achat|equipement|materiel|livraison|mobilier|vehicule|medicament|intrants|\bsupply\b|\bgoods\b|procurement of/.test(t)) c.push('fournitures');
  if (/consultant|cabinet|etude|audit|assistance technique|formation|service|prestation|recrutement|evaluation|maintenance|nettoyage|gardiennage|securite|assurance|\bconsulting\b|services/.test(t)) c.push('services');
  return c.length ? c : ['autres'];
}
const hash = (s) => createHash('sha1').update(norm(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);

async function get(url, { json = false, method = 'GET', body, headers = {} } = {}) {
  const r = await fetch(url, { method, body, headers: { 'User-Agent': UA, 'Accept-Language': 'fr,en;q=0.8', ...headers }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return json ? r.json() : r.text();
}
function rssItems(xml) {
  return [...xml.matchAll(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi)].map(([x]) => ({
    title: strip(tag(x, 'title')),
    link: tag(x, 'link') || (x.match(/<link[^>]+href="([^"]+)"/i) || [])[1] || '',
    date: tag(x, 'pubDate') || tag(x, 'published') || tag(x, 'updated') || tag(x, 'dc:date'),
    html: tag(x, 'content:encoded') || tag(x, 'description') || tag(x, 'content') || tag(x, 'summary'),
    source: strip(tag(x, 'source')),
  }));
}
const isoDay = (d) => { const x = d ? new Date(d) : null; return x && !isNaN(x) ? x.toISOString().slice(0, 10) : null; };

/* ---------- Sources ---------- */
const SOURCES = [
  {
    // Journal tchadien : publie les avis officiels (rubrique Annonces)
    name: 'Alwihda Info', async run() {
      const out = [];
      for (const u of ['https://www.alwihdainfo.com/tag/annonces/rss/', 'https://www.alwihdainfo.com/rss/']) {
        try {
          for (const it of rssItems(await get(u))) {
            const body = strip(it.html);
            if (!TENDER_RE.test(`${it.title} ${body.slice(0, 600)}`)) continue;
            out.push({ title: it.title.replace(/^Tchad\s*:\s*/i, ''), link: it.link, published: isoDay(it.date), text: body });
          }
        } catch (e) { console.log(`  ${u} : ${e.message}`); }
      }
      return out;
    },
  },
  {
    // Recherche d'actualités : avis repris par toute la presse tchadienne et internationale
    name: 'Presse (Google Actualités)', async run() {
      const out = [];
      for (const q of ['"appel d\'offres" Tchad', '"avis d\'appel d\'offres" Tchad', '"manifestation d\'intérêt" Tchad', 'tender Chad N\'Djamena', 'UNICEF Tchad appel d\'offres', 'PNUD Tchad appel d\'offres']) {
        const u = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:30d`)}&hl=fr&gl=TD&ceid=TD:fr`;
        try {
          for (const it of rssItems(await get(u))) {
            const title = it.title.replace(/\s+-\s+[^-]+$/, ''); // retire « - Nom du journal »
            if (!TENDER_RE.test(title) || !CHAD_RE.test(title + it.source)) continue;
            out.push({ title: title.replace(/^Tchad\s*:\s*/i, ''), link: it.link, published: isoDay(it.date), text: title, via: it.source || null });
          }
        } catch (e) { console.log(`  ${q} : ${e.message}`); }
        await sleep(1500);
      }
      return out;
    },
  },
  {
    // Avis de passation des projets financés par la Banque mondiale au Tchad
    name: 'Banque mondiale', async run() {
      let list = [];
      for (const u of [
        'https://search.worldbank.org/api/v2/procnotices?format=json&rows=200&os=0&countrycode_exact=TD&srt=noticedate&order=desc',
        'https://search.worldbank.org/api/v2/procnotices?format=json&rows=200&os=0&project_ctry_name_exact=Chad&srt=noticedate&order=desc',
        'https://search.worldbank.org/api/v2/procnotices?format=json&rows=300&os=0&qterm=Chad&srt=noticedate&order=desc',
      ]) {
        try {
          const j = await get(u, { json: true });
          let l = j.procnotices || [];
          if (!Array.isArray(l)) l = Object.values(l);
          l = l.filter((n) => n && typeof n === 'object');
          if (l[0] && !list.length) console.log('  champs BM :', Object.keys(l[0]).join(','));
          const chad = l.filter((n) => /chad|tchad/i.test([n.project_ctry_name, n.countryshortname, n.project_ctry_code, n.countrycode].flat().join(' ')));
          console.log(`  ${u.split('&').slice(3, 4)} → ${l.length} avis, dont ${chad.length} au Tchad`);
          list.push(...chad);
        } catch (e) { console.log(`  BM : ${e.message}`); }
      }
      return list.map((n) => {
        const title = strip(n.bid_description || n.notice_title || n.project_name || '');
        return {
          title, published: isoDay(n.noticedate),
          deadline: isoDay(n.submission_deadline_date || n.submission_date),
          organization: n.contact_organization || n.borrower || null,
          kind: n.notice_type || null,
          link: n.url || (n.id ? `https://projects.worldbank.org/fr/projects-operations/procurement-detail/${n.id}` : ''),
          text: [title, n.project_name, n.notice_type, n.procurement_group, n.procurement_method_name, strip(n.notice_text || '').slice(0, 6000)].filter(Boolean).join(' — '),
          open: !n.notice_status || !/close|cancel/i.test(n.notice_status),
        };
      }).filter((x) => x.title && !/contract award|attribution/i.test(x.kind || ''));
    },
  },
  {
    // Banque islamique de développement : page Tchad
    name: 'BID (Banque islamique de développement)', async run() {
      const html = await get('https://www.isdb.org/project-procurement/fr/taxonomy/term/137');
      const out = [];
      const seen = new Set();
      const NAV = /supports p[ée]dagogiques|appels d.offres$|consultants portal|vendor registration|project procurement|documents$|log ?in|register|learning resources|tenders$/i;
      for (const [, href, title] of html.matchAll(/<a[^>]+href="(\/project-procurement\/[^"]+)"[^>]*>\s*([^<]{12,300})\s*<\/a>/g)) {
        if (NAV.test(strip(title).trim()) || strip(title).length < 25 || seen.has(href)) continue;
        seen.add(href);
        const pos = html.indexOf(href);
        const around = strip(html.slice(pos, pos + 900));
        if (/ferm[ée]|closed/i.test(around.slice(0, 300))) continue;
        out.push({ title: strip(title), link: `https://www.isdb.org${href}`, text: around, published: isoDay((around.match(/\d{1,2} \w+ \d{4}/) || [])[0]) });
      }
      return out;
    },
  },
  {
    // Journal officiel de l'UE : marchés exécutés au Tchad (délégation UE, ECHO…)
    name: 'Union européenne (TED)', async run() {
      const body = JSON.stringify({ query: 'place-of-performance IN (TCD)', fields: ['publication-number', 'notice-title', 'publication-date', 'deadline-receipt-tender-date-lot', 'buyer-name'], page: 1, limit: 50, scope: 'ACTIVE', paginationMode: 'PAGE_NUMBER' });
      const j = await get('https://api.ted.europa.eu/v3/notices/search', { json: true, method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
      const pick = (v) => (v && typeof v === 'object' ? (v.fra || v.FRA || v.eng || v.ENG || Object.values(v)[0]) : v);
      return (j.notices || []).map((n) => {
        const title = strip(String(pick(n['notice-title']) || ''));
        const dl = [].concat(n['deadline-receipt-tender-date-lot'] || [])[0];
        return {
          title, published: isoDay(n['publication-date']), deadline: isoDay(dl), organization: String(pick([].concat(n['buyer-name'] || [])[0]) || '') || null,
          link: `https://ted.europa.eu/fr/notice/-/detail/${n['publication-number']}`, text: title,
        };
      }).filter((x) => x.title && CHAD_RE.test(x.title));
    },
  },
  {
    // Sites d'information qui relaient les avis (WordPress : flux RSS de recherche)
    name: 'Tchadinfos / LesOpportunités', async run() {
      const out = [];
      for (const u of ["https://tchadinfos.com/?s=appel+d%27offres&feed=rss2", "https://tchadinfos.com/?s=manifestation+d%27int%C3%A9r%C3%AAt&feed=rss2",
        'https://www.lesopportunites.com/?s=Tchad&feed=rss2']) {
        try {
          for (const it of rssItems(await get(u))) {
            const body = strip(it.html);
            if (!TENDER_RE.test(`${it.title} ${body.slice(0, 500)}`) || !CHAD_RE.test(`${it.title} ${body}`)) continue;
            out.push({ title: it.title.replace(/^Tchad\s*:\s*/i, '').replace(/,\s*Tchad$/i, ''), link: it.link, published: isoDay(it.date), text: body });
          }
        } catch (e) { console.log(`  ${u} : ${e.message}`); }
        await sleep(1500);
      }
      return out;
    },
  },
  {
    // Nations Unies (UNICEF, PNUD, PAM, HCR, OIM… au Tchad)
    name: 'ONU (UNGM)', async run() {
      const out = [];
      for (const word of ['Tchad', 'Chad', "N'Djamena"]) {
        const body = JSON.stringify({ PageIndex: 0, PageSize: 50, Title: '', Description: word, Reference: '', PublishedFrom: '', PublishedTo: '', DeadlineFrom: new Date().toISOString().slice(0, 10).split('-').reverse().join('-').replace(/-/g, '-'), DeadlineTo: '', Countries: [], Agencies: [], UNSPSCs: [], NoticeTypes: [], SortField: 'DatePublished', SortAscending: false, isPicker: false, IsSustainable: false, IsActive: true, NoticeDisplayType: null, NoticeSearchTotalLabelId: 'noticeSearchTotal', TypeOfCompetitions: [] });
        try {
          const html = await get('https://www.ungm.org/Public/Notice/Search', { method: 'POST', body, headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: 'https://www.ungm.org/Public/Notice', Origin: 'https://www.ungm.org' } });
          const rows = html.split(/data-noticeid="/).slice(1);
          if (!rows.length) console.log(`  UNGM ${word} : 0 ligne (${html.length} caractères) ${strip(html).slice(0, 160)}`);
          for (const r of rows) {
            const id = r.match(/^(\d+)/)?.[1];
            const cells = [...r.matchAll(/<div[^>]*class="[^"]*tableCell[^"]*"[^>]*>([\s\S]*?)<\/div>/g)].map((m) => strip(m[1])).filter(Boolean);
            const title = strip((r.match(/<span[^>]*class="[^"]*ungm-title[^"]*"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || cells[0] || '');
            const text = cells.join(' | ');
            if (!title || !CHAD_RE.test(text + title)) continue;
            const ds = dates(text);
            out.push({ title, link: id ? `https://www.ungm.org/Public/Notice/${id}` : '', text,
              deadline: ds[0]?.v || null, published: ds[1]?.v || null,
              organization: cells.find((c) => /^(UNICEF|UNDP|PNUD|WFP|PAM|UNHCR|HCR|IOM|OIM|UNFPA|FAO|WHO|OMS|UNOPS|ILO|UNESCO|UN ?Women|UNIDO)/i.test(c)) || null });
          }
        } catch (e) { console.log(`  UNGM ${word} : ${e.message}`); }
        await sleep(1500);
      }
      return out;
    },
  },
];

// Offres d'emploi (un poste pour une personne) : ce ne sont pas des appels d'offres pour une entreprise
const JOB_RE = /appel [àa] candidatures?|au poste d|postes? [àa] pourvoir|\bstagiaire|offre d.emploi|\bspecialist$|\bsp[ée]cialiste$/i;

/* ---------- Programme principal ---------- */
const prev = process.env.RESET ? { items: [] } : await readFile(OUT, 'utf8').then(JSON.parse).catch(() => ({ items: [] }));
const byKey = new Map(prev.items.map((i) => [i.id, i]));
const today = new Date().toISOString().slice(0, 10);
const report = [];

for (const src of SOURCES) {
  const t0 = Date.now();
  try {
    const raw = await src.run();
    let added = 0;
    for (const r of raw) {
      if (!r.title || r.title.length < 12 || JOB_RE.test(r.title)) continue;
      const text = `${r.title}\n${r.text || ''}`;
      const id = hash(r.title);
      const ex = byKey.get(id);
      const item = {
        id, title: r.title.slice(0, 400), link: r.link || ex?.link || '',
        organization: r.organization || ex?.organization || organization(text),
        published: r.published || ex?.published || today,
        deadline: r.deadline || ex?.deadline || deadline(text),
        categories: categories(text),
        source: src.name + (r.via ? ` · ${r.via}` : ''),
        excerpt: (r.text && r.text !== r.title ? r.text : '').slice(0, 1500),
        firstSeen: ex?.firstSeen || today,
        lastSeen: today,
      };
      if (r.open === false) item.closed = true;
      if (!ex) added++;
      byKey.set(id, { ...ex, ...item });
    }
    report.push({ source: src.name, found: raw.length, added, ms: Date.now() - t0 });
    console.log(`✔ ${src.name} : ${raw.length} trouvés, ${added} nouveaux`);
  } catch (e) {
    report.push({ source: src.name, found: 0, added: 0, error: e.message });
    console.log(`✘ ${src.name} : ${e.message}`);
  }
}

const limit = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
const items = [...byKey.values()]
  .filter((i) => i.lastSeen >= limit || (i.deadline && i.deadline >= today))
  .sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || String(b.published).localeCompare(String(a.published)));
await mkdir('data', { recursive: true });
await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), report, count: items.length, items }, null, 1));
console.log(`Total : ${items.length} appels d'offres enregistrés`);
