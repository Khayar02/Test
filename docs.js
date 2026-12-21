// Documents de réponse (PDF), montant en lettres, sauvegarde, exports
'use strict';

/* ===================== Montant en lettres (français) ===================== */
function numberToFrench(value) {
  let n = Math.round(Math.abs(Number(value) || 0));
  if (n === 0) return 'zéro';
  const U = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
  const T = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
  const b100 = (x) => {
    if (x < 17) return U[x];
    if (x < 20) return `dix-${U[x - 10]}`;
    if (x < 70) { const t = Math.floor(x / 10), u = x % 10; return T[t] + (u === 0 ? '' : u === 1 ? ' et un' : `-${U[u]}`); }
    if (x < 80) return x === 71 ? 'soixante et onze' : `soixante-${b100(x - 60)}`;
    return x === 80 ? 'quatre-vingts' : `quatre-vingt-${b100(x - 80)}`;
  };
  const b1000 = (x) => {
    const h = Math.floor(x / 100), r = x % 100;
    const head = h === 0 ? '' : h === 1 ? 'cent' : `${U[h]} cent${r === 0 ? 's' : ''}`;
    return [head, r ? b100(r) : ''].filter(Boolean).join(' ');
  };
  const parts = [];
  const bil = Math.floor(n / 1e9); n %= 1e9;
  const mil = Math.floor(n / 1e6); n %= 1e6;
  const th = Math.floor(n / 1000); const r = n % 1000;
  if (bil) parts.push(`${b1000(bil)} milliard${bil > 1 ? 's' : ''}`);
  if (mil) parts.push(`${b1000(mil)} million${mil > 1 ? 's' : ''}`);
  if (th) parts.push(th === 1 ? 'mille' : `${b1000(th).replace(/(cent|vingt)s$/, '$1')} mille`);
  if (r) parts.push(b1000(r));
  return parts.join(' ');
}
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ===================== PDF ===================== */
const FONTS = {};
function abToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function newPdf() {
  for (const [k, f] of [['regular', 'DejaVuSans.ttf'], ['bold', 'DejaVuSans-Bold.ttf']]) {
    if (!FONTS[k]) FONTS[k] = abToB64(await (await fetch(`lib/${f}`)).arrayBuffer());
  }
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  doc.addFileToVFS('DejaVuSans.ttf', FONTS.regular);
  doc.addFileToVFS('DejaVuSans-Bold.ttf', FONTS.bold);
  doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
  doc.setFont('DejaVu', 'normal');
  return doc;
}
const M = 50, W = 495, BOTTOM = 790;
const blank = (v, dots = '………………………') => (v == null || v === '' ? dots : String(v));

