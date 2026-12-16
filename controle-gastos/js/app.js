import {
  CARDS, CATEGORIES, PEOPLE, addMonths, cardLabel, centsToInput, currentMonth, dateLabel, fmtBRL,
  installmentInMonth, installmentRemaining, installmentStatus, lastMonthOf, monthDiff, monthLabel,
  monthSummary, parseBRL, personLabel, today, upcoming, fixedInMonth,
} from './calc.js';
import { parsePhrase } from './parser.js';
import { Store } from './store.js';

// ---------- Utilidades de DOM (sem innerHTML com dados do usuário) ----------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const $ = (sel, root = document) => root.querySelector(sel);
const SHORT_CARD = { sicredi: 'Sicredi', amazon: 'Amazon', bb: 'BB', pix: 'Pix' };

function toast(msg, kind = 'ok') {
  const el = h('div', { class: `toast ${kind}` }, msg);
  document.body.append(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, kind === 'error' ? 4500 : 2200);
}

// ---------- Estado ----------

const store = new Store(window.APP_CONFIG);
const state = {
  tab: ['resumo', 'parcelados', 'fixas', 'audio', 'admin'].includes(localStorage.getItem('cg:tab')) ? localStorage.getItem('cg:tab') : 'resumo',
  month: currentMonth(),
  search: '',
  me: localStorage.getItem('cg:me'),
};

const TABS = [
  { id: 'resumo', label: 'Resumo', icon: '▦' },
  { id: 'parcelados', label: 'Parcelados', icon: '⧉' },
  { id: 'fixas', label: 'Fixas', icon: '↻' },
  { id: 'audio', label: 'Áudio', icon: '🎙' },
  { id: 'admin', label: 'Admin', icon: '★', admin: true },
];

const root = document.getElementById('app');

// ---------- Inicialização ----------

let booted = false;

async function boot() {
  root.replaceChildren(h('div', { class: 'center muted' }, 'Carregando…'));
  const user = await store.getUser().catch(() => null);
  if (!user) return renderLogin();
  let profile = null;
  try { profile = await store.getMyProfile(); } catch (e) { profile = null; }
  if (!profile || profile.status !== 'ativo') {
    root.replaceChildren(h('div', { class: 'center' }, h('div', { class: 'card login' },
      h('h1', {}, profile ? 'Conta bloqueada' : 'Conta não encontrada'),
      h('p', { class: 'muted' }, profile
        ? 'Sua conta foi bloqueada pelo administrador. Fale com ele para liberar.'
        : 'Não consegui carregar a sua conta. Verifique a internet e tente de novo.'),
      h('button', { class: 'btn primary block', onclick: boot }, 'Tentar de novo'),
      h('button', { class: 'btn block', onclick: async () => { await store.signOut(); location.reload(); } }, 'Sair'))));
    return;
  }
  state.me = profile;
  if (state.tab === 'admin' && profile.role !== 'admin') state.tab = 'resumo';
  try {
    await store.load();
  } catch (e) {
    root.replaceChildren(h('div', { class: 'center' },
      h('p', {}, 'Não foi possível carregar os dados.'), h('p', { class: 'muted' }, e.message),
      h('button', { class: 'btn primary', onclick: boot }, 'Tentar de novo'),
      h('button', { class: 'btn', onclick: async () => { await store.signOut(); location.reload(); } }, 'Sair')));
    return;
  }
  if (!booted) { booted = true; store.subscribe(); store.onChange(() => renderContent()); }
  renderShell();
}

function renderLogin(mode = 'login') {
  const signup = mode === 'signup';
  const err = h('p', { class: 'form-error', hidden: true });
  const name = h('input', { type: 'text', autocomplete: 'given-name', placeholder: 'como quer ser chamado', required: signup, autocapitalize: 'words' });
  const email = h('input', { type: 'email', autocomplete: 'username', placeholder: 'seu e-mail', required: true, autocapitalize: 'off' });
  const pass = h('input', { type: 'password', autocomplete: signup ? 'new-password' : 'current-password', placeholder: signup ? 'crie uma senha (mín. 8)' : 'senha', required: true, minlength: signup ? 8 : null });
  const label = signup ? 'Criar conta e entrar' : 'Entrar';
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, label);
  const google = h('button', {
    type: 'button', class: 'btn block google',
    onclick: async () => {
      err.hidden = true; google.disabled = true;
      try { await store.signInWithGoogle(); } catch (e) { err.textContent = e.message; err.hidden = false; google.disabled = false; }
    },
  }, h('span', { class: 'g' }, 'G'), 'Entrar com Google');
  const form = h('form', {
    class: 'login card',
    onsubmit: async (ev) => {
      ev.preventDefault();
      btn.disabled = true; btn.textContent = 'Aguarde…'; err.hidden = true;
      try {
        if (signup) await store.signUp(email.value.trim(), pass.value, name.value.trim());
        else await store.signIn(email.value.trim(), pass.value);
        boot();
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; btn.textContent = label; }
    },
  },
  h('div', { class: 'logo' }, 'R$'),
  h('h1', {}, signup ? 'Criar conta' : 'Controle de Gastos'),
  h('p', { class: 'muted' }, signup ? 'Seus lançamentos ficam visíveis só para você.' : 'Entre para ver os seus gastos.'),
  store.mode === 'supabase' ? google : null,
  store.mode === 'supabase' ? h('div', { class: 'or' }, 'ou com e-mail') : null,
  signup ? h('label', {}, 'Seu nome', name) : null,
  h('label', {}, 'E-mail', email), h('label', {}, 'Senha', pass), err, btn,
  h('button', { type: 'button', class: 'btn block', onclick: () => renderLogin(signup ? 'login' : 'signup') },
    signup ? 'Já tenho conta — entrar' : 'Não tenho conta: cadastrar'));
  root.replaceChildren(h('div', { class: 'center' }, form));
}

