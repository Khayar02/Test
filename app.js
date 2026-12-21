// STRATUS — Appels d'offres : application web installable pour iPad
'use strict';

/* ===================== Constantes ===================== */
const STATUSES = {
  repere: { label: 'Repéré', color: '#607D8B' },
  analyse: { label: 'En analyse', color: '#1E88E5' },
  preparation: { label: 'En préparation', color: '#d39400' },
  soumis: { label: 'Soumis', color: '#8E24AA' },
  gagne: { label: 'Gagné', color: '#2E7D32' },
  perdu: { label: 'Perdu', color: '#C62828' },
  abandonne: { label: 'Abandonné', color: '#757575' },
};
const STATUS_KEYS = Object.keys(STATUSES);
const SECTORS = ['Réseau', 'Télécommunications', 'Développement web', 'Logiciel', 'Matériel informatique',
  'Cybersécurité', 'Vidéosurveillance', 'Conseil / formation', 'Autre'];
const PRIORITIES = { 1: 'Haute', 2: 'Moyenne', 3: 'Basse' };
const CHECKLIST = ['RCCM', 'NIF', 'Attestation fiscale', 'Attestation CNPS', 'Caution bancaire de soumission',
  'Références techniques', "CV de l'équipe", 'Offre technique', 'Offre financière'];
const LIB_CATS = ['Administratif', 'Technique', 'Commercial', 'Financier', 'Autre'];
const SOURCE_TYPES = { web: 'Page web', rss: 'Flux RSS', email: 'Alertes e-mail', worldbank: 'API Banque mondiale' };
const LOCK_AFTER_MS = 5 * 60 * 1000; // verrouillage après 5 min en arrière-plan

/* ===================== Outils ===================== */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NUM = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const fcfa = (v) => (v == null || v === '' || isNaN(v) ? '—' : `${NUM.format(v)} FCFA`);
const dFr = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '—');
const dtFr = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ') : '—');
const nowIso = () => new Date().toISOString();
const todayStart = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const isClosed = (st) => ['gagne', 'perdu', 'abandonne'].includes(st);
const needsDeadline = (st) => ['repere', 'analyse', 'preparation'].includes(st);

function daysLeft(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d)) return null;
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((b - todayStart()) / 86400000);
}
function daysLabel(iso) {
  const n = daysLeft(iso);
  if (n == null) return 'Sans date limite';
  if (n < 0) return `Dépassée de ${-n} j`;
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return 'Demain';
  return `Dans ${n} jours`;
}
function parseAmount(s) {
  const c = String(s ?? '').replace(/[\s\u00A0\u202F]/g, '').replace(',', '.');
  if (!c) return null;
  const n = Number(c);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}
const toLocalInput = (iso) => { // pour <input type="datetime-local">
  if (!iso) return '';
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const toDateInput = (iso) => (iso ? toLocalInput(iso).slice(0, 10) : '');

function statusChip(st) {
  const s = STATUSES[st] || STATUSES.repere;
  return `<span class="chip" style="color:${s.color}">${s.label}</span>`;
}
function deadlineBadge(iso, active = true) {
  const n = daysLeft(iso);
  let c = 'var(--muted)';
  if (active && n != null) c = n < 0 ? '#888' : n <= 3 ? 'var(--red)' : n <= 7 ? 'var(--orange)' : 'var(--green)';
  return `<span class="dl" style="color:${c}">⏰ ${esc(active ? daysLabel(iso) : dFr(iso))}</span>`;
}

let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = err ? 'err' : '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
}

