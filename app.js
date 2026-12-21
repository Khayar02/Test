// STRATUS — Appels d'offres du Tchad : trouver, étudier, postuler (application iPad)
'use strict';

/* ===================== Constantes ===================== */
const CATS = { informatique: '💻 Informatique', travaux: '🏗️ Travaux', fournitures: '📦 Fournitures', services: '🧑‍💼 Services', autres: 'Autres' };
const STATUSES = {
  etude: { label: 'À étudier', color: '#1E88E5' },
  preparation: { label: 'En préparation', color: '#d39400' },
  depose: { label: 'Déposé', color: '#8E24AA' },
  gagne: { label: 'Gagné', color: '#2E7D32' },
  perdu: { label: 'Perdu', color: '#C62828' },
  abandonne: { label: 'Abandonné', color: '#757575' },
};
const STATUS_KEYS = Object.keys(STATUSES);
const ACTIVE = ['etude', 'preparation'];
const CHECKLIST = [
  'Dossier d\'appel d\'offres (DAO) acheté / retiré', 'Lettre de soumission signée', 'Déclaration sur l\'honneur',
  'RCCM', 'NIF', 'Attestation de non-redevance fiscale', 'Attestation CNPS', 'Caution de soumission (garantie d\'offre)',
  'Références de marchés similaires (attestations de bonne exécution)', 'CV et diplômes du personnel clé',
  'Offre technique', 'Offre financière (bordereau des prix, devis)', 'Pouvoir du signataire', 'Copies et original reliés, enveloppes fermées',
];
// Critères de la décision Go / No Go (0 = mauvais … 3 = très bon)
const CRITERIA = [
  ['tech', 'Compétences techniques', "Avons-nous le savoir-faire et l'équipe pour ce travail ?"],
  ['refs', 'Références similaires', 'Avons-nous déjà réalisé des marchés comparables (attestations) ?'],
  ['fin', 'Capacité financière et caution', 'Pouvons-nous fournir la caution et préfinancer le marché ?'],
  ['time', 'Délai pour préparer', "Avons-nous assez de temps avant la date limite ?"],
  ['comp', 'Chances face à la concurrence', 'Connaissons-nous le client ? La concurrence est-elle faible ?'],
  ['margin', 'Rentabilité', 'Le budget permet-il une marge correcte ?'],
];
const SCORE_LABELS = ['0 – Non', '1 – Faible', '2 – Moyen', '3 – Fort'];
const LIB_CATS = ['Administratif', 'Technique', 'Commercial', 'Financier', 'Autre'];

/* ===================== Outils ===================== */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NUM = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const money = (v) => (v == null || v === '' || isNaN(v) ? '—' : `${NUM.format(v)} FCFA`);
const dFr = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString('fr-FR') : '—');
const dtFr = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ') : '—');
const dLong = (d = new Date()) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const nowIso = () => new Date().toISOString();
const todayStr = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
const todayStart = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
function daysLeft(iso) {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? `${iso}T12:00` : iso);
  if (isNaN(d)) return null;
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - todayStart()) / 86400000);
}
function daysLabel(iso) {
  const n = daysLeft(iso);
  if (n == null) return 'Date limite non indiquée';
  if (n < 0) return `Expiré (${dFr(iso)})`;
  if (n === 0) return "Dernier jour aujourd'hui";
  if (n === 1) return 'Expire demain';
  return `Encore ${n} jours`;
}
function parseAmount(s) {
  const c = String(s ?? '').replace(/[\s\u00A0\u202F]/g, '').replace(',', '.');
  if (!c) return null;
  const n = Number(c);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T10:00` : iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
function deadlineBadge(iso, active = true) {
  const n = daysLeft(iso);
  let c = 'var(--muted)';
  if (active && n != null) c = n < 0 ? '#888' : n <= 3 ? 'var(--red)' : n <= 7 ? 'var(--orange)' : 'var(--green)';
  return `<span class="dl" style="color:${c}">⏰ ${esc(active ? daysLabel(iso) : dFr(iso))}</span>`;
}
const statusChip = (st) => { const s = STATUSES[st] || STATUSES.etude; return `<span class="chip" style="color:${s.color}">${s.label}</span>`; };

let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = err ? 'err' : '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3800);
}

/* ===================== Fenêtre modale ===================== */
let modalResolve = null;
function modal(html, { onSubmit } = {}) {
  const m = $('#modal');
  $('.box', m).innerHTML = html;
  m.classList.remove('hidden');
  const form = $('form', m);
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = onSubmit ? await onSubmit(new FormData(form), form) : true;
    if (ok !== false) closeModal(true);
  });
  return new Promise((res) => (modalResolve = res));
}
function closeModal(v = false) {
  $('#modal').classList.add('hidden');
  $('#modal .box').innerHTML = '';
  if (modalResolve) { modalResolve(v); modalResolve = null; }
}
function confirmBox(title, text, ok = 'Supprimer') {
  return modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button>
    <button type="button" class="btn ${ok === 'Supprimer' ? 'danger' : ''}" onclick="closeModal(true)">${esc(ok)}</button></div>`);
}

/* ===================== État ===================== */
const S = {
  view: 'feed', dossierId: null, tab: 'study',
  feed: null, feedError: null, loadingFeed: false,
  cat: 'all', when: 'open', q: '', lastVisit: null,
};