// ---------- Estrutura principal ----------

function renderShell() {
  const search = h('input', {
    type: 'search', placeholder: 'Buscar por descrição', class: 'search', value: state.search,
    oninput: (e) => { state.search = e.target.value; renderContent(); },
  });
  const header = h('header', { class: 'topbar' },
    h('div', { class: 'title-row' },
      h('h1', {}, `Gastos de ${state.me.name}`),
      store.mode === 'local' ? h('span', { class: 'badge warn' }, 'modo local') : null,
      h('button', { class: 'icon-btn', 'aria-label': 'Ajustes', onclick: openSettings }, '⚙︎')),
    h('div', { class: 'month-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Mês anterior', onclick: () => changeMonth(-1) }, '‹'),
      h('button', { class: 'month-label', id: 'month-label', onclick: () => { state.month = currentMonth(); renderContent(); } }),
      h('button', { class: 'icon-btn', 'aria-label': 'Próximo mês', onclick: () => changeMonth(1) }, '›')),
    h('div', { class: 'search-row', id: 'search-row' }, search));

  const tabs = TABS.filter((t) => !t.admin || state.me.role === 'admin');
  const nav = h('nav', { class: 'tabbar', style: `grid-template-columns: repeat(${tabs.length}, 1fr)` }, tabs.map((t) => h('button', {
    class: 'tab', 'data-tab': t.id,
    onclick: () => { state.tab = t.id; localStorage.setItem('cg:tab', t.id); renderContent(); window.scrollTo(0, 0); },
  }, h('span', { class: 'tab-icon' }, t.icon), h('span', { class: 'tab-label' }, t.label))));

  const fab = h('button', { class: 'fab', id: 'fab', 'aria-label': 'Novo lançamento', onclick: openNewChooser }, '+');
  root.replaceChildren(header, h('main', { id: 'content' }), fab, nav);
  renderContent();
}

function changeMonth(delta) { state.month = addMonths(state.month, delta); renderContent(); }

function renderContent() {
  const content = $('#content');
  if (!content) return;
  $('#month-label').textContent = monthLabel(state.month) + (state.month === currentMonth() ? '' : ' ↺');
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
  $('#search-row').hidden = state.tab === 'audio' || state.tab === 'admin';
  $('#fab').hidden = state.tab === 'audio' || state.tab === 'admin';
  let view;
  switch (state.tab) {
    case 'parcelados': view = installmentsView(); break;
    case 'fixas': view = fixedView(); break;
    case 'audio': view = audioView(); break;
    case 'admin': view = adminView(); break;
    default: view = summaryView(null);
  }
  content.replaceChildren(view);
}

const matchesSearch = (item) => !state.search.trim() ||
  item.description.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .includes(state.search.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));

// ---------- Visão "planilha" (Geral / Guilherme / Flávia) ----------

function summaryView(person) {
  const s = monthSummary(store.data, state.month, person);
  const wrap = h('div', { class: 'view' });

  wrap.append(h('section', { class: 'totals card' },
    h('div', { class: 'total-main' },
      h('span', { class: 'muted' }, 'Total do mês'),
      h('strong', { class: 'big' }, fmtBRL(s.totals.total))),
    h('div', { class: 'total-split' },
      statBox('Fixos', s.totals.fixed), statBox('Parcelas', s.totals.inst), statBox('Avulsos', s.totals.avulso))));

  // Tabela "O que está lançado"
  const groups = [
    { title: 'Fixos', rows: s.fixed, total: s.totals.fixed },
    { title: 'Parcelas', rows: s.inst, total: s.totals.inst },
    { title: 'Avulsos', rows: s.avulsos, total: s.totals.avulso },
  ];
  const searching = !!state.search.trim();
  let filteredTotal = 0;
  const tbody = h('tbody');
  for (const g of groups) {
    const rows = g.rows.filter((r) => matchesSearch(r.item));
    const sub = rows.reduce((a, r) => a + r.amount, 0);
    filteredTotal += sub;
    tbody.append(h('tr', { class: 'group-row' },
      h('th', { colspan: 2 }, `${g.title} `, h('span', { class: 'count' }, `(${rows.length})`)),
      h('th', { class: 'num' }, fmtBRL(sub))));
    if (!rows.length) {
      tbody.append(h('tr', { class: 'empty-row' }, h('td', { colspan: 3 },
        searching && g.rows.length ? 'nada encontrado na busca' : 'nada lançado')));
    }
    for (const r of rows) tbody.append(entryRow(r));
  }
  wrap.append(h('section', { class: 'card' },
    h('h2', {}, 'O que está lançado'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'sheet' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Lançamento'), h('th', {}, 'Cartão'), h('th', { class: 'num' }, 'Valor'))),
      tbody,
      h('tfoot', {}, h('tr', {}, h('th', { colspan: 2 }, searching ? 'Total (busca)' : 'Total do mês'),
        h('th', { class: 'num' }, fmtBRL(searching ? filteredTotal : s.totals.total))))))));

  // Por cartão
  wrap.append(h('section', { class: 'card' },
    h('h2', {}, 'Por cartão'),
    h('table', { class: 'sheet' }, h('tbody', {},
      CARDS.map((c) => h('tr', { class: s.byCard[c.id] ? '' : 'zero' },
        h('td', {}, c.label), h('td', { class: 'num' }, fmtBRL(s.byCard[c.id]))))),
    h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), h('th', { class: 'num' }, fmtBRL(s.totals.total)))))));

  wrap.append(upcomingCard(person));
  return wrap;
}