/* ===================== Fenêtre modale ===================== */
let modalResolve = null;
function modal(html, { onSubmit } = {}) {
  const m = $('#modal');
  $('.box', m).innerHTML = html;
  m.classList.remove('hidden');
  const form = $('form', m);
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (onSubmit) {
        const ok = await onSubmit(new FormData(form), form);
        if (ok !== false) closeModal(true);
      } else closeModal(true);
    });
  }
  return new Promise((res) => (modalResolve = res));
}
function closeModal(v = false) {
  $('#modal').classList.add('hidden');
  $('#modal .box').innerHTML = '';
  if (modalResolve) { modalResolve(v); modalResolve = null; }
}
function confirmBox(title, text, ok = 'Supprimer') {
  return modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button>
    <button type="button" class="btn danger" onclick="closeModal(true)">${esc(ok)}</button></div>`);
}
function promptBox(title, label, value = '') {
  return new Promise((resolve) => {
    modal(`<h3>${esc(title)}</h3><form><label class="f">${esc(label)}<input type="text" name="v" value="${esc(value)}" autofocus></label>
      <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Valider</button></div></form>`,
    { onSubmit: (fd) => { resolve(String(fd.get('v') || '').trim()); } }).then((ok) => { if (!ok) resolve(null); });
  });
}

/* ===================== État de l'application ===================== */
const S = {
  view: 'dashboard',
  tenderId: null,
  contactId: null,
  filter: { q: '', status: '', sector: '', from: '', to: '', min: '', max: '' },
  foundPeriod: 'all',
  foundStatus: 'new',
  syncing: false,
  syncError: null,
  remote: null, // sources / mots-clés / journal du serveur
};
const CFG = { serverUrl: '', apiKey: '', lastSync: null, lastSyncLocal: null };

async function loadConfig() {
  for (const k of Object.keys(CFG)) CFG[k] = await DB.kvGet(k, CFG[k]);
}
async function saveConfig(k, v) { CFG[k] = v; await DB.kvSet(k, v); }
const serverReady = () => !!(CFG.serverUrl && CFG.apiKey);

/* ===================== Code PIN ===================== */
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const Lock = {
  pin: '', first: null, hasPin: false, fails: 0, lockedUntil: 0, hiddenAt: 0,
  async show() {
    this.hasPin = !!(await DB.kvGet('pinHash'));
    this.fails = await DB.kvGet('pinFails', 0);
    this.pin = ''; this.first = null;
    $('#lock').classList.remove('hidden');
    this.draw();
  },
  draw(msg = '') {
    const title = !this.hasPin ? (this.first == null ? 'Créez votre code PIN (4 à 6 chiffres)' : 'Confirmez le code PIN') : 'Entrez votre code PIN';
    const locked = Date.now() < this.lockedUntil;
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => `<button onclick="Lock.tap('${d}')">${d}</button>`).join('');
    $('#lock').innerHTML = `${LOGO.replace('fill="#fff"', 'fill="var(--brand-2)"')}<h1>STRATUS</h1><div class="muted">Appels d'offres</div>
      <p style="margin-top:26px">${title}</p>
      <div class="dots">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i < this.pin.length ? 'on' : ''} ${i >= 4 ? 'opt' : ''}"></i>`).join('')}</div>
      <div id="lockmsg">${locked ? `Trop d'essais. Réessayez dans ${Math.ceil((this.lockedUntil - Date.now()) / 1000)} s` : esc(msg)}</div>
      <div class="pad">${keys}<button onclick="Lock.back()">⌫</button><button onclick="Lock.tap('0')">0</button>
      <button class="ok" onclick="Lock.ok()">✓</button></div>`;
    if (locked) setTimeout(() => this.draw(), 1000);
  },
  async tap(d) {
    if (Date.now() < this.lockedUntil || this.pin.length >= 6) return;
    this.pin += d;
    this.draw();
    if (this.hasPin && this.pin.length >= 4 && (await this.check(this.pin))) this.unlock();
  },
  back() { this.pin = this.pin.slice(0, -1); this.draw(); },
  async check(pin) { return (await sha256(`${await DB.kvGet('pinSalt', '')}:${pin}`)) === (await DB.kvGet('pinHash')); },
  async ok() {
    if (this.pin.length < 4) return this.draw('Au moins 4 chiffres');
    if (!this.hasPin) {
      if (this.first == null) { this.first = this.pin; this.pin = ''; return this.draw(); }
      if (this.first !== this.pin) { this.first = null; this.pin = ''; return this.draw('Les codes ne correspondent pas, recommencez'); }
      await setPin(this.pin);
      return this.unlock();
    }
    if (await this.check(this.pin)) return this.unlock();
    this.fails++;
    await DB.kvSet('pinFails', this.fails);
    if (this.fails % 5 === 0) this.lockedUntil = Date.now() + 30000 * (this.fails / 5);
    this.pin = '';
    this.draw('Code incorrect');
  },
  async unlock() {
    await DB.kvSet('pinFails', 0);
    $('#lock').classList.add('hidden');
    $('#lock').innerHTML = '';
    if (!App.started) App.start();
  },
};
async function setPin(pin) {
  const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await DB.kvSet('pinSalt', salt);
  await DB.kvSet('pinHash', await sha256(`${salt}:${pin}`));
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) Lock.hiddenAt = Date.now();
  else if (App.started && Lock.hiddenAt && Date.now() - Lock.hiddenAt > LOCK_AFTER_MS) Lock.show();
  else if (App.started && serverReady()) sync(true);
});

/* ===================== Données d'exemple ===================== */
async function seedIfNeeded() {
  if (await DB.kvGet('seeded')) return;
  const day = (d, h = 10) => { const t = todayStart(); t.setDate(t.getDate() + d); t.setHours(h); return t.toISOString(); };
  const samples = [
    { reference: 'AAO N°012/MPEN/2026', title: "Fourniture et installation d'un réseau LAN et Wi-Fi au ministère", organization: "Ministère des Postes et de l'Économie numérique", sector: 'Réseau', source: 'Journal', deadline: day(2), submissionMode: "Dépôt physique au secrétariat, N'Djamena", budget: 45000000, bidBond: 900000, status: 'preparation', goDecision: 'go', goReason: 'Cœur de métier, références similaires', priority: 1, owner: 'Issa' },
    { reference: 'DAO 2026/045', title: 'Développement du site web et de la plateforme de gestion des dossiers', organization: 'Agence de développement des TIC', sector: 'Développement web', source: 'ARMP', deadline: day(6), budget: 18000000, status: 'analyse', priority: 2 },
    { reference: 'RFQ-TCD-2026-118', title: "Installation de vidéosurveillance dans les bureaux de N'Djamena et Abéché", organization: 'PNUD Tchad', sector: 'Vidéosurveillance', source: 'UNGM', deadline: day(-5), budget: 25000000, status: 'soumis', goDecision: 'go', priority: 2 },
    { reference: 'AAO 07/2026', title: "Audit de sécurité informatique et tests d'intrusion", organization: 'Banque commerciale', sector: 'Cybersécurité', source: 'Contact', deadline: day(-40), budget: 12000000, status: 'gagne', amountWon: 11500000, priority: 1 },
    { reference: 'AAO 03/2026', title: 'Fourniture de 200 ordinateurs portables', organization: "Ministère de l'Éducation nationale", sector: 'Matériel informatique', source: 'Journal', deadline: day(-60), budget: 90000000, status: 'perdu', priority: 3 },
  ];
  for (const s of samples) {
    const id = await DB.put('tenders', { priority: 2, ...s, createdAt: nowIso(), updatedAt: nowIso() });
    for (let i = 0; i < CHECKLIST.length; i++) {
      const done = s.status === 'preparation' ? i < 5 : s.status !== 'analyse';
      await DB.put('checklist', { tenderId: id, label: CHECKLIST[i], done, position: i });
    }
  }
  for (const c of [
    { organization: "Ministère des Postes et de l'Économie numérique", name: 'M. Mahamat', role: 'Direction des marchés', phone: '+235 66 00 00 00' },
    { organization: 'PNUD Tchad', name: 'Service achats', role: 'Procurement', email: 'achats@exemple.org' },
    { organization: 'Agence de développement des TIC', name: 'Mme Achta', role: 'Cellule passation' },
  ]) await DB.put('contacts', c);
  for (const d of [
    { name: 'RCCM STRATUS', category: 'Administratif' },
    { name: 'Attestation fiscale', category: 'Administratif', expiresAt: day(20, 8) },
    { name: 'Attestation CNPS', category: 'Administratif', expiresAt: day(75, 8) },
    { name: 'Plaquette de présentation STRATUS', category: 'Commercial' },
  ]) await DB.put('library', { ...d, addedAt: nowIso() });
  await DB.put('found', {
    remoteId: -1, sourceName: 'Exemple', status: 'new', foundAt: nowIso(), score: 78,
    title: "Avis d'appel d'offres : acquisition de serveurs et d'onduleurs pour le centre de données",
    summary: "Exemple d'avis trouvé par la recherche quotidienne. Configurez le serveur dans Paramètres pour recevoir les vrais avis.",
    organization: 'Office national (exemple)', deadline: day(14), matchedKeywords: 'serveur, onduleur, data center',
  });
  await DB.kvSet('seeded', true);
}

/* ===================== Serveur et synchronisation ===================== */
async function api(path, { method = 'GET', body, query } = {}) {
  if (!serverReady()) throw new Error('Serveur non configuré (Paramètres)');
  const url = new URL(`${CFG.serverUrl}/api${path}`);
  if (query) Object.entries(query).forEach(([k, v]) => v != null && url.searchParams.set(k, v));
  let r;
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), path.startsWith('/search') ? 600000 : 20000);
    r = await fetch(url, {
      method, signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-api-key': CFG.apiKey },
      body: body == null ? undefined : JSON.stringify(body),
    });
  } catch (_) {
    throw new Error('Serveur injoignable : vérifiez la connexion');
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error((data && data.error) || `Erreur ${r.status}`);
  return data;
}

async function sync(silent = false) {
  if (!serverReady() || S.syncing) return { fresh: 0 };
  S.syncing = true; drawNav();
  try {
    for (const a of await DB.all('pending')) {
      try {
        await api(`/found/${a.remoteId}/status`, { method: 'POST', body: { status: a.status } });
        await DB.del('pending', a.id);
      } catch (e) {
        if (String(e.message).includes('injoignable')) throw e;
        await DB.del('pending', a.id);
      }
    }
    const res = await api('/found', { query: { since: CFG.lastSync } });
    let fresh = 0;
    for (const j of res.items) {
      const existing = await DB.get('found', j.id);
      if (!existing) fresh++;
      await DB.put('found', {
        remoteId: j.id, sourceName: j.source_name, title: j.title, link: j.link, summary: j.summary,
        organization: j.organization, publishedAt: j.published_at, deadline: j.deadline, score: j.score,
        matchedKeywords: j.matched_keywords, status: j.status,
        foundAt: j.found_at ? new Date(`${j.found_at.replace(' ', 'T')}Z`).toISOString() : nowIso(),
      });
    }
    await saveConfig('lastSync', res.serverTime);
    await saveConfig('lastSyncLocal', nowIso());
    S.syncError = null;
    if (!silent) toast(`${fresh} nouvel(s) avis reçu(s)`);
    return { fresh };
  } catch (e) {
    S.syncError = e.message;
    if (!silent) toast(e.message, true);
    return { fresh: 0, error: e.message };
  } finally {
    S.syncing = false;
    render();
  }
}

async function setFoundStatus(remoteId, status) {
  const f = await DB.get('found', remoteId);
  if (!f) return;
  f.status = status;
  await DB.put('found', f);
  if (remoteId > 0) await DB.put('pending', { remoteId, status, createdAt: nowIso() });
  sync(true);
}

function guessSector(text) {
  const t = text.toLowerCase();
  const rules = [
    [/vid[ée]o/, 'Vidéosurveillance'], [/cyber|s[ée]curit[ée] informatique|intrusion/, 'Cybersécurité'],
    [/site web|site internet|plateforme/, 'Développement web'], [/logiciel|software|application/, 'Logiciel'],
    [/t[ée]l[ée]com|fibre/, 'Télécommunications'], [/r[ée]seau|network|wifi|c[âa]blage/, 'Réseau'],
    [/ordinateur|mat[ée]riel|serveur|onduleur/, 'Matériel informatique'], [/formation|conseil|audit/, 'Conseil / formation'],
  ];
  for (const [re, s] of rules) if (re.test(t)) return s;
  return 'Autre';
}

/* ===================== Accès aux données ===================== */
const Tenders = {
  async list(f = {}) {
    let list = await DB.all('tenders');
    const q = (f.q || '').trim().toLowerCase();
    if (q) list = list.filter((t) => [t.title, t.reference, t.organization, t.notes].some((x) => (x || '').toLowerCase().includes(q)));
    if (f.status) list = list.filter((t) => t.status === f.status);
    if (f.sector) list = list.filter((t) => t.sector === f.sector);
    if (f.from) list = list.filter((t) => t.deadline && new Date(t.deadline) >= new Date(`${f.from}T00:00`));
    if (f.to) list = list.filter((t) => t.deadline && new Date(t.deadline) <= new Date(`${f.to}T23:59`));
    if (f.min !== '' && f.min != null) list = list.filter((t) => (t.budget ?? -1) >= Number(f.min));
    if (f.max !== '' && f.max != null) list = list.filter((t) => t.budget != null && t.budget <= Number(f.max));
    // Dossiers ouverts d'abord (date limite la plus proche en haut), puis les autres (les plus récents en haut)
    const rank = (t) => (needsDeadline(t.status) ? (t.deadline ? 0 : 1) : 2);
    return list.sort((a, b) => rank(a) - rank(b) || (rank(a) === 2
      ? String(b.deadline || '').localeCompare(String(a.deadline || ''))
      : String(a.deadline || '').localeCompare(String(b.deadline || ''))));
  },
  async create(t) {
    const id = await DB.put('tenders', { priority: 2, sector: 'Autre', status: 'repere', ...t, createdAt: nowIso(), updatedAt: nowIso() });
    for (let i = 0; i < CHECKLIST.length; i++) await DB.put('checklist', { tenderId: id, label: CHECKLIST[i], done: false, position: i });
    return id;
  },
  async save(t) { t.updatedAt = nowIso(); await DB.put('tenders', t); },
  async remove(id) {
    for (const c of await DB.byTender('checklist', id)) await DB.del('checklist', c.id);
    for (const d of await DB.byTender('documents', id)) await DB.del('documents', d.id);
    await DB.del('tenders', id);
  },
  async progress() {
    const map = {};
    for (const c of await DB.all('checklist')) {
      map[c.tenderId] = map[c.tenderId] || [0, 0];
      map[c.tenderId][0] += c.done ? 1 : 0;
      map[c.tenderId][1] += 1;
    }
    return Object.fromEntries(Object.entries(map).map(([k, [d, n]]) => [k, n ? d / n : 0]));
  },
  async stats() {
    const all = await DB.all('tenders');
    const by = Object.fromEntries(STATUS_KEYS.map((k) => [k, 0]));
    let won = 0;
    for (const t of all) {
      by[t.status] = (by[t.status] || 0) + 1;
      if (t.status === 'gagne') won += Number(t.amountWon ?? t.budget ?? 0);
    }
    const decided = by.gagne + by.perdu;
    return { by, won, rate: decided ? by.gagne / decided : null, total: all.length };
  },
};

/* ===================== Navigation ===================== */
const LOGO = '<svg viewBox="0 0 24 24"><path fill="#fff" d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"/></svg>';
const VIEWS = [
  ['dashboard', '📊', 'Tableau de bord'], ['found', '🔎', 'Nouveaux'], ['tenders', '📁', "Appels d'offres"],
  ['library', '🗂️', 'Bibliothèque'], ['contacts', '👥', 'Contacts'], ['reports', '📄', 'Rapports'], ['settings', '⚙️', 'Paramètres'],
];
let newCount = 0;
async function drawNav() {
  newCount = (await DB.all('found')).filter((f) => f.status === 'new').length;
  $('#side').innerHTML = `<div class="logo">${LOGO}STRATUS</div>
    ${VIEWS.map(([k, i, l]) => `<button class="nav ${S.view === k ? 'active' : ''}" onclick="go('${k}')"><span class="ico">${i}</span>${l}
      ${k === 'found' && newCount ? `<span class="badge">${newCount}</span>` : ''}</button>`).join('')}
    <div class="side-foot">${S.syncing ? '<span class="spin"></span> Synchronisation…' : CFG.lastSyncLocal ? `Synchro : ${dtFr(CFG.lastSyncLocal)}` : 'Hors ligne : données locales'}</div>`;
}
function go(view, opts = {}) {
  S.view = view;
  if (opts.tenderId !== undefined) S.tenderId = opts.tenderId;
  if (opts.contactId !== undefined) S.contactId = opts.contactId;
  render();
  $('#main').scrollTop = 0;
}
async function render() {
  drawNav();
  const main = $('#main');
  main.classList.toggle('md-host', ['tenders', 'contacts'].includes(S.view));
  const views = { dashboard: viewDashboard, found: viewFound, tenders: viewTenders, library: viewLibrary, contacts: viewContacts, reports: viewReports, settings: viewSettings };
  try {
    main.innerHTML = await views[S.view]();
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="content"><div class="banner err">Erreur d'affichage : ${esc(e.message)}</div></div>`;
  }
}
const topBar = (title, actions = '') => `<div class="top"><h1>${title}</h1>${actions}</div>`;
const syncBtn = () => (serverReady() ? `<button class="btn tonal sm" onclick="sync()" ${S.syncing ? 'disabled' : ''}>${S.syncing ? '<span class="spin"></span>' : '⟳'} Synchroniser</button>` : '');