/* ===================== Code PIN (facultatif) ===================== */
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function setPin(pin) {
  const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await DB.kvSet('pinSalt', salt);
  await DB.kvSet('pinHash', pin ? await sha256(`${salt}:${pin}`) : null);
}
const checkPin = async (pin) => (await sha256(`${await DB.kvGet('pinSalt', '')}:${pin}`)) === (await DB.kvGet('pinHash'));
const Lock = {
  pin: '', fails: 0, until: 0, hiddenAt: 0,
  async needed() { return !!(await DB.kvGet('pinHash')); },
  show() { this.pin = ''; $('#lock').classList.remove('hidden'); this.draw(); },
  draw(msg = '') {
    const locked = Date.now() < this.until;
    $('#lock').innerHTML = `<h1>STRATUS</h1><div class="muted">Appels d'offres</div><p style="margin-top:24px">Entrez votre code PIN</p>
      <div class="dots">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i < this.pin.length ? 'on' : ''} ${i >= 4 ? 'opt' : ''}"></i>`).join('')}</div>
      <div id="lockmsg">${locked ? `Trop d'essais. Réessayez dans ${Math.ceil((this.until - Date.now()) / 1000)} s` : esc(msg)}</div>
      <div class="pad">${'123456789'.split('').map((d) => `<button onclick="Lock.tap('${d}')">${d}</button>`).join('')}
      <button onclick="Lock.pin=Lock.pin.slice(0,-1);Lock.draw()">⌫</button><button onclick="Lock.tap('0')">0</button><button class="ok" onclick="Lock.ok()">✓</button></div>`;
    if (locked) setTimeout(() => this.draw(), 1000);
  },
  async tap(d) {
    if (Date.now() < this.until || this.pin.length >= 6) return;
    this.pin += d; this.draw();
    if (this.pin.length >= 4 && (await checkPin(this.pin))) this.unlock();
  },
  async ok() {
    if (await checkPin(this.pin)) return this.unlock();
    this.fails++;
    if (this.fails % 5 === 0) this.until = Date.now() + 30000 * (this.fails / 5);
    this.pin = ''; this.draw('Code incorrect');
  },
  unlock() { this.fails = 0; $('#lock').classList.add('hidden'); $('#lock').innerHTML = ''; if (!App.started) App.start(); },
};
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { Lock.hiddenAt = Date.now(); return; }
  if (!App.started) return;
  if (Lock.hiddenAt && Date.now() - Lock.hiddenAt > 5 * 60000 && (await Lock.needed())) Lock.show();
  else if (Lock.hiddenAt && Date.now() - Lock.hiddenAt > 30 * 60000) loadFeed(true);
});

/* ===================== Appels d'offres trouvés (recherche quotidienne) ===================== */
async function loadFeed(silent = false) {
  S.loadingFeed = true;
  try {
    const r = await fetch(`data/tenders.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    S.feed = await r.json();
    S.feedError = null;
    await DB.kvSet('feed', S.feed);
    if (!silent) toast(`Liste à jour : ${S.feed.count} appels d'offres`);
  } catch (e) {
    S.feed = S.feed || (await DB.kvGet('feed'));
    S.feedError = 'Pas de connexion : affichage de la dernière liste enregistrée sur l\'iPad';
  }
  S.loadingFeed = false;
  if (S.view === 'feed') render();
  else drawNav();
}
function isOpen(i) {
  if (i.closed) return false;
  if (i.deadline) return daysLeft(i.deadline) >= 0;
  const p = i.published || i.firstSeen;
  return p ? daysLeft(p) >= -45 : true; // sans date limite : considéré ouvert 45 jours après publication
}
async function feedItems() {
  const items = (S.feed?.items || []).slice();
  const q = S.q.trim().toLowerCase();
  return items.filter((i) => (S.cat === 'all' || (i.categories || []).includes(S.cat))
    && (S.when === 'all' || (S.when === 'open' ? isOpen(i) : !isOpen(i)))
    && (!q || `${i.title} ${i.organization || ''} ${i.source} ${i.excerpt || ''}`.toLowerCase().includes(q)))
    .sort((a, b) => String(b.published || b.firstSeen).localeCompare(String(a.published || a.firstSeen)));
}
async function viewFeed() {
  if (!S.feed && !S.loadingFeed) { loadFeed(true); }
  const list = await feedItems();
  const all = S.feed?.items || [];
  const dossiers = await DB.all('dossiers');
  const followed = new Map(dossiers.filter((d) => d.aoId).map((d) => [d.aoId, d.id]));
  const fresh = S.lastVisit ? all.filter((i) => i.firstSeen > S.lastVisit && isOpen(i)).length : 0;
  const counts = Object.fromEntries(Object.keys(CATS).map((c) => [c, all.filter((i) => isOpen(i) && (i.categories || []).includes(c)).length]));
  const seg = (key, val, label) => `<button class="${S[key] === val ? 'on' : ''}" onclick="S.${key}='${val}';render()">${label}</button>`;
  return `${topBar("Appels d'offres au Tchad", `<button class="btn tonal sm" onclick="loadFeed()" ${S.loadingFeed ? 'disabled' : ''}>${S.loadingFeed ? '<span class="spin"></span>' : '⟳'} Actualiser</button>`)}
  <div class="content">
    ${S.feedError ? `<div class="banner warn">📡 ${esc(S.feedError)}</div>` : ''}
    ${S.feed ? `<p class="muted small" style="margin-top:0">Recherche automatique chaque matin sur ${esc((S.feed.report || []).map((r) => r.source).join(', '))}. Dernière mise à jour : ${dtFr(S.feed.updatedAt)}.</p>` : ''}
    ${fresh ? `<div class="banner info">🆕 <b>${fresh} nouvel(s) appel(s) d'offres</b>&nbsp;depuis votre dernière visite.</div>` : ''}
    <input type="search" placeholder="🔍 Rechercher : informatique, réseau, N'Djamena, UNICEF…" value="${esc(S.q)}" oninput="S.q=this.value;clearTimeout(window._fq);window._fq=setTimeout(refreshFeedList,250)" style="margin-bottom:10px">
    <div class="btns" style="margin-bottom:8px;overflow-x:auto;flex-wrap:nowrap">
      <div class="seg">${seg('cat', 'all', 'Tous')}${Object.entries(CATS).map(([k, l]) => seg('cat', k, `${l}${counts[k] ? ` (${counts[k]})` : ''}`)).join('')}</div>
    </div>
    <div class="btns" style="margin-bottom:14px"><div class="seg">${seg('when', 'open', 'En cours')}${seg('when', 'all', 'Tous')}${seg('when', 'closed', 'Expirés')}</div></div>
    <div id="feedlist">${feedRows(list, followed)}</div>
  </div>`;
}
async function refreshFeedList() {
  const dossiers = await DB.all('dossiers');
  $('#feedlist').innerHTML = feedRows(await feedItems(), new Map(dossiers.filter((d) => d.aoId).map((d) => [d.aoId, d.id])));
}
function feedRows(list, followed) {
  if (!S.feed) return `<div class="empty"><div class="big">${S.loadingFeed ? '<span class="spin"></span>' : '📡'}</div>${S.loadingFeed ? 'Chargement des appels d\'offres…' : 'Liste indisponible. Vérifiez la connexion puis touchez « Actualiser ».'}</div>`;
  if (!list.length) return '<div class="empty"><div class="big">🔎</div>Aucun appel d\'offres pour ce filtre.</div>';
  return list.map((i) => {
    const did = followed.get(i.id);
    const isNew = S.lastVisit && i.firstSeen > S.lastVisit;
    return `<div class="card">
      <div style="font-weight:700;font-size:17px">${isNew ? '<span class="chip" style="color:#00897b;margin-right:6px">NOUVEAU</span>' : ''}${esc(i.title)}</div>
      <div class="chips">
        ${i.organization ? `<span class="chip soft">🏛️ ${esc(i.organization)}</span>` : ''}
        <span class="chip soft">📰 ${esc(i.source)}</span>
        <span class="chip soft">Publié le ${dFr(i.published)}</span>
        ${deadlineBadge(i.deadline, true)}
      </div>
      <div class="chips">${(i.categories || []).map((c) => `<span class="chip soft">${CATS[c] || c}</span>`).join('')}</div>
      <div class="btns" style="margin-top:12px">
        ${did ? `<button class="btn tonal sm" onclick="openDossier(${did})">📂 Ouvrir mon dossier</button>` : `<button class="btn sm" onclick="studyAo('${i.id}')">📝 Étudier et postuler</button>`}
        ${i.link ? `<a class="btn ghost sm" href="${esc(i.link)}" target="_blank" rel="noopener">Lire l'avis complet ↗</a>` : ''}
      </div></div>`;
  }).join('');
}
async function studyAo(aoId) {
  const i = (S.feed?.items || []).find((x) => x.id === aoId);
  if (!i) return;
  const deadline = i.deadline ? new Date(`${i.deadline}T10:00`).toISOString() : null;
  const id = await DB.put('dossiers', newDossier({
    aoId, title: i.title, organization: i.organization || '', link: i.link || '', source: i.source,
    published: i.published, deadline, notes: i.excerpt ? i.excerpt.slice(0, 1200) : '',
  }));
  toast('Dossier créé : complétez l\'étude à partir de l\'avis complet');
  openDossier(id, 'study');
}
function newDossier(extra = {}) {
  return {
    title: '', reference: '', organization: '', link: '', source: '', published: null, deadline: null,
    submissionMode: '', budget: null, bidBond: null, delay: '', daoCost: null, validity: 90,
    eligibility: '', requiredDocs: '', questions: '', notes: '',
    scores: {}, decision: null, decisionReason: '', status: 'etude',
    checklist: CHECKLIST.map((label) => ({ label, done: false })),
    tech: { understanding: '', method: '', planning: '', team: '', means: '' },
    fin: { lines: [{ designation: '', qty: 1, unit: 'forfait', pu: 0 }], tva: null, discount: 0 },
    amountWon: null, createdAt: nowIso(), updatedAt: nowIso(), ...extra,
  };
}

/* ===================== Navigation ===================== */
const VIEWS = [['feed', '📢', "Appels d'offres"], ['dossiers', '📂', 'Mes dossiers'], ['assistant', '🤖', 'Claude'], ['company', '🏢', 'Mon entreprise'], ['backup', '⚙️', 'Réglages']];
async function drawNav() {
  const urgent = (await DB.all('dossiers')).filter((d) => ACTIVE.includes(d.status) && d.deadline && daysLeft(d.deadline) >= 0 && daysLeft(d.deadline) <= 3).length;
  $('#side').innerHTML = `<div class="logo"><svg viewBox="0 0 24 24"><path fill="#fff" d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"/></svg>STRATUS</div>
    ${VIEWS.map(([k, i, l]) => `<button class="nav ${S.view === k ? 'active' : ''}" onclick="go('${k}')"><span class="ico">${i}</span>${l}
      ${k === 'dossiers' && urgent ? `<span class="badge">${urgent}</span>` : ''}</button>`).join('')}
    <div class="side-foot">${S.feed ? `Liste du ${dFr(S.feed.updatedAt)}` : ''}</div>`;
}
function go(view) { S.view = view; render(); $('#main').scrollTop = 0; }
function openDossier(id, tab) { S.dossierId = id; if (tab) S.tab = tab; go('dossiers'); }
async function render() {
  drawNav();
  const main = $('#main');
  main.classList.toggle('md-host', S.view === 'dossiers');
  const views = { feed: viewFeed, dossiers: viewDossiers, assistant: viewAssistant, company: viewCompany, backup: viewBackup };
  try { main.innerHTML = await views[S.view](); } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="content"><div class="banner err">Erreur d'affichage : ${esc(e.message)}</div></div>`;
  }
}
const topBar = (title, actions = '') => `<div class="top"><h1>${title}</h1>${actions}</div>`;