function statBox(label, cents) {
  return h('div', { class: 'stat' }, h('span', { class: 'muted small' }, label), h('strong', {}, fmtBRL(cents)));
}

function entryRow(r) {
  const it = r.item;
  let sub;
  if (r.kind === 'fixo') {
    sub = [it.dueDay ? `vence dia ${it.dueDay}` : 'sem data', r.paid ? h('span', { class: 'pill ok' }, 'pago') : h('span', { class: 'pill' }, 'a pagar')];
  } else if (r.kind === 'parcela') {
    sub = [`parcela ${r.number}/${it.totalInstallments}`, ` · termina ${monthLabel(lastMonthOf(it), { short: true })}`];
  } else {
    sub = [dateLabel(it.date), it.category ? ` · ${it.category}` : ''];
  }
  return h('tr', { class: 'entry', onclick: () => openEdit(r.kind === 'fixo' ? 'fixedBills' : r.kind === 'parcela' ? 'installments' : 'expenses', it) },
    h('td', {}, h('div', { class: 'desc' }, it.description), h('div', { class: 'sub' }, sub)),
    h('td', {}, SHORT_CARD[it.card] || '—'),
    h('td', { class: 'num' }, fmtBRL(r.amount)));
}

function upcomingCard(person, count = 6) {
  const rows = upcoming(store.data, state.month, count, person);
  return h('section', { class: 'card' },
    h('h2', {}, 'Próximos meses'),
    h('p', { class: 'muted small' }, 'Fixos e parcelas já comprometidos (avulsos não entram).'),
    h('table', { class: 'sheet' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Mês'), h('th', { class: 'num' }, 'Fixos'), h('th', { class: 'num' }, 'Parcelas'), h('th', { class: 'num' }, 'Total'))),
      h('tbody', {}, rows.map((r) => h('tr', { class: r.total ? '' : 'zero' },
        h('td', {}, monthLabel(r.month, { short: true })),
        h('td', { class: 'num' }, fmtBRL(r.fixed)),
        h('td', { class: 'num' }, fmtBRL(r.inst)),
        h('td', { class: 'num strong' }, fmtBRL(r.total)))))));
}

// ---------- Aba Parcelados ----------

function installmentsView() {
  const m = state.month;
  const list = store.data.installments
    .filter(matchesSearch);
  const order = { ativa: 0, futura: 1, terminada: 2, quitada: 3 };
  const sections = { ativa: [], futura: [], terminada: [], quitada: [] };
  for (const i of list) sections[installmentStatus(i, m)].push(i);
  for (const k of Object.keys(sections)) sections[k].sort((a, b) => a.description.localeCompare(b.description));

  const monthTotal = list.reduce((s, i) => s + (installmentInMonth(i, m)?.amount || 0), 0);
  const wrap = h('div', { class: 'view' });
  wrap.append(h('section', { class: 'totals card' },
    h('div', { class: 'total-main' }, h('span', { class: 'muted' }, `Parcelas em ${monthLabel(m)}`), h('strong', { class: 'big' }, fmtBRL(monthTotal)))));

  const titles = { ativa: 'Pagando neste mês', futura: 'Começam depois', terminada: 'Terminadas', quitada: 'Quitadas antecipadamente' };
  for (const key of Object.keys(order)) {
    const items = sections[key];
    if (key !== 'ativa' && !items.length) continue;
    wrap.append(h('section', { class: 'card' },
      h('h2', {}, `${titles[key]} `, h('span', { class: 'count' }, `(${items.length})`)),
      items.length ? items.map((i) => installmentCard(i, m)) : h('p', { class: 'empty-row' }, 'nada lançado')));
  }

  // Quanto cai em cada mês
  const months = Array.from({ length: 12 }, (_, k) => addMonths(m, k));
  const rows = months.map((mm) => {
    const hits = list.map((i) => installmentInMonth(i, mm)).filter(Boolean);
    return { mm, count: hits.length, total: hits.reduce((s, x) => s + x.amount, 0) };
  });
  wrap.append(h('section', { class: 'card' },
    h('h2', {}, 'Quanto cai em cada mês'),
    h('table', { class: 'sheet' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Mês'), h('th', { class: 'num' }, 'Parcelas'), h('th', { class: 'num' }, 'Valor'))),
      h('tbody', {}, rows.map((r) => h('tr', { class: r.total ? '' : 'zero' },
        h('td', {}, monthLabel(r.mm, { short: true })), h('td', { class: 'num' }, r.count), h('td', { class: 'num strong' }, fmtBRL(r.total))))))));
  return wrap;
}

function installmentCard(i, m) {
  const status = installmentStatus(i, m);
  const hit = installmentInMonth(i, m);
  const rem = installmentRemaining(i, m);
  const done = status === 'terminada' ? i.totalInstallments
    : status === 'futura' ? 0
      : Math.min(i.totalInstallments, Math.max(0, monthDiff(i.firstMonth, i.settled ? (i.settledMonth || m) : m)));
  const pct = Math.round((done / i.totalInstallments) * 100);
  let line;
  if (status === 'ativa') line = `Parcela ${hit.number} de ${i.totalInstallments} · ${fmtBRL(hit.amount)} neste mês`;
  else if (status === 'futura') line = `Começa em ${monthLabel(i.firstMonth, { short: true })} · ${i.totalInstallments}x de ${fmtBRL(i.installmentCents)}`;
  else if (status === 'terminada') line = `Terminou em ${monthLabel(lastMonthOf(i), { short: true })}`;
  else line = `Quitada${i.settledMonth ? ` em ${monthLabel(i.settledMonth, { short: true })}` : ''}`;

  return h('div', { class: 'item', onclick: () => openEdit('installments', i) },
    h('div', { class: 'item-head' },
      h('strong', {}, i.description),
      h('span', { class: 'num strong' }, fmtBRL(i.totalCents || i.installmentCents * i.totalInstallments))),
    h('div', { class: 'sub' }, `${cardLabel(i.card)} · ${i.category || 'sem categoria'}`),
    h('div', { class: 'sub' }, line),
    status === 'ativa' || status === 'futura' ? h('div', { class: 'sub' },
      `Falta ${fmtBRL(rem.cents)} (${rem.count} parcela${rem.count === 1 ? '' : 's'}${status === 'ativa' ? ', contando esta' : ''}) · termina em ${monthLabel(lastMonthOf(i), { short: true })}`) : null,
    h('div', { class: 'progress' }, h('div', { style: `width:${pct}%` })));
}

// ---------- Aba Fixas ----------

function fixedView() {
  const m = state.month;
  const list = store.data.fixedBills.filter(matchesSearch);
  const active = list.filter((f) => fixedInMonth(f, m))
    .sort((a, b) => (a.dueDay || 99) - (b.dueDay || 99) || a.description.localeCompare(b.description));
  const others = list.filter((f) => !fixedInMonth(f, m));
  const total = active.reduce((s, f) => s + f.amountCents, 0);
  const paid = active.filter((f) => (f.paidMonths || []).includes(m)).reduce((s, f) => s + f.amountCents, 0);

  const wrap = h('div', { class: 'view' });
  wrap.append(h('section', { class: 'totals card' },
    h('div', { class: 'total-main' }, h('span', { class: 'muted' }, `Fixos em ${monthLabel(m)}`), h('strong', { class: 'big' }, fmtBRL(total))),
    h('div', { class: 'total-split' }, statBox('Pago', paid), statBox('A pagar', total - paid))));

  wrap.append(h('section', { class: 'card' },
    h('h2', {}, 'Em vigor neste mês ', h('span', { class: 'count' }, `(${active.length})`)),
    active.length ? active.map((f) => fixedItem(f, m)) : h('p', { class: 'empty-row' }, 'nada lançado')));

  if (others.length) {
    wrap.append(h('section', { class: 'card' },
      h('h2', {}, 'Encerrados ou ainda não iniciados ', h('span', { class: 'count' }, `(${others.length})`)),
      others.map((f) => fixedItem(f, m))));
  }
  return wrap;
}

function fixedItem(f, m) {
  const inMonth = fixedInMonth(f, m);
  const isPaid = (f.paidMonths || []).includes(m);
  let status;
  if (inMonth) status = f.endedMonth ? `encerra a partir de ${monthLabel(f.endedMonth, { short: true })}` : 'todo mês, sem prazo';
  else if (f.startMonth > m) status = `começa em ${monthLabel(f.startMonth, { short: true })}`;
  else status = `encerrado desde ${monthLabel(f.endedMonth, { short: true })}`;
  return h('div', { class: `item ${inMonth ? '' : 'dim'}` },
    h('div', { class: 'item-head', onclick: () => openEdit('fixedBills', f) },
      h('strong', {}, f.description), h('span', { class: 'num strong' }, fmtBRL(f.amountCents))),
    h('div', { class: 'sub', onclick: () => openEdit('fixedBills', f) },
      `${cardLabel(f.card)} · ${f.dueDay ? `vence dia ${f.dueDay}` : 'sem data'} · ${status}`),
    inMonth ? h('div', { class: 'row-actions' },
      h('button', {
        class: `btn small ${isPaid ? 'ok' : ''}`,
        onclick: () => togglePaid(f, m),
      }, isPaid ? `✓ Pago em ${monthLabel(m, { short: true })}` : `Marcar pago em ${monthLabel(m, { short: true })}`),
      h('button', { class: 'btn small', onclick: () => openEdit('fixedBills', f) }, 'Editar')) : null);
}

async function togglePaid(f, m) {
  const paidMonths = new Set(f.paidMonths || []);
  if (paidMonths.has(m)) paidMonths.delete(m); else paidMonths.add(m);
  try { await store.update('fixedBills', f.id, { paidMonths: [...paidMonths].sort() }); }
  catch (e) { toast(e.message, 'error'); }
}

// ---------- Aba Áudio ----------

let audioState = { text: '', parsed: null };

function audioView() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const wrap = h('div', { class: 'view' });
  const textarea = h('textarea', {
    rows: 3, placeholder: 'Ex.: comprei um tênis de 150 reais, parcelado em 3 vezes no Sicredi',
    value: audioState.text, oninput: (e) => { audioState.text = e.target.value; },
  });
  const status = h('p', { class: 'muted small mic-status' },
    SR ? 'Toque no microfone e fale o gasto.' : 'Reconhecimento de voz indisponível aqui. Digite a frase — ou toque no campo e use o microfone do teclado do iPhone.');
  const resultBox = h('div', { id: 'audio-result' });

  const interpret = () => {
    const text = textarea.value.trim();
    if (!text) { toast('Fale ou digite uma frase primeiro.', 'error'); return; }
    audioState.text = text;
    audioState.parsed = parsePhrase(text, { me: 'eu' });
    renderAudioResult(resultBox);
  };

  let rec = null;
  const mic = h('button', {
    class: 'mic', 'aria-label': 'Gravar', disabled: !SR,
    onclick: () => {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = 'pt-BR';
      rec.interimResults = true;
      rec.continuous = false;
      let finalText = '';
      rec.onstart = () => { mic.classList.add('on'); status.textContent = 'Ouvindo… toque de novo para parar.'; };
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) finalText += ev.results[i][0].transcript;
          else interim += ev.results[i][0].transcript;
        }
        textarea.value = (finalText + interim).trim();
      };
      rec.onerror = (ev) => {
        status.textContent = ev.error === 'not-allowed' || ev.error === 'service-not-allowed'
          ? 'Microfone bloqueado. Libere nas configurações ou digite a frase.'
          : ev.error === 'no-speech' ? 'Não ouvi nada. Tente de novo.' : `Erro no microfone (${ev.error}). Você pode digitar a frase.`;
      };
      rec.onend = () => {
        mic.classList.remove('on'); rec = null;
        if (textarea.value.trim()) { status.textContent = 'Pronto! Confira abaixo.'; interpret(); }
      };
      try { rec.start(); } catch (e) { status.textContent = 'Não consegui abrir o microfone. Digite a frase.'; rec = null; }
    },
  }, '🎙');

  wrap.append(h('section', { class: 'card audio' },
    h('h2', {}, 'Lançar por áudio'),
    h('p', { class: 'muted small' }, 'Fale descrição, valor e cartão. Ex.: "Netflix 55,90 por mês no Banco do Brasil" ou "gastei 89 reais no mercado no Pix".'),
    h('div', { class: 'mic-wrap' }, mic), status, textarea,
    h('div', { class: 'row-actions' },
      h('button', { class: 'btn primary', onclick: interpret }, 'Interpretar'),
      h('button', { class: 'btn', onclick: () => { audioState = { text: '', parsed: null }; renderContent(); } }, 'Limpar'))),
  resultBox);
  if (audioState.parsed) renderAudioResult(resultBox);
  return wrap;
}