/* ===================== Tableau de bord ===================== */
async function viewDashboard() {
  const st = await Tenders.stats();
  const tenders = await DB.all('tenders');
  const found = await DB.all('found');
  const t0 = todayStart();
  const w0 = new Date(t0); w0.setDate(w0.getDate() - 6);
  const newToday = found.filter((f) => f.status === 'new' && new Date(f.foundAt) >= t0).length;
  const newWeek = found.filter((f) => f.status === 'new' && new Date(f.foundAt) >= w0).length;
  const upcoming = tenders.filter((t) => needsDeadline(t.status) && t.deadline && daysLeft(t.deadline) >= 0 && daysLeft(t.deadline) <= 7)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const expiring = (await DB.all('library')).filter((d) => d.expiresAt && daysLeft(d.expiresAt) <= 30).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const active = st.by.repere + st.by.analyse + st.by.preparation;
  const stat = (icon, color, value, label, view) =>
    `<div class="card stat" ${view ? `onclick="go('${view}')"` : ''}><div class="circle" style="background:${color}22;color:${color}">${icon}</div><div><b>${value}</b><span class="muted small">${label}</span></div></div>`;
  return `${topBar('Tableau de bord', syncBtn())}<div class="content">
    ${!serverReady() ? `<div class="banner info">ℹ️ <div class="grow" style="flex:1"><b>Recherche quotidienne non configurée.</b><br><span class="small">Indiquez l'adresse du serveur et la clé dans Paramètres.</span></div><button class="btn sm" onclick="go('settings')">Configurer</button></div>` : ''}
    ${S.syncError && serverReady() ? `<div class="banner err">📡 Hors ligne : ${esc(S.syncError)}. Les données locales restent utilisables.</div>` : ''}
    <div class="grid">
      ${stat('🆕', '#00897b', newToday, "Nouveaux aujourd'hui", 'found')}
      ${stat('🔎', '#3949ab', newWeek, 'Nouveaux cette semaine', 'found')}
      ${stat('📂', '#e65100', active, 'Dossiers en cours', 'tenders')}
      ${stat('🏆', '#2e7d32', st.rate == null ? '—' : `${Math.round(st.rate * 100)} %`, 'Taux de réussite')}
    </div>
    ${stat('💰', '#1b5e20', fcfa(st.won), 'Montant total gagné')}
    <h2>Dates limites des 7 prochains jours<span class="spacer"></span><button class="btn ghost sm" onclick="go('tenders')">Tout voir</button></h2>
    <div class="card flush">${upcoming.length ? upcoming.map((t) => `
      <div class="row" onclick="openTender(${t.id})" style="${daysLeft(t.deadline) <= 3 ? 'background:rgba(198,40,40,.07)' : ''}">
        <span style="font-size:22px">${daysLeft(t.deadline) <= 3 ? '🔴' : '🟠'}</span>
        <div class="grow"><div class="title">${esc(t.title)}</div><div class="muted small">${esc(t.organization || '')} — ${dtFr(t.deadline)}</div></div>
        ${deadlineBadge(t.deadline)} ${statusChip(t.status)}</div>`).join('') : '<div class="row">✅ Aucune date limite cette semaine</div>'}</div>
    <h2>Répartition par statut</h2>
    <div class="card">${STATUS_KEYS.map((k) => `
      <div style="display:flex;align-items:center;gap:12px;margin:6px 0"><span style="width:130px">${STATUSES[k].label}</span>
      <div class="bar" style="flex:1;margin:0;height:14px"><i style="width:${st.total ? (st.by[k] / st.total) * 100 : 0}%;background:${STATUSES[k].color}"></i></div>
      <b style="width:30px;text-align:right">${st.by[k]}</b></div>`).join('')}</div>
    ${expiring.length ? `<h2>Documents à renouveler<span class="spacer"></span><button class="btn ghost sm" onclick="go('library')">Bibliothèque</button></h2>
      <div class="card flush">${expiring.map((d) => `<div class="row" onclick="go('library')">📅<div class="grow"><b>${esc(d.name)}</b>
      <div class="small" style="color:${daysLeft(d.expiresAt) < 0 ? 'var(--red)' : 'var(--orange)'}">Expire le ${dFr(d.expiresAt)} — ${daysLabel(d.expiresAt)}</div></div></div>`).join('')}</div>` : ''}
  </div>`;
}

/* ===================== Nouveaux appels d'offres ===================== */
async function viewFound() {
  const t0 = todayStart();
  const since = S.foundPeriod === 'today' ? t0 : S.foundPeriod === 'week' ? new Date(t0.getTime() - 6 * 86400000) : null;
  const items = (await DB.all('found'))
    .filter((f) => f.status === S.foundStatus && (!since || new Date(f.foundAt) >= since))
    .sort((a, b) => String(b.foundAt).localeCompare(String(a.foundAt)) || b.score - a.score);
  const seg = (key, val, label) => `<button class="${S[key] === val ? 'on' : ''}" onclick="S.${key}='${val}';render()">${label}</button>`;
  const scoreColor = (s) => (s >= 70 ? '#2e7d32' : s >= 45 ? '#e65100' : '#607d8b');
  return `${topBar("Nouveaux appels d'offres", syncBtn())}<div class="content">
    <div class="btns" style="margin-bottom:14px">
      <div class="seg">${seg('foundPeriod', 'today', "Aujourd'hui")}${seg('foundPeriod', 'week', '7 jours')}${seg('foundPeriod', 'all', 'Tous')}</div>
      <div class="seg">${seg('foundStatus', 'new', 'À traiter')}${seg('foundStatus', 'followed', 'Suivis')}${seg('foundStatus', 'ignored', 'Ignorés')}</div>
    </div>
    ${items.length ? items.map((f) => `
      <div class="card" style="display:flex;gap:16px">
        <div style="text-align:center"><div class="score" style="background:${scoreColor(f.score)}22;color:${scoreColor(f.score)}">${f.score}</div><div class="small muted">pertinence</div></div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:17px">${esc(f.title)}</div>
          <div class="chips">
            ${f.organization ? `<span class="chip soft">🏛️ ${esc(f.organization)}</span>` : ''}
            ${f.sourceName ? `<span class="chip soft">📡 ${esc(f.sourceName)}</span>` : ''}
            <span class="chip soft">Trouvé le ${dFr(f.foundAt)}</span>
            ${f.deadline ? deadlineBadge(f.deadline) : ''}
          </div>
          ${f.matchedKeywords ? `<div class="small muted" style="margin-top:6px">Mots-clés : ${esc(f.matchedKeywords)}</div>` : ''}
          ${f.summary ? `<div class="small" style="margin-top:6px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(f.summary)}</div>` : ''}
          <div class="btns" style="margin-top:12px">
            ${f.status !== 'followed' ? `<button class="btn sm" onclick="followFound(${f.remoteId})">⭐ Suivre</button>` : ''}
            ${f.status === 'new' ? `<button class="btn tonal sm" onclick="setFoundStatus(${f.remoteId},'ignored').then(render)">Ignorer</button>` : ''}
            ${f.status === 'ignored' ? `<button class="btn tonal sm" onclick="setFoundStatus(${f.remoteId},'new').then(render)">↩︎ Remettre à traiter</button>` : ''}
            ${f.link ? `<a class="btn ghost sm" href="${esc(f.link)}" target="_blank" rel="noopener">Voir l'avis d'origine ↗</a>` : ''}
          </div>
        </div>
      </div>`).join('') : `<div class="empty"><div class="big">🔎</div>${serverReady() ? 'Aucun avis dans cette liste.<br>La recherche du serveur a lieu chaque matin.' : 'Configurez le serveur dans Paramètres pour recevoir les avis du jour.'}</div>`}
  </div>`;
}
async function followFound(remoteId) {
  const f = await DB.get('found', remoteId);
  const dl = f.deadline ? new Date(f.deadline) : null;
  if (dl) dl.setHours(10, 0, 0, 0);
  const id = await Tenders.create({
    remoteId: remoteId > 0 ? remoteId : null, title: f.title, organization: f.organization, source: f.sourceName,
    link: f.link, publishedAt: f.publishedAt, deadline: dl ? dl.toISOString() : null,
    sector: guessSector(`${f.title} ${f.matchedKeywords || ''}`), notes: f.summary,
  });
  await setFoundStatus(remoteId, 'followed');
  toast('Fiche créée dans « Appels d\'offres »');
  openTender(id);
}

/* ===================== Appels d'offres : liste + fiche ===================== */
function openTender(id) { S.tenderId = id; go('tenders'); }

async function viewTenders() {
  const f = S.filter;
  const list = await Tenders.list(f);
  const prog = await Tenders.progress();
  const adv = f.from || f.to || f.min || f.max;
  const master = `<div class="top"><h1>Appels d'offres</h1><button class="btn sm" onclick="editTender()">＋ Nouveau</button></div>
    <div style="padding:10px 12px 0"><input type="search" placeholder="🔍 Titre, référence, organisme…" value="${esc(f.q)}" oninput="S.filter.q=this.value;refreshList()"></div>
    <div class="toolbar">
      <select onchange="S.filter.status=this.value;render()"><option value="">Tous statuts</option>${STATUS_KEYS.map((k) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${STATUSES[k].label}</option>`).join('')}</select>
      <select onchange="S.filter.sector=this.value;render()"><option value="">Tous secteurs</option>${SECTORS.map((s) => `<option ${f.sector === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <button class="btn ${adv ? '' : 'tonal'} sm" onclick="advancedFilters()">Période / montant</button>
    </div>
    <div id="tlist">${tenderRows(list, prog)}</div>`;
  const detail = S.tenderId ? await tenderDetail(S.tenderId) : '<div class="empty"><div class="big">👈</div>Choisissez un appel d\'offres dans la liste</div>';
  return `<div class="md ${S.tenderId ? 'show-detail' : ''}"><div class="master">${master}</div><div class="detail">${detail}</div></div>`;
}
function tenderRows(list, prog) {
  if (!list.length) return `<div class="empty"><div class="big">📂</div>Aucun appel d'offres${Object.values(S.filter).some(Boolean) ? ' pour ces filtres' : ''}</div>`;
  return `<div class="card flush" style="margin:10px 12px">${list.map((t) => `
    <div class="row ${t.id === S.tenderId ? 'sel' : ''}" onclick="openTender(${t.id})">
      <div class="grow"><div class="title">${t.priority === 1 ? '❗' : ''}${esc(t.title)}</div>
        <div class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([t.reference, t.organization].filter(Boolean).join(' · '))}</div>
        <div class="chips">${statusChip(t.status)} ${deadlineBadge(t.deadline, needsDeadline(t.status))}</div>
        <div class="bar"><i style="width:${Math.round((prog[t.id] || 0) * 100)}%"></i></div></div></div>`).join('')}</div>`;
}
let listTimer;
function refreshList() {
  clearTimeout(listTimer);
  listTimer = setTimeout(async () => { $('#tlist').innerHTML = tenderRows(await Tenders.list(S.filter), await Tenders.progress()); }, 200);
}
async function advancedFilters() {
  const f = S.filter;
  await modal(`<h3>Filtres avancés</h3><form>
    <div class="two"><label class="f">Date limite du<input type="date" name="from" value="${esc(f.from)}"></label><label class="f">au<input type="date" name="to" value="${esc(f.to)}"></label></div>
    <div class="two"><label class="f">Budget minimum (FCFA)<input type="number" inputmode="numeric" name="min" value="${esc(f.min)}"></label><label class="f">Budget maximum (FCFA)<input type="number" inputmode="numeric" name="max" value="${esc(f.max)}"></label></div>
    <div class="actions"><button type="button" class="btn tonal" onclick="Object.assign(S.filter,{from:'',to:'',min:'',max:''});closeModal(true)">Effacer</button><button class="btn">Appliquer</button></div></form>`,
  { onSubmit: (fd) => { for (const k of ['from', 'to', 'min', 'max']) S.filter[k] = String(fd.get(k) || ''); } });
  render();
}

async function tenderDetail(id) {
  const t = await DB.get('tenders', id);
  if (!t) { S.tenderId = null; return '<div class="empty">Dossier introuvable</div>'; }
  const checks = (await DB.byTender('checklist', id)).sort((a, b) => a.position - b.position);
  const docs = (await DB.byTender('documents', id)).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  const done = checks.filter((c) => c.done).length;
  const pct = checks.length ? Math.round((done / checks.length) * 100) : 0;
  const kv = (k, v) => `<dt>${k}</dt><dd>${v == null || v === '' ? '—' : v}</dd>`;
  const go_ = t.goDecision === 'go' ? '👍 Décision : Go' : t.goDecision === 'nogo' ? '👎 Décision : No Go' : '❔ Décision Go / No Go à prendre';
  const icon = (d) => (d.type?.startsWith('image/') ? '🖼️' : d.type === 'application/pdf' ? '📕' : /word|document/.test(d.type || '') ? '📘' : /sheet|excel/.test(d.type || '') ? '📗' : '📎');
  return `<div class="top"><button class="btn ghost back" onclick="S.tenderId=null;render()">‹ Liste</button>
      <h1 style="font-size:20px">${esc(t.reference || "Appel d'offres")}</h1>
      <button class="btn tonal sm" onclick="editTender(${id})">✏️ Modifier</button>
      <button class="btn tonal sm" onclick="deleteTender(${id})">🗑</button></div>
    <div class="content">
      <div style="font-size:22px;font-weight:800">${esc(t.title)}</div>
      <div class="chips" style="margin:10px 0 16px">${statusChip(t.status)} ${deadlineBadge(t.deadline, needsDeadline(t.status))}
        <span class="chip soft">${esc(t.sector)}</span><span class="chip soft">Priorité ${(PRIORITIES[t.priority] || 'Moyenne').toLowerCase()}</span></div>
      <div class="card"><div class="small muted" style="margin-bottom:8px">Statut</div><div class="btns">
        ${STATUS_KEYS.map((k) => `<button class="btn sm ${t.status === k ? '' : 'tonal'}" style="${t.status === k ? `background:${STATUSES[k].color}` : ''}" onclick="setStatus(${id},'${k}')">${STATUSES[k].label}</button>`).join('')}</div></div>
      <div class="card" style="display:flex;gap:12px;align-items:center"><div style="flex:1"><b>${go_}</b>${t.goReason ? `<div class="small muted">${esc(t.goReason)}</div>` : ''}</div>
        <button class="btn tonal sm" onclick="goNoGo(${id})">Décider</button></div>
      ${t.deadline && needsDeadline(t.status) ? `<div class="banner info">📅 <span style="flex:1">Ajoutez la date limite au Calendrier de l'iPad pour recevoir les rappels J-7, J-3, J-1 et le jour J.</span><button class="btn sm" onclick="addToCalendar([${id}])">Ajouter au calendrier</button></div>` : ''}
      <h2>Informations</h2>
      <div class="card"><dl class="kv">
        ${kv('Organisme', esc(t.organization))}${kv('Référence', esc(t.reference))}${kv('Source', esc(t.source))}
        ${kv('Publication', t.publishedAt ? dFr(t.publishedAt) : '')}${kv('Date limite', t.deadline ? dtFr(t.deadline) : '')}
        ${kv('Mode de dépôt', esc(t.submissionMode))}${kv('Budget estimé', t.budget != null ? fcfa(t.budget) : '')}
        ${kv('Caution de soumission', t.bidBond != null ? fcfa(t.bidBond) : '')}${kv('Responsable', esc(t.owner))}
        ${t.status === 'gagne' ? kv('Montant gagné', fcfa(t.amountWon)) : ''}
        ${t.link ? kv('Avis d\'origine', `<a href="${esc(t.link)}" target="_blank" rel="noopener">Ouvrir le lien ↗</a>`) : ''}
      </dl></div>
      ${t.notes ? `<h2>Notes</h2><div class="card" style="white-space:pre-wrap">${esc(t.notes)}</div>` : ''}
      <h2>Pièces du dossier — ${pct} %<span class="spacer"></span><button class="btn ghost sm" onclick="addCheck(${id})">＋ Pièce</button></h2>
      <div class="bar" style="height:10px;margin:0 0 10px"><i style="width:${pct}%"></i></div>
      <div class="card flush">${checks.map((c) => `<label class="check ${c.done ? 'done' : ''}"><input type="checkbox" ${c.done ? 'checked' : ''} onchange="toggleCheck(${c.id},this.checked)">
        <span>${esc(c.label)}</span><button class="btn ghost sm" onclick="event.preventDefault();removeCheck(${c.id})">✕</button></label>`).join('')}</div>
      <h2>Documents joints (${docs.length})</h2>
      <div class="btns" style="margin-bottom:10px">
        <button class="btn tonal" onclick="attachFile(${id})">📎 Fichier (PDF, Word…)</button>
        <button class="btn tonal" onclick="attachFile(${id},true)">📷 Photo</button>
        <button class="btn tonal" onclick="attachFromLibrary(${id})">🗂️ Bibliothèque</button>
      </div>
      <div class="card flush">${docs.length ? docs.map((d) => `<div class="row" onclick="openDoc('documents',${d.id})"><span class="thumb">${icon(d)}</span>
        <div class="grow"><b>${esc(d.name)}</b><div class="small muted">Ajouté le ${dFr(d.addedAt)}${d.size ? ` · ${(d.size / 1048576).toFixed(1)} Mo` : ''}</div></div>
        <button class="btn ghost sm" onclick="event.stopPropagation();shareDoc('documents',${d.id})">Partager</button>
        <button class="btn ghost sm" onclick="event.stopPropagation();removeDoc(${d.id})">🗑</button></div>`).join('') : '<div class="row muted">Aucun document joint</div>'}</div>
    </div>`;
}

async function editTender(id) {
  const t = id ? await DB.get('tenders', id) : { status: 'repere', priority: 2, sector: 'Autre' };
  const opt = (arr, cur) => arr.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('');
  await modal(`<h3>${id ? 'Modifier' : "Nouvel appel d'offres"}</h3><form novalidate>
    <label class="f">Titre *<textarea name="title" rows="2" style="min-height:60px">${esc(t.title)}</textarea></label>
    <div class="two"><label class="f">Référence<input type="text" name="reference" value="${esc(t.reference)}" placeholder="AAO N°012/2026"></label>
      <label class="f">Organisme émetteur<input type="text" name="organization" value="${esc(t.organization)}"></label></div>
    <div class="two"><label class="f">Secteur<select name="sector">${opt(SECTORS.map((s) => [s, s]), t.sector)}</select></label>
      <label class="f">Source<input type="text" name="source" value="${esc(t.source)}" placeholder="Journal, ARMP, site, contact…"></label></div>
    <div class="two"><label class="f">Date et heure limite de dépôt<input type="datetime-local" name="deadline" value="${toLocalInput(t.deadline)}"></label>
      <label class="f">Date de publication<input type="date" name="publishedAt" value="${toDateInput(t.publishedAt)}"></label></div>
    <label class="f">Lieu ou mode de dépôt<input type="text" name="submissionMode" value="${esc(t.submissionMode)}"></label>
    <div class="two"><label class="f">Budget estimé (FCFA)<input type="text" inputmode="numeric" name="budget" value="${t.budget ?? ''}"></label>
      <label class="f">Caution de soumission (FCFA)<input type="text" inputmode="numeric" name="bidBond" value="${t.bidBond ?? ''}"></label></div>
    <div class="two"><label class="f">Statut<select name="status">${opt(STATUS_KEYS.map((k) => [k, STATUSES[k].label]), t.status)}</select></label>
      <label class="f">Priorité<select name="priority">${opt(Object.entries(PRIORITIES), t.priority)}</select></label></div>
    <div class="two"><label class="f">Responsable du dossier<input type="text" name="owner" value="${esc(t.owner)}"></label>
      <label class="f">Montant gagné (FCFA, si gagné)<input type="text" inputmode="numeric" name="amountWon" value="${t.amountWon ?? ''}"></label></div>
    <label class="f">Lien vers l'avis<input type="url" name="link" value="${esc(t.link)}" placeholder="https://…"></label>
    <label class="f">Notes<textarea name="notes">${esc(t.notes)}</textarea></label>
    <div id="ferr" class="banner err hidden"></div>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">💾 Enregistrer</button></div></form>`,
  {
    onSubmit: async (fd) => {
      const v = (k) => String(fd.get(k) || '').trim();
      const errs = [];
      if (v('title').length < 5) errs.push('Titre obligatoire (5 caractères minimum)');
      const amounts = {};
      for (const [k, l] of [['budget', 'Budget'], ['bidBond', 'Caution'], ['amountWon', 'Montant gagné']]) {
        amounts[k] = parseAmount(v(k));
        if (Number.isNaN(amounts[k])) errs.push(`${l} : montant invalide`);
      }
      if (v('link') && !/^https?:\/\/\S+$/.test(v('link'))) errs.push('Lien invalide (https://…)');
      if (errs.length) { const e = $('#ferr'); e.innerHTML = errs.map(esc).join('<br>'); e.classList.remove('hidden'); return false; }
      const data = {
        ...t, title: v('title'), reference: v('reference') || null, organization: v('organization') || null, sector: v('sector'),
        source: v('source') || null, deadline: v('deadline') ? new Date(v('deadline')).toISOString() : null,
        publishedAt: v('publishedAt') ? new Date(`${v('publishedAt')}T12:00`).toISOString() : null,
        submissionMode: v('submissionMode') || null, ...amounts, status: v('status'), priority: Number(v('priority')),
        owner: v('owner') || null, link: v('link') || null, notes: v('notes') || null,
      };
      if (id) await Tenders.save(data);
      else S.tenderId = await Tenders.create(data);
      toast('Enregistré');
    },
  });
  render();
}
async function deleteTender(id) {
  const t = await DB.get('tenders', id);
  if (!(await confirmBox('Supprimer', `Supprimer définitivement « ${t.title} » et ses pièces jointes ?`))) return;
  await Tenders.remove(id);
  S.tenderId = null;
  render();
}
async function setStatus(id, st) {
  const t = await DB.get('tenders', id);
  if (st === 'gagne' && t.amountWon == null) {
    const v = await promptBox('Marché gagné 🎉', 'Montant du marché (FCFA)', t.budget ?? '');
    if (v == null) return;
    const a = parseAmount(v);
    t.amountWon = Number.isNaN(a) ? null : a;
  }
  t.status = st;
  await Tenders.save(t);
  render();
}
async function goNoGo(id) {
  const t = await DB.get('tenders', id);
  let saved = false;
  const r = (v, l) => `<label class="check" style="border:1px solid var(--line);border-radius:10px;margin-bottom:8px"><input type="radio" name="d" value="${v}" ${t.goDecision === v ? 'checked' : ''}><span>${l}</span></label>`;
  await modal(`<h3>Décision Go / No Go</h3><form>${r('go', '👍 Go : on répond')}${r('nogo', '👎 No Go : on ne répond pas')}
    <label class="f">Raisons<textarea name="reason" placeholder="Compétences, références, délai, caution, marge, concurrence…">${esc(t.goReason)}</textarea></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Enregistrer</button></div></form>`,
  {
    onSubmit: async (fd) => {
      t.goDecision = fd.get('d') || null;
      t.goReason = String(fd.get('reason') || '').trim() || null;
      if (t.goDecision === 'go' && t.status === 'repere') t.status = 'preparation';
      await Tenders.save(t);
      saved = true;
    },
  });
  if (saved && t.goDecision === 'nogo' && needsDeadline(t.status) && (await confirmBox('No Go', 'Passer aussi ce dossier en « Abandonné » ?', 'Oui'))) {
    t.status = 'abandonne';
    await Tenders.save(t);
  }
  render();
}
async function toggleCheck(cid, done) {
  const c = await DB.get('checklist', cid);
  c.done = done;
  await DB.put('checklist', c);
  render();
}
async function addCheck(id) {
  const label = await promptBox('Ajouter une pièce', 'Nom de la pièce');
  if (!label) return render();
  const max = Math.max(0, ...(await DB.byTender('checklist', id)).map((c) => c.position));
  await DB.put('checklist', { tenderId: id, label, done: false, position: max + 1 });
  render();
}
async function removeCheck(cid) { await DB.del('checklist', cid); render(); }