/* ===================== Mes dossiers ===================== */
const progressOf = (d) => (d.checklist?.length ? d.checklist.filter((c) => c.done).length / d.checklist.length : 0);
function scoreOf(d) {
  const vals = CRITERIA.map(([k]) => d.scores?.[k]).filter((v) => v != null && v !== '');
  if (vals.length < CRITERIA.length) return null;
  return Math.round((vals.reduce((a, b) => a + Number(b), 0) / (CRITERIA.length * 3)) * 100);
}
async function viewDossiers() {
  const all = await DB.all('dossiers');
  const rank = (d) => (ACTIVE.includes(d.status) ? 0 : d.status === 'depose' ? 1 : 2);
  all.sort((a, b) => rank(a) - rank(b) || String(a.deadline || '9').localeCompare(String(b.deadline || '9')));
  const master = `${topBar('Mes dossiers', '<button class="btn sm" onclick="manualDossier()">＋ Dossier</button>')}
    ${all.length ? `<div class="card flush" style="margin:12px">${all.map((d) => `
      <div class="row ${d.id === S.dossierId ? 'sel' : ''}" onclick="openDossier(${d.id})"><div class="grow">
        <div class="title">${esc(d.title || 'Sans titre')}</div>
        <div class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.organization || '')}</div>
        <div class="chips">${statusChip(d.status)} ${deadlineBadge(d.deadline, ACTIVE.includes(d.status))}
          ${d.decision ? `<span class="chip soft">${d.decision === 'go' ? '👍 Go' : '👎 No Go'}</span>` : ''}</div>
        <div class="bar"><i style="width:${Math.round(progressOf(d) * 100)}%"></i></div></div></div>`).join('')}</div>`
    : `<div class="empty"><div class="big">📂</div>Aucun dossier.<br>Dans « Appels d'offres », touchez « Étudier et postuler » sur un avis,<br>ou créez un dossier pour un avis vu ailleurs (journal, affiche…).<br><br><button class="btn" onclick="go('feed')">Voir les appels d'offres</button></div>`}`;
  const d = S.dossierId ? await DB.get('dossiers', S.dossierId) : null;
  if (!d) S.dossierId = null;
  const detail = d ? await dossierDetail(d) : '<div class="empty"><div class="big">👈</div>Choisissez un dossier</div>';
  return `<div class="md ${d ? 'show-detail' : ''}"><div class="master">${master}</div><div class="detail">${detail}</div></div>`;
}
async function manualDossier() {
  const id = await DB.put('dossiers', newDossier({ title: 'Nouvel appel d\'offres', source: 'Saisie manuelle' }));
  openDossier(id, 'study');
}
const TABS = [['study', '1. Étudier'], ['decide', '2. Décider'], ['prepare', '3. Préparer'], ['apply', '4. Postuler'], ['ai', '🤖 Claude']];
async function dossierDetail(d) {
  const tabs = `<div class="seg" style="margin:0 0 16px;display:flex">${TABS.map(([k, l]) => `<button style="flex:1" class="${S.tab === k ? 'on' : ''}" onclick="S.tab='${k}';render()">${l}</button>`).join('')}</div>`;
  const body = { study: tabStudy, decide: tabDecide, prepare: tabPrepare, apply: tabApply, ai: tabAI }[S.tab] || tabStudy;
  return `<div class="top"><button class="btn ghost back" onclick="S.dossierId=null;render()">‹ Dossiers</button>
      <h1 style="font-size:19px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(d.title || 'Sans titre')}</h1>
      <button class="btn tonal sm" onclick="deleteDossier(${d.id})">🗑</button></div>
    <div class="content">
      <div class="chips" style="margin:0 0 14px">${statusChip(d.status)} ${deadlineBadge(d.deadline, ACTIVE.includes(d.status))}
        ${d.link ? `<a class="chip soft" style="text-decoration:none" href="${esc(d.link)}" target="_blank" rel="noopener">📄 Avis complet ↗</a>` : ''}</div>
      ${tabs}${await body(d)}</div>`;
}
async function saveDossier(d) { d.updatedAt = nowIso(); await DB.put('dossiers', d); }
async function patchDossier(id, fn, rerender = true) {
  const d = await DB.get('dossiers', id);
  await fn(d);
  await saveDossier(d);
  if (rerender) render();
  return d;
}
async function deleteDossier(id) {
  const d = await DB.get('dossiers', id);
  if (!(await confirmBox('Supprimer le dossier', `Supprimer « ${d.title} » et ses fichiers joints ?`))) return;
  for (const doc of await DB.byDossier(id)) await DB.del('documents', doc.id);
  await DB.del('dossiers', id);
  S.dossierId = null;
  render();
}