function renderAudioResult(box) {
  const p = audioState.parsed;
  const initial = parsedToInitial(p);
  const typeSel = segmented('audio-type', [['avulso', 'Avulso'], ['parcelado', 'Parcelado'], ['fixo', 'Fixo']], p.type, (v) => {
    p.type = v;
    renderAudioResult(box);
  });
  const missing = p.missing.filter((x) => !(p.type !== 'parcelado' && x === 'número de parcelas') && !/^quem /.test(x)).map((x) => (x === 'forma de pagamento' ? 'cartão' : x));
  const form = entryForm(p.type === 'fixo' ? 'fixedBills' : p.type === 'parcelado' ? 'installments' : 'expenses', initial, {
    submitLabel: 'Salvar lançamento',
    onSaved: () => { audioState = { text: '', parsed: null }; toast('Lançamento salvo!'); renderContent(); },
  });
  box.replaceChildren(h('section', { class: 'card' },
    h('h2', {}, 'Confira antes de salvar'),
    h('p', { class: 'muted small' }, 'Tipo identificado:'), typeSel,
    missing.length ? h('div', { class: 'alert' }, `Faltou: ${missing.join(', ')}. Complete abaixo.`) : h('div', { class: 'alert ok' }, 'Tudo identificado. Confira e salve.'),
    p.notes.map((n) => h('div', { class: 'alert' }, n)),
    form));
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function parsedToInitial(p) {
  const base = { description: p.description, category: p.category, card: p.card };
  if (p.type === 'fixo') {
    return { ...base, amountCents: p.amountCents, dueDay: p.dueDay, startMonth: currentMonth() };
  }
  if (p.type === 'parcelado') {
    const n = p.installments || null;
    const kind = p.amountKind;
    return {
      ...base, totalInstallments: n, firstMonth: p.firstMonth,
      amountKind: kind, amountInput: p.amountCents,
    };
  }
  return { ...base, amountCents: p.amountCents, date: p.date };
}

// ---------- Formulários ----------

function segmented(name, options, value, onChange) {
  const el = h('div', { class: 'segmented', role: 'radiogroup' });
  for (const [v, label] of options) {
    const btn = h('button', {
      type: 'button', class: v === value ? 'on' : '', 'data-value': v, role: 'radio', 'aria-checked': String(v === value),
      onclick: () => {
        el.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === btn); b.setAttribute('aria-checked', String(b === btn)); });
        el.dataset.value = v;
        onChange && onChange(v);
      },
    }, label);
    el.append(btn);
  }
  el.dataset.value = value ?? '';
  return el;
}