/* ===================== Fichiers ===================== */
function pickFile({ accept = '', camera = false } = {}) {
  return new Promise((resolve) => {
    const old = $('#filein');
    const input = old.cloneNode(); // nouvel élément : le même fichier peut être rechoisi
    old.replaceWith(input);
    input.accept = camera ? 'image/*' : accept;
    if (camera) input.setAttribute('capture', 'environment'); else input.removeAttribute('capture');
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });
}
async function attachFile(tenderId, camera = false) {
  const f = await pickFile({ camera, accept: '.pdf,.doc,.docx,.odt,.xls,.xlsx,.jpg,.jpeg,.png,.heic,image/*,application/pdf' });
  if (!f) return;
  await DB.put('documents', { tenderId, name: camera ? `Photo_${new Date().toLocaleString('fr-FR').replace(/[/:]/g, '-')}.jpg` : f.name, type: f.type, size: f.size, blob: f, addedAt: nowIso() });
  toast('Document ajouté');
  render();
}
async function attachFromLibrary(tenderId) {
  const docs = (await DB.all('library')).filter((d) => d.blob);
  if (!docs.length) return toast('Aucun fichier dans la bibliothèque. Ajoutez-en dans « Bibliothèque ».');
  window._pickLib = async (libId) => {
    const d = await DB.get('library', libId);
    await DB.put('documents', { tenderId, name: d.name + (d.fileName ? ` (${d.fileName})` : ''), type: d.type, size: d.size, blob: d.blob, addedAt: nowIso() });
    for (const c of await DB.byTender('checklist', tenderId)) {
      if (!c.done && d.name.toLowerCase().includes(c.label.toLowerCase())) { c.done = true; await DB.put('checklist', c); }
    }
    closeModal(true);
    render();
  };
  modal(`<h3>Depuis la bibliothèque STRATUS</h3><div class="card flush">${docs.map((d) => `<div class="row" onclick="_pickLib(${d.id})">🗂️<div class="grow"><b>${esc(d.name)}</b>
    ${d.expiresAt ? `<div class="small muted">Expire le ${dFr(d.expiresAt)}</div>` : ''}</div></div>`).join('')}</div>
    <div class="actions"><button class="btn tonal" onclick="closeModal(false)">Fermer</button></div>`);
}
async function removeDoc(id) {
  const d = await DB.get('documents', id);
  if (!(await confirmBox('Retirer', `Retirer « ${d.name} » du dossier ?`, 'Retirer'))) return;
  await DB.del('documents', id);
  render();
}
async function openDoc(store, id) {
  const d = await DB.get(store, id);
  if (!d || !d.blob) return toast('Fichier introuvable', true);
  const url = URL.createObjectURL(d.blob);
  if (d.type && d.type.startsWith('image/')) {
    modal(`<h3>${esc(d.name)}</h3><img src="${url}" style="width:100%;border-radius:10px">
      <div class="actions"><button class="btn tonal" onclick="shareDoc('${store}',${id})">Partager</button><button class="btn" onclick="closeModal()">Fermer</button></div>`);
  } else {
    window.open(url, '_blank');
  }
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
async function shareDoc(store, id) {
  const d = await DB.get(store, id);
  await deliver(d.blob, d.fileName || d.name, d.type);
}
/** Partage (iPad : menu Partager → Fichiers, Mail, WhatsApp…) ou téléchargement */
async function deliver(blob, filename, type) {
  const file = new File([blob], filename, { type: type || blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ===================== Rappels (Calendrier de l'iPad) ===================== */
function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
function icsDate(d) { const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`; }
function icsUtc(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
async function addToCalendar(ids) {
  const events = [];
  for (const id of ids) {
    const t = await DB.get('tenders', id);
    if (!t || !t.deadline || !needsDeadline(t.status)) continue;
    const start = new Date(t.deadline);
    const end = new Date(start.getTime() + 3600000);
    const alarm = (trig, txt) => `BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:${trig}\r\nDESCRIPTION:${icsEscape(txt)}\r\nEND:VALARM`;
    events.push([
      'BEGIN:VEVENT', `UID:stratus-ao-${t.id}@stratus.td`, `DTSTAMP:${icsUtc(new Date())}`,
      `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsEscape(`Date limite AO : ${t.title}`)}`,
      `DESCRIPTION:${icsEscape(`${t.reference || ''}\n${t.organization || ''}\nDépôt : ${t.submissionMode || '—'}`)}`,
      t.submissionMode ? `LOCATION:${icsEscape(t.submissionMode)}` : null,
      alarm('-P7D', `J-7 : ${t.title}`), alarm('-P3D', `J-3 : ${t.title}`), alarm('-P1D', `J-1 : ${t.title}`), alarm('-PT3H', `Aujourd'hui : ${t.title}`),
      'END:VEVENT',
    ].filter(Boolean).join('\r\n'));
  }
  if (!events.length) return toast('Aucune date limite à ajouter', true);
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//STRATUS//Appels d'offres//FR\r\nCALSCALE:GREGORIAN\r\n${events.join('\r\n')}\r\nEND:VCALENDAR\r\n`;
  const blob = new Blob([ics], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob);
  // Safari ouvre le fichier .ics et propose « Ajouter tout » au Calendrier
  const w = window.open(url, '_blank');
  if (!w) await deliver(blob, 'STRATUS-dates-limites.ics', 'text/calendar');
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
/** À l'ouverture : alerte pour les dates limites à 3 jours ou moins (une fois par jour) */
async function dailyReminder() {
  const key = `reminded-${todayStart().toISOString().slice(0, 10)}`;
  if (await DB.kvGet(key)) return;
  const urgent = (await DB.all('tenders')).filter((t) => needsDeadline(t.status) && t.deadline && daysLeft(t.deadline) >= 0 && daysLeft(t.deadline) <= 3);
  const expired = (await DB.all('library')).filter((d) => d.expiresAt && daysLeft(d.expiresAt) <= 7);
  if (!urgent.length && !expired.length) return;
  await DB.kvSet(key, true);
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const reg = await navigator.serviceWorker?.ready;
      const body = [...urgent.map((t) => `${daysLabel(t.deadline)} : ${t.title}`), ...expired.map((d) => `À renouveler : ${d.name}`)].join('\n');
      reg?.showNotification('STRATUS — à faire', { body, icon: 'icons/icon-192.png' });
    } catch (_) {}
  }
  modal(`<h3>⏰ À ne pas manquer</h3><div class="card flush">
    ${urgent.map((t) => `<div class="row" onclick="closeModal();openTender(${t.id})">🔴<div class="grow"><b>${esc(t.title)}</b><div class="small muted">${dtFr(t.deadline)}</div></div>${deadlineBadge(t.deadline)}</div>`).join('')}
    ${expired.map((d) => `<div class="row" onclick="closeModal();go('library')">📅<div class="grow"><b>${esc(d.name)}</b><div class="small muted">Expire le ${dFr(d.expiresAt)}</div></div></div>`).join('')}
    </div><div class="actions"><button class="btn" onclick="closeModal()">OK</button></div>`);
}