function letterhead(doc) {
  const c = COMPANY;
  doc.setFont('DejaVu', 'bold'); doc.setFontSize(17); doc.setTextColor('#0b3c5d');
  doc.text(c.name || 'STRATUS', M, 52);
  doc.setFont('DejaVu', 'normal'); doc.setFontSize(8.5); doc.setTextColor('#333333');
  const l1 = [c.legalForm, c.rccm && `RCCM : ${c.rccm}`, c.nif && `NIF : ${c.nif}`].filter(Boolean).join('  ·  ');
  const l2 = [c.address, c.bp, c.city].filter(Boolean).join(', ');
  const l3 = [c.phone && `Tél. : ${c.phone}`, c.email, c.website].filter(Boolean).join('  ·  ');
  let y = 66;
  for (const l of [l1, l2, l3].filter(Boolean)) { doc.text(l, M, y); y += 11; }
  doc.setDrawColor('#0b3c5d'); doc.setLineWidth(1.2); doc.line(M, y + 2, M + W, y + 2);
  doc.setTextColor('#000000');
  return y + 26;
}
/** Écrit un paragraphe avec saut de page automatique ; renvoie la nouvelle position */
function para(doc, text, y, { size = 10.5, bold = false, gap = 8, indent = 0, align = 'left', color = '#000000' } = {}) {
  doc.setFont('DejaVu', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color);
  const lh = size * 1.42;
  for (const line of doc.splitTextToSize(String(text), W - indent)) {
    if (y > BOTTOM) { doc.addPage(); y = 60; }
    doc.text(line, align === 'center' ? M + W / 2 : align === 'right' ? M + W : M + indent, y, { align });
    y += lh;
  }
  doc.setTextColor('#000000');
  return y + gap;
}
function title(doc, text, y) { return para(doc, text, y, { size: 14, bold: true, align: 'center', color: '#0b3c5d', gap: 10 }); }
function signature(doc, y) {
  if (y > BOTTOM - 90) { doc.addPage(); y = 70; }
  y = para(doc, `Fait à ${COMPANY.city || "N'Djamena"}, le ${dLong()}`, y + 6, { align: 'right', gap: 6 });
  y = para(doc, blank(COMPANY.repName), y, { align: 'right', bold: true, gap: 2 });
  y = para(doc, blank(COMPANY.repTitle, ''), y, { align: 'right', gap: 2 });
  return para(doc, '(Signature et cachet)', y + 40, { align: 'right', size: 9, color: '#666666' });
}
function objectLine(d) { return `${d.reference ? `${d.reference} — ` : ''}${d.title || ''}`; }