function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'hint' }, hint) : null);
}

function categorySelect(value) {
  return h('select', { name: 'category' },
    h('option', { value: '' }, 'Escolha…'),
    CATEGORIES.map((c) => h('option', { value: c, selected: c === value }, c)));
}

/**
 * Formulário de lançamento. kind: expenses | installments | fixedBills.
 * `existing` = item sendo editado (ou null para novo).
 */
function entryForm(kind, initial = {}, { existing = null, submitLabel = 'Salvar', onSaved } = {}) {
  const err = h('p', { class: 'form-error', hidden: true });
  const desc = h('input', { type: 'text', value: initial.description || '', placeholder: 'Ex.: Mercado, Netflix, Tênis', autocapitalize: 'sentences' });
  const cat = categorySelect(initial.category);
  const card = segmented('card', CARDS.map((c) => [c.id, c.label]), initial.card ?? null);
  const fields = [];
  const get = {};

  fields.push(field('Descrição', desc));

  if (kind === 'expenses') {
    const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: centsToInput(initial.amountCents) });
    const date = h('input', { type: 'date', value: initial.date || today() });
    fields.push(field('Valor (R$)', amount), field('Data', date));
    get.values = () => ({ amountCents: parseBRL(amount.value), date: date.value });
  }

  if (kind === 'installments') {
    const kindSel = segmented('amount-kind', [['total', 'Valor total'], ['parcela', 'Valor da parcela']], initial.amountKind || 'total', () => updatePreview());
    const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: centsToInput(initial.amountInput), oninput: () => updatePreview() });
    const n = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 120, value: initial.totalInstallments || '', placeholder: 'Ex.: 10', oninput: () => { syncCurrent(); updatePreview(); } });
    const first = h('input', { type: 'month', value: initial.firstMonth || state.month, oninput: () => { syncCurrent(); updatePreview(); } });
    const current = h('input', {
      type: 'number', inputmode: 'numeric', min: 1, placeholder: '—',
      oninput: () => {
        const c = Number(current.value);
        if (c >= 1) { first.value = addMonths(state.month, -(c - 1)); updatePreview(); }
      },
    });
    const preview = h('p', { class: 'preview' });
    function syncCurrent() {
      if (!/^\d{4}-\d{2}$/.test(first.value)) return;
      const c = monthDiff(first.value, state.month) + 1;
      const total = Number(n.value) || Infinity;
      current.value = c >= 1 && c <= total ? c : '';
    }
    function compute() {
      const v = parseBRL(amount.value);
      const count = Number(n.value);
      if (!v || !count || count < 1) return null;
      return kindSel.dataset.value === 'parcela'
        ? { installmentCents: v, totalCents: v * count, totalInstallments: count }
        : { installmentCents: Math.round(v / count), totalCents: v, totalInstallments: count };
    }
    function updatePreview() {
      const c = compute();
      if (!c || !/^\d{4}-\d{2}$/.test(first.value)) { preview.textContent = ''; return; }
      const last = addMonths(first.value, c.totalInstallments - 1);
      preview.textContent = `${c.totalInstallments}x de ${fmtBRL(c.installmentCents)} = ${fmtBRL(c.totalCents)} · de ${monthLabel(first.value, { short: true })} a ${monthLabel(last, { short: true })}`;
    }
    fields.push(field('Informar', kindSel), field('Valor (R$)', amount), field('Nº de parcelas', n),
      field('Mês da 1ª parcela', first),
      field(`Compra já em andamento? Parcela de ${monthLabel(state.month, { short: true })}`, current, 'Preencha e o mês da 1ª parcela é calculado sozinho.'),
      preview);
    syncCurrent(); updatePreview();
    get.values = () => {
      const c = compute();
      return c ? { ...c, firstMonth: first.value } : { installmentCents: null, totalInstallments: Number(n.value) || null, firstMonth: first.value, _invalidAmount: !parseBRL(amount.value) };
    };
  }

  if (kind === 'fixedBills') {
    const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: centsToInput(initial.amountCents) });
    const day = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 31, value: initial.dueDay || '', placeholder: 'dia' });
    const dueSel = segmented('due', [['none', 'Sem data'], ['day', 'Tem vencimento']], initial.dueDay ? 'day' : 'none', (v) => { day.hidden = v !== 'day'; if (v === 'day') day.focus(); });
    day.hidden = !initial.dueDay;
    const start = h('input', { type: 'month', value: initial.startMonth || state.month });
    fields.push(field('Valor por mês (R$)', amount), field('Vencimento', h('div', { class: 'inline' }, dueSel, day)),
      field('Conta a partir de', start, 'Repete todo mês até ser encerrado.'));
    get.values = () => ({
      amountCents: parseBRL(amount.value),
      dueDay: dueSel.dataset.value === 'day' && Number(day.value) >= 1 && Number(day.value) <= 31 ? Number(day.value) : null,
      startMonth: start.value,
    });
  }

  fields.push(field(kind === 'fixedBills' ? 'Forma de pagamento' : 'Cartão', card),
    field('Categoria', cat));

  const submit = h('button', { class: 'btn primary block', type: 'submit' }, submitLabel);
  const form = h('form', {
    class: 'entry-form',
    onsubmit: async (ev) => {
      ev.preventDefault();
      const v = get.values();
      const item = { description: desc.value.trim(), category: cat.value || null, card: card.dataset.value || null, ...v };
      const problems = [];
      if (!item.description) problems.push('descrição');
      if (kind === 'installments') {
        if (!item.totalInstallments || item.totalInstallments < 1) problems.push('número de parcelas');
        if (!item.installmentCents) problems.push('valor');
        if (!/^\d{4}-\d{2}$/.test(item.firstMonth || '')) problems.push('mês da 1ª parcela');
      } else if (!item.amountCents) problems.push('valor');
      if (kind === 'expenses' && !item.date) problems.push('data');
      if (kind === 'fixedBills' && !/^\d{4}-\d{2}$/.test(item.startMonth || '')) problems.push('mês de início');
      if (!item.card) problems.push(kind === 'fixedBills' ? 'forma de pagamento' : 'cartão');
      if (!item.category) problems.push('categoria');
      if (problems.length) { err.textContent = `Falta preencher: ${problems.join(', ')}.`; err.hidden = false; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      delete item._invalidAmount;
      submit.disabled = true;
      try {
        if (existing) await store.update(kind, existing.id, item);
        else {
          if (kind === 'installments') Object.assign(item, { settled: false, settledMonth: null });
          if (kind === 'fixedBills') Object.assign(item, { endedMonth: null, active: true, paidMonths: [] });
          await store.insert(kind, item);
        }
        onSaved && onSaved();
      } catch (e) { err.textContent = e.message; err.hidden = false; submit.disabled = false; }
    },
  }, fields, err, submit);
  return form;
}