/* ===================== Bibliothèque ===================== */
async function viewLibrary() {
  const docs = await DB.all('library');
  const tile = (d) => {
    let color = '', sub = '';
    if (d.expiresAt) {
      const n = daysLeft(d.expiresAt);
      color = n < 0 ? 'var(--red)' : n <= 30 ? 'var(--orange)' : 'var(--green)';
      sub = n < 0 ? `Expiré depuis le ${dFr(d.expiresAt)}` : `Valable jusqu'au ${dFr(d.expiresAt)} (${daysLabel(d.expiresAt).toLowerCase()})`;
    }
    return `<div class="row" onclick="${d.blob ? `openDoc('library',${d.id})` : `editLib(${d.id})`}"><span class="thumb">${d.blob ? '📄' : '📝'}</span>
      <div class="grow"><b>${esc(d.name)}</b><div class="small" style="color:${color || 'var(--muted)'}">${[sub, d.blob ? '' : 'Aucun fichier joint'].filter(Boolean).join(' — ')}</div></div>
      <button class="btn ghost sm" onclick="event.stopPropagation();editLib(${d.id})">✏️</button>
      <button class="btn ghost sm" onclick="event.stopPropagation();deleteLib(${d.id})">🗑</button></div>`;
  };
  return `${topBar('Bibliothèque STRATUS', '<button class="btn sm" onclick="editLib()">＋ Document</button>')}<div class="content">
    <p class="muted">Vos documents permanents (RCCM, NIF, attestations, références…). Ils se joignent en un geste à chaque dossier, et le tableau de bord vous prévient 30 jours avant leur expiration.</p>
    ${docs.length ? LIB_CATS.filter((c) => docs.some((d) => d.category === c)).map((c) => `<h2>${c}</h2><div class="card flush">${docs.filter((d) => d.category === c).sort((a, b) => a.name.localeCompare(b.name)).map(tile).join('')}</div>`).join('')
      : '<div class="empty"><div class="big">🗂️</div>Ajoutez vos documents permanents</div>'}
  </div>`;
}
async function editLib(id) {
  const d = id ? await DB.get('library', id) : { category: 'Administratif' };
  let file = null;
  window._libFile = async (camera) => {
    file = await pickFile({ camera, accept: '.pdf,.doc,.docx,.jpg,.jpeg,.png,image/*,application/pdf' });
    if (file) $('#libfile').textContent = `✔ ${file.name || 'Photo'}`;
  };
  await modal(`<h3>${id ? 'Modifier le document' : 'Nouveau document'}</h3><form>
    <label class="f">Nom *<input type="text" name="name" value="${esc(d.name)}" placeholder="Attestation fiscale 2027" required></label>
    <div class="two"><label class="f">Catégorie<select name="category">${LIB_CATS.map((c) => `<option ${d.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="f">Date d'expiration (facultatif)<input type="date" name="expiresAt" value="${toDateInput(d.expiresAt)}"></label></div>
    <div class="btns"><button type="button" class="btn tonal" onclick="_libFile(false)">📎 ${d.blob ? 'Remplacer le fichier' : 'Joindre le fichier'}</button>
      <button type="button" class="btn tonal" onclick="_libFile(true)">📷 Photo</button></div>
    <div id="libfile" class="small muted" style="margin-top:8px">${d.blob ? `Fichier actuel : ${esc(d.fileName || d.name)}` : ''}</div>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Enregistrer</button></div></form>`,
  {
    onSubmit: async (fd) => {
      const name = String(fd.get('name') || '').trim();
      if (!name) return false;
      const exp = String(fd.get('expiresAt') || '');
      Object.assign(d, { name, category: fd.get('category'), expiresAt: exp ? new Date(`${exp}T08:00`).toISOString() : null, addedAt: d.addedAt || nowIso() });
      if (file) Object.assign(d, { blob: file, type: file.type, size: file.size, fileName: file.name });
      await DB.put('library', d);
    },
  });
  render();
}
async function deleteLib(id) {
  const d = await DB.get('library', id);
  if (await confirmBox('Supprimer', `Supprimer « ${d.name} » de la bibliothèque ?`)) { await DB.del('library', id); render(); }
}

/* ===================== Contacts ===================== */
async function viewContacts() {
  const q = (S.contactQ || '').toLowerCase();
  const list = (await DB.all('contacts'))
    .filter((c) => !q || [c.organization, c.name, c.role].some((x) => (x || '').toLowerCase().includes(q)))
    .sort((a, b) => a.organization.localeCompare(b.organization));
  const master = `${topBar('Contacts', '<button class="btn sm" onclick="editContact()">＋ Contact</button>')}
    <div style="padding:10px 12px"><input type="search" placeholder="🔍 Organisme, nom, fonction…" value="${esc(S.contactQ || '')}" oninput="S.contactQ=this.value;clearTimeout(window._cq);window._cq=setTimeout(render,250)"></div>
    ${list.length ? `<div class="card flush" style="margin:0 12px">${list.map((c) => `<div class="row ${c.id === S.contactId ? 'sel' : ''}" onclick="go('contacts',{contactId:${c.id}})">
      <span class="thumb" style="border-radius:50%;font-weight:700">${esc(c.organization[0] || '?').toUpperCase()}</span>
      <div class="grow"><b>${esc(c.organization)}</b><div class="small muted">${esc([c.name, c.role].filter(Boolean).join(' — '))}</div></div></div>`).join('')}</div>` : '<div class="empty">Aucun contact</div>'}`;
  let detail = '<div class="empty"><div class="big">👈</div>Choisissez un contact</div>';
  const c = S.contactId ? await DB.get('contacts', S.contactId) : null;
  if (c) {
    const hist = (await DB.all('tenders')).filter((t) => (t.organization || '').toLowerCase().includes(c.organization.toLowerCase()));
    const won = hist.filter((t) => t.status === 'gagne').length;
    detail = `<div class="top"><button class="btn ghost back" onclick="S.contactId=null;render()">‹ Liste</button><h1 style="font-size:20px">${esc(c.organization)}</h1>
      <button class="btn tonal sm" onclick="editContact(${c.id})">✏️</button><button class="btn tonal sm" onclick="deleteContact(${c.id})">🗑</button></div>
      <div class="content"><div class="card"><dl class="kv">
        <dt>Interlocuteur</dt><dd>${esc(c.name) || '—'}</dd><dt>Fonction</dt><dd>${esc(c.role) || '—'}</dd>
        <dt>Téléphone</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>` : '—'}</dd>
        <dt>E-mail</dt><dd>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '—'}</dd>
        ${c.notes ? `<dt>Notes</dt><dd style="white-space:pre-wrap">${esc(c.notes)}</dd>` : ''}</dl></div>
      <h2>Historique des appels d'offres</h2>
      <div class="card">📈 ${hist.length} appel(s) d'offres — ${won} gagné(s)</div>
      <div class="card flush">${hist.length ? hist.map((t) => `<div class="row" onclick="openTender(${t.id})"><div class="grow"><div class="title">${esc(t.title)}</div>
        <div class="small muted">${esc(t.reference || '')} · ${dFr(t.deadline)}</div></div>${statusChip(t.status)}</div>`).join('') : "<div class='row muted'>Aucun appel d'offres avec cet organisme</div>"}</div></div>`;
  }
  return `<div class="md ${c ? 'show-detail' : ''}"><div class="master">${master}</div><div class="detail">${detail}</div></div>`;
}
async function editContact(id) {
  const c = id ? await DB.get('contacts', id) : {};
  await modal(`<h3>${id ? 'Modifier le contact' : 'Nouveau contact'}</h3><form>
    <label class="f">Organisme *<input type="text" name="organization" value="${esc(c.organization)}" required></label>
    <div class="two"><label class="f">Nom de l'interlocuteur<input type="text" name="name" value="${esc(c.name)}"></label>
      <label class="f">Fonction / service<input type="text" name="role" value="${esc(c.role)}"></label></div>
    <div class="two"><label class="f">Téléphone<input type="tel" name="phone" value="${esc(c.phone)}" placeholder="+235 …"></label>
      <label class="f">E-mail<input type="email" name="email" value="${esc(c.email)}"></label></div>
    <label class="f">Notes<textarea name="notes">${esc(c.notes)}</textarea></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Enregistrer</button></div></form>`,
  {
    onSubmit: async (fd) => {
      const v = (k) => String(fd.get(k) || '').trim() || null;
      if (!v('organization')) return false;
      if (v('email') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('email'))) { toast('E-mail invalide', true); return false; }
      const data = { ...c, organization: v('organization'), name: v('name'), role: v('role'), phone: v('phone'), email: v('email'), notes: v('notes') };
      S.contactId = await DB.put('contacts', data);
    },
  });
  render();
}
async function deleteContact(id) {
  if (await confirmBox('Supprimer', 'Supprimer ce contact ?')) { await DB.del('contacts', id); S.contactId = null; render(); }
}

