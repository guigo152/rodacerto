import {
  CATEGORIES, addMonths, centsToInput, currentMonth, dateLabel, fmtBRL as brl,
  installmentInMonth, installmentRemaining, installmentStatus, lastMonthOf, monthDiff, monthLabel,
  monthSummary, parseBRL, today, upcoming, fixedInMonth, incomeFor, cardIndex, findDuplicate, isCardPayment,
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

// Ícones (SVG simples, sem dependências)
function icon(name) {
  const paths = {
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    list: '<circle cx="4.5" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.4" fill="currentColor" stroke="none"/><path d="M9 6h11M9 12h11M9 18h11"/>',
    grip: '<path d="M5 9h14M5 15h14"/>',
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  };
  const span = document.createElement('span');
  span.className = 'svg-icon';
  span.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
  return span;
}

// Valores ocultos (olho): mostra "R$ •••••" até a pessoa tocar no olho
const fmtBRL = (cents) => (state.hide ? 'R$ •••••' : brl(cents));

// ---------- CPF e telefone ----------
const onlyDigits = (v) => String(v || '').replace(/\D/g, '');
function validCPF(v) {
  const c = onlyDigits(v);
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (len) => { let s = 0; for (let i = 0; i < len; i++) s += Number(c[i]) * (len + 1 - i); const d = (s * 10) % 11; return d === 10 ? 0 : d; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
const fmtCPF = (v) => { const c = onlyDigits(v).slice(0, 11); return c.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); };
const fmtPhone = (v) => {
  const c = onlyDigits(v).slice(0, 11);
  if (c.length <= 2) return c.length ? `(${c}` : '';
  if (c.length <= 6) return `(${c.slice(0, 2)}) ${c.slice(2)}`;
  if (c.length <= 10) return `(${c.slice(0, 2)}) ${c.slice(2, 6)}-${c.slice(6)}`;
  return `(${c.slice(0, 2)}) ${c.slice(2, 7)}-${c.slice(7)}`;
};
const maskInput = (input, fmt) => input.addEventListener('input', () => { input.value = fmt(input.value); });

function toast(msg, kind = 'ok') {
  document.querySelectorAll('.toast:not(.update)').forEach((t) => t.remove());
  const el = h('div', { class: `toast ${kind}` }, msg);
  document.body.append(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, kind === 'error' ? 4500 : 2200);
}

// ---------- Estado ----------

const store = new Store(window.APP_CONFIG);
const state = {
  tab: ['resumo', 'parcelados', 'fixas', 'audio', 'cartoes', 'admin'].includes(localStorage.getItem('cg:tab')) ? localStorage.getItem('cg:tab') : 'resumo',
  month: currentMonth(),
  search: '',
  me: null,
  hide: localStorage.getItem('cg:hide') !== '0',
};

const SECTIONS = [
  { id: 'resumo', label: 'Resumo' },
  { id: 'parcelados', label: 'Parcelados' },
  { id: 'fixas', label: 'Gastos fixos' },
  { id: 'audio', label: 'Lançar por áudio' },
  { id: 'cartoes', label: 'Meus cartões' },
  { id: 'admin', label: 'Administração', admin: true },
];

// ---------- Cartões da pessoa ----------
const allCards = () => [...(store.data.cards || [])].sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name));
const activeCards = () => allCards().filter((c) => !c.archived);
const LEGACY_CARD_NAMES = { sicredi: 'Sicredi', amazon: 'Amazon', bb: 'Banco do Brasil', pix: 'Pix/dinheiro' };
// Bancos conhecidos: [padrão no nome, sigla (reserva), cor de fundo, cor da sigla, logo em icons/banks/]
// Logo: 'nome' = símbolo sobre fundo branco; 'nome:cheio' = já traz o próprio fundo; 'nome:escuro' = símbolo claro sobre a cor do banco.
const BANKS = [
  [/nubank|\bnu\b/, 'Nu', '#820AD1', '#fff', 'nubank:cheio'],
  [/sulcredi/, 'Su', '#1B7A3E', '#fff', 'sulcredi'],
  [/sicredi/, 'Si', '#3FA110', '#fff', 'sicredi'],
  [/sicoob/, 'Sc', '#003641', '#C9D200', 'sicoob'],
  [/banco da amazonia|\bbasa\b/, 'BA', '#00873E', '#fff', 'basa'],
  [/amazon(?!ia)/, 'a', '#232F3E', '#FF9900'],
  [/banco do brasil|\bbb\b|ourocard/, 'BB', '#FCEA10', '#0038A8', 'bb:cheio'],
  [/itau/, 'it', '#EC7000', '#fff', 'itau:cheio'],
  [/santander/, 'S', '#EC0000', '#fff', 'santander:cheio'],
  [/bradesco/, 'B', '#CC092F', '#fff', 'bradesco:cheio'],
  [/\binter\b/, 'in', '#FF7A00', '#fff', 'inter'],
  [/\bc6\b/, 'C6', '#1F1F1F', '#fff', 'c6:escuro'],
  [/caixa|\bcef\b/, 'CX', '#005CA9', '#fff', 'caixa'],
  [/picpay/, 'PP', '#21C25E', '#fff', 'picpay'],
  [/mercado ?pago/, 'MP', '#00B1EA', '#fff', 'mercadopago'],
  [/pagbank|pagseguro/, 'PB', '#1BB99A', '#fff', 'pagbank'],
  [/\bxp\b/, 'XP', '#111', '#FFD400', 'xp:cheio'],
  [/btg/, 'BTG', '#0B2B5C', '#fff', 'btg'],
  [/neon/, 'Ne', '#00A5F0', '#fff'],
  [/\bnext\b/, 'nx', '#00E064', '#0A0A0A'],
  [/original/, 'Or', '#00A857', '#fff', 'original'],
  [/banco pan|\bpan\b/, 'Pa', '#00AFFF', '#fff', 'pan:cheio'],
  [/\bbv\b|votorantim/, 'BV', '#1C3B8C', '#fff'],
  [/banrisul/, 'Br', '#0055A4', '#fff', 'banrisul'],
  [/safra/, 'Sf', '#0C2340', '#fff', 'safra'],
  [/cresol/, 'Cr', '#F18A00', '#fff', 'cresol'],
  [/unicred/, 'Uc', '#00513A', '#fff', 'unicred:cheio'],
  [/uniprime/, 'Up', '#0B3A6E', '#fff', 'uniprime'],
  [/stone/, 'St', '#00A868', '#fff', 'stone'],
  [/\bbmg\b/, 'BMG', '#FF6B00', '#fff', 'bmg'],
  [/\bbrb\b|banco de brasilia/, 'BRB', '#0A3D91', '#fff', 'brb'],
  [/mercantil/, 'M+', '#1A2BD6', '#fff', 'mercantil'],
  [/daycoval/, 'D', '#0B1E4B', '#fff', 'daycoval:cheio'],
  [/sofisa/, 'So', '#00A88E', '#fff', 'sofisa'],
  [/banese/, 'Bn', '#0D7A3A', '#fff', 'banese:cheio'],
  [/banestes/, 'Bt', '#0071BC', '#fff', 'banestes'],
  [/banpara/, 'Bp', '#E2231A', '#fff', 'banpara:cheio'],
  [/banco do nordeste|\bbnb\b/, 'BNB', '#A6192E', '#fff', 'bnb'],
  [/\bcora\b/, 'Co', '#FE3E6D', '#fff', 'cora:cheio'],
  [/\befi\b|gerencianet/, 'Ef', '#F37021', '#fff', 'efi'],
  [/infinite ?pay/, 'IP', '#111', '#C6F432', 'infinitepay'],
  [/iugu/, 'iu', '#111', '#fff', 'iugu'],
  [/ailos/, 'Ai', '#0E4F6E', '#fff', 'ailos:cheio'],
  [/asaas/, 'As', '#0030B9', '#fff', 'asaas'],
  [/bk ?bank/, 'BK', '#1D1A4D', '#fff', 'bkbank'],
  [/bnp|paribas/, 'BNP', '#00915A', '#fff', 'bnp:cheio'],
  [/banco abc|abc brasil/, 'ABC', '#1A1A1A', '#fff', 'abc'],
  [/arbi/, 'Ar', '#0F5E5A', '#fff', 'arbi'],
  [/\bbs2\b/, 'BS2', '#3B3BE0', '#fff', 'bs2'],
  [/\bpine\b/, 'Pi', '#6E1E3A', '#fff', 'pine'],
  [/rendimento/, 'Re', '#1B2A6B', '#fff', 'rendimento'],
  [/banco industrial|\bbib\b/, 'BIB', '#0A2A6B', '#fff', 'bib:cheio'],
  [/topazio/, 'To', '#3CC3C3', '#fff', 'topazio'],
  [/tribanco|banco triangulo/, 'Tr', '#22B573', '#fff'],
  [/bank of america/, 'BoA', '#012169', '#fff', 'bofa'],
  [/capitual/, 'Cp', '#7B3FE4', '#fff', 'capitual'],
  [/conta simples/, 'CS', '#22C55E', '#fff', 'contasimples'],
  [/contbank/, 'Cb', '#111', '#fff', 'contbank'],
  [/credisis/, 'Cd', '#0E8A3E', '#fff', 'credisis'],
  [/\bdock\b/, 'Dk', '#22D3EE', '#0A0A0A', 'dock'],
  [/grafeno/, 'Gf', '#F59E0B', '#fff', 'grafeno'],
  [/ip4y/, 'I4', '#12C2B4', '#fff', 'ip4y'],
  [/lets ?bank/, 'LB', '#F472B6', '#fff', 'letsbank'],
  [/linker/, 'Lk', '#FF6B57', '#fff', 'linker'],
  [/mufg/, 'MU', '#E60012', '#fff', 'mufg'],
  [/modo ?bank/, 'Mb', '#4F5BFF', '#fff', 'modobank'],
  [/multiplo/, 'Mt', '#14B8A6', '#fff', 'multiplo'],
  [/omie/, 'Om', '#00C9E6', '#fff', 'omie'],
  [/\bomni\b/, 'On', '#E35205', '#fff', 'omni'],
  [/orion ?pay/, 'Op', '#F97316', '#fff', 'orionpay'],
  [/quality/, 'Q', '#6B21A8', '#fff', 'quality'],
  [/recarga ?pay/, 'RP', '#1E3A8A', '#fff', 'recargapay'],
  [/sisprime/, 'Sp', '#0B3A6E', '#fff', 'sisprime'],
  [/squid/, 'Sq', '#E11D48', '#fff', 'squid'],
  [/star ?bank/, 'SB', '#2563EB', '#fff', 'starbank'],
  [/transfeera|transfera/, 'Tf', '#00A88E', '#fff', 'transfeera'],
  [/zemo/, 'Z', '#0B1E4B', '#fff', 'zemo:escuro'],
  [/almah/, 'Al', '#1E1B4B', '#fff', 'almah'],
  [/banco paulista/, 'BP', '#1E293B', '#fff', 'paulista'],
  [/magalu/, 'Mg', '#0086FF', '#fff'],
  [/ifood/, 'iF', '#EA1D2C', '#fff'],
  [/porto/, 'PS', '#0047BB', '#fff'],
  [/\bwill\b/, 'W', '#FFDD00', '#1A1A1A'],
  [/digio/, 'Dg', '#0047BB', '#fff'],
  [/renner/, 'R', '#E30613', '#fff'],
  [/riachuelo/, 'Ri', '#1A1A1A', '#fff'],
  [/pix/, 'Pix', '#32BCAD', '#fff'],
  [/dinheiro|especie/, 'R$', '#2E7D32', '#fff'],
  [/debito/, 'D', '#546E7A', '#fff'],
];
const PALETTE = ['#5B6CFF', '#E0457B', '#13A89E', '#F59E0B', '#8B5CF6', '#0EA5E9', '#EF4444', '#10B981'];