// ---------- Folha inferior (modal) ----------

function openSheet(title, ...content) {
  closeSheet();
  const sheet = h('div', { class: 'modal-sheet', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'sheet-head' }, h('h2', {}, title), h('button', { class: 'icon-btn', 'aria-label': 'Fechar', onclick: closeSheet }, '✕')),
    h('div', { class: 'sheet-body' }, content));
  const backdrop = h('div', { class: 'backdrop', id: 'sheet', onclick: (e) => { if (e.target === backdrop) closeSheet(); } }, sheet);
  document.body.append(backdrop);
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => backdrop.classList.add('show'));
}

function closeSheet() {
  const el = document.getElementById('sheet');
  if (el) el.remove();
  document.body.classList.remove('no-scroll');
}

function openNewChooser() {
  const go = (kind, title) => openSheet(title, entryForm(kind, {}, {
    onSaved: () => { closeSheet(); toast('Lançamento salvo!'); },
  }));
  const defaultKind = state.tab === 'parcelados' ? 'installments' : state.tab === 'fixas' ? 'fixedBills' : null;
  if (defaultKind === 'installments') return go('installments', 'Nova compra parcelada');
  if (defaultKind === 'fixedBills') return go('fixedBills', 'Novo gasto fixo');
  openSheet('Novo lançamento',
    h('div', { class: 'chooser' },
      h('button', { class: 'choice', onclick: () => go('expenses', 'Novo gasto avulso') }, h('strong', {}, 'Gasto avulso'), h('span', {}, 'Compra única, com data')),
      h('button', { class: 'choice', onclick: () => go('installments', 'Nova compra parcelada') }, h('strong', {}, 'Compra parcelada'), h('span', {}, 'Nova ou já em andamento')),
      h('button', { class: 'choice', onclick: () => go('fixedBills', 'Novo gasto fixo') }, h('strong', {}, 'Gasto fixo mensal'), h('span', {}, 'Repete todo mês, sem data')),
      h('button', { class: 'choice', onclick: () => { closeSheet(); state.tab = 'audio'; renderContent(); } }, h('strong', {}, 'Por áudio'), h('span', {}, 'Fale e confira antes de salvar'))));
}