function docLetter(doc, d) {
  const c = COMPANY;
  const t = finTotals(d);
  const priced = t.ttc > 0;
  let y = letterhead(doc);
  y = para(doc, `${c.city || "N'Djamena"}, le ${dLong()}`, y, { align: 'right' });
  y = para(doc, `À l'attention de :\n${blank(d.organization, 'Monsieur le Maître d\'ouvrage')}`, y + 4, { indent: 260, gap: 14 });
  y = para(doc, `Objet : Lettre de soumission — ${objectLine(d)}`, y, { bold: true, gap: 14 });
  y = para(doc, 'Madame, Monsieur,', y);
  y = para(doc, `Je soussigné(e), ${blank(c.repName)}, agissant en qualité de ${blank(c.repTitle)} de la société ${blank(c.name)}${c.legalForm ? `, ${c.legalForm}` : ''}, immatriculée au RCCM sous le n° ${blank(c.rccm)}, NIF ${blank(c.nif)}, dont le siège est situé à ${blank([c.address, c.city].filter(Boolean).join(', '))},`, y);
  y = para(doc, `après avoir pris connaissance de toutes les pièces du dossier d'appel d'offres ${d.reference ? `${/^n[°o]/i.test(d.reference) ? '' : 'n° '}${d.reference} ` : ''}relatif à « ${d.title} », lancé par ${blank(d.organization, 'le Maître d\'ouvrage')}, et après m'être rendu compte de la nature et de l'importance des prestations à réaliser :`, y);
  y = para(doc, `1. Je remets, revêtue de ma signature, une offre technique et une offre financière établies conformément au dossier d'appel d'offres ;`, y, { indent: 14 });
  y = para(doc, `2. Je m'engage à exécuter les prestations objet du marché pour un montant total de ${priced ? `${NUM.format(t.ttc)} FCFA TTC (${numberToFrench(t.ttc)} francs CFA), soit ${NUM.format(t.ht)} FCFA hors taxes` : '……………………… FCFA TTC (en lettres : …………………………………………………… francs CFA)'} ;`, y, { indent: 14 });
  y = para(doc, `3. Je m'engage à exécuter les prestations dans un délai de ${blank(d.delay)} à compter de la date de notification de l'ordre de service ;`, y, { indent: 14 });
  y = para(doc, `4. Mon offre reste valable pendant ${d.validity || c.validity || 90} jours à compter de la date limite de dépôt des offres ;`, y, { indent: 14 });
  y = para(doc, `5. Je certifie l'exactitude des renseignements fournis et accepte, si mon offre est retenue, de fournir les garanties exigées par le dossier d'appel d'offres.`, y, { indent: 14 });
  y = para(doc, 'Veuillez agréer, Madame, Monsieur, l\'expression de ma haute considération.', y + 4);
  signature(doc, y);
}
function docDeclaration(doc, d) {
  const c = COMPANY;
  let y = letterhead(doc);
  y = title(doc, 'DÉCLARATION SUR L\'HONNEUR', y + 10);
  y = para(doc, `Objet : ${objectLine(d)}`, y, { align: 'center', size: 9.5, color: '#444444', gap: 18 });
  y = para(doc, `Je soussigné(e), ${blank(c.repName)}, ${blank(c.repTitle)} de la société ${blank(c.name)}${c.legalForm ? ` (${c.legalForm})` : ''}, RCCM n° ${blank(c.rccm)}, NIF ${blank(c.nif)}, agissant au nom et pour le compte de cette société, déclare sur l'honneur que :`, y, { gap: 12 });
  for (const s of [
    'la société n\'est pas en état de faillite, de liquidation, de règlement judiciaire ou de cessation d\'activités ;',
    'la société est en règle vis-à-vis de ses obligations fiscales et sociales (impôts et CNPS) ;',
    'la société et ses dirigeants n\'ont fait l\'objet d\'aucune condamnation ni d\'aucune mesure d\'exclusion des marchés publics ;',
    'la société ne se trouve dans aucune situation de conflit d\'intérêts avec le Maître d\'ouvrage ou les personnes chargées de la procédure ;',
    'la société s\'engage à ne recourir à aucune pratique de corruption, de fraude, de collusion ou de coercition ;',
    'les informations et documents fournis dans l\'offre sont exacts et sincères.',
  ]) y = para(doc, `•  ${s}`, y, { indent: 14, gap: 6 });
  y = para(doc, 'En cas de fausse déclaration, j\'accepte que l\'offre soit rejetée ou le marché résilié, sans préjudice des sanctions prévues par la réglementation.', y + 8);
  y = para(doc, 'Fait pour servir et valoir ce que de droit.', y);
  signature(doc, y);
}
function docTechnical(doc, d) {
  const c = COMPANY;
  const tech = d.tech || {};
  let y = letterhead(doc);
  y = title(doc, 'OFFRE TECHNIQUE', y + 4);
  y = para(doc, objectLine(d), y, { align: 'center', bold: true, size: 11 });
  y = para(doc, `Maître d'ouvrage : ${blank(d.organization)}`, y, { align: 'center', size: 9.5, color: '#444444', gap: 16 });
  const section = (n, h, body) => {
    y = para(doc, `${n}. ${h}`, y + 4, { bold: true, size: 12, color: '#0b3c5d', gap: 4 });
    y = para(doc, body && body.trim() ? body : '[À compléter]', y);
  };
  section(1, 'Présentation de l\'entreprise', [c.activities, `${c.name}${c.legalForm ? `, ${c.legalForm}` : ''} — RCCM ${blank(c.rccm)} — NIF ${blank(c.nif)} — ${[c.address, c.city].filter(Boolean).join(', ')}`].filter(Boolean).join('\n\n'));
  section(2, 'Compréhension du besoin', tech.understanding);
  section(3, 'Méthodologie et solution proposée', tech.method);
  section(4, 'Planning d\'exécution', [tech.planning, d.delay ? `Délai global d'exécution : ${d.delay}.` : ''].filter(Boolean).join('\n'));
  y = para(doc, '5. Équipe proposée', y + 4, { bold: true, size: 12, color: '#0b3c5d', gap: 4 });
  if (tech.team) y = para(doc, tech.team, y);
  else if (c.staff?.length) {
    doc.autoTable({ startY: y, margin: { left: M, right: M }, head: [['Nom', 'Poste', 'Expérience', 'Diplômes / certifications']],
      body: c.staff.map((p) => [p.name, p.role || '', p.years ? `${p.years} ans` : '', p.diploma || '']),
      styles: { font: 'DejaVu', fontSize: 9 }, headStyles: { fillColor: [11, 60, 93], fontStyle: 'bold' } });
    y = doc.lastAutoTable.finalY + 14;
  } else y = para(doc, '[À compléter]', y);
  section(6, 'Moyens matériels', tech.means);
  y = para(doc, '7. Références de marchés similaires', y + 4, { bold: true, size: 12, color: '#0b3c5d', gap: 4 });
  if (c.references?.length) {
    doc.autoTable({ startY: y, margin: { left: M, right: M }, head: [['Objet du marché', 'Client', 'Année', 'Montant (FCFA)']],
      body: c.references.map((r) => [r.object, r.client || '', r.year || '', r.amount ? NUM.format(r.amount) : '']),
      styles: { font: 'DejaVu', fontSize: 9 }, headStyles: { fillColor: [11, 60, 93], fontStyle: 'bold' }, columnStyles: { 3: { halign: 'right' } } });
    y = doc.lastAutoTable.finalY + 14;
  } else y = para(doc, '[Ajoutez vos références dans « Mon entreprise »]', y);
  signature(doc, y);
}
function docFinancial(doc, d) {
  const t = finTotals(d);
  let y = letterhead(doc);
  y = title(doc, 'OFFRE FINANCIÈRE', y + 4);
  y = para(doc, 'Bordereau des prix unitaires et devis estimatif', y, { align: 'center', size: 10 });
  y = para(doc, objectLine(d), y, { align: 'center', bold: true, size: 10.5, gap: 14 });
  const lines = (d.fin?.lines || []).filter((l) => l.designation || Number(l.pu));
  const foot = [];
  if (t.discount) { foot.push(['', 'Total avant remise', '', '', '', NUM.format(t.ht0)]); foot.push(['', `Remise (${d.fin.discount} %)`, '', '', '', `− ${NUM.format(t.discount)}`]); }
  foot.push(['', 'TOTAL HORS TAXES', '', '', '', NUM.format(t.ht)], ['', `TVA (${t.rate} %)`, '', '', '', NUM.format(t.tva)], ['', 'TOTAL TOUTES TAXES COMPRISES', '', '', '', NUM.format(t.ttc)]);
  doc.autoTable({
    startY: y, margin: { left: M, right: M },
    head: [['N°', 'Désignation', 'Unité', 'Qté', 'Prix unitaire', 'Montant (FCFA)']],
    body: lines.length ? lines.map((l, i) => [i + 1, l.designation, l.unit || '', NUM.format(Number(l.qty) || 0), NUM.format(Number(l.pu) || 0), NUM.format((Number(l.qty) || 0) * (Number(l.pu) || 0))]) : [['', '[Saisissez vos lignes de prix dans l\'application]', '', '', '', '']],
    foot,
    styles: { font: 'DejaVu', fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [11, 60, 93], fontStyle: 'bold' },
    footStyles: { fillColor: [235, 241, 247], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 26 }, 2: { cellWidth: 52 }, 3: { cellWidth: 40, halign: 'right' }, 4: { cellWidth: 80, halign: 'right' }, 5: { cellWidth: 92, halign: 'right' } },
    showFoot: 'lastPage',
  });
  y = doc.lastAutoTable.finalY + 18;
  y = para(doc, `Arrêté le présent devis à la somme de : ${capitalize(numberToFrench(t.ttc))} (${NUM.format(t.ttc)}) francs CFA toutes taxes comprises.`, y, { bold: true });
  y = para(doc, `Validité de l'offre : ${d.validity || COMPANY.validity || 90} jours.   Délai d'exécution : ${blank(d.delay)}.`, y);
  signature(doc, y);
}
async function makePdf(id, kind) {
  try {
    toast('Préparation du document…');
    const d = await DB.get('dossiers', id);
    const doc = await newPdf();
    const parts = kind === 'all' ? ['letter', 'declaration', 'technical', 'financial'] : [kind];
    const fns = { letter: docLetter, declaration: docDeclaration, technical: docTechnical, financial: docFinancial };
    parts.forEach((p, i) => { if (i) doc.addPage(); fns[p](doc, d); });
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor('#888888'); doc.text(`${COMPANY.name || 'STRATUS'} — page ${i}/${n}`, M + W, 820, { align: 'right' }); }
    const names = { letter: 'Lettre_de_soumission', declaration: 'Declaration_sur_l_honneur', technical: 'Offre_technique', financial: 'Offre_financiere', all: 'Dossier_complet' };
    const slug = (d.reference || d.title || 'AO').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').slice(0, 40);
    await deliver(doc.output('blob'), `${names[kind]}_${slug}.pdf`, 'application/pdf');
  } catch (e) { console.error(e); toast(`Document impossible : ${e.message}`, true); }
}