/* ---------- 1. Étudier ---------- */
function tabStudy(d) {
  const f = (name, label, value, type = 'text', extra = '') => `<label class="f">${label}<input type="${type}" name="${name}" value="${esc(value ?? '')}" ${extra}></label>`;
  const ta = (name, label, value, ph = '') => `<label class="f">${label}<textarea name="${name}" placeholder="${esc(ph)}">${esc(value ?? '')}</textarea></label>`;
  return `<div class="banner info">📖 <span style="flex:1">Ouvrez <b>l'avis complet</b> (et le DAO si vous l'avez), puis remplissez cette fiche. Elle sert à décider et à préparer l'offre.
    <br><b>Plus rapide :</b> joignez l'avis ou le DAO (PDF ou photo) et laissez Claude remplir la fiche.</span>
    <button class="btn sm" onclick="S.tab='ai';render()">🤖 Remplir avec Claude</button></div>
  <form class="card" onsubmit="event.preventDefault();saveStudy(${d.id},this)">
    <label class="f">Objet du marché *<textarea name="title" style="min-height:56px">${esc(d.title)}</textarea></label>
    <div class="two">${f('reference', 'Référence de l\'avis', d.reference, 'text', 'placeholder="AAO N°…"')}${f('organization', 'Maître d\'ouvrage (client)', d.organization)}</div>
    <div class="two">${f('deadline', 'Date et heure limite de dépôt', toLocalInput(d.deadline), 'datetime-local')}${f('submissionMode', 'Lieu / mode de dépôt', d.submissionMode, 'text', 'placeholder="Secrétariat du projet, N\'Djamena"')}</div>
    <div class="two">${f('budget', 'Budget estimé (FCFA)', d.budget, 'text', 'inputmode="numeric"')}${f('bidBond', 'Caution de soumission (FCFA)', d.bidBond, 'text', 'inputmode="numeric"')}</div>
    <div class="two">${f('delay', 'Délai d\'exécution', d.delay, 'text', 'placeholder="3 mois"')}${f('daoCost', 'Prix du dossier d\'appel d\'offres (FCFA)', d.daoCost, 'text', 'inputmode="numeric"')}</div>
    ${ta('eligibility', 'Conditions de participation / critères de qualification', d.eligibility, 'Chiffre d\'affaires minimum, nombre de marchés similaires, personnel clé, matériel exigé…')}
    ${ta('requiredDocs', 'Pièces demandées (une par ligne)', d.requiredDocs, 'RCCM\nNIF\nAttestation fiscale…')}
    ${ta('questions', 'Points à clarifier / questions à poser au client', d.questions)}
    ${ta('notes', 'Notes (résumé de l\'avis)', d.notes)}
    <div id="serr" class="banner err hidden"></div>
    <div class="btns"><button class="btn">💾 Enregistrer l'étude</button>
      ${d.requiredDocs ? `<button type="button" class="btn tonal" onclick="docsToChecklist(${d.id})">➜ Ajouter les pièces demandées à la checklist</button>` : ''}</div>
  </form>
  <h2>Guide : ce qu'il faut vérifier</h2>
  <div class="card small" style="line-height:1.7">
    ✔ Sommes-nous <b>éligibles</b> (nationalité, agrément, chiffre d'affaires, années d'expérience) ?<br>
    ✔ Pouvons-nous fournir <b>toutes les pièces administratives à jour</b> avant la date limite ?<br>
    ✔ Montant et forme de la <b>caution de soumission</b> : la banque peut-elle l'émettre à temps ?<br>
    ✔ <b>Références</b> exigées : avons-nous des attestations de bonne exécution comparables ?<br>
    ✔ <b>Personnel clé</b> et matériel demandés : sont-ils disponibles ?<br>
    ✔ Critères d'<b>évaluation</b> : moins-disant, qualité-coût, note technique minimale ?<br>
    ✔ <b>Visite de site</b> ou réunion préparatoire obligatoire ? Date limite des questions ?<br>
    ✔ Nombre de copies, langue, format des enveloppes, durée de validité de l'offre.
  </div>`;
}
async function saveStudy(id, form) {
  const v = (k) => String(form.elements[k]?.value ?? '').trim();
  const errs = [];
  if (v('title').length < 5) errs.push('Objet du marché : 5 caractères minimum');
  const nums = {};
  for (const [k, l] of [['budget', 'Budget'], ['bidBond', 'Caution'], ['daoCost', 'Prix du DAO']]) { nums[k] = parseAmount(v(k)); if (Number.isNaN(nums[k])) errs.push(`${l} : montant invalide`); }
  if (errs.length) { const e = $('#serr'); e.innerHTML = errs.map(esc).join('<br>'); e.classList.remove('hidden'); return; }
  await patchDossier(id, (d) => Object.assign(d, {
    title: v('title'), reference: v('reference'), organization: v('organization'), deadline: v('deadline') ? new Date(v('deadline')).toISOString() : null,
    submissionMode: v('submissionMode'), delay: v('delay'), eligibility: v('eligibility'), requiredDocs: v('requiredDocs'),
    questions: v('questions'), notes: v('notes'), ...nums,
  }));
  toast('Étude enregistrée');
}
async function docsToChecklist(id) {
  await patchDossier(id, (d) => {
    const have = new Set(d.checklist.map((c) => c.label.toLowerCase()));
    for (const line of d.requiredDocs.split('\n').map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean)) {
      if (!have.has(line.toLowerCase())) d.checklist.push({ label: line, done: false });
    }
  }, false);
  toast('Pièces ajoutées à la checklist (onglet « Préparer »)');
}