function openEdit(kind, item) {
  const m = state.month;
  const done = (msg) => { closeSheet(); if (msg) toast(msg); };
  const run = async (fn, msg) => { try { await fn(); done(msg); } catch (e) { toast(e.message, 'error'); } };
  let initial = item;
  let actions = [];

  if (kind === 'installments') {
    initial = { ...item, amountKind: 'total', amountInput: item.totalCents || item.installmentCents * item.totalInstallments };
    actions = [
      item.settled
        ? h('button', { class: 'btn', onclick: () => run(() => store.update(kind, item.id, { settled: false, settledMonth: null }), 'Compra reativada.') }, 'Reativar (desfazer quitação)')
        : h('button', {
          class: 'btn',
          onclick: () => {
            const from = currentMonth();
            if (confirm(`Marcar "${item.description}" como quitada? As parcelas deixam de contar a partir de ${monthLabel(from)} (meses anteriores ficam no histórico).`)) {
              run(() => store.update(kind, item.id, { settled: true, settledMonth: from }), 'Compra quitada.');
            }
          },
        }, 'Quitar antecipadamente'),
    ];
  }

  if (kind === 'fixedBills') {
    const inMonth = fixedInMonth(item, m);
    const isPaid = (item.paidMonths || []).includes(m);
    if (inMonth) {
      actions.push(h('button', { class: `btn ${isPaid ? 'ok' : ''}`, onclick: () => run(() => togglePaid(item, m)) },
        isPaid ? `Desmarcar pago (${monthLabel(m, { short: true })})` : `Marcar pago em ${monthLabel(m, { short: true })}`));
    }
    if (!item.endedMonth) {
      actions.push(
        h('button', { class: 'btn', onclick: () => { if (confirm(`Encerrar "${item.description}" a partir de ${monthLabel(m)}? Este mês e os seguintes deixam de contar; os anteriores ficam no histórico.`)) run(() => store.update(kind, item.id, { endedMonth: m, active: false }), 'Gasto fixo encerrado.'); } }, `Encerrar a partir deste mês (${monthLabel(m, { short: true })})`),
        h('button', { class: 'btn', onclick: () => { const nx = addMonths(m, 1); if (confirm(`Encerrar "${item.description}" a partir de ${monthLabel(nx)}? ${monthLabel(m)} ainda conta.`)) run(() => store.update(kind, item.id, { endedMonth: nx, active: false }), 'Gasto fixo encerrado.'); } }, `Encerrar a partir do próximo (${monthLabel(addMonths(m, 1), { short: true })})`));
    } else {
      actions.push(h('button', { class: 'btn', onclick: () => run(() => store.update(kind, item.id, { endedMonth: null, active: true }), 'Gasto fixo reativado.') }, 'Reativar'));
    }
  }

  const deleteMsg = kind === 'fixedBills'
    ? `Excluir "${item.description}"? Ele some de TODOS os meses, inclusive dos anteriores. Para manter o histórico, use "Encerrar".`
    : kind === 'installments'
      ? `Excluir a compra parcelada "${item.description}"? Ela some de todos os meses.`
      : `Excluir "${item.description}"?`;
  actions.push(h('button', { class: 'btn danger', onclick: () => { if (confirm(deleteMsg)) run(() => store.remove(kind, item.id), 'Excluído.'); } }, 'Excluir'));

  const titles = { expenses: 'Gasto avulso', installments: 'Compra parcelada', fixedBills: 'Gasto fixo' };
  openSheet(titles[kind],
    entryForm(kind, initial, { existing: item, submitLabel: 'Salvar alterações', onSaved: () => done('Alterações salvas.') }),
    h('div', { class: 'sheet-actions' }, actions));
}