/* ===================== Rapports, exports, sauvegarde ===================== */
async function viewReports() {
  const r = S.report || (S.report = { status: '', sector: '' });
  return `${topBar('Rapports et sauvegarde')}<div class="content">
    <h2>Exporter la liste</h2>
    <div class="card">
      <div class="two"><label class="f">Statut<select onchange="S.report.status=this.value"><option value="">Tous statuts</option>${STATUS_KEYS.map((k) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${STATUSES[k].label}</option>`).join('')}</select></label>
        <label class="f">Secteur<select onchange="S.report.sector=this.value"><option value="">Tous secteurs</option>${SECTORS.map((s) => `<option ${r.sector === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label></div>
      <div class="btns"><button class="btn" onclick="exportPdf()">📕 Rapport PDF</button><button class="btn tonal" onclick="exportExcel()">📗 Fichier Excel</button>
        <button class="btn tonal" onclick="calendarAll()">📅 Toutes les dates limites → Calendrier</button></div>
      <p class="small muted">Le fichier s'ouvre dans le menu Partager de l'iPad : Mail, WhatsApp, Fichiers, impression…</p>
    </div>
    <h2>Sauvegarde</h2>
    <div class="card flush">
      <div class="row" style="cursor:default">💾<div class="grow"><b>Sauvegarder toutes les données</b><div class="small muted">Fiches, checklists, contacts, bibliothèque <b>et fichiers joints</b>, dans un seul fichier .json à garder dans Fichiers, sur Drive ou par e-mail.</div></div><button class="btn" onclick="backup()">Sauvegarder</button></div>
      <div class="row" style="cursor:default">♻️<div class="grow"><b>Restaurer une sauvegarde</b><div class="small muted">Remplace toutes les données actuelles de l'iPad.</div></div><button class="btn tonal" onclick="restore()">Restaurer</button></div>
    </div>
    <p class="small muted">Conseil : faites une sauvegarde chaque semaine. Si vous effacez les données de Safari ou supprimez l'application de l'écran d'accueil, les données locales peuvent être perdues.</p>
  </div>`;
}
const reportList = () => Tenders.list({ status: S.report?.status || '', sector: S.report?.sector || '' });
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', 'h');
async function calendarAll() {
  const ids = (await DB.all('tenders')).filter((t) => needsDeadline(t.status) && t.deadline && daysLeft(t.deadline) >= 0).map((t) => t.id);
  addToCalendar(ids);
}
function abToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function exportPdf() {
  try {
    toast('Préparation du PDF…');
    const list = await reportList();
    const st = await Tenders.stats();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const font = abToB64(await (await fetch('lib/DejaVuSans.ttf')).arrayBuffer());
    doc.addFileToVFS('DejaVuSans.ttf', font);
    doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
    doc.addFont('DejaVuSans.ttf', 'DejaVu', 'bold');
    doc.setFont('DejaVu');
    doc.setFontSize(16); doc.setTextColor('#0b3c5d');
    doc.text("STRATUS — Rapport des appels d'offres", 36, 40);
    doc.setFontSize(9); doc.setTextColor('#333');
    doc.text(`Édité le ${dtFr(nowIso())}`, 806, 40, { align: 'right' });
    const summary = [...STATUS_KEYS.map((k) => `${STATUSES[k].label} : ${st.by[k]}`),
      `Taux de réussite : ${st.rate == null ? '—' : `${Math.round(st.rate * 100)} %`}`, `Montant gagné : ${fcfa(st.won)}`].join('   ·   ');
    doc.text(doc.splitTextToSize(summary, 770), 36, 62);
    doc.autoTable({
      startY: 88,
      head: [['Référence', 'Titre', 'Organisme', 'Secteur', 'Date limite', 'Budget', 'Statut']],
      body: list.map((t) => [t.reference || '', t.title, t.organization || '', t.sector, dtFr(t.deadline), t.budget != null ? fcfa(t.budget) : '', STATUSES[t.status]?.label || '']),
      styles: { font: 'DejaVu', fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [11, 60, 93], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [241, 245, 249] },
      columnStyles: { 1: { cellWidth: 230 } },
      didDrawPage: (data) => { doc.setFontSize(8); doc.text(`Page ${data.pageNumber}`, 806, 570, { align: 'right' }); },
    });
    await deliver(doc.output('blob'), `STRATUS_appels_offres_${stamp()}.pdf`, 'application/pdf');
  } catch (e) { console.error(e); toast(`PDF impossible : ${e.message}`, true); }
}
async function exportExcel() {
  try {
    const list = await reportList();
    const st = await Tenders.stats();
    const rows = [['Référence', 'Titre', 'Organisme', 'Secteur', 'Source', 'Publication', 'Date limite', 'Mode de dépôt', 'Budget (FCFA)', 'Caution (FCFA)', 'Statut', 'Go / No Go', 'Priorité', 'Responsable', 'Montant gagné (FCFA)', 'Lien']];
    for (const t of list) {
      rows.push([t.reference || '', t.title, t.organization || '', t.sector, t.source || '', t.publishedAt ? dFr(t.publishedAt) : '', t.deadline ? dtFr(t.deadline) : '',
        t.submissionMode || '', t.budget ?? '', t.bidBond ?? '', STATUSES[t.status]?.label || '', t.goDecision === 'go' ? 'Go' : t.goDecision === 'nogo' ? 'No Go' : '',
        PRIORITIES[t.priority] || '', t.owner || '', t.amountWon ?? '', t.link || '']);
    }
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [16, 50, 30, 18, 14, 12, 18, 25, 14, 14, 14, 10, 10, 16, 18, 40].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, "Appels d'offres");
    const s2 = [['Statut', 'Nombre'], ...STATUS_KEYS.map((k) => [STATUSES[k].label, st.by[k]]),
      ['Taux de réussite (%)', st.rate == null ? '—' : Math.round(st.rate * 1000) / 10], ['Montant total gagné (FCFA)', st.won]];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s2), 'Statistiques');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    await deliver(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `STRATUS_appels_offres_${stamp()}.xlsx`);
  } catch (e) { console.error(e); toast(`Excel impossible : ${e.message}`, true); }
}
const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
const dataUrlToBlob = async (u) => (await fetch(u)).blob();
async function backup() {
  try {
    toast('Préparation de la sauvegarde…');
    const out = { app: 'stratus-ao', version: 1, createdAt: nowIso(), stores: {} };
    for (const s of DB.STORES) {
      if (s === 'kv') {
        out.stores.kv = (await DB.kvAll()).filter(([k]) => !k.startsWith('reminded-'));
        continue;
      }
      const rows = await DB.all(s);
      for (const r of rows) if (r.blob instanceof Blob) r.blob = await blobToDataUrl(r.blob);
      out.stores[s] = rows;
    }
    await deliver(new Blob([JSON.stringify(out)], { type: 'application/json' }), `STRATUS_sauvegarde_${stamp()}.json`, 'application/json');
    await DB.kvSet('lastBackup', nowIso());
  } catch (e) { console.error(e); toast(`Sauvegarde impossible : ${e.message}`, true); }
}
async function restore() {
  const f = await pickFile({ accept: '.json,application/json' });
  if (!f) return;
  let data;
  try { data = JSON.parse(await f.text()); } catch (_) { return toast('Fichier illisible', true); }
  if (data.app !== 'stratus-ao' || !data.stores) return toast("Ce fichier n'est pas une sauvegarde STRATUS", true);
  if (!(await confirmBox('Restaurer', 'Toutes les données actuelles seront remplacées par celles de la sauvegarde. Continuer ?', 'Restaurer'))) return;
  try {
    for (const s of DB.STORES) {
      if (!data.stores[s]) continue;
      await DB.clear(s);
      if (s === 'kv') { for (const [k, v] of data.stores.kv) await DB.kvSet(k, v); continue; }
      for (const r of data.stores[s]) {
        if (typeof r.blob === 'string' && r.blob.startsWith('data:')) r.blob = await dataUrlToBlob(r.blob);
        await DB.put(s, r);
      }
    }
    await loadConfig();
    S.tenderId = null; S.contactId = null;
    toast('Sauvegarde restaurée');
    render();
  } catch (e) { console.error(e); toast(`Restauration impossible : ${e.message}`, true); }
}