/* ---------- 2. Décider ---------- */
function tabDecide(d) {
  const score = scoreOf(d);
  let reco = '<span class="muted">Notez les 6 critères pour obtenir une recommandation.</span>';
  if (score != null) {
    const weak = CRITERIA.filter(([k]) => Number(d.scores[k]) === 0).map(([, l]) => l);
    if (weak.length) reco = `<b style="color:var(--red)">👎 Plutôt No Go</b> — critère bloquant : ${esc(weak.join(', '))}.`;
    else if (score >= 65) reco = '<b style="color:var(--green)">👍 Go recommandé</b> — le dossier est jouable.';
    else if (score >= 45) reco = '<b style="color:var(--orange)">🤔 À discuter</b> — possible, mais renforcez les points faibles (partenaire, sous-traitant…).';
    else reco = '<b style="color:var(--red)">👎 No Go recommandé</b> — trop de points faibles.';
  }
  return `<div class="card">
    ${CRITERIA.map(([k, l, help]) => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><b>${l}</b><div class="small muted">${help}</div>
      <div class="seg" style="margin-top:8px;display:flex">${[0, 1, 2, 3].map((n) => `<button style="flex:1" class="${String(d.scores?.[k]) === String(n) ? 'on' : ''}" onclick="setScore(${d.id},'${k}',${n})">${SCORE_LABELS[n]}</button>`).join('')}</div></div>`).join('')}
    <div style="display:flex;align-items:center;gap:16px;margin-top:16px">
      <div class="score" style="width:70px;height:70px;font-size:22px;background:rgba(29,111,165,.12);color:var(--brand-2)">${score == null ? '–' : `${score}%`}</div>
      <div style="flex:1">${reco}</div></div>
  </div>
  <h2>Votre décision</h2>
  <div class="card">
    <div class="btns" style="margin-bottom:10px">
      <button class="btn ${d.decision === 'go' ? '' : 'tonal'}" style="${d.decision === 'go' ? 'background:var(--green)' : ''}" onclick="decide(${d.id},'go')">👍 Go : on répond</button>
      <button class="btn ${d.decision === 'nogo' ? '' : 'tonal'}" style="${d.decision === 'nogo' ? 'background:var(--red)' : ''}" onclick="decide(${d.id},'nogo')">👎 No Go : on ne répond pas</button>
    </div>
    <label class="f">Raisons<textarea onchange="patchDossier(${d.id},(x)=>{x.decisionReason=this.value},false)" placeholder="Pourquoi ce choix ?">${esc(d.decisionReason)}</textarea></label>
  </div>`;
}
async function setScore(id, k, n) { await patchDossier(id, (d) => { d.scores = { ...(d.scores || {}), [k]: n }; }); }
async function decide(id, choice) {
  await patchDossier(id, (d) => {
    d.decision = choice;
    if (choice === 'go' && d.status === 'etude') d.status = 'preparation';
    if (choice === 'nogo' && ACTIVE.includes(d.status)) d.status = 'abandonne';
  });
  toast(choice === 'go' ? 'Go ! Passez à l\'onglet « Préparer »' : 'Dossier classé « Abandonné »');
}

/* ---------- 3. Préparer ---------- */
async function tabPrepare(d) {
  const pct = Math.round(progressOf(d) * 100);
  return `<div class="card"><div class="small muted" style="margin-bottom:8px">Avancement du dossier</div><div class="btns">
    ${STATUS_KEYS.map((k) => `<button class="btn sm ${d.status === k ? '' : 'tonal'}" style="${d.status === k ? `background:${STATUSES[k].color}` : ''}" onclick="setStatus(${d.id},'${k}')">${STATUSES[k].label}</button>`).join('')}</div>
    ${d.status === 'gagne' ? `<div style="margin-top:12px"><b>Montant du marché : ${money(d.amountWon)}</b></div>` : ''}</div>
  ${d.deadline && ACTIVE.includes(d.status) ? `<div class="banner info">📅 <span style="flex:1">Date limite : <b>${dtFr(d.deadline)}</b>. Ajoutez-la au Calendrier de l'iPad pour être prévenu à J-7, J-3, J-1 et le jour même.</span><button class="btn sm" onclick="addToCalendar(${d.id})">Ajouter au calendrier</button></div>` : ''}
  <h2>Checklist du dossier — ${pct} %<span class="spacer"></span><button class="btn ghost sm" onclick="addCheck(${d.id})">＋ Pièce</button></h2>
  <div class="bar" style="height:10px;margin:0 0 10px"><i style="width:${pct}%"></i></div>
  <div class="card flush">${d.checklist.map((c, i) => `<label class="check ${c.done ? 'done' : ''}"><input type="checkbox" ${c.done ? 'checked' : ''} onchange="toggleCheck(${d.id},${i},this.checked)">
    <span>${esc(c.label)}</span><button class="btn ghost sm" onclick="event.preventDefault();removeCheck(${d.id},${i})">✕</button></label>`).join('')}</div>
  ${await attachmentsBlock(d)}`;
}
async function setStatus(id, st) {
  let amount;
  if (st === 'gagne') {
    const d = await DB.get('dossiers', id);
    const ttc = finTotals(d).ttc;
    const v = await new Promise((resolve) => {
      modal(`<h3>Marché gagné 🎉</h3><form><label class="f">Montant du marché (FCFA)<input type="text" inputmode="numeric" name="v" value="${d.amountWon ?? (ttc || d.budget || '')}"></label>
        <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Valider</button></div></form>`,
      { onSubmit: (fd) => resolve(fd.get('v')) }).then((ok) => !ok && resolve(null));
    });
    if (v == null) return;
    amount = parseAmount(v);
  }
  await patchDossier(id, (d) => { d.status = st; if (amount !== undefined && !Number.isNaN(amount)) d.amountWon = amount; });
}
async function toggleCheck(id, i, done) { await patchDossier(id, (d) => { d.checklist[i].done = done; }); }
async function removeCheck(id, i) { await patchDossier(id, (d) => { d.checklist.splice(i, 1); }); }
async function addCheck(id) {
  await modal(`<h3>Ajouter une pièce</h3><form><label class="f">Nom de la pièce<input type="text" name="v" autofocus></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Ajouter</button></div></form>`,
  { onSubmit: async (fd) => { const v = String(fd.get('v') || '').trim(); if (v) await patchDossier(id, (d) => { d.checklist.push({ label: v, done: false }); }, false); } });
  render();
}

/* ---------- Fichiers joints ---------- */
async function attachmentsBlock(d) {
  const docs = (await DB.byDossier(d.id)).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  const icon = (x) => (x.type?.startsWith('image/') ? '🖼️' : x.type === 'application/pdf' ? '📕' : /word|document/.test(x.type || '') ? '📘' : /sheet|excel/.test(x.type || '') ? '📗' : '📎');
  return `<h2>Fichiers du dossier (${docs.length})</h2>
  <div class="btns" style="margin-bottom:10px">
    <button class="btn tonal" onclick="attachFile(${d.id})">📎 Fichier (DAO, PDF, Word…)</button>
    <button class="btn tonal" onclick="attachFile(${d.id},true)">📷 Photo</button>
    <button class="btn tonal" onclick="attachFromLibrary(${d.id})">🏢 Documents de l'entreprise</button>
  </div>
  <div class="card flush">${docs.length ? docs.map((x) => `<div class="row" onclick="openDoc('documents',${x.id})"><span class="thumb">${icon(x)}</span>
    <div class="grow"><b>${esc(x.name)}</b><div class="small muted">Ajouté le ${dFr(x.addedAt)}${x.size ? ` · ${(x.size / 1048576).toFixed(1)} Mo` : ''}</div></div>
    <button class="btn ghost sm" onclick="event.stopPropagation();shareDoc('documents',${x.id})">Partager</button>
    <button class="btn ghost sm" onclick="event.stopPropagation();removeDoc(${x.id})">🗑</button></div>`).join('') : '<div class="row muted">Aucun fichier. Ajoutez le DAO, vos attestations, les photos de documents signés…</div>'}</div>`;
}
function pickFile({ accept = '', camera = false } = {}) {
  return new Promise((resolve) => {
    const old = $('#filein');
    const input = old.cloneNode();
    old.replaceWith(input);
    input.accept = camera ? 'image/*' : accept;
    if (camera) input.setAttribute('capture', 'environment'); else input.removeAttribute('capture');
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });
}
async function attachFile(dossierId, camera = false) {
  const f = await pickFile({ camera, accept: '.pdf,.doc,.docx,.odt,.xls,.xlsx,.jpg,.jpeg,.png,.heic,image/*,application/pdf' });
  if (!f) return;
  await DB.put('documents', { dossierId, name: camera ? `Photo du ${new Date().toLocaleString('fr-FR').replace(/[/:]/g, '-')}.jpg` : f.name, type: f.type, size: f.size, blob: f, addedAt: nowIso() });
  toast('Fichier ajouté');
  render();
}
async function attachFromLibrary(dossierId) {
  const docs = (await DB.all('library')).filter((x) => x.blob);
  if (!docs.length) { toast('Ajoutez d\'abord vos documents dans « Mon entreprise »'); return; }
  window._pickLib = async (libId) => {
    const x = await DB.get('library', libId);
    await DB.put('documents', { dossierId, name: x.name, type: x.type, size: x.size, blob: x.blob, addedAt: nowIso() });
    await patchDossier(dossierId, (d) => {
      for (const c of d.checklist) if (!c.done && (x.name.toLowerCase().includes(c.label.toLowerCase()) || c.label.toLowerCase().includes(x.name.toLowerCase()))) c.done = true;
    }, false);
    closeModal(true);
    render();
  };
  modal(`<h3>Documents de l'entreprise</h3><div class="card flush">${docs.map((x) => `<div class="row" onclick="_pickLib(${x.id})">🏢<div class="grow"><b>${esc(x.name)}</b>
    ${x.expiresAt ? `<div class="small" style="color:${daysLeft(x.expiresAt) < 0 ? 'var(--red)' : 'var(--muted)'}">${daysLeft(x.expiresAt) < 0 ? 'EXPIRÉ' : 'Valable jusqu\'au'} ${dFr(x.expiresAt)}</div>` : ''}</div></div>`).join('')}</div>
    <div class="actions"><button class="btn tonal" onclick="closeModal(false)">Fermer</button></div>`);
}
async function removeDoc(id) {
  const x = await DB.get('documents', id);
  if (await confirmBox('Retirer', `Retirer « ${x.name} » du dossier ?`, 'Retirer')) { await DB.del('documents', id); render(); }
}
async function openDoc(store, id) {
  const x = await DB.get(store, id);
  if (!x?.blob) return toast('Fichier introuvable', true);
  const url = URL.createObjectURL(x.blob);
  if (x.type?.startsWith('image/')) {
    modal(`<h3>${esc(x.name)}</h3><img src="${url}" style="width:100%;border-radius:10px">
      <div class="actions"><button class="btn tonal" onclick="shareDoc('${store}',${id})">Partager</button><button class="btn" onclick="closeModal()">Fermer</button></div>`);
  } else window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
async function shareDoc(store, id) { const x = await DB.get(store, id); await deliver(x.blob, x.fileName || x.name, x.type); }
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

/* ---------- 4. Postuler : offre technique, offre financière, documents PDF ---------- */
function finTotals(d) {
  const lines = d.fin?.lines || [];
  const ht0 = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.pu) || 0), 0);
  const discount = Math.round(ht0 * (Number(d.fin?.discount) || 0) / 100);
  const ht = ht0 - discount;
  const rate = d.fin?.tva ?? COMPANY.tva ?? 18;
  const tva = Math.round(ht * (Number(rate) || 0) / 100);
  return { ht0, discount, ht, rate, tva, ttc: ht + tva };
}
async function tabApply(d) {
  const t = finTotals(d);
  const tech = d.tech || {};
  const companyOk = COMPANY.name && COMPANY.repName;
  return `${!companyOk ? '<div class="banner warn">🏢 <span style="flex:1">Complétez d\'abord <b>Mon entreprise</b> (nom, RCCM, NIF, représentant) : ces informations remplissent automatiquement vos documents.</span><button class="btn sm" onclick="go(\'company\')">Compléter</button></div>' : ''}
  <h2>Offre financière</h2>
  <div class="card">
    <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;min-width:560px">
      <tr class="small muted" style="text-align:left"><th>Désignation</th><th style="width:70px">Qté</th><th style="width:90px">Unité</th><th style="width:130px">Prix unitaire</th><th style="width:120px;text-align:right">Total</th><th></th></tr>
      ${d.fin.lines.map((l, i) => `<tr>
        <td><input type="text" value="${esc(l.designation)}" placeholder="Ex. : Fourniture d'un switch 24 ports" onchange="setLine(${d.id},${i},'designation',this.value)"></td>
        <td><input type="text" inputmode="decimal" value="${esc(l.qty)}" onchange="setLine(${d.id},${i},'qty',this.value)"></td>
        <td><input type="text" value="${esc(l.unit)}" onchange="setLine(${d.id},${i},'unit',this.value)"></td>
        <td><input type="text" inputmode="numeric" value="${esc(l.pu)}" onchange="setLine(${d.id},${i},'pu',this.value)"></td>
        <td style="text-align:right;white-space:nowrap">${NUM.format((Number(l.qty) || 0) * (Number(l.pu) || 0))}</td>
        <td><button class="btn ghost sm" onclick="delLine(${d.id},${i})">✕</button></td></tr>`).join('')}
    </table></div>
    <button class="btn ghost sm" onclick="addLine(${d.id})">＋ Ajouter une ligne</button>
    <div class="two" style="margin-top:12px">
      <label class="f">Remise (%)<input type="text" inputmode="decimal" value="${esc(d.fin.discount || 0)}" onchange="setFin(${d.id},'discount',this.value)"></label>
      <label class="f">TVA (%)<input type="text" inputmode="decimal" value="${esc(t.rate)}" onchange="setFin(${d.id},'tva',this.value)"></label>
    </div>
    <dl class="kv" style="font-size:17px">
      ${t.discount ? `<dt>Total avant remise</dt><dd>${money(t.ht0)}</dd><dt>Remise</dt><dd>− ${money(t.discount)}</dd>` : ''}
      <dt>Total HT</dt><dd>${money(t.ht)}</dd><dt>TVA ${t.rate} %</dt><dd>${money(t.tva)}</dd><dt><b>Total TTC</b></dt><dd><b>${money(t.ttc)}</b></dd>
      <dt>En lettres</dt><dd class="small">${esc(capitalize(numberToFrench(t.ttc)))} francs CFA</dd>
    </dl>
    ${d.budget && t.ttc > d.budget ? `<div class="banner warn" style="margin:10px 0 0">⚠️ Votre prix dépasse le budget estimé (${money(d.budget)}).</div>` : ''}
  </div>
  <h2>Offre technique</h2>
  <form class="card" onsubmit="event.preventDefault();saveTech(${d.id},this)">
    <label class="f">Compréhension du besoin<textarea name="understanding" placeholder="Reformulez ce que le client attend et ses enjeux.">${esc(tech.understanding)}</textarea></label>
    <label class="f">Méthodologie / solution proposée<textarea name="method" placeholder="Étapes, technologies, normes, matériel proposé…">${esc(tech.method)}</textarea></label>
    <label class="f">Planning d'exécution<textarea name="planning" placeholder="Semaine 1 : … / Semaine 2 : …">${esc(tech.planning)}</textarea></label>
    <label class="f">Équipe proposée<textarea name="team" placeholder="Laissez vide pour reprendre l'équipe de « Mon entreprise »">${esc(tech.team)}</textarea></label>
    <label class="f">Moyens matériels<textarea name="means">${esc(tech.means)}</textarea></label>
    <button class="btn">💾 Enregistrer l'offre technique</button>
  </form>
  <h2>Documents prêts à imprimer et signer</h2>
  <div class="card flush">
    ${[['letter', '✉️', 'Lettre de soumission', 'Engagement, montant en chiffres et en lettres, délai, validité'],
    ['declaration', '🖊️', 'Déclaration sur l\'honneur', 'Situation fiscale et sociale, absence d\'exclusion et de conflit d\'intérêts'],
    ['technical', '🛠️', 'Offre technique', 'Présentation de STRATUS, méthodologie, planning, équipe, références'],
    ['financial', '💰', 'Offre financière', 'Bordereau des prix et devis estimatif HT / TVA / TTC'],
    ['all', '📚', 'Dossier complet (tout en un PDF)', 'Les 4 documents à la suite']]
    .map(([k, i, l, s]) => `<div class="row" onclick="makePdf(${d.id},'${k}')"><span class="thumb">${i}</span><div class="grow"><b>${l}</b><div class="small muted">${s}</div></div><span class="btn tonal sm">PDF</span></div>`).join('')}
  </div>
  <p class="small muted">Relisez chaque document : adaptez-le au modèle exigé par le dossier d'appel d'offres si celui-ci en impose un.</p>
  ${await attachmentsBlock(d)}`;
}
async function setLine(id, i, k, v) {
  await patchDossier(id, (d) => {
    if (k === 'qty' || k === 'pu') { const n = parseAmount(v); d.fin.lines[i][k] = Number.isNaN(n) || n == null ? 0 : n; } else d.fin.lines[i][k] = v;
  });
}
async function addLine(id) { await patchDossier(id, (d) => { d.fin.lines.push({ designation: '', qty: 1, unit: 'unité', pu: 0 }); }); }
async function delLine(id, i) { await patchDossier(id, (d) => { d.fin.lines.splice(i, 1); if (!d.fin.lines.length) d.fin.lines.push({ designation: '', qty: 1, unit: 'forfait', pu: 0 }); }); }
async function setFin(id, k, v) { const n = parseAmount(v); await patchDossier(id, (d) => { d.fin[k] = Number.isNaN(n) ? 0 : n ?? 0; }); }
async function saveTech(id, form) {
  await patchDossier(id, (d) => { for (const k of ['understanding', 'method', 'planning', 'team', 'means']) d.tech[k] = form.elements[k].value.trim(); }, false);
  toast('Offre technique enregistrée');
}