// ---------- Admin ----------

let adminCache = null;

function adminView() {
  const wrap = h('div', { class: 'view' });
  const list = h('section', { class: 'card' }, h('p', { class: 'muted' }, 'Carregando pessoas…'));
  wrap.append(h('section', { class: 'card' },
    h('h2', {}, 'Administração'),
    h('p', { class: 'muted small' }, 'Qualquer pessoa com o link pode criar conta e já usar. Cada um vê só os próprios gastos — nem o administrador vê os gastos dos outros. Aqui você pode bloquear ou liberar o acesso.'),
    h('p', { class: 'small' }, 'Link para convidar: ', h('strong', {}, location.origin + location.pathname))),
  list);
  const draw = (people) => {
    const active = people.filter((p) => p.status === 'ativo').length;
    list.replaceChildren(h('h2', {}, 'Pessoas cadastradas ', h('span', { class: 'count' }, `(${people.length} · ${active} ativas)`)),
      ...people.map((p) => {
        const isMe = p.userId === state.me.userId;
        const blocked = p.status === 'bloqueado';
        return h('div', { class: `item ${blocked ? 'dim' : ''}` },
          h('div', { class: 'item-head' }, h('strong', {}, p.name || '(sem nome)'),
            h('span', { class: `pill ${blocked ? '' : 'ok'}` }, p.role === 'admin' ? 'admin' : blocked ? 'bloqueado' : 'ativo')),
          h('div', { class: 'sub' }, `${p.email || ''} · desde ${new Date(p.createdAt).toLocaleDateString('pt-BR')}`),
          isMe ? null : h('div', { class: 'row-actions' },
            h('button', {
              class: `btn small ${blocked ? 'ok' : 'danger'}`,
              onclick: async () => {
                const next = blocked ? 'ativo' : 'bloqueado';
                if (!blocked && !confirm(`Bloquear ${p.name || p.email}? A pessoa perde o acesso ao app (os dados dela ficam guardados).`)) return;
                try { await store.setProfileStatus(p.userId, next); adminCache = null; renderContent(); toast(blocked ? 'Acesso liberado.' : 'Pessoa bloqueada.'); }
                catch (e) { toast(e.message, 'error'); }
              },
            }, blocked ? 'Liberar acesso' : 'Bloquear')));
      }));
  };
  if (adminCache) draw(adminCache);
  store.listProfiles().then((people) => { adminCache = people; draw(people); })
    .catch((e) => list.replaceChildren(h('p', { class: 'form-error' }, e.message)));
  return wrap;
}

// ---------- Ajustes ----------

function openSettings() {
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', hidden: true,
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!confirm('Importar este backup? Os lançamentos dele serão ADICIONADOS aos atuais.')) return;
      try { const n = await store.importJson(await file.text()); closeSheet(); toast(`${n} lançamentos importados.`); }
      catch (err) { toast(`Falha ao importar: ${err.message}`, 'error'); }
    },
  });
  openSheet('Ajustes',
    h('p', { class: 'muted small' }, store.mode === 'local'
      ? 'Modo local: os dados ficam só neste aparelho e NÃO são compartilhados. Configure o Supabase (veja o LEIAME) para usar a dois.'
      : 'Seus dados ficam salvos na nuvem (Supabase). Só você vê os seus lançamentos.'),
    h('p', {}, 'Conta: ', h('strong', {}, state.me.name), state.me.email ? ` (${state.me.email})` : '', state.me.role === 'admin' ? ' · administrador' : ''),
    h('div', { class: 'sheet-actions' },
      h('button', {
        class: 'btn',
        onclick: async () => {
          const blob = new Blob([store.exportJson()], { type: 'application/json' });
          const name = `controle-gastos-${today()}.json`;
          const file = new File([blob], name, { type: 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], title: 'Backup Controle de Gastos' }); return; } catch { /* cancelado */ }
          }
          const a = h('a', { href: URL.createObjectURL(blob), download: name });
          document.body.append(a); a.click(); a.remove();
        },
      }, 'Exportar backup (JSON)'),
      h('button', { class: 'btn', onclick: () => fileInput.click() }, 'Importar backup'), fileInput,
      store.mode === 'supabase' ? h('button', { class: 'btn danger', onclick: async () => { await store.signOut(); closeSheet(); location.reload(); } }, 'Sair da conta') : null));
}

// ---------- Service worker (instalação como app) ----------

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

boot();