/** Cores e sigla do banco pelo nome do cartão (para cartões desconhecidos: iniciais + cor fixa). */
function bankStyle(key, name) {
  const text = `${name || ''} ${key || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const [rx, abbr, bg, fg, logo] of BANKS) if (rx.test(text)) return { abbr, bg, fg, logo };
  const words = (name || key || '?').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/).filter((w) => w && !/^(cartao|de|do|da|banco|credito)$/i.test(w));
  const abbr = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase();
  let hsh = 0; for (const ch of text) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  return { abbr, bg: PALETTE[hsh % PALETTE.length], fg: '#fff' };
}

function bankBadge(key, { small = false } = {}) {
  const st = bankStyle(key, cardName(key));
  const cls = `bank-badge ${small ? 'sm' : ''}`;
  const text = () => h('span', { class: cls, style: `background:${st.bg};color:${st.fg}`, 'aria-hidden': 'true' }, st.abbr);
  if (!st.logo) return text();
  const [file, mode = 'claro'] = st.logo.split(':');
  const badge = h('span', { class: `${cls} logo ${mode}`, style: mode === 'escuro' ? `background:${st.bg}` : null, 'aria-hidden': 'true' });
  // Se a imagem não carregar (ex.: primeira vez sem internet), volta para a sigla colorida.
  badge.append(h('img', { src: `icons/banks/${file}.svg`, alt: '', decoding: 'async', onerror: () => badge.replaceWith(text()) }));
  return badge;
}

function bankLabel(key, opts = {}) {
  return h('span', { class: 'bank' }, bankBadge(key, opts), h('span', { class: 'bank-name' }, cardName(key)));
}

const cardName = (key) => (store.data.cards || []).find((c) => c.key === key)?.name || LEGACY_CARD_NAMES[key] || 'Cartão removido';

const root = document.getElementById('app');

// ---------- Inicialização ----------

let booted = false;

async function boot() {
  const user = await store.getUser().catch(() => null);
  if (!user) return renderLogin();

  // Abre na hora com a última cópia salva no aparelho e atualiza em segundo plano.
  const cached = store.readCache(user.id);
  if (cached && usable(cached.profile)) {
    state.me = cached.profile;
    store.profile = cached.profile;
    store.data = cached.data;
    if (state.tab === 'admin' && state.me.role !== 'admin') state.tab = 'resumo';
    startLive();
    renderShell();
    refresh();
    return;
  }

  root.replaceChildren(h('div', { class: 'center muted' }, 'Carregando…'));
  let profile = null;
  let loadError = null;
  // Perfil e lançamentos vêm ao mesmo tempo (antes era um depois do outro).
  await Promise.all([
    store.getMyProfile().then((p) => { profile = p; }, () => { profile = null; }),
    store.load().catch((e) => { loadError = e; }),
  ]);
  if (!profile || profile.status !== 'ativo') return renderBlocked(profile);
  state.me = profile;
  if (store.mode === 'supabase' && (!profile.cpf || !profile.phone)) return renderCompleteProfile(profile);
  if (state.tab === 'admin' && profile.role !== 'admin') state.tab = 'resumo';
  if (loadError) {
    root.replaceChildren(h('div', { class: 'center' },
      h('p', {}, 'Não foi possível carregar os dados.'), h('p', { class: 'muted' }, loadError.message),
      h('button', { class: 'btn primary', onclick: boot }, 'Tentar de novo'),
      h('button', { class: 'btn', onclick: async () => { await store.signOut(); location.reload(); } }, 'Sair')));
    return;
  }
  store.saveCache();
  startLive();
  renderShell();
}

const usable = (p) => p && p.status === 'ativo' && (store.mode !== 'supabase' || (p.cpf && p.phone));

function startLive() {
  if (booted) return;
  booted = true;
  store.subscribe();
  store.onChange(() => renderContent());
}

/** Busca perfil e dados atualizados sem travar a tela (usado ao abrir com a cópia salva). */
async function refresh() {
  try {
    const [profile] = await Promise.all([store.getMyProfile(), store.load()]);
    if (!usable(profile)) {
      store.clearCache();
      if (profile && profile.status === 'ativo') return renderCompleteProfile(profile);
      return renderBlocked(profile);
    }
    const roleChanged = profile.role !== state.me.role;
    state.me = profile;
    store.saveCache();
    if (roleChanged) renderShell(); else renderContent();
  } catch {
    // Sem internet: continua mostrando a cópia salva; atualiza quando a rede voltar.
  }
}

function renderBlocked(profile) {
  root.replaceChildren(h('div', { class: 'center' }, h('div', { class: 'card login' },
    h('h1', {}, profile ? 'Conta bloqueada' : 'Conta não encontrada'),
    h('p', { class: 'muted' }, profile
      ? 'Sua conta foi bloqueada pelo administrador. Fale com ele para liberar.'
      : 'Não consegui carregar a sua conta. Verifique a internet e tente de novo.'),
    h('button', { class: 'btn primary block', onclick: boot }, 'Tentar de novo'),
    h('button', { class: 'btn block', onclick: async () => { await store.signOut(); location.reload(); } }, 'Sair'))));
}

function renderLogin(mode = 'login') {
  const signup = mode === 'signup';
  const err = h('p', { class: 'form-error', hidden: true });
  const name = h('input', { type: 'text', autocomplete: 'given-name', placeholder: 'como quer ser chamado', required: signup, autocapitalize: 'words' });
  const cpf = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '000.000.000-00', required: signup });
  const phone = h('input', { type: 'tel', inputmode: 'tel', autocomplete: 'tel-national', placeholder: '(00) 00000-0000', required: signup });
  maskInput(cpf, fmtCPF); maskInput(phone, fmtPhone);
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
      err.hidden = true;
      if (signup) {
        const problem = !name.value.trim() ? 'Informe o seu nome.'
          : !validCPF(cpf.value) ? 'CPF inválido. Confira os números.'
            : !/^\d{10,11}$/.test(onlyDigits(phone.value)) ? 'Telefone inválido: informe DDD + número.' : null;
        if (problem) { err.textContent = problem; err.hidden = false; return; }
      }
      btn.disabled = true; btn.textContent = 'Aguarde…';
      try {
        if (signup) {
          await store.signUp(email.value.trim(), pass.value, name.value.trim());
          // Conta criada: grava CPF e telefone. Se falhar, a tela de completar cadastro aparece no boot.
          await store.completeProfile(name.value.trim(), onlyDigits(cpf.value), onlyDigits(phone.value)).catch(() => {});
        } else await store.signIn(email.value.trim(), pass.value);
        applyTheme(localStorage.getItem('cg:theme') || 'auto');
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
  signup ? h('label', {}, 'CPF', cpf) : null,
  signup ? h('label', {}, 'Celular', phone) : null,
  h('label', {}, 'E-mail', email), h('label', {}, 'Senha', pass), err, btn,
  h('button', { type: 'button', class: 'btn block', onclick: () => renderLogin(signup ? 'login' : 'signup') },
    signup ? 'Já tenho conta — entrar' : 'Não tenho conta: cadastrar'));
  root.replaceChildren(h('div', { class: 'center' }, form));
}

/** Pede CPF e telefone de quem ainda não informou (ex.: entrou pelo Google). */
function renderCompleteProfile(profile, { onDone = boot, inSheet = false } = {}) {
  const err = h('p', { class: 'form-error', hidden: true });
  const name = h('input', { type: 'text', value: profile.name || '', autocomplete: 'given-name', autocapitalize: 'words' });
  const cpf = h('input', { type: 'text', inputmode: 'numeric', placeholder: '000.000.000-00', value: fmtCPF(profile.cpf || '') });
  const phone = h('input', { type: 'tel', inputmode: 'tel', placeholder: '(00) 00000-0000', value: fmtPhone(profile.phone || '') });
  maskInput(cpf, fmtCPF); maskInput(phone, fmtPhone);
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Salvar');
  const form = h('form', {
    class: inSheet ? 'entry-form' : 'login card',
    onsubmit: async (ev) => {
      ev.preventDefault();
      err.hidden = true;
      const problem = !name.value.trim() ? 'Informe o seu nome.'
        : !validCPF(cpf.value) ? 'CPF inválido. Confira os números.'
          : !/^\d{10,11}$/.test(onlyDigits(phone.value)) ? 'Telefone inválido: informe DDD + número.' : null;
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      btn.disabled = true;
      try { await store.completeProfile(name.value.trim(), onlyDigits(cpf.value), onlyDigits(phone.value)); onDone(); }
      catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
    },
  },
  inSheet ? null : h('h1', {}, 'Complete seu cadastro'),
  inSheet ? null : h('p', { class: 'muted' }, 'Falta pouco: precisamos do seu CPF e celular.'),
  h('label', { class: inSheet ? 'field' : '' }, 'Seu nome', name),
  h('label', { class: inSheet ? 'field' : '' }, 'CPF', cpf),
  h('label', { class: inSheet ? 'field' : '' }, 'Celular', phone), err, btn,
  inSheet ? null : h('button', { type: 'button', class: 'btn block', onclick: async () => { await store.signOut(); location.reload(); } }, 'Sair'));
  if (inSheet) return form;
  root.replaceChildren(h('div', { class: 'center' }, form));
  return form;
}

// ---------- Estrutura principal ----------

function renderShell() {
  const search = h('input', {
    type: 'search', placeholder: 'Buscar por descrição', class: 'search', value: state.search,
    oninput: (e) => { state.search = e.target.value; renderContent(); },
  });
  const header = h('header', { class: 'topbar' },
    h('div', { class: 'title-row' },
      h('h1', { id: 'section-title' }),
      store.mode === 'local' ? h('span', { class: 'badge warn' }, 'modo local') : null),
    h('div', { class: 'month-nav', id: 'month-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Mês anterior', onclick: () => changeMonth(-1) }, '‹'),
      h('button', { class: 'month-label', id: 'month-label', onclick: () => { state.month = currentMonth(); renderContent(); } }),
      h('button', { class: 'icon-btn', 'aria-label': 'Próximo mês', onclick: () => changeMonth(1) }, '›')),
    h('div', { class: 'search-row', id: 'search-row' }, search));

  const navBtn = (id, ic, label, onclick) => h('button', { class: 'nav-btn', id, 'aria-label': label, onclick },
    icon(ic), h('span', { class: 'nav-label' }, label));
  const bar = h('nav', { class: 'bottombar' },
    navBtn('nav-home', 'home', 'Início', () => goTo('resumo')),
    navBtn('nav-menu', 'list', 'Menu', openMenu),
    h('button', { class: 'nav-add', 'aria-label': 'Novo lançamento', onclick: openNewChooser }, '+'),
    navBtn('nav-eye', 'eye', 'Ocultar', () => { state.hide = !state.hide; localStorage.setItem('cg:hide', state.hide ? '1' : '0'); renderContent(); }),
    navBtn('nav-gear', 'gear', 'Ajustes', () => { closeSheet(); openSettings(); }));
  root.replaceChildren(header, h('main', { id: 'content' }), bar);
  renderContent();
}

function goTo(id) {
  state.tab = id;
  localStorage.setItem('cg:tab', id);
  closeSheet();
  renderContent();
  window.scrollTo(0, 0);
}

// ---------- Menu (ícone de lista, à esquerda) ----------

/** Itens do menu. A ordem é da pessoa: segure um item e arraste. */
function menuItems() {
  const all = [
    ...SECTIONS.filter((x) => !x.admin || state.me.role === 'admin')
      .map((x) => ({ id: x.id, label: x.label, run: () => goTo(x.id) })),
    { id: 'salario', label: 'Salário do mês', run: () => { closeSheet(); openSalary(); } },
  ];
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(menuOrderKey()) || '[]'); } catch { saved = []; }
  const rank = (id) => { const i = saved.indexOf(id); return i < 0 ? 1000 + all.findIndex((x) => x.id === id) : i; };
  return all.sort((a, b) => rank(a.id) - rank(b.id));
}
const menuOrderKey = () => `cg:menu:${state.me.userId || 'local'}`;

function openMenu() {
  closeSheet();
  const list = h('div', { class: 'menu-list' });
  for (const x of menuItems()) {
    list.append(h('button', {
      class: `menu-item ${state.tab === x.id ? 'on' : ''}`, role: 'menuitem', 'data-id': x.id,
      onclick: (e) => { if (list.dataset.justDragged) { e.preventDefault(); return; } x.run(); },
    }, h('span', { class: 'menu-label' }, x.label), h('span', { class: 'grip' }, icon('grip'))));
  }
  enableLongPressReorder(list, (ids) => localStorage.setItem(menuOrderKey(), JSON.stringify(ids)));
  const panel = h('div', { class: 'menu-panel', role: 'menu' },
    h('div', { class: 'menu-head' }, h('strong', {}, state.me.name), state.me.email ? h('span', { class: 'muted small' }, state.me.email) : null),
    list,
    h('div', { class: 'menu-hint' }, 'Segure um item e arraste para mudar a ordem'));
  const backdrop = h('div', { class: 'backdrop menu-backdrop', id: 'sheet', onclick: (e) => { if (e.target === backdrop) closeSheet(); } }, panel);
  document.body.append(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('show'));
}

/**
 * Reordenar como na tela de início do iPhone: segurar ~0,4 s "levanta" o item,
 * os outros tremem e abrem espaço enquanto ele é arrastado; soltar grava a ordem.
 */
function enableLongPressReorder(list, onSave) {
  const HOLD_MS = 400;
  let timer = null; let drag = null; let start = null;

  const items = () => [...list.children];
  const cancelHold = () => { clearTimeout(timer); timer = null; };

  list.addEventListener('contextmenu', (e) => e.preventDefault());
  list.addEventListener('pointerdown', (e) => {
    const item = e.target.closest('.menu-item');
    if (!item || drag) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    cancelHold();
    timer = setTimeout(() => beginDrag(item, e.pointerId), HOLD_MS);
  });

  function beginDrag(item, pointerId) {
    timer = null;
    const els = items();
    const rects = els.map((el) => el.getBoundingClientRect());
    drag = { item, from: els.indexOf(item), to: els.indexOf(item), rects, height: rects[els.indexOf(item)].height };
    try { list.setPointerCapture(pointerId); } catch { /* sem captura */ }
    list.classList.add('reordering');
    item.classList.add('lifted');
    if (navigator.vibrate) navigator.vibrate(15);
  }

  list.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) cancelHold();
      return;
    }
    e.preventDefault();
    const dy = e.clientY - start.y;
    drag.item.style.transform = `translateY(${dy}px) scale(1.04)`;
    // posição alvo: compara o centro do item arrastado com o centro dos outros
    const center = drag.rects[drag.from].top + drag.height / 2 + dy;
    let to = 0;
    drag.rects.forEach((r, i) => { if (i !== drag.from && center > r.top + r.height / 2) to++; });
    if (to !== drag.to) {
      drag.to = to;
      items().forEach((el, i) => {
        if (el === drag.item) return;
        let shift = 0;
        if (drag.from < to && i > drag.from && i <= to) shift = -drag.height;
        if (drag.from > to && i >= to && i < drag.from) shift = drag.height;
        el.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    }
  });

  const finish = () => {
    cancelHold();
    if (!drag) return;
    const { item, from, to } = drag;
    drag = null;
    list.classList.remove('reordering');
    item.classList.remove('lifted');
    items().forEach((el) => { el.style.transform = ''; });
    if (to !== from) {
      const els = items();
      els.splice(from, 1);
      els.splice(to, 0, item);
      list.replaceChildren(...els);
      onSave(els.map((el) => el.dataset.id));
    }
    // evita que o "soltar" conte como toque no item
    list.dataset.justDragged = '1';
    setTimeout(() => { delete list.dataset.justDragged; }, 350);
  };
  list.addEventListener('pointerup', finish);
  list.addEventListener('pointercancel', finish);
}

function changeMonth(delta) { state.month = addMonths(state.month, delta); renderContent(); }

function renderContent() {
  const content = $('#content');
  if (!content) return;
  if (state.tab === 'admin' && state.me.role !== 'admin') state.tab = 'resumo';
  $('#month-label').textContent = monthLabel(state.month) + (state.month === currentMonth() ? '' : ' ↺');
  $('#section-title').textContent = (SECTIONS.find((x) => x.id === state.tab) || SECTIONS[0]).label;
  const eye = $('#nav-eye');
  eye.replaceChildren(icon(state.hide ? 'eyeOff' : 'eye'), h('span', { class: 'nav-label' }, state.hide ? 'Mostrar' : 'Ocultar'));
  eye.setAttribute('aria-label', state.hide ? 'Mostrar valores' : 'Ocultar valores');
  $('#nav-home').classList.toggle('active', state.tab === 'resumo');
  $('#nav-menu').classList.toggle('active', state.tab !== 'resumo');
  const noData = ['audio', 'admin', 'cartoes'].includes(state.tab);
  $('#search-row').hidden = noData;
  $('#month-nav').hidden = state.tab === 'admin' || state.tab === 'cartoes';
  let view;
  switch (state.tab) {
    case 'parcelados': view = installmentsView(); break;
    case 'fixas': view = fixedView(); break;
    case 'audio': view = audioView(); break;
    case 'admin': view = adminView(); break;
    case 'cartoes': view = cardsView(); break;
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
      statBox('Fixos', s.totals.fixed), statBox('Parcelas', s.totals.inst), statBox('Avulsos', s.totals.avulso)),
    salaryLine(s.totals.total)));

  // Tabela "O que está lançado"
  const groups = [
    { title: 'Fixos', rows: s.fixed, total: s.totals.fixed, go: 'fixas' },
    { title: 'Parcelas', rows: s.inst, total: s.totals.inst, go: 'parcelados' },
    { title: 'Avulsos', rows: s.avulsos, total: s.totals.avulso },
  ];
  const searching = !!state.search.trim();
  let filteredTotal = 0;
  const tbody = h('tbody');
  for (const g of groups) {
    const rows = g.rows.filter((r) => matchesSearch(r.item));
    const sub = rows.reduce((a, r) => a + r.amount, 0);
    filteredTotal += sub;
    const label = [`${g.title} `, h('span', { class: 'count' }, `(${rows.length})`)];
    tbody.append(h('tr', { class: `group-row${g.go ? ' link' : ''}`, onclick: g.go ? () => goTo(g.go) : null },
      h('th', { colspan: 2 }, g.go
        ? h('button', { type: 'button', class: 'group-link', 'aria-label': `Abrir ${g.title === 'Fixos' ? 'gastos fixos' : 'parcelados'}` }, ...label, icon('chevron'))
        : label),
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

  // Cartões (toque no título abre Meus cartões)
  wrap.append(h('section', { class: 'card' },
    h('h2', {}, h('button', { type: 'button', class: 'h2-link', onclick: () => goTo('cartoes'), 'aria-label': 'Abrir Meus cartões' }, 'Cartões', icon('chevron'))),
    h('table', { class: 'sheet' }, h('tbody', {},
      Object.keys(s.byCard).map((key) => h('tr', { class: s.byCard[key] ? '' : 'zero' },
        h('td', {}, bankLabel(key)), h('td', { class: 'num' }, fmtBRL(s.byCard[key]))))),
    h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), h('th', { class: 'num' }, fmtBRL(s.totals.total)))))));

  wrap.append(upcomingCard(person));
  return wrap;
}

/** Uma linha discreta: salário do mês e quanto sobra. Toque para editar. */
function salaryLine(total) {
  const inc = incomeFor(store.data.incomes, state.month);
  if (!inc) {
    return h('button', { class: 'salary-line empty', onclick: () => openSalary() }, '+ Informar salário do mês');
  }
  const left = inc.amountCents - total;
  return h('button', { class: 'salary-line', onclick: () => openSalary() },
    h('span', {}, h('span', { class: 'muted' }, 'Salário '), h('strong', {}, fmtBRL(inc.amountCents))),
    h('span', {}, h('span', { class: 'muted' }, left >= 0 ? 'Sobra ' : 'Falta '),
      h('strong', { class: left >= 0 ? 'pos' : 'neg' }, fmtBRL(Math.abs(left)))));
}

function openSalary() {
  const m = state.month;
  const inc = incomeFor(store.data.incomes, m);
  const own = inc && inc.own ? inc.record : null;
  const err = h('p', { class: 'form-error', hidden: true });
  const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: inc ? centsToInput(inc.amountCents) : '' });
  const repeat = h('input', { type: 'checkbox', checked: own ? own.recurring : true });
  const save = h('button', { class: 'btn primary block', type: 'submit' }, 'Salvar');
  const form = h('form', {
    class: 'entry-form',
    onsubmit: async (ev) => {
      ev.preventDefault();
      const v = parseBRL(amount.value);
      if (v == null) { err.textContent = 'Informe o valor.'; err.hidden = false; return; }
      save.disabled = true;
      try {
        if (own) await store.update('incomes', own.id, { amountCents: v, recurring: repeat.checked });
        else await store.insert('incomes', { month: m, amountCents: v, recurring: repeat.checked });
        closeSheet(); toast('Salário salvo.');
      } catch (e) { err.textContent = e.message; err.hidden = false; save.disabled = false; }
    },
  },
  h('p', { class: 'muted small' }, inc && !inc.own
    ? `Usando o valor de ${monthLabel(inc.record.month, { short: true })}. Salve para definir um valor só para ${monthLabel(m, { short: true })}.`
    : 'Opcional. Serve para mostrar quanto sobra no mês.'),
  field(`Salário de ${monthLabel(m)} (R$)`, amount),
  h('label', { class: 'check' }, repeat, 'Repetir nos próximos meses'),
  err, save);
  openSheet('Salário do mês', form,
    own ? h('div', { class: 'sheet-actions' }, h('button', {
      class: 'btn danger',
      onclick: async () => { try { await store.remove('incomes', own.id); closeSheet(); toast('Salário removido deste mês.'); } catch (e) { toast(e.message, 'error'); } },
    }, `Remover salário de ${monthLabel(m, { short: true })}`)) : null);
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
    const onCard = it.date && isCardPayment(cardIndex(store.data.cards)[it.card]);
    const pay = it.billMonth
      ? ` · crédito${it.billMonth !== it.date.slice(0, 7) ? ` · fatura ${monthLabel(it.billMonth, { short: true })}` : ''}`
      : onCard ? ' · débito' : '';
    sub = [it.date ? dateLabel(it.date) : 'sem data', pay, it.category ? ` · ${it.category}` : ''];
  }
  return h('tr', { class: 'entry', onclick: () => openEdit(r.kind === 'fixo' ? 'fixedBills' : r.kind === 'parcela' ? 'installments' : 'expenses', it) },
    h('td', {}, h('div', { class: 'desc' }, it.description), h('div', { class: 'sub' }, sub)),
    h('td', { class: 'card-cell' }, bankLabel(it.card, { small: true })),
    h('td', { class: 'num' }, fmtBRL(r.amount)));
}

function upcomingCard(person, count = 6) {
  const rows = upcoming(store.data, state.month, count, person);
  const hasCard = rows.some((r) => r.avulso);
  return h('section', { class: 'card' },
    h('h2', {}, 'Próximos meses'),
    h('p', { class: 'muted small' }, hasCard
      ? 'Fixos, parcelas e compras no cartão que caem nas próximas faturas.'
      : 'Fixos e parcelas já comprometidos.'),
    h('table', { class: 'sheet' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Mês'), h('th', { class: 'num' }, 'Fixos'), h('th', { class: 'num' }, 'Parcelas'),
        hasCard ? h('th', { class: 'num' }, 'Cartão') : null, h('th', { class: 'num' }, 'Total'))),
      h('tbody', {}, rows.map((r) => h('tr', { class: r.total ? '' : 'zero' },
        h('td', {}, monthLabel(r.month, { short: true })),
        h('td', { class: 'num' }, fmtBRL(r.fixed)),
        h('td', { class: 'num' }, fmtBRL(r.inst)),
        hasCard ? h('td', { class: 'num' }, fmtBRL(r.avulso)) : null,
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
    h('div', { class: 'sub' }, `${cardName(i.card)} · ${i.category || 'sem categoria'}`),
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
      `${cardName(f.card)} · ${f.dueDay ? `vence dia ${f.dueDay}` : 'sem data'} · ${status}`),
    inMonth ? h('div', { class: 'row-actions' },
      h('button', {
        class: `btn small brand-pill ${isPaid ? 'done' : ''}`,
        onclick: () => togglePaid(f, m),
      }, isPaid ? `✓ Pago em ${monthLabel(m, { short: true })}` : `Marcar pago em ${monthLabel(m, { short: true })}`),
      h('button', { class: 'btn small brand-pill', onclick: () => openEdit('fixedBills', f) }, 'Editar')) : null);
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
    audioState.parsed = parsePhrase(text, { me: 'eu', cards: activeCards() });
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
    h('p', { class: 'muted small' }, 'Fale descrição, valor e cartão. Ex.: "Netflix 55,90 por mês no Nubank" ou "gastei 89 reais no mercado no Pix".'),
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
      ...base, totalInstallments: n, firstMonth: p.currentInstallment ? p.firstMonth : undefined,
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
  // Cartões ativos da pessoa (+ o do lançamento, se ele foi removido depois)
  const cardOpts = activeCards().map((c) => [c.key, bankLabel(c.key, { small: true })]);
  if (initial.card && !cardOpts.some(([k]) => k === initial.card)) cardOpts.push([initial.card, bankLabel(initial.card, { small: true })]);
  const cardListeners = [];
  const onCard = (fn) => { cardListeners.push(fn); };
  const cardOf = () => cardIndex(store.data.cards)[card.dataset.value];
  const card = segmented('card', cardOpts, initial.card ?? null, () => cardListeners.forEach((fn) => fn()));
  const addCardBtn = h('button', {
    type: 'button', class: 'btn small add-card',
    onclick: async () => {
      const created = await promptNewCard();
      if (!created) return;
      const btn = h('button', { type: 'button', 'data-value': created.key, role: 'radio' }, bankLabel(created.key, { small: true }));
      btn.addEventListener('click', () => {
        card.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === btn); b.setAttribute('aria-checked', String(b === btn)); });
        card.dataset.value = created.key;
      });
      card.append(btn);
      btn.click();
      cardListeners.forEach((fn) => fn());
    },
  }, '+ Novo cartão');
  const fields = [];
  const get = {};
  let paySel = null;
  let payWrap = null;

  fields.push(field('Descrição', desc));

  if (kind === 'expenses') {
    const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: centsToInput(initial.amountCents) });
    const noDate = existing ? !existing.date : !!initial.noDate;
    const date = h('input', { type: 'date', value: initial.date || (state.month === currentMonth() ? today() : `${state.month}-01`) });
    const month = h('input', { type: 'month', value: initial.month || (initial.date || '').slice(0, 7) || state.month });
    const dateWrap = field('Data', date);
    const monthWrap = field('Mês', month, 'Para contas sem dia certo, como água e luz.');
    const dateSel = segmented('has-date', [['date', 'Com data'], ['nodate', 'Sem data']], noDate ? 'nodate' : 'date', (v) => {
      dateWrap.hidden = v !== 'date'; monthWrap.hidden = v === 'date'; updatePay();
    });
    dateWrap.hidden = noDate; monthWrap.hidden = !noDate;
    // Cartão: débito conta no mês da compra; crédito pergunta, ao salvar, o mês da cobrança
    const c0 = cardIndex(store.data.cards)[initial.card];
    const initPay = existing ? (existing.billMonth ? 'credito' : 'debito') : (c0 && c0.credit === false ? 'debito' : 'credito');
    paySel = segmented('pay', [['debito', 'Débito'], ['credito', 'Crédito']], initPay, () => updatePay());
    const payHint = h('span', { class: 'hint bill-hint' });
    payWrap = h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Pagamento no cartão'), paySel, payHint);
    function updatePay() {
      if (!payWrap) return;
      const c = cardOf();
      payWrap.hidden = !(isCardPayment(c) && dateSel.dataset.value === 'date');
      payHint.textContent = paySel.dataset.value === 'credito'
        ? 'Ao salvar, você escolhe se cai no mês da compra ou no próximo.'
        : 'Conta no mês da compra.';
    }
    onCard(() => {
      const c = cardOf();
      if (!existing && c) {
        const want = c.credit === false ? 'debito' : 'credito';
        paySel.querySelector(`button[data-value="${want}"]`)?.click();
      }
      updatePay();
    });
    updatePay();
    fields.push(field('Valor (R$)', amount), field('Quando', dateSel), dateWrap, monthWrap);
    get.values = () => {
      const has = dateSel.dataset.value === 'date';
      return has
        ? { amountCents: parseBRL(amount.value), date: date.value || null, month: date.value ? date.value.slice(0, 7) : null, _needDate: true }
        : { amountCents: parseBRL(amount.value), date: null, month: month.value || null, _needMonth: true };
    };
  }

  if (kind === 'installments') {
    const kindSel = segmented('amount-kind', [['total', 'Valor total'], ['parcela', 'Valor da parcela']], initial.amountKind || 'total', () => updatePreview());
    const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: centsToInput(initial.amountInput), oninput: () => updatePreview() });
    const n = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 120, value: initial.totalInstallments || '', placeholder: 'Ex.: 10', oninput: () => { syncCurrent(); updatePreview(); } });
    let firstTouched = !!(existing || initial.firstMonth);
    const first = h('input', { type: 'month', value: initial.firstMonth || state.month, oninput: () => { firstTouched = true; syncCurrent(); updatePreview(); } });
    const current = h('input', {
      type: 'number', inputmode: 'numeric', min: 1, placeholder: '—',
      oninput: () => {
        const c = Number(current.value);
        if (c >= 1) { firstTouched = true; first.value = addMonths(state.month, -(c - 1)); updatePreview(); }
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
      preview.textContent = `${c.totalInstallments}x de ${brl(c.installmentCents)} = ${brl(c.totalCents)} · de ${monthLabel(first.value, { short: true })} a ${monthLabel(last, { short: true })}`;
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

  fields.push(field(kind === 'fixedBills' ? 'Forma de pagamento' : 'Cartão', h('div', { class: 'card-pick' }, card, addCardBtn)),
    payWrap, field('Categoria', cat));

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
      if (kind === 'expenses' && item._needDate && !item.date) problems.push('data');
      if (kind === 'expenses' && item._needMonth && !/^\d{4}-\d{2}$/.test(item.month || '')) problems.push('mês');
      if (kind === 'fixedBills' && !/^\d{4}-\d{2}$/.test(item.startMonth || '')) problems.push('mês de início');
      if (!item.card) problems.push(kind === 'fixedBills' ? 'forma de pagamento' : 'cartão');
      if (!item.category) problems.push('categoria');
      if (problems.length) { err.textContent = `Falta preencher: ${problems.join(', ')}.`; err.hidden = false; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      delete item._invalidAmount; delete item._needDate; delete item._needMonth;
      const dup = existing ? null : findDuplicate(kind, item, store.data);
      if (dup && !confirm(`Parece repetido. Já existe:\n\n${describeEntry(kind, dup)}\n\nSalvar mesmo assim?`)) return;
      if (kind === 'expenses') {
        const c = cardOf();
        if (item.date && isCardPayment(c) && paySel.dataset.value === 'credito') {
          // Crédito: sempre pergunta (só não repete ao editar sem mudar data/cartão)
          const same = existing && existing.date === item.date && existing.card === item.card && existing.billMonth;
          if (same) item.billMonth = existing.billMonth;
          else {
            const m0 = item.date.slice(0, 7);
            const m1 = addMonths(m0, 1);
            const pick = await askChoice('Crédito: em qual mês cai?', `Compra no ${c.name} em ${dateLabel(item.date)}. A data da compra fica guardada como está.`, [
              [m0, `${monthLabel(m0)} · mês da compra`],
              [m1, `${monthLabel(m1)} · próximo mês`],
            ]);
            if (!pick) return;
            item.billMonth = pick;
          }
        } else item.billMonth = null;
      }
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

/** Pergunta com botões por cima de tudo (inclusive de um formulário aberto). Resolve com o valor ou null. */
function askChoice(title, text, options, footnote = '') {
  return new Promise((resolve) => {
    const done = (v) => { el.remove(); resolve(v); };
    const el = h('div', { class: 'choice-backdrop', onclick: (e) => { if (e.target === el) done(null); } },
      h('div', { class: 'choice-box', role: 'dialog', 'aria-modal': 'true' },
        h('h3', {}, title),
        text ? h('p', { class: 'muted small' }, text) : null,
        ...options.map(([v, label], i) => h('button', { type: 'button', class: `btn block ${i === 0 ? '' : 'primary'}`, onclick: () => done(v) }, label)),
        h('button', { type: 'button', class: 'btn block link', onclick: () => done(null) }, 'Cancelar'),
        footnote ? h('p', { class: 'muted small' }, footnote) : null));
    document.body.append(el);
  });
}

/** Uma linha de texto descrevendo um lançamento (usada no aviso de repetido). */
function describeEntry(kind, it) {
  const parts = [it.description];
  if (kind === 'installments') parts.push(`${it.totalInstallments}x de ${brl(it.installmentCents)}`, `desde ${monthLabel(it.firstMonth, { short: true })}`);
  else if (kind === 'fixedBills') parts.push(`${brl(it.amountCents)} por mês`);
  else parts.push(brl(it.amountCents), it.date ? dateLabel(it.date) : `sem data (${monthLabel(it.month, { short: true })})`);
  parts.push(cardName(it.card));
  return parts.join(' · ');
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
      h('button', { class: 'choice', onclick: () => go('expenses', 'Novo gasto avulso') }, h('strong', {}, 'Gasto avulso'), h('span', {}, 'Compra única, com ou sem data')),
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

// ---------- Meus cartões ----------

function newCardKey(name) {
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'cartao';
  return `${base}_${Math.random().toString(36).slice(2, 6)}`;
}

async function createCard(name) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return null;
  const dup = activeCards().find((c) => c.name.toLowerCase() === clean.toLowerCase());
  if (dup) { toast('Você já tem um cartão com esse nome.', 'error'); return null; }
  const position = Math.max(0, ...allCards().map((c) => c.position || 0)) + 1;
  try { return await store.insert('cards', { key: newCardKey(clean), name: clean, archived: false, position }); }
  catch (e) { toast(e.message, 'error'); return null; }
}

async function promptNewCard() {
  const name = prompt('Nome do novo cartão ou forma de pagamento (ex.: Nubank, Itaú, Débito):');
  if (!name || !name.trim()) return null;
  const c = await createCard(name);
  if (c) toast(`Cartão "${c.name}" adicionado.`);
  return c;
}

function cardsView() {
  const wrap = h('div', { class: 'view' });
  const input = h('input', { type: 'text', placeholder: 'Ex.: Nubank, Itaú, Débito', maxlength: 40, autocapitalize: 'words' });
  wrap.append(h('section', { class: 'card' },
    h('h2', {}, 'Adicionar cartão'),
    h('form', {
      class: 'inline add-row',
      onsubmit: async (ev) => {
        ev.preventDefault();
        const c = await createCard(input.value);
        if (c) { input.value = ''; toast(`Cartão "${c.name}" adicionado.`); }
      },
    }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Adicionar'))));

  const active = activeCards();
  const removed = allCards().filter((c) => c.archived);
  const used = (key) => ['expenses', 'installments', 'fixedBills'].reduce((n, k) => n + store.data[k].filter((x) => x.card === key).length, 0);
  wrap.append(h('section', { class: 'card' },
    h('h2', {}, 'Meus cartões ', h('span', { class: 'count' }, `(${active.length})`)),
    active.length ? active.map((c) => {
      const n = used(c.key);
      return h('div', { class: 'item' },
        h('div', { class: 'item-head' }, h('strong', {}, bankLabel(c.key)), h('span', { class: 'muted small' }, n ? `${n} lançamento${n === 1 ? '' : 's'}` : 'sem uso')),
        h('div', { class: 'sub' }, !isCardPayment(c) ? 'Conta no mês da compra'
          : c.credit === false ? 'Padrão ao lançar: débito' : 'Padrão ao lançar: crédito (pergunta o mês)'),
        h('div', { class: 'row-actions' },
          isCardPayment(c) ? h('button', { class: 'btn small', onclick: () => openCardType(c) }, 'Débito/Crédito') : null,
          h('button', {
            class: 'btn small',
            onclick: async () => {
              const name = prompt('Novo nome do cartão:', c.name);
              if (!name || !name.trim() || name.trim() === c.name) return;
              try { await store.update('cards', c.id, { name: name.trim().slice(0, 40) }); toast('Cartão renomeado.'); } catch (e) { toast(e.message, 'error'); }
            },
          }, 'Renomear'),
          h('button', {
            class: 'btn small danger',
            onclick: async () => {
              if (!confirm(`Remover "${c.name}"? Ele some das opções de lançamento.${n ? ` Os ${n} lançamento(s) que já usam este cartão continuam guardados com o nome dele.` : ''}`)) return;
              try { await store.update('cards', c.id, { archived: true }); toast('Cartão removido.'); } catch (e) { toast(e.message, 'error'); }
            },
          }, 'Remover')));
    }) : h('p', { class: 'empty-row' }, 'nenhum cartão — adicione acima')));

  if (removed.length) {
    wrap.append(h('section', { class: 'card' },
      h('h2', {}, 'Removidos ', h('span', { class: 'count' }, `(${removed.length})`)),
      removed.map((c) => h('div', { class: 'item dim' },
        h('div', { class: 'item-head' }, h('strong', {}, bankLabel(c.key)),
          h('button', {
            class: 'btn small',
            onclick: async () => { try { await store.update('cards', c.id, { archived: false }); toast('Cartão de volta.'); } catch (e) { toast(e.message, 'error'); } },
          }, 'Voltar a usar'))))));
  }
  return wrap;
}

/** Qual opção (débito ou crédito) já vem marcada ao lançar uma compra neste cartão. */
function openCardType(c) {
  const mode = segmented('card-type', [['debito', 'Débito'], ['credito', 'Crédito']], c.credit === false ? 'debito' : 'credito');
  const form = h('form', {
    class: 'entry-form',
    onsubmit: async (ev) => {
      ev.preventDefault();
      try { await store.update('cards', c.id, { credit: mode.dataset.value === 'credito', closingDay: null, dueDay: null }); closeSheet(); toast('Cartão salvo.'); }
      catch (e) { toast(e.message, 'error'); }
    },
  }, field('Já vem marcado ao lançar', mode),
  h('p', { class: 'muted small' }, 'Você sempre pode trocar na hora do lançamento. No crédito, o app pergunta se a compra cai no mês dela ou no próximo.'),
  h('button', { class: 'btn primary block', type: 'submit' }, 'Salvar'));
  openSheet(`${c.name}`, form);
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
          h('div', { class: 'sub' }, `Celular: ${p.phone ? fmtPhone(p.phone) : '—'} · CPF: ${p.cpf ? fmtCPF(p.cpf) : '—'}`),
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

// ---------- Tema (claro/escuro) ----------

function applyTheme(t) {
  if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  localStorage.setItem('cg:theme', t || 'auto');
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0e1412' : '#0f766e');
}

// ---------- Ajustes ----------

function openSettings() {
  const me = state.me;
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
  const initials = (me.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const theme = localStorage.getItem('cg:theme') || 'auto';

  openSheet('Configurações',
    h('div', { class: 'settings-group' },
      h('h3', {}, 'Perfil'),
      h('div', { class: 'profile-row' },
        h('div', { class: 'avatar' }, initials),
        h('div', {}, h('strong', {}, me.name), me.role === 'admin' ? h('div', { class: 'muted small' }, 'Administrador') : null)),
      store.mode === 'supabase' ? h('div', { class: 'kv' },
        h('span', {}, 'E-mail'), h('span', {}, me.email || '—'),
        h('span', {}, 'Celular'), h('span', {}, me.phone ? fmtPhone(me.phone) : '—'),
        h('span', {}, 'CPF'), h('span', {}, me.cpf ? `***.${fmtCPF(me.cpf).slice(4, 11)}-**` : '—')) : null,
      store.mode === 'supabase' ? h('div', { class: 'row-actions' }, h('button', {
        class: 'btn small',
        onclick: () => openSheet('Editar meus dados', renderCompleteProfile(state.me, {
          inSheet: true,
          onDone: async () => { state.me = await store.getMyProfile(); closeSheet(); toast('Dados atualizados.'); },
        })),
      }, 'Editar meus dados')) : null),
    store.mode === 'supabase' ? h('div', { class: 'settings-group' },
      h('h3', {}, 'Siri e Atalhos'),
      h('p', { class: 'muted small' }, 'Diga "E aí Siri, lançar gasto" e fale: "mercado 50 no Nubank".'),
      h('button', { class: 'btn small', onclick: openSiriSetup }, 'Configurar a Siri')) : null,
    whatsappGroup(),
    h('div', { class: 'settings-group' },
      h('h3', {}, 'Aparência'),
      segmented('theme', [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']], theme, (v) => applyTheme(v)),
      h('p', { class: 'muted small' }, 'Automático segue o modo claro/escuro do iPhone.')),
    h('div', { class: 'settings-group' },
      h('h3', {}, 'Dados'),
      h('p', { class: 'muted small' }, store.mode === 'local'
        ? 'Modo local: os dados ficam só neste aparelho.'
        : 'Seus dados ficam salvos na nuvem. Só você vê os seus lançamentos.'),
      h('div', { class: 'row-actions' },
        h('button', {
          class: 'btn small',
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
        }, 'Exportar backup'),
        h('button', { class: 'btn small', onclick: () => fileInput.click() }, 'Importar backup'), fileInput)),
    store.mode === 'supabase' ? h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn danger', onclick: async () => { await store.signOut(); closeSheet(); location.reload(); } }, 'Sair da conta')) : null);
}

// ---------- Siri / Atalhos ----------

const SHORTCUT_URL = `${(window.APP_CONFIG && window.APP_CONFIG.supabaseUrl) || ''}/functions/v1/atalho`;

async function copyText(text, label) {
  try { await navigator.clipboard.writeText(text); toast(`${label} copiado.`); }
  catch { prompt(`Copie ${label.toLowerCase()}:`, text); }
}

function openSiriSetup() {
  const keyBox = h('div', {});
  const steps = h('ol', { class: 'steps' },
    h('li', {}, 'Abra o app ', h('strong', {}, 'Atalhos'), ' no iPhone e toque em ', h('strong', {}, '+'), '. Dê o nome ', h('strong', {}, 'Lançar gasto'), ' (é o que você vai falar para a Siri).'),
    h('li', {}, 'Adicione a ação ', h('strong', {}, 'Pedir Entrada'), '. Tipo: Texto. Pergunta: ', h('em', {}, 'Qual o gasto?')),
    h('li', {}, 'Adicione ', h('strong', {}, 'Obter Conteúdo do URL'), '. No lugar do URL, cole o ', h('strong', {}, 'endereço'), ' (botão abaixo). Toque na setinha para ver mais e escolha:',
      h('ul', {},
        h('li', {}, 'Método: ', h('strong', {}, 'POST')),
        h('li', {}, 'Corpo da Solicitação: ', h('strong', {}, 'Formulário')),
        h('li', {}, 'Adicionar campo → Texto: chave ', h('strong', {}, 'chave'), ', valor: cole a ', h('strong', {}, 'sua chave')),
        h('li', {}, 'Adicionar campo → Texto: chave ', h('strong', {}, 'texto'), ', valor: toque e escolha ', h('strong', {}, 'Entrada Fornecida')))),
    h('li', {}, 'Adicione ', h('strong', {}, 'Mostrar Resultado'), ' com ', h('strong', {}, 'Conteúdo do URL'), '. A Siri lê a resposta em voz alta.'),
    h('li', {}, 'Pronto! Diga ', h('strong', {}, '"E aí Siri, lançar gasto"'), '. Se a Siri perguntar algo (ex.: o cartão), chame o atalho de novo e responda só isso, como "Nubank". Para apagar o último, diga "desfazer".'));

  const showStatus = async () => {
    keyBox.replaceChildren(h('p', { class: 'muted small' }, 'Carregando…'));
    let st = null;
    try { st = await store.shortcutStatus(); } catch (e) { keyBox.replaceChildren(h('p', { class: 'form-error' }, e.message)); return; }
    const created = st ? new Date(st.createdAt).toLocaleDateString('pt-BR') : null;
    const used = st && st.lastUsedAt ? new Date(st.lastUsedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : null;
    keyBox.replaceChildren(
      st ? h('p', { class: 'small' }, `✅ Chave criada em ${created}`, used ? ` · último uso ${used}` : ' · ainda não usada') : h('p', { class: 'small' }, 'Você ainda não tem chave.'),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn small primary', onclick: () => newKey(!!st) }, st ? 'Gerar nova chave' : 'Criar minha chave'),
        h('button', { class: 'btn small', onclick: () => copyText(SHORTCUT_URL, 'Endereço') }, 'Copiar endereço'),
        st ? h('button', {
          class: 'btn small danger',
          onclick: async () => {
            if (!confirm('Apagar a chave? O atalho para de funcionar.')) return;
            try { await store.shortcutDelete(); toast('Chave apagada.'); showStatus(); } catch (e) { toast(e.message, 'error'); }
          },
        }, 'Apagar chave') : null),
      st ? h('p', { class: 'muted small' }, 'A chave só aparece na hora em que é criada. Perdeu? Gere uma nova e troque no atalho.') : null);
  };

  const newKey = async (hadKey) => {
    if (hadKey && !confirm('Gerar uma nova chave? A anterior para de funcionar e você precisa colar a nova no atalho.')) return;
    let key;
    try { key = await store.shortcutNewKey(); } catch (e) { toast(e.message, 'error'); return; }
    keyBox.replaceChildren(
      h('p', { class: 'small' }, 'Sua chave (aparece só agora):'),
      h('div', { class: 'key-shown' }, key),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn small primary', onclick: () => copyText(key, 'Chave') }, 'Copiar chave'),
        h('button', { class: 'btn small', onclick: () => copyText(SHORTCUT_URL, 'Endereço') }, 'Copiar endereço'),
        h('button', { class: 'btn small', onclick: showStatus }, 'Pronto')),
      h('p', { class: 'muted small' }, '⚠️ A chave funciona como senha: quem tiver ela consegue lançar na sua conta. Não compartilhe o atalho depois de colar a chave.'));
  };

  openSheet('Lançar pela Siri',
    h('div', { class: 'settings-group' }, h('h3', {}, 'Sua chave'), keyBox),
    h('div', { class: 'settings-group' }, h('h3', {}, 'Montar o atalho (uma vez)'), steps));
  showStatus();
}

// ---------- WhatsApp ----------

const BOT_NUMBER = (window.APP_CONFIG && window.APP_CONFIG.whatsappNumber || '').replace(/\D/g, '');

/** "5511987654321" -> "+55 (11) 9••••-4321" */
function fmtWa(n) {
  const d = String(n || '').replace(/\D/g, '');
  if (!/^55\d{10,11}$/.test(d)) return `+${d.slice(0, -4).replace(/\d/g, '•')}${d.slice(-4)}`;
  const local = d.slice(4);
  return `+55 (${d.slice(2, 4)}) ${local.slice(0, local.length - 8)}••••-${local.slice(-4)}`;
}

function whatsappGroup() {
  if (store.mode !== 'supabase' || !BOT_NUMBER) return null;
  const body = h('div', {}, h('p', { class: 'muted small' }, 'Carregando…'));
  const group = h('div', { class: 'settings-group wa' }, h('h3', {}, 'WhatsApp'), body);
  const chatLink = (text) => `https://wa.me/${BOT_NUMBER}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
  let poll = null;
  const stopPoll = () => { clearInterval(poll); poll = null; };

  const showLinked = (st) => {
    stopPoll();
    body.replaceChildren(
      h('p', {}, '✅ Conectado: ', h('strong', {}, fmtWa(st.phone))),
      h('p', { class: 'muted small' }, 'Mande seus gastos para o contato do robô. Ex.: "mercado 50 no nubank". Responda "desfazer" para apagar o último.'),
      h('div', { class: 'row-actions' },
        h('a', { class: 'btn small primary', href: chatLink(''), target: '_blank', rel: 'noopener' }, 'Abrir conversa'),
        h('button', {
          class: 'btn small danger',
          onclick: async () => {
            if (!confirm('Desconectar este WhatsApp? Ele deixa de lançar na sua conta.')) return;
            try { await store.whatsappUnlink(); toast('WhatsApp desconectado.'); showUnlinked(); } catch (e) { toast(e.message, 'error'); }
          },
        }, 'Desconectar')));
  };

  const showUnlinked = () => {
    stopPoll();
    body.replaceChildren(
      h('p', { class: 'muted small' }, 'Lance gastos mandando uma mensagem no WhatsApp, do seu próprio número. Conecte uma vez:'),
      h('button', { class: 'btn small primary', onclick: showCode }, 'Conectar WhatsApp'));
  };

  const showCode = async () => {
    let code;
    try { code = await store.whatsappNewCode(); } catch (e) { toast(e.message, 'error'); return; }
    const until = Date.now() + 10 * 60_000;
    const timer = h('span', {});
    body.replaceChildren(
      h('p', { class: 'small' }, 'Envie este código ao robô pelo WhatsApp do seu celular:'),
      h('div', { class: 'wa-code' }, `${code.slice(0, 3)} ${code.slice(3)}`),
      h('p', { class: 'muted small' }, 'Vale por ', timer, '. Não mande este código para ninguém.'),
      h('div', { class: 'row-actions' },
        h('a', { class: 'btn small primary', href: chatLink(`vincular ${code}`), target: '_blank', rel: 'noopener' }, 'Abrir no WhatsApp'),
        h('button', { class: 'btn small', onclick: showUnlinked }, 'Cancelar')));
    const tick = async () => {
      if (!group.isConnected) return stopPoll();
      const left = Math.max(0, until - Date.now());
      timer.textContent = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
      if (!left) { stopPoll(); body.replaceChildren(h('p', { class: 'muted small' }, 'O código venceu.'), h('button', { class: 'btn small primary', onclick: showCode }, 'Gerar outro código')); return; }
      if (Math.floor(left / 1000) % 4 === 0) {
        const st = await store.whatsappStatus().catch(() => null);
        if (st && group.isConnected) { showLinked(st); toast('WhatsApp conectado!'); }
      }
    };
    stopPoll();
    poll = setInterval(tick, 1000);
    tick();
  };

  store.whatsappStatus()
    .then((st) => (st ? showLinked(st) : showUnlinked()))
    .catch(() => body.replaceChildren(h('p', { class: 'muted small' }, 'Não consegui verificar o WhatsApp agora.')));
  return group;
}

// ---------- Service worker (instalação como app) ----------

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  // O app abre com os arquivos já salvos; se o servidor tiver versão nova, oferece atualizar.
  let offered = false;
  navigator.serviceWorker.addEventListener('message', (ev) => {
    if (!ev.data || ev.data.type !== 'app-updated' || offered) return;
    offered = true;
    const el = h('div', { class: 'toast update show' }, 'Nova versão do app',
      h('button', { class: 'btn small', onclick: () => location.reload() }, 'Atualizar'));
    document.body.append(el);
  });
}

boot();