/* ===================== Rappels (Calendrier de l'iPad) ===================== */
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const icsDate = (d) => { const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`; };
async function addToCalendar(id) {
  const d = await DB.get('dossiers', id);
  const start = new Date(d.deadline);
  const alarm = (trig, txt) => `BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:${trig}\r\nDESCRIPTION:${icsEsc(txt)}\r\nEND:VALARM`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', "PRODID:-//STRATUS//Appels d'offres//FR", 'BEGIN:VEVENT', `UID:stratus-dossier-${d.id}@stratus`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(new Date(start.getTime() + 3600000))}`,
    `SUMMARY:${icsEsc(`Date limite AO : ${d.title}`)}`, `DESCRIPTION:${icsEsc(`${d.reference || ''}\n${d.organization || ''}\nDépôt : ${d.submissionMode || '—'}`)}`,
    alarm('-P7D', `J-7 : ${d.title}`), alarm('-P3D', `J-3 : ${d.title}`), alarm('-P1D', `J-1 : ${d.title}`), alarm('-PT3H', `Aujourd'hui : ${d.title}`),
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob);
  if (!window.open(url, '_blank')) await deliver(blob, 'date-limite.ics', 'text/calendar');
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
async function dailyReminder() {
  const key = `reminded-${todayStr()}`;
  if (await DB.kvGet(key)) return;
  const urgent = (await DB.all('dossiers')).filter((d) => ACTIVE.includes(d.status) && d.deadline && daysLeft(d.deadline) >= 0 && daysLeft(d.deadline) <= 3);
  const expired = (await DB.all('library')).filter((x) => x.expiresAt && daysLeft(x.expiresAt) <= 15);
  if (!urgent.length && !expired.length) return;
  await DB.kvSet(key, true);
  modal(`<h3>⏰ À ne pas manquer</h3><div class="card flush">
    ${urgent.map((d) => `<div class="row" onclick="closeModal();openDossier(${d.id},'prepare')">🔴<div class="grow"><b>${esc(d.title)}</b><div class="small muted">${dtFr(d.deadline)}</div></div>${deadlineBadge(d.deadline)}</div>`).join('')}
    ${expired.map((x) => `<div class="row" onclick="closeModal();go('company')">📅<div class="grow"><b>${esc(x.name)}</b><div class="small muted">${daysLeft(x.expiresAt) < 0 ? 'Expiré le' : 'Expire le'} ${dFr(x.expiresAt)} : à renouveler</div></div></div>`).join('')}
    </div><div class="actions"><button class="btn" onclick="closeModal()">OK</button></div>`);
}

