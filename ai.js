// Assistant Claude intégré : analyse des avis et du DAO, aide à la décision, rédaction de l'offre
// Appels directs à l'API Claude depuis l'iPad avec la clé de l'utilisateur (gardée sur l'iPad uniquement).
'use strict';

const AI_MODELS = {
  'claude-sonnet-5-5': 'Claude Sonnet 5.5 — recommandé (rapide et précis)',
  'claude-opus-5-5': 'Claude Opus 5.5 — le plus puissant (plus cher)',
  'claude-haiku-5-5': 'Claude Haiku 5.5 — le plus rapide et économique',
};
const AI = { key: '', model: 'claude-sonnet-5-5', busy: false, ctrl: null };
async function loadAiConfig() {
  AI.key = await DB.kvGet('aiKey', '');
  AI.model = await DB.kvGet('aiModel', 'claude-sonnet-5-5');
}

/* ---------- Mise en forme des réponses (Markdown simple, sécurisé) ---------- */
function md(text) {
  const lines = esc(text).split('\n');
  let html = '', list = null;
  const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  let inCode = false;
  for (const raw of lines) {
    if (raw.trim().startsWith('```')) { close(); inCode = !inCode; html += inCode ? '<pre class="code">' : '</pre>'; continue; }
    if (inCode) { html += `${raw}\n`; continue; }
    const l = raw.trimEnd();
    let m;
    if ((m = l.match(/^#{1,4}\s+(.*)/))) { close(); html += `<div class="ai-h">${inline(m[1])}</div>`; }
    else if ((m = l.match(/^\s*[-•*]\s+(.*)/))) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; }
    else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; }
    else if (!l.trim()) { close(); html += '<div style="height:6px"></div>'; }
    else { close(); html += `<div>${inline(l)}</div>`; }
  }
  close();
  if (inCode) html += '</pre>';
  return html;
}

/* ---------- Appel à l'API Claude en direct (réponse affichée au fil de l'eau) ---------- */
async function blobToB64(blob) {
  const url = await blobToDataUrl(blob);
  return url.slice(url.indexOf(',') + 1);
}
const AI_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
async function attachmentBlocks(docIds = []) {
  const blocks = [];
  for (const id of docIds) {
    const x = await DB.get('documents', id);
    if (!x?.blob) continue;
    if (x.type === 'application/pdf') {
      if (x.size > 30 * 1048576) { toast(`« ${x.name} » dépasse 30 Mo : non envoyé`, true); continue; }
      blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: await blobToB64(x.blob) }, title: x.name });
    } else if (AI_IMAGE_TYPES.includes(x.type)) {
      blocks.push({ type: 'image', source: { type: 'base64', media_type: x.type, data: await blobToB64(x.blob) } });
    }
  }
  if (blocks.length) blocks[blocks.length - 1].cache_control = { type: 'ephemeral' }; // évite de repayer les gros documents
  return blocks;
}
/** Envoie la conversation à Claude ; onText reçoit le texte au fur et à mesure */
async function claudeStream({ system, messages, maxTokens = 4000, onText }) {
  if (!AI.key) throw new Error('Clé API Claude absente : ajoutez-la dans Réglages');
  AI.ctrl = new AbortController();
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AI.ctrl.signal,
      headers: {
        'content-type': 'application/json', 'x-api-key': AI.key, 'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: AI.model, max_tokens: maxTokens, system, messages, stream: true }),
    });
  } catch (e) {
    if (e.name === 'AbortError') return '';
    throw new Error('Connexion impossible avec Claude : vérifiez Internet');
  }
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    const msg = j?.error?.message || `Erreur ${r.status}`;
    if (r.status === 401) throw new Error('Clé API refusée : vérifiez-la dans Réglages');
    if (r.status === 429) throw new Error('Trop de demandes ou crédit épuisé : réessayez plus tard ou vérifiez votre compte Claude');
    if (r.status === 529 || r.status === 503) throw new Error('Claude est surchargé, réessayez dans un instant');
    throw new Error(msg);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '', full = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
        if (!data) continue;
        let ev; try { ev = JSON.parse(data); } catch (_) { continue; }
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { full += ev.delta.text; onText?.(full); }
        else if (ev.type === 'error') throw new Error(ev.error?.message || 'Erreur de Claude');
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') throw e;
  }
  return full;
}