/* ===================== Sauvegarde ===================== */
async function viewBackup() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  const last = await DB.kvGet('lastBackup');
  const hasPin = await Lock.needed();
  return `${topBar('Réglages')}<div class="content">
    ${!standalone ? `<div class="banner warn">📲 <div style="flex:1"><b>Installez l'application sur l'écran d'accueil</b><br><span class="small">Dans Safari : bouton Partager <b>⬆︎</b> → « Sur l'écran d'accueil ». Elle s'ouvrira en plein écran et gardera vos données.</span></div></div>` : ''}
    <h2>Sauvegarde</h2>
    <div class="card flush">
      <div class="row" style="cursor:default">💾<div class="grow"><b>Sauvegarder toutes mes données</b><div class="small muted">Dossiers, informations de l'entreprise et fichiers joints, dans un seul fichier à garder dans Fichiers, sur Drive ou par e-mail.
        ${last ? `<br>Dernière sauvegarde : ${dtFr(last)}` : '<br><b style="color:var(--orange)">Aucune sauvegarde pour l\'instant.</b>'}</div></div><button class="btn" onclick="backup()">Sauvegarder</button></div>
      <div class="row" style="cursor:default">♻️<div class="grow"><b>Restaurer une sauvegarde</b><div class="small muted">Remplace les données actuelles de l'iPad.</div></div><button class="btn tonal" onclick="restore()">Restaurer</button></div>
      <div class="row" style="cursor:default">📗<div class="grow"><b>Exporter mes dossiers (Excel)</b><div class="small muted">Liste des dossiers avec statut, date limite, montants.</div></div><button class="btn tonal" onclick="exportExcel()">Exporter</button></div>
    </div>
    <p class="small muted">Faites une sauvegarde chaque semaine. Si les données de Safari sont effacées, l'application repart de zéro.${persisted ? '' : ''}</p>
    ${aiSettingsHtml()}
    <h2>Sécurité</h2>
    <div class="card flush"><div class="row" onclick="pinSettings()">🔐<div class="grow"><b>Code PIN à l'ouverture</b><div class="small muted">${hasPin ? 'Activé' : 'Désactivé'}</div></div>›</div></div>
    <p class="small muted">STRATUS AO — version 2.0</p>
  </div>`;
}
const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
async function backup() {
  try {
    toast('Préparation de la sauvegarde…');
    const out = { app: 'stratus-ao', version: 2, createdAt: nowIso(), stores: {} };
    for (const s of DB.STORES) {
      if (s === 'kv') { out.stores.kv = (await DB.kvAll()).filter(([k]) => !k.startsWith('reminded-') && !['feed', 'aiKey'].includes(k)); continue; }
      const rows = await DB.all(s);
      for (const r of rows) if (r.blob instanceof Blob) r.blob = await blobToDataUrl(r.blob);
      out.stores[s] = rows;
    }
    const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', 'h');
    await deliver(new Blob([JSON.stringify(out)], { type: 'application/json' }), `STRATUS_sauvegarde_${stamp}.json`, 'application/json');
    await DB.kvSet('lastBackup', nowIso());
    render();
  } catch (e) { console.error(e); toast(`Sauvegarde impossible : ${e.message}`, true); }
}
async function restore() {
  const f = await pickFile({ accept: '.json,application/json' });
  if (!f) return;
  let data;
  try { data = JSON.parse(await f.text()); } catch (_) { return toast('Fichier illisible', true); }
  if (data.app !== 'stratus-ao' || data.version !== 2 || !data.stores) return toast("Ce fichier n'est pas une sauvegarde de cette version de STRATUS", true);
  if (!(await confirmBox('Restaurer', 'Les données actuelles seront remplacées par celles de la sauvegarde. Continuer ?', 'Restaurer'))) return;
  try {
    for (const s of DB.STORES) {
      if (!data.stores[s]) continue;
      if (s === 'kv') { for (const [k, v] of data.stores.kv) await DB.kvSet(k, v); continue; }
      await DB.clear(s);
      for (const r of data.stores[s]) {
        if (typeof r.blob === 'string' && r.blob.startsWith('data:')) r.blob = await (await fetch(r.blob)).blob();
        await DB.put(s, r);
      }
    }
    COMPANY = await DB.kvGet('company', COMPANY);
    S.dossierId = null;
    toast('Sauvegarde restaurée');
    render();
  } catch (e) { console.error(e); toast(`Restauration impossible : ${e.message}`, true); }
}
async function exportExcel() {
  const rows = [['Objet', 'Référence', 'Client', 'Date limite', 'Statut', 'Décision', 'Note Go/No Go (%)', 'Budget estimé', 'Notre offre TTC', 'Montant gagné', 'Avancement (%)', 'Lien']];
  for (const d of await DB.all('dossiers')) {
    rows.push([d.title, d.reference, d.organization, d.deadline ? dtFr(d.deadline) : '', STATUSES[d.status]?.label, d.decision === 'go' ? 'Go' : d.decision === 'nogo' ? 'No Go' : '',
      scoreOf(d) ?? '', d.budget ?? '', finTotals(d).ttc || '', d.amountWon ?? '', Math.round(progressOf(d) * 100), d.link || '']);
  }
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [50, 20, 30, 18, 14, 10, 12, 14, 14, 14, 12, 40].map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws, 'Mes dossiers');
  await deliver(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'STRATUS_mes_dossiers.xlsx');
}
async function pinSettings() {
  const has = await Lock.needed();
  await modal(`<h3>Code PIN</h3><form>
    ${has ? '<label class="f">Code actuel<input type="password" inputmode="numeric" name="old" autocomplete="off"></label>' : ''}
    <label class="f">${has ? 'Nouveau code (vide = désactiver le code)' : 'Nouveau code (4 à 6 chiffres)'}<input type="password" inputmode="numeric" name="a" maxlength="6" autocomplete="off"></label>
    <label class="f">Confirmer<input type="password" inputmode="numeric" name="b" maxlength="6" autocomplete="off"></label>
    <div class="actions"><button type="button" class="btn tonal" onclick="closeModal(false)">Annuler</button><button class="btn">Valider</button></div></form>`,
  { onSubmit: async (fd) => {
    const [o, a, b] = ['old', 'a', 'b'].map((k) => String(fd.get(k) || ''));
    if (has && !(await checkPin(o))) { toast('Code actuel incorrect', true); return false; }
    if (a && !/^\d{4,6}$/.test(a)) { toast('Le code doit avoir 4 à 6 chiffres', true); return false; }
    if (a !== b) { toast('Les deux codes sont différents', true); return false; }
    if (!a && !has) return false;
    await setPin(a || null);
    toast(a ? 'Code PIN activé' : 'Code PIN désactivé');
  } });
  render();
}