/* ===================== Mon entreprise ===================== */
let COMPANY = {};
const COMPANY_FIELDS = [
  ['name', 'Raison sociale *', 'STRATUS'], ['legalForm', 'Forme juridique', 'SARL'], ['rccm', 'N° RCCM', 'TD/NDJ/…'], ['nif', 'NIF', ''],
  ['address', 'Adresse du siège', "Quartier …, N'Djamena"], ['bp', 'Boîte postale', 'BP …'], ['city', 'Ville', "N'Djamena"], ['phone', 'Téléphone', '+235 …'],
  ['email', 'E-mail', 'contact@…'], ['website', 'Site web', ''], ['repName', 'Nom du représentant (signataire) *', ''], ['repTitle', 'Fonction du représentant', 'Directeur général'],
];
async function viewCompany() {
  const c = COMPANY;
  const refs = c.references || [];
  const staff = c.staff || [];
  const lib = await DB.all('library');
  const libRow = (x) => {
    let color = 'var(--muted)', sub = x.blob ? 'Fichier joint' : 'Aucun fichier joint';
    if (x.expiresAt) {
      const n = daysLeft(x.expiresAt);
      color = n < 0 ? 'var(--red)' : n <= 30 ? 'var(--orange)' : 'var(--green)';
      sub = `${n < 0 ? 'EXPIRÉ depuis le' : 'Valable jusqu\'au'} ${dFr(x.expiresAt)}${x.blob ? '' : ' — aucun fichier joint'}`;
    }
    return `<div class="row" onclick="${x.blob ? `openDoc('library',${x.id})` : `editLib(${x.id})`}"><span class="thumb">${x.blob ? '📄' : '📝'}</span>
      <div class="grow"><b>${esc(x.name)}</b><div class="small" style="color:${color}">${sub}</div></div>
      <button class="btn ghost sm" onclick="event.stopPropagation();editLib(${x.id})">✏️</button><button class="btn ghost sm" onclick="event.stopPropagation();deleteLib(${x.id})">🗑</button></div>`;
  };
  return `${topBar('Mon entreprise')}<div class="content">
    <p class="muted" style="margin-top:0">Ces informations remplissent automatiquement la lettre de soumission, la déclaration sur l'honneur et les offres.</p>
    <form class="card" onsubmit="event.preventDefault();saveCompany(this)">
      <div class="two">${COMPANY_FIELDS.map(([k, l, ph]) => `<label class="f">${l}<input type="text" name="${k}" value="${esc(c[k] || '')}" placeholder="${esc(ph)}"></label>`).join('')}</div>
      <div class="two"><label class="f">TVA appliquée par défaut (%)<input type="text" inputmode="decimal" name="tva" value="${esc(c.tva ?? 18)}"></label>
        <label class="f">Validité des offres par défaut (jours)<input type="text" inputmode="numeric" name="validity" value="${esc(c.validity ?? 90)}"></label></div>
      <label class="f">Présentation et domaines d'activité<textarea name="activities" placeholder="STRATUS est une entreprise tchadienne spécialisée en…">${esc(c.activities || '')}</textarea></label>
      <button class="btn">💾 Enregistrer</button>
    </form>
    <h2>Références (marchés déjà réalisés)<span class="spacer"></span><button class="btn ghost sm" onclick="editRef()">＋ Référence</button></h2>
    <div class="card flush">${refs.length ? refs.map((r, i) => `<div class="row" onclick="editRef(${i})"><div class="grow"><b>${esc(r.object)}</b>
      <div class="small muted">${esc(r.client)} · ${esc(r.year)}${r.amount ? ` · ${money(r.amount)}` : ''}</div></div><button class="btn ghost sm" onclick="event.stopPropagation();delItem('references',${i})">🗑</button></div>`).join('') : '<div class="row muted">Ajoutez vos marchés réalisés : ils sont repris dans l\'offre technique.</div>'}</div>
    <h2>Équipe (personnel clé)<span class="spacer"></span><button class="btn ghost sm" onclick="editStaff()">＋ Personne</button></h2>
    <div class="card flush">${staff.length ? staff.map((p, i) => `<div class="row" onclick="editStaff(${i})"><div class="grow"><b>${esc(p.name)}</b>
      <div class="small muted">${esc(p.role)}${p.years ? ` · ${esc(p.years)} ans d'expérience` : ''}${p.diploma ? ` · ${esc(p.diploma)}` : ''}</div></div><button class="btn ghost sm" onclick="event.stopPropagation();delItem('staff',${i})">🗑</button></div>`).join('') : '<div class="row muted">Ajoutez votre personnel clé : il est repris dans l\'offre technique.</div>'}</div>
    <h2>Documents administratifs<span class="spacer"></span><button class="btn ghost sm" onclick="editLib()">＋ Document</button></h2>
    <p class="small muted" style="margin-top:-4px">RCCM, NIF, attestations fiscale et CNPS, statuts… Indiquez la date d'expiration : l'application vous prévient avant.</p>
    <div class="card flush">${lib.length ? lib.sort((a, b) => a.name.localeCompare(b.name)).map(libRow).join('') : '<div class="row muted">Aucun document</div>'}</div>
  </div>`;
}
async function saveCompany(form) {
  const c = { ...COMPANY };
  for (const [k] of COMPANY_FIELDS) c[k] = form.elements[k].value.trim();
  c.activities = form.elements.activities.value.trim();
  const tva = parseAmount(form.elements.tva.value);
  const val = parseAmount(form.elements.validity.value);
  c.tva = Number.isNaN(tva) || tva == null ? 18 : tva;
  c.validity = Number.isNaN(val) || val == null ? 90 : val;
  if (!c.name) return toast('La raison sociale est obligatoire', true);
  COMPANY = c;
  await DB.kvSet('company', c);
  toast('Informations enregistrées');
  render();
}
async function editRef(i) {
  const r = i != null ? COMPANY.references[i] : {};
  await modal(`<h3>Référence</h3><form>
    <label class="f">Objet du marché *<input type="text" name="object" value="${esc(r.object)}" required></label>
    <div class="two"><label class="f">Client<input type="text" name="client" value="${esc(r.client)}"></label><label class="f">Année<input type="text" name="year" value="${esc(r.year)}"></label></div>
    <label class="f">Montant (FCFA)<input type="text" inputmode="numeric" name="amount" value="${esc(r.amount ?? '')}"></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Enregistrer</button></div></form>`,
  { onSubmit: async (fd) => {
    const item = { object: String(fd.get('object')).trim(), client: String(fd.get('client')).trim(), year: String(fd.get('year')).trim(), amount: parseAmount(fd.get('amount')) || null };
    if (!item.object) return false;
    const list = [...(COMPANY.references || [])];
    if (i != null) list[i] = item; else list.push(item);
    COMPANY.references = list; await DB.kvSet('company', COMPANY);
  } });
  render();
}
async function editStaff(i) {
  const p = i != null ? COMPANY.staff[i] : {};
  await modal(`<h3>Personnel clé</h3><form>
    <label class="f">Nom et prénom *<input type="text" name="name" value="${esc(p.name)}" required></label>
    <div class="two"><label class="f">Poste dans le projet<input type="text" name="role" value="${esc(p.role)}" placeholder="Chef de projet, ingénieur réseau…"></label>
      <label class="f">Années d'expérience<input type="text" inputmode="numeric" name="years" value="${esc(p.years)}"></label></div>
    <label class="f">Diplôme / certifications<input type="text" name="diploma" value="${esc(p.diploma)}" placeholder="Licence réseaux et télécoms, CCNA…"></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Enregistrer</button></div></form>`,
  { onSubmit: async (fd) => {
    const item = { name: String(fd.get('name')).trim(), role: String(fd.get('role')).trim(), years: String(fd.get('years')).trim(), diploma: String(fd.get('diploma')).trim() };
    if (!item.name) return false;
    const list = [...(COMPANY.staff || [])];
    if (i != null) list[i] = item; else list.push(item);
    COMPANY.staff = list; await DB.kvSet('company', COMPANY);
  } });
  render();
}
async function delItem(kind, i) {
  if (!(await confirmBox('Supprimer', 'Supprimer cet élément ?'))) return;
  COMPANY[kind].splice(i, 1);
  await DB.kvSet('company', COMPANY);
  render();
}
async function editLib(id) {
  const x = id ? await DB.get('library', id) : { category: 'Administratif' };
  let file = null;
  window._libFile = async (camera) => {
    file = await pickFile({ camera, accept: '.pdf,.doc,.docx,.jpg,.jpeg,.png,image/*,application/pdf' });
    if (file) $('#libfile').textContent = `✔ ${file.name || 'Photo'}`;
  };
  await modal(`<h3>${id ? 'Modifier le document' : 'Nouveau document'}</h3><form>
    <label class="f">Nom *<input type="text" name="name" value="${esc(x.name)}" placeholder="Attestation fiscale 2027" required></label>
    <div class="two"><label class="f">Catégorie<select name="category">${LIB_CATS.map((c) => `<option ${x.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="f">Date d'expiration (facultatif)<input type="date" name="expiresAt" value="${x.expiresAt ? toLocalInput(x.expiresAt).slice(0, 10) : ''}"></label></div>
    <div class="btns"><button type="button" class="btn tonal" onclick="_libFile(false)">📎 ${x.blob ? 'Remplacer le fichier' : 'Joindre le fichier'}</button>
      <button type="button" class="btn tonal" onclick="_libFile(true)">📷 Photo</button></div>
    <div id="libfile" class="small muted" style="margin-top:8px">${x.blob ? `Fichier actuel : ${esc(x.fileName || x.name)}` : ''}</div>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Enregistrer</button></div></form>`,
  { onSubmit: async (fd) => {
    const name = String(fd.get('name') || '').trim();
    if (!name) return false;
    const exp = String(fd.get('expiresAt') || '');
    Object.assign(x, { name, category: fd.get('category'), expiresAt: exp ? new Date(`${exp}T08:00`).toISOString() : null, addedAt: x.addedAt || nowIso() });
    if (file) Object.assign(x, { blob: file, type: file.type, size: file.size, fileName: file.name });
    await DB.put('library', x);
  } });
  render();
}
async function deleteLib(id) {
  const x = await DB.get('library', id);
  if (await confirmBox('Supprimer', `Supprimer « ${x.name} » ?`)) { await DB.del('library', id); render(); }
}

/* ===================== Démarrage ===================== */
const App = {
  started: false,
  async start() {
    this.started = true;
    S.lastVisit = await DB.kvGet('lastVisit');
    await DB.kvSet('lastVisit', todayStr());
    S.feed = await DB.kvGet('feed');
    await render();
    loadFeed(true);
    setTimeout(dailyReminder, 1000);
  },
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal(false); });
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(false); });

(async function init() {
  try {
    await loadAiConfig();
    COMPANY = await DB.kvGet('company', { name: 'STRATUS', city: "N'Djamena", tva: 18, validity: 90, references: [], staff: [] });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
    if (await Lock.needed()) Lock.show(); else App.start();
  } catch (e) {
    document.body.innerHTML = `<div style="padding:30px">Impossible de démarrer : ${esc(e.message)}.<br>Vérifiez que Safari n'est pas en navigation privée.</div>`;
  }
})();