/* ---------- Contexte donné à Claude ---------- */
function companyContext() {
  const c = COMPANY;
  return [`Entreprise : ${c.name || 'STRATUS'}${c.legalForm ? ` (${c.legalForm})` : ''}, ${c.city || "N'Djamena"}, Tchad.`,
    c.activities && `Activités : ${c.activities}`,
    c.references?.length && `Références : ${c.references.map((r) => `${r.object} (${r.client || '?'}, ${r.year || '?'}${r.amount ? `, ${r.amount} FCFA` : ''})`).join(' ; ')}`,
    c.staff?.length && `Équipe : ${c.staff.map((p) => `${p.name} – ${p.role || ''}${p.years ? `, ${p.years} ans` : ''}${p.diploma ? `, ${p.diploma}` : ''}`).join(' ; ')}`,
  ].filter(Boolean).join('\n');
}
function dossierContext(d) {
  const f = (l, v) => (v ? `${l} : ${v}` : null);
  const t = finTotals(d);
  return ['DOSSIER EN COURS', f('Objet', d.title), f('Référence', d.reference), f('Maître d\'ouvrage', d.organization), f('Source', d.source),
    f('Lien de l\'avis', d.link), f('Date limite', d.deadline && dtFr(d.deadline)), f('Lieu / mode de dépôt', d.submissionMode),
    f('Budget estimé', d.budget && `${d.budget} FCFA`), f('Caution', d.bidBond && `${d.bidBond} FCFA`), f('Délai d\'exécution', d.delay),
    f('Conditions de participation', d.eligibility), f('Pièces demandées', d.requiredDocs), f('Questions', d.questions), f('Notes / texte de l\'avis', d.notes),
    d.decision && `Décision : ${d.decision === 'go' ? 'Go' : 'No Go'}${d.decisionReason ? ` (${d.decisionReason})` : ''}`,
    t.ttc && `Offre financière actuelle : ${t.ht} FCFA HT, ${t.ttc} FCFA TTC`,
  ].filter(Boolean).join('\n');
}
const AI_RULES = `Tu es l'assistant de réponse aux appels d'offres intégré à l'application de STRATUS, une entreprise tchadienne du secteur des NTIC.
Réponds toujours en français, de façon concrète, structurée et courte (titres, listes). Montants en FCFA.
Ne jamais inventer : si une information (date, montant, pièce, critère) n'est pas dans l'avis, les documents joints ou le dossier, écris « non précisé dans les documents fournis ».
Rappelle de vérifier dans le dossier d'appel d'offres officiel quand c'est important. Tu ne donnes pas de conseil juridique définitif.`;

/* ---------- Actions rapides : réponses structurées applicables au dossier ---------- */
const AI_ACTIONS = {
  study: {
    label: '📋 Analyser l\'avis et remplir l\'étude', needsDocs: true,
    prompt: `Analyse l'avis d'appel d'offres (texte du dossier et documents joints). Fais d'abord un résumé clair en 5 à 8 points, puis termine par un bloc \`\`\`json avec exactement ces clés (chaîne vide si non précisé) :
{"reference":"","organization":"","deadline":"AAAA-MM-JJTHH:MM","submissionMode":"","budget":"montant en chiffres seulement","bidBond":"montant en chiffres seulement","delay":"","daoCost":"montant en chiffres seulement","eligibility":"conditions de participation, une par ligne","requiredDocs":"pièces demandées, une par ligne","questions":"points à clarifier, un par ligne"}`,
  },
  decide: {
    label: '⚖️ Me conseiller : Go ou No Go ?',
    prompt: `En comparant ce marché avec le profil de l'entreprise (activités, références, équipe), donne ton avis Go / No Go : points forts, risques, conditions à réunir (partenaire, sous-traitance, caution…), et une recommandation finale argumentée en 3 lignes.`,
  },
  tech: {
    label: '🛠️ Rédiger l\'offre technique',
    prompt: `Rédige un projet d'offre technique pour ce marché, adapté à l'entreprise. Termine par un bloc \`\`\`json avec exactement ces clés, chaque valeur étant un texte prêt à copier (paragraphes et listes avec des retours à la ligne) :
{"understanding":"compréhension du besoin","method":"méthodologie et solution proposée","planning":"planning d'exécution par étapes","means":"moyens matériels"}`,
  },
  price: {
    label: '💰 Proposer la structure de prix',
    prompt: `Propose la liste des postes de prix (bordereau) pour ce marché, sans inventer de prix unitaires. Termine par un bloc \`\`\`json : {"lines":[{"designation":"","unit":"","qty":1}]}`,
  },
  questions: {
    label: '❓ Questions à poser au client',
    prompt: `Liste les questions de clarification à envoyer au maître d'ouvrage avant la date limite (ambiguïtés, informations manquantes, contraintes techniques). Termine par un bloc \`\`\`json : {"questions":"une question par ligne"}`,
  },
  check: {
    label: '✅ Vérifier mon dossier avant dépôt',
    prompt: `Vérifie la complétude du dossier : compare les pièces demandées et les conditions avec la checklist actuelle, l'offre technique et l'offre financière. Liste ce qui manque ou semble faible, par ordre d'importance.`,
  },
};
function extractJson(text) {
  const m = [...text.matchAll(/```json\s*([\s\S]*?)```/g)].pop();
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (_) { return null; }
}
const stripJson = (text) => text.replace(/```json[\s\S]*?(```|$)/g, '').trim();