/* ===================== Paramètres ===================== */
async function loadRemote() {
  if (!serverReady()) return;
  try {
    const [sources, keywords, runs] = await Promise.all([api('/sources'), api('/keywords'), api('/runs')]);
    S.remote = { sources, keywords, runs, error: null };
  } catch (e) { S.remote = { error: e.message }; }
}
async function viewSettings() {
  if (serverReady() && !S.remote) { await loadRemote(); }
  const R = S.remote || {};
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `${topBar('Paramètres', serverReady() ? '<button class="btn tonal sm" onclick="S.remote=null;render()">⟳ Actualiser</button>' : '')}<div class="content">
    ${!standalone ? `<div class="banner warn">📲 <div style="flex:1"><b>Installez l'application sur l'écran d'accueil</b><br><span class="small">Dans Safari : bouton Partager <b>⬆︎</b> → « Sur l'écran d'accueil ». Elle s'ouvrira en plein écran, même sans connexion.</span></div></div>` : ''}
    <h2>Serveur de recherche quotidienne</h2>
    <div class="card"><form id="srv" onsubmit="event.preventDefault();saveServer(this)">
      <label class="f">Adresse du serveur<input type="url" name="url" value="${esc(CFG.serverUrl)}" placeholder="https://veille.stratus.td"></label>
      <label class="f">Clé API (API_KEY du serveur)<input type="password" name="key" value="${esc(CFG.apiKey)}" autocomplete="off"></label>
      <div class="btns"><button class="btn">🔗 Enregistrer et tester</button>
      ${serverReady() ? '<button type="button" class="btn tonal" onclick="runSearch()">▶ Lancer la recherche maintenant</button>' : ''}</div></form></div>
    ${R.error ? `<div class="banner err">📡 ${esc(R.error)}</div>` : ''}
    ${R.sources ? `<h2>Sources (${R.sources.length})<span class="spacer"></span><button class="btn ghost sm" onclick="editSource()">＋ Source</button></h2>
      <div class="card flush">${R.sources.map((s) => `<div class="row" style="cursor:default;align-items:flex-start">
        <input type="checkbox" style="width:24px;height:24px;margin-top:2px" ${s.enabled ? 'checked' : ''} onchange="remoteAct(()=>api('/sources/${s.id}',{method:'PUT',body:{enabled:this.checked}}))">
        <div class="grow"><b>${esc(s.name)}</b><div class="small muted">${esc(SOURCE_TYPES[s.type] || s.type)} · ${esc(s.url || '')}</div>
          ${s.last_run ? `<div class="small muted">Dernier passage : ${esc(s.last_run)} UTC</div>` : ''}
          ${s.last_error ? `<div class="small" style="color:var(--red)">Erreur : ${esc(s.last_error)}</div>` : ''}
          ${s.notes ? `<div class="small muted">${esc(s.notes)}</div>` : ''}</div>
        <button class="btn ghost sm" title="Tester" onclick="runSearch(${s.id})">▶</button>
        <button class="btn ghost sm" onclick="editSource(${s.id})">✏️</button>
        <button class="btn ghost sm" onclick="deleteSource(${s.id})">🗑</button></div>`).join('')}</div>` : ''}
    ${R.keywords ? `<h2>Mots-clés NTIC (${R.keywords.length})<span class="spacer"></span><button class="btn ghost sm" onclick="addKeyword()">＋ Mot-clé</button></h2>
      <div class="card"><div class="chips">${R.keywords.map((k) => `<span class="chip soft">${esc(k.word)} · ${k.weight}
        <a href="#" style="text-decoration:none;margin-left:4px" onclick="event.preventDefault();remoteAct(()=>api('/keywords/${k.id}',{method:'DELETE'}))">✕</a></span>`).join('')}</div></div>` : ''}
    ${R.runs && R.runs.length ? `<h2>Journal des recherches</h2><div class="card flush">${R.runs.slice(0, 30).map((r) => `<div class="row" style="cursor:default">${r.error ? '❌' : '✅'}
      <div class="grow"><b>${esc(r.source_name)}</b> — ${r.items_added} ajouté(s) / ${r.items_seen} vu(s)<div class="small muted">${esc(r.started_at)} UTC</div>
      ${r.error ? `<div class="small" style="color:var(--red)">${esc(r.error)}</div>` : ''}</div></div>`).join('')}</div>` : ''}
    <h2>iPad</h2>
    <div class="card flush">
      <div class="row" style="cursor:default">🔔<div class="grow"><b>Notifications</b><div class="small muted">${notif === 'granted' ? 'Autorisées' : notif === 'denied' ? 'Refusées (Réglages → Notifications → STRATUS AO)' : notif === 'unsupported' ? "Installez d'abord l'application sur l'écran d'accueil" : 'Pas encore autorisées'}</div></div>
        ${notif === 'default' ? '<button class="btn sm" onclick="askNotif()">Autoriser</button>' : ''}</div>
      <div class="row" style="cursor:default">💽<div class="grow"><b>Stockage protégé</b><div class="small muted">${persisted ? "Les données ne seront pas effacées automatiquement par l'iPad" : 'Non garanti : faites des sauvegardes régulières (Rapports)'}</div></div>
        ${persisted === false ? '<button class="btn sm" onclick="askPersist()">Protéger</button>' : ''}</div>
      <div class="row" onclick="changePin()">🔐<div class="grow"><b>Changer le code PIN</b></div>›</div>
    </div>
    <p class="small muted">STRATUS AO — version web 1.0</p>
  </div>`;
}
async function saveServer(form) {
  const url = form.url.value.trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^\s/]+/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) return toast('Adresse invalide : elle doit commencer par https://', true);
  await saveConfig('serverUrl', url);
  await saveConfig('apiKey', form.key.value.trim());
  await saveConfig('lastSync', null);
  try {
    await api('/health');
    toast('Connexion réussie');
    S.remote = null;
    await sync(true);
  } catch (e) { toast(e.message, true); S.remote = { error: e.message }; render(); }
}
async function remoteAct(fn, ok) {
  try { await fn(); if (ok) toast(ok); } catch (e) { toast(e.message, true); }
  S.remote = null; render();
}
async function runSearch(sourceId) {
  toast('Recherche en cours… (peut prendre quelques minutes)');
  try {
    const r = await api('/search/run', { method: 'POST', body: sourceId ? { sourceId } : {} });
    if (r.skipped) toast(r.reason || 'Recherche déjà en cours');
    else toast(`${r.totalAdded || 0} nouvel(s) avis trouvé(s)`);
    await sync(true);
  } catch (e) { toast(e.message, true); }
  S.remote = null; render();
}
async function editSource(id) {
  const s = id ? S.remote.sources.find((x) => x.id === id) : { type: 'web', category: 'public', enabled: 1 };
  const cats = { public: 'Marchés publics', presse: 'Presse', bailleur: 'Bailleur / ONG', agregateur: 'Agrégateur', autre: 'Autre' };
  await modal(`<h3>${id ? 'Modifier la source' : 'Nouvelle source'}</h3><form>
    <label class="f">Nom *<input type="text" name="name" value="${esc(s.name)}" required></label>
    <div class="two"><label class="f">Type<select name="type">${Object.entries(SOURCE_TYPES).map(([k, l]) => `<option value="${k}" ${s.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f">Catégorie<select name="category">${Object.entries(cats).map(([k, l]) => `<option value="${k}" ${s.category === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label class="f">URL (ou dossier de la boîte e-mail, ex. INBOX)<input type="text" name="url" value="${esc(s.url)}" placeholder="https://…"></label>
    <p class="small muted">Pages web : sélecteurs CSS facultatifs. Vides, les liens qui ressemblent à des avis sont détectés automatiquement.</p>
    <div class="two"><label class="f">Bloc d'un avis<input type="text" name="selector_item" value="${esc(s.selector_item)}" placeholder=".avis-item"></label>
      <label class="f">Titre<input type="text" name="selector_title" value="${esc(s.selector_title)}" placeholder="h3"></label></div>
    <div class="two"><label class="f">Lien<input type="text" name="selector_link" value="${esc(s.selector_link)}" placeholder="a"></label>
      <label class="f">Date<input type="text" name="selector_date" value="${esc(s.selector_date)}" placeholder=".date"></label></div>
    <label class="check" style="padding-left:0;border:0"><input type="checkbox" name="require_chad" ${s.require_chad ? 'checked' : ''}><span>Garder seulement les avis qui mentionnent le Tchad (sources internationales)</span></label>
    <label class="check" style="padding-left:0;border:0"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}><span>Source active</span></label>
    <label class="f">Notes<textarea name="notes">${esc(s.notes)}</textarea></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Enregistrer</button></div></form>`,
  {
    onSubmit: async (fd) => {
      const v = (k) => String(fd.get(k) || '').trim() || null;
      const type = v('type');
      let url = v('url');
      if (type === 'email') url = url || 'INBOX';
      else if (!url || !/^https?:\/\/[^\s/]+/.test(url)) { toast('URL invalide', true); return false; }
      const body = { name: v('name'), type, url, category: v('category'), selector_item: v('selector_item'), selector_title: v('selector_title'),
        selector_link: v('selector_link'), selector_date: v('selector_date'), require_chad: !!fd.get('require_chad'), enabled: !!fd.get('enabled'), notes: v('notes') };
      try { await api(id ? `/sources/${id}` : '/sources', { method: id ? 'PUT' : 'POST', body }); toast('Source enregistrée'); } catch (e) { toast(e.message, true); return false; }
    },
  });
  S.remote = null; render();
}
async function deleteSource(id) {
  const s = S.remote.sources.find((x) => x.id === id);
  if (await confirmBox('Supprimer', `Supprimer la source « ${s.name} » ?`)) remoteAct(() => api(`/sources/${id}`, { method: 'DELETE' }));
}
async function addKeyword() {
  await modal(`<h3>Ajouter un mot-clé</h3><form><label class="f">Mot ou expression<input type="text" name="w" required autofocus></label>
    <label class="f">Poids : <b id="wv">10</b> (plus il est élevé, plus le mot augmente le score)<input type="range" name="p" min="1" max="50" value="10" oninput="$('#wv').textContent=this.value" style="width:100%"></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Ajouter</button></div></form>`,
  { onSubmit: async (fd) => { const w = String(fd.get('w') || '').trim(); if (w) await remoteAct(() => api('/keywords', { method: 'POST', body: { word: w, weight: Number(fd.get('p')) } })); } });
}
async function askNotif() { try { await Notification.requestPermission(); } catch (_) {} render(); }
async function askPersist() {
  const ok = await navigator.storage.persist();
  toast(ok ? 'Stockage protégé' : "L'iPad n'a pas accepté : installez l'application sur l'écran d'accueil, puis réessayez", !ok);
  render();
}
async function changePin() {
  await modal(`<h3>Changer le code PIN</h3><form>
    <label class="f">Code actuel<input type="password" inputmode="numeric" name="old" autocomplete="off"></label>
    <label class="f">Nouveau code (4 à 6 chiffres)<input type="password" inputmode="numeric" name="a" maxlength="6" autocomplete="off"></label>
    <label class="f">Confirmer<input type="password" inputmode="numeric" name="b" maxlength="6" autocomplete="off"></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Valider</button></div></form>`,
  {
    onSubmit: async (fd) => {
      const [o, a, b] = ['old', 'a', 'b'].map((k) => String(fd.get(k) || ''));
      if (!(await Lock.check(o))) { toast('Code actuel incorrect', true); return false; }
      if (!/^\d{4,6}$/.test(a)) { toast('Le code doit avoir 4 à 6 chiffres', true); return false; }
      if (a !== b) { toast('Les deux codes sont différents', true); return false; }
      await setPin(a);
      toast('Code PIN modifié');
    },
  });
}

/* ===================== Démarrage ===================== */
const App = {
  started: false,
  async start() {
    this.started = true;
    await render();
    if (serverReady()) sync(true);
    setTimeout(dailyReminder, 800);
  },
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal(false); });
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(false); });

(async function init() {
  try {
    await loadConfig();
    await seedIfNeeded();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
    await Lock.show();
  } catch (e) {
    document.body.innerHTML = `<div style="padding:30px">Impossible de démarrer : ${esc(e.message)}.<br>Vérifiez que Safari n'est pas en navigation privée.</div>`;
  }
})();