/* ---------- Onglet « Claude » d'un dossier ---------- */
async function tabAI(d) {
  if (!AI.key) return tabAISubscription(d);
  const docs = (await DB.byDossier(d.id)).filter((x) => x.type === 'application/pdf' || AI_IMAGE_TYPES.includes(x.type));
  const sel = new Set(d.aiDocs || docs.map((x) => x.id));
  return `<div class="card">
    <div class="small muted" style="margin-bottom:8px">Documents que Claude peut lire (PDF, photos) :</div>
    ${docs.length ? `<div class="chips">${docs.map((x) => `<label class="chip soft" style="cursor:pointer"><input type="checkbox" ${sel.has(x.id) ? 'checked' : ''} onchange="toggleAiDoc(${d.id},${x.id},this.checked)" style="margin-right:4px">${esc(x.name)}</label>`).join('')}</div>`
    : '<div class="small">Aucun document. Joignez le DAO ou une photo de l\'avis (onglet « Préparer » ou « Postuler ») : Claude pourra le lire. Sinon, il se base sur le texte du dossier.</div>'}
  </div>
  <div class="btns" style="margin-bottom:12px">${Object.entries(AI_ACTIONS).map(([k, a]) => `<button class="btn tonal sm" onclick="aiAsk(${d.id},'${k}')" ${AI.busy ? 'disabled' : ''}>${a.label}</button>`).join('')}</div>
  <div id="ai-chat">${aiChatHtml(d.chat || [], d.id)}</div>
  ${aiInputHtml(`aiAsk(${d.id},null,this.q.value)`)}
  ${(d.chat || []).length ? `<button class="btn ghost sm" onclick="aiClear(${d.id})">🧹 Effacer la conversation</button>` : ''}`;
}
function aiSetupBanner() {
  return `<div class="card"><div style="font-size:40px">🤖</div><h3 style="margin:6px 0">Activer l'assistant Claude</h3>
    <p>Claude peut lire l'avis et le DAO, remplir la fiche d'étude, vous conseiller sur le Go / No Go, rédiger l'offre technique et répondre à vos questions.</p>
    <ol class="small" style="line-height:1.7">
      <li>Sur <b>console.anthropic.com</b>, créez un compte et ajoutez du crédit (paiement à l'usage).</li>
      <li>Dans <b>API Keys</b>, créez une clé (elle commence par <code>sk-ant-</code>).</li>
      <li>Collez-la dans <b>Réglages → Assistant Claude</b>. Elle reste uniquement sur cet iPad.</li>
    </ol>
    <button class="btn" onclick="go('backup')">Ouvrir les réglages</button></div>`;
}
function aiInputHtml(onsend) {
  return `<form class="card" style="display:flex;gap:8px;align-items:flex-end" onsubmit="event.preventDefault();${onsend};this.q.value=''">
    <textarea name="q" placeholder="Posez votre question à Claude…" style="min-height:52px;flex:1" onkeydown="if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)){this.form.requestSubmit()}"></textarea>
    ${AI.busy ? '<button type="button" class="btn danger" onclick="AI.ctrl&&AI.ctrl.abort()">■ Arrêter</button>' : '<button class="btn">Envoyer</button>'}</form>`;
}
function aiChatHtml(chat, dossierId) {
  if (!chat.length) return '<div class="empty" style="padding:20px">Choisissez une action ci-dessus ou posez une question.</div>';
  return chat.map((m, i) => {
    if (m.role === 'user') return `<div class="ai-msg user">${esc(m.display || m.text)}${m.docIds?.length ? `<div class="small" style="opacity:.8">📎 ${m.docIds.length} document(s) joint(s)</div>` : ''}</div>`;
    const json = m.action && extractJson(m.text);
    const applyBtn = json && dossierId && ['study', 'tech', 'price', 'questions'].includes(m.action)
      ? `<div class="btns" style="margin-top:10px"><button class="btn sm" onclick="aiApply(${dossierId},${i})">✔ Appliquer au dossier</button></div>` : '';
    return `<div class="ai-msg bot"><div class="ai-who">🤖 Claude</div>${md(stripJson(m.text)) || '<span class="spin"></span>'}${m.error ? `<div class="banner err" style="margin:8px 0 0">${esc(m.error)}</div>` : ''}${applyBtn}</div>`;
  }).join('');
}
async function toggleAiDoc(id, docId, on) {
  await patchDossier(id, async (d) => {
    const all = (await DB.byDossier(id)).map((x) => x.id);
    const s = new Set(d.aiDocs || all);
    if (on) s.add(docId); else s.delete(docId);
    d.aiDocs = [...s];
  }, false);
}
async function aiAsk(id, action, question) {
  if (AI.busy) return;
  const d = await DB.get('dossiers', id);
  const q = action ? AI_ACTIONS[action].prompt : String(question || '').trim();
  if (!q) return;
  const allDocs = (await DB.byDossier(id)).filter((x) => x.type === 'application/pdf' || AI_IMAGE_TYPES.includes(x.type)).map((x) => x.id);
  const docIds = (d.aiDocs || allDocs).filter((x) => allDocs.includes(x));
  d.chat = d.chat || [];
  // Chaque document n'est joint qu'une fois dans la conversation (il reste ensuite dans l'historique, mis en cache par Claude)
  const sent = new Set(d.chat.flatMap((m) => m.docIds || []));
  d.chat.push({ role: 'user', text: q, display: action ? AI_ACTIONS[action].label : q, docIds: docIds.filter((x) => !sent.has(x)) });
  const bot = { role: 'assistant', text: '', action };
  d.chat.push(bot);
  await saveDossier(d);
  await runChat({
    chat: d.chat, bot, system: `${AI_RULES}\n\n${companyContext()}\n\n${dossierContext(d)}`,
    save: async () => { const cur = await DB.get('dossiers', id); cur.chat = d.chat; await saveDossier(cur); },
    rerender: () => render(),
  });
}
/** Boucle commune : envoie l'historique, affiche la réponse en direct, enregistre */
async function runChat({ chat, bot, system, save, rerender }) {
  AI.busy = true;
  await rerender();
  const box = () => $('#ai-chat .ai-msg.bot:last-child');
  try {
    const messages = [];
    for (const m of chat.slice(0, -1)) {
      if (m.role === 'user') {
        const blocks = await attachmentBlocks(m.docIds);
        messages.push({ role: 'user', content: [...blocks, { type: 'text', text: m.text }] });
      } else if (m.text) messages.push({ role: 'assistant', content: m.text });
    }
    let last = 0;
    bot.text = await claudeStream({
      system, messages, maxTokens: bot.action === 'tech' ? 8000 : 4000,
      onText: (t) => {
        bot.text = t;
        if (Date.now() - last > 80) { last = Date.now(); const el = box(); if (el) el.innerHTML = `<div class="ai-who">🤖 Claude</div>${md(stripJson(t))}<span class="spin"></span>`; el?.scrollIntoView({ block: 'end' }); }
      },
    });
    if (!bot.text) bot.text = '(réponse interrompue)';
  } catch (e) {
    bot.error = e.message;
    if (!bot.text) bot.text = ' ';
  } finally {
    AI.busy = false;
    AI.ctrl = null;
    await save();
    await rerender();
    $('#ai-chat .ai-msg.bot:last-child')?.scrollIntoView({ block: 'end' });
  }
}
async function aiApply(id, i) {
  const d = await DB.get('dossiers', id);
  const m = d.chat[i];
  const j = extractJson(m.text);
  if (!j) return toast('Réponse non applicable', true);
  const num = (v) => { const n = parseAmount(String(v ?? '').replace(/[^\d.,\s]/g, '')); return Number.isNaN(n) ? null : n; };
  if (m.action === 'study') {
    const fill = (k, v) => { if (v && String(v).trim() && !String(d[k] ?? '').trim()) d[k] = String(v).trim(); };
    for (const k of ['reference', 'organization', 'submissionMode', 'delay', 'eligibility', 'requiredDocs', 'questions']) fill(k, j[k]);
    for (const k of ['budget', 'bidBond', 'daoCost']) if (d[k] == null && num(j[k])) d[k] = num(j[k]);
    if (!d.deadline && j.deadline && !isNaN(new Date(j.deadline))) d.deadline = new Date(j.deadline).toISOString();
    S.tab = 'study';
    toast('Fiche d\'étude complétée (les champs déjà remplis n\'ont pas été modifiés) : vérifiez-la');
  } else if (m.action === 'tech') {
    for (const k of ['understanding', 'method', 'planning', 'means']) if (j[k]) d.tech[k] = String(j[k]);
    S.tab = 'apply';
    toast('Offre technique remplie : relisez-la avant de générer le PDF');
  } else if (m.action === 'price' && Array.isArray(j.lines)) {
    const lines = j.lines.filter((l) => l.designation).map((l) => ({ designation: String(l.designation), unit: String(l.unit || 'unité'), qty: Number(l.qty) || 1, pu: 0 }));
    const empty = d.fin.lines.every((l) => !l.designation && !Number(l.pu));
    d.fin.lines = empty ? lines : [...d.fin.lines, ...lines];
    S.tab = 'apply';
    toast('Postes ajoutés : saisissez vos prix unitaires');
  } else if (m.action === 'questions' && j.questions) {
    d.questions = [d.questions, j.questions].filter(Boolean).join('\n');
    S.tab = 'study';
    toast('Questions ajoutées à la fiche d\'étude');
  }
  await saveDossier(d);
  render();
}
async function aiClear(id) {
  if (await confirmBox('Effacer', 'Effacer la conversation avec Claude pour ce dossier ?', 'Effacer')) await patchDossier(id, (d) => { d.chat = []; });
}

/* ---------- Écran « Claude » : assistant général ---------- */
async function viewAssistant() {
  if (!AI.key) return viewAssistantSubscription();
  const chat = await DB.kvGet('globalChat', []);
  const ideas = [
    'Parmi les appels d\'offres en cours, lesquels conviennent le mieux à STRATUS ? Classe-les.',
    'Explique-moi les étapes pour répondre à un appel d\'offres public au Tchad.',
    'Quelles pièces administratives dois-je toujours garder à jour ?',
    'Comment obtenir une caution de soumission auprès d\'une banque à N\'Djamena ?',
  ];
  return `${topBar('Assistant Claude', `<span class="small muted">${esc((AI_MODELS[AI.model] || AI.model).split(' —')[0])}</span>`)}<div class="content">
    ${!chat.length ? `<div class="btns" style="margin-bottom:12px">${ideas.map((t) => `<button class="btn tonal sm" style="white-space:normal;text-align:left" onclick="aiGlobal(${esc(JSON.stringify(t))})">${esc(t)}</button>`).join('')}</div>` : ''}
    <div id="ai-chat">${aiChatHtml(chat)}</div>
    ${aiInputHtml('aiGlobal(this.q.value)')}
    ${chat.length ? '<button class="btn ghost sm" onclick="aiGlobalClear()">🧹 Nouvelle conversation</button>' : ''}
  </div>`;
}
async function aiGlobal(question) {
  const q = String(question || '').trim();
  if (!q || AI.busy) return;
  const chat = await DB.kvGet('globalChat', []);
  chat.push({ role: 'user', text: q });
  const bot = { role: 'assistant', text: '' };
  chat.push(bot);
  await DB.kvSet('globalChat', chat);
  const open = (S.feed?.items || []).filter(isOpen).slice(0, 80)
    .map((i) => `- ${i.title} | ${i.organization || '?'} | publié ${i.published || '?'} | date limite ${i.deadline || 'non indiquée'} | ${(i.categories || []).join(', ')} | ${i.link || ''}`).join('\n');
  const dossiers = (await DB.all('dossiers')).map((d) => `- ${d.title} (${STATUSES[d.status]?.label}${d.deadline ? `, limite ${dFr(d.deadline)}` : ''})`).join('\n');
  await runChat({
    chat, bot,
    system: `${AI_RULES}\n\n${companyContext()}\n\nAPPELS D'OFFRES EN COURS TROUVÉS PAR LA RECHERCHE AUTOMATIQUE (date du jour : ${dLong()}) :\n${open || 'aucun'}\n\nDOSSIERS DE L'ENTREPRISE :\n${dossiers || 'aucun'}`,
    save: () => DB.kvSet('globalChat', chat),
    rerender: () => (S.view === 'assistant' ? render() : null),
  });
}
async function aiGlobalClear() { await DB.kvSet('globalChat', []); render(); }

/* ---------- Réglages ---------- */
function aiSettingsHtml() {
  return `<h2>Assistant Claude</h2>
  <div class="card">${AI.key
    ? '<b>Mode direct activé</b> (clé API) : Claude répond dans l\'application. <span class="small muted">Retirez la clé pour revenir à votre abonnement Claude.</span>'
    : '<b>Mode abonnement Claude</b> (actuel) : l\'application prépare vos demandes, vous les collez dans votre application Claude puis recollez la réponse. Aucun coût supplémentaire.'}</div>
  <details class="card"><summary><b>Option avancée : réponses directes dans l'application (clé API payante)</b></summary>
  <form style="margin-top:12px" onsubmit="event.preventDefault();saveAi(this)">
    <p class="small muted" style="margin-top:0">Votre abonnement Claude ne peut pas être utilisé dans une autre application. Le mode direct demande une clé API créée sur console.anthropic.com, facturée à l'usage, en plus de l'abonnement. Elle reste uniquement sur cet iPad.</p>
    <label class="f">Clé API Claude<input type="password" name="key" value="${esc(AI.key)}" placeholder="sk-ant-…" autocomplete="off"></label>
    <label class="f">Modèle<select name="model">${Object.entries(AI_MODELS).map(([k, l]) => `<option value="${k}" ${AI.model === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="btns"><button class="btn">💾 Enregistrer et tester</button>${AI.key ? '<button type="button" class="btn tonal" onclick="removeAiKey()">Retirer la clé</button>' : ''}</div>
  </form></details>`;
}
async function saveAi(form) {
  const key = form.key.value.trim();
  if (key && !/^sk-ant-[\w-]{20,}$/.test(key)) return toast('Clé invalide : elle doit commencer par sk-ant-', true);
  AI.key = key; AI.model = form.model.value;
  await DB.kvSet('aiKey', key); await DB.kvSet('aiModel', AI.model);
  if (!key) return render();
  toast('Test de la connexion avec Claude…');
  try {
    const t = await claudeStream({ system: 'Réponds en français.', messages: [{ role: 'user', content: 'Réponds seulement : « Connexion réussie ».' }], maxTokens: 30 });
    toast(`✔ ${t.trim() || 'Connexion réussie'}`);
  } catch (e) { toast(e.message, true); }
  render();
}
async function removeAiKey() {
  if (!(await confirmBox('Retirer la clé', 'Retirer la clé API de cet iPad ?', 'Retirer'))) return;
  AI.key = ''; await DB.kvSet('aiKey', ''); render();
}

/* =====================================================================
   MODE « MON ABONNEMENT CLAUDE » (par défaut, sans clé API)
   L'application prépare la demande, l'utilisateur la colle dans son
   application Claude, puis recolle la réponse ici pour l'appliquer.
   ===================================================================== */
function buildPrompt(d, action, question) {
  const ask = action ? AI_ACTIONS[action].prompt : question;
  return `${AI_RULES}

${companyContext()}

${dossierContext(d)}

Si je joins l'avis ou le dossier d'appel d'offres (PDF ou photos) à ce message, base-toi d'abord sur ces documents.

MA DEMANDE :
${ask}`;
}
/** Copie dans le presse-papiers ; accepte une promesse (exigé par Safari après une lecture en base) */
function copyText(textOrPromise) {
  const p = Promise.resolve(textOrPromise);
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      return navigator.clipboard.write([new ClipboardItem({ 'text/plain': p.then((t) => new Blob([t], { type: 'text/plain' })) })]);
    }
  } catch (_) { /* repli ci-dessous */ }
  return p.then((t) => navigator.clipboard.writeText(t));
}
function subModal(ok, text, dossierId) {
  modal(`<h3>${ok ? '✔ Demande copiée' : 'Demande prête'}</h3>
    <ol style="line-height:1.8;padding-left:20px;margin-top:0">
      <li>Touchez <b>Ouvrir Claude</b> (application ou site, avec votre compte).</li>
      <li>Dans une nouvelle conversation, <b>collez</b> la demande (appui long → Coller).</li>
      ${dossierId ? '<li>Joignez l\'avis ou le DAO avec le <b>＋ / trombone</b> de Claude, ou touchez « Envoyer les documents à Claude » ci-dessous.</li>' : ''}
      <li>Envoyez. Quand Claude a répondu, touchez <b>Copier</b> sous sa réponse, revenez ici et touchez <b>Coller la réponse de Claude</b>.</li>
    </ol>
    ${ok ? '' : `<p class="small muted">La copie automatique n'a pas fonctionné : sélectionnez tout le texte ci-dessous et copiez-le.</p>
      <textarea readonly style="min-height:160px" onclick="this.select()">${esc(text)}</textarea>`}
    <div class="actions">
      ${dossierId ? `<button type="button" class="btn tonal" onclick="shareDossierDocs(${dossierId})">📎 Envoyer les documents à Claude</button>` : ''}
      <a class="btn" href="https://claude.ai/new" target="_blank" rel="noopener" onclick="setTimeout(closeModal,300)">Ouvrir Claude ↗</a>
    </div>`);
}
async function shareDossierDocs(id) {
  const docs = (await DB.byDossier(id)).filter((x) => x.blob);
  if (!docs.length) return toast('Aucun document dans ce dossier (onglet « Préparer » → Fichier ou Photo)', true);
  const files = docs.map((x) => new File([x.blob], x.name, { type: x.type || 'application/octet-stream' }));
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') toast('Partage impossible', true); }
  } else toast('Partage de fichiers non disponible : joignez-les depuis l\'application Claude', true);
}
/** Clic sur une action ou une question en mode abonnement */
function askSub(id, action) {
  const field = $('#subq');
  const question = action ? '' : String(field?.value || '').trim();
  if (!action && !question) return toast('Écrivez votre question', true);
  let textRef = '';
  const textP = (async () => {
    const d = await DB.get('dossiers', id);
    d.chat = d.chat || [];
    d.chat.push({ role: 'user', text: action ? AI_ACTIONS[action].prompt : question, display: action ? AI_ACTIONS[action].label : question, sub: true });
    d.pendingAction = action || null;
    await saveDossier(d);
    textRef = buildPrompt(d, action, question);
    return textRef;
  })();
  copyText(textP).then(() => subModal(true, textRef, id)).catch(async () => subModal(false, await textP, id)).finally(() => { if (field) field.value = ''; render(); });
}
async function pasteInto(id) {
  try { $(`#${id}`).value = await navigator.clipboard.readText(); } catch (_) { toast('Collez avec un appui long dans la zone de texte', true); }
}
async function saveSubAnswer(id) {
  const text = String($('#subans')?.value || '').trim();
  if (!text) return toast('Collez d\'abord la réponse de Claude', true);
  await patchDossier(id, (d) => {
    d.chat = d.chat || [];
    d.chat.push({ role: 'assistant', text, action: d.pendingAction || (extractJson(text) ? guessAction(extractJson(text)) : null) });
    d.pendingAction = null;
  });
  toast(extractJson(text) ? 'Réponse enregistrée : touchez « Appliquer au dossier »' : 'Réponse enregistrée');
}
function guessAction(j) {
  if ('requiredDocs' in j || 'bidBond' in j) return 'study';
  if ('understanding' in j || 'method' in j) return 'tech';
  if (Array.isArray(j.lines)) return 'price';
  if ('questions' in j) return 'questions';
  return null;
}
async function tabAISubscription(d) {
  return `<div class="banner info">🤖 <span style="flex:1">Utilise <b>votre abonnement Claude</b> : choisissez une action, collez la demande dans Claude avec l'avis ou le DAO, puis recollez la réponse ici.</span></div>
  <div class="btns" style="margin-bottom:12px">${Object.entries(AI_ACTIONS).map(([k, a]) => `<button class="btn tonal sm" onclick="askSub(${d.id},'${k}')">${a.label}</button>`).join('')}</div>
  <div class="card" style="display:flex;gap:8px;align-items:flex-end"><textarea id="subq" placeholder="Ou posez votre propre question sur ce marché…" style="min-height:52px;flex:1"></textarea>
    <button class="btn" onclick="askSub(${d.id},null)">Préparer pour Claude</button></div>
  <h2>Réponse de Claude</h2>
  <div class="card">
    ${d.pendingAction ? `<div class="small muted" style="margin-bottom:6px">En attente de la réponse pour : <b>${esc(AI_ACTIONS[d.pendingAction].label)}</b></div>` : ''}
    <textarea id="subans" placeholder="Collez ici la réponse copiée dans Claude" style="min-height:110px"></textarea>
    <div class="btns" style="margin-top:8px"><button class="btn tonal" onclick="pasteInto('subans')">📋 Coller la réponse de Claude</button>
      <button class="btn" onclick="saveSubAnswer(${d.id})">✔ Enregistrer la réponse</button></div>
  </div>
  <div id="ai-chat">${aiChatHtml(d.chat || [], d.id)}</div>
  ${(d.chat || []).length ? `<button class="btn ghost sm" onclick="aiClear(${d.id})">🧹 Effacer l'historique</button>` : ''}`;
}
function askSubGlobal(question) {
  const q = String(question ?? $('#subq')?.value ?? '').trim();
  if (!q) return toast('Écrivez votre question', true);
  let textRef = '';
  const textP = (async () => {
    const open = (S.feed?.items || []).filter(isOpen).slice(0, 80)
      .map((i) => `- ${i.title} | ${i.organization || '?'} | publié ${i.published || '?'} | date limite ${i.deadline || 'non indiquée'} | ${i.link || ''}`).join('\n');
    const dossiers = (await DB.all('dossiers')).map((d) => `- ${d.title} (${STATUSES[d.status]?.label}${d.deadline ? `, limite ${dFr(d.deadline)}` : ''})`).join('\n');
    textRef = `${AI_RULES}\n\n${companyContext()}\n\nAPPELS D'OFFRES EN COURS AU TCHAD (liste du ${dLong()}) :\n${open || 'aucun'}\n\nMES DOSSIERS :\n${dossiers || 'aucun'}\n\nMA QUESTION :\n${q}`;
    return textRef;
  })();
  copyText(textP).then(() => subModal(true, textRef)).catch(async () => subModal(false, await textP));
}
function viewAssistantSubscription() {
  const ideas = [
    'Parmi les appels d\'offres en cours, lesquels conviennent le mieux à STRATUS ? Classe-les et explique pourquoi.',
    'Explique-moi les étapes pour répondre à un appel d\'offres public au Tchad.',
    'Quelles pièces administratives dois-je toujours garder à jour ?',
    'Comment obtenir une caution de soumission auprès d\'une banque à N\'Djamena ?',
  ];
  return `${topBar('Claude')}<div class="content">
    <div class="banner info">🤖 <span style="flex:1">Posez une question : l'application y ajoute automatiquement la liste des appels d'offres du jour, vos dossiers et le profil de STRATUS, puis la copie pour <b>votre application Claude</b>.</span></div>
    <div class="card" style="display:flex;gap:8px;align-items:flex-end"><textarea id="subq" placeholder="Votre question…" style="min-height:70px;flex:1"></textarea>
      <button class="btn" onclick="askSubGlobal()">Préparer pour Claude</button></div>
    <h2>Idées de questions</h2>
    <div class="card flush">${ideas.map((t) => `<div class="row" onclick="askSubGlobal(${esc(JSON.stringify(t))})">💬<div class="grow">${esc(t)}</div>›</div>`).join('')}</div>
    <p class="small muted">Pour un dossier précis, utilisez plutôt l'onglet « 🤖 Claude » du dossier : il permet de recoller la réponse et de remplir le dossier automatiquement.</p>
  </div>`;
}
