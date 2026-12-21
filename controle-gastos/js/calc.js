// Regras de cálculo e formatação. Funções puras: não acessam rede nem tela.

export const CARDS = [
  { id: 'sicredi', label: 'Sicredi' },
  { id: 'amazon', label: 'Amazon' },
  { id: 'bb', label: 'Banco do Brasil' },
  { id: 'pix', label: 'Pix/dinheiro' },
];

export const PEOPLE = { guilherme: 'Guilherme', flavia: 'Flávia', casal: 'Casal' };

export const CATEGORIES = [
  'Alimentação', 'Mercado', 'Transporte', 'Combustível', 'Moradia', 'Contas',
  'Saúde', 'Educação', 'Lazer', 'Vestuário', 'Compras', 'Casa', 'Assinaturas',
  'Pets', 'Beleza', 'Presentes', 'Viagem', 'Outros',
];

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const cardLabel = (id) => (CARDS.find((c) => c.id === id) || { label: id || '—' }).label;
export const personLabel = (id) => PEOPLE[id] || id || '—';

// ---------- Meses (formato YYYY-MM) ----------

export function currentMonth(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function today(d = new Date()) {
  return `${currentMonth(d)}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** Quantos meses de `a` até `b` (b - a). */
export function monthDiff(a, b) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb * 12 + mb) - (ya * 12 + ma);
}

export function monthLabel(ym, { short = false } = {}) {
  const [y, m] = ym.split('-').map(Number);
  const name = MONTHS[m - 1];
  if (short) return `${name.slice(0, 3)}/${String(y).slice(2)}`;
  return `${name[0].toUpperCase()}${name.slice(1)} de ${y}`;
}

export function dateLabel(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

// ---------- Dinheiro (sempre em centavos inteiros) ----------

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtBRL = (cents) => brl.format((cents || 0) / 100);

/** "1.234,56" | "1234.56" | "150" -> centavos (inteiro) ou null. */
export function parseBRL(input) {
  if (input == null) return null;
  let s = String(input).replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export const centsToInput = (cents) =>
  cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',');

// ---------- Regras do mês ----------

/** Valor de cada parcela (a última absorve a diferença de arredondamento). */
export function installmentAmount(inst, index) {
  const n = inst.totalInstallments;
  const per = inst.installmentCents;
  if (index === n - 1 && inst.totalCents > 0) {
    const last = inst.totalCents - per * (n - 1);
    if (last > 0) return last;
  }
  return per;
}

export function lastMonthOf(inst) {
  return addMonths(inst.firstMonth, inst.totalInstallments - 1);
}

/**
 * Parcela que cai no mês M, ou null.
 * Conta se firstMonth <= M < firstMonth + totalInstallments e não estiver quitada.
 * Quitada antecipadamente: deixa de contar a partir do mês da quitação
 * (settledMonth), preservando o histórico dos meses anteriores.
 */
export function installmentInMonth(inst, m) {
  if (inst.settled) {
    if (!inst.settledMonth || m >= inst.settledMonth) return null;
  }
  const idx = monthDiff(inst.firstMonth, m);
  if (idx < 0 || idx >= inst.totalInstallments) return null;
  return { number: idx + 1, amount: installmentAmount(inst, idx) };
}

/** Situação da compra parcelada em relação ao mês M. */
export function installmentStatus(inst, m) {
  if (inst.settled) return 'quitada';
  if (m < inst.firstMonth) return 'futura';
  if (m > lastMonthOf(inst)) return 'terminada';
  return 'ativa';
}

/** Quanto falta pagar a partir do mês M (inclusive). */
export function installmentRemaining(inst, m) {
  if (inst.settled) return { count: 0, cents: 0 };
  const start = Math.max(0, monthDiff(inst.firstMonth, m));
  let cents = 0;
  let count = 0;
  for (let i = start; i < inst.totalInstallments; i++) {
    cents += installmentAmount(inst, i);
    count++;
  }
  return { count, cents };
}

/** Gasto fixo conta no mês M se startMonth <= M e (endedMonth nulo ou M < endedMonth). */
export function fixedInMonth(f, m) {
  return f.startMonth <= m && (!f.endedMonth || m < f.endedMonth);
}

/** Cartões por chave, para achar o fechamento/vencimento da fatura. */
export const cardIndex = (cards) => Object.fromEntries((cards || []).map((c) => [c.key, c]));

/**
 * Mês em que uma compra feita em `dateIso` é PAGA.
 * Cartão com fatura (closingDay/dueDay): compra antes do dia do fechamento entra na fatura
 * que fecha neste mês; no dia do fechamento ou depois, na do mês seguinte. A fatura vence
 * no mesmo mês do fechamento se o vencimento for depois dele (ex.: fecha 3, vence 10), ou
 * no mês seguinte (ex.: fecha 25, vence 5).
 * Sem fatura (Pix, dinheiro, débito): o próprio mês da compra.
 */
export function billMonth(card, dateIso) {
  const m = dateIso.slice(0, 7);
  if (!card || !card.closingDay) return m;
  const day = Number(dateIso.slice(8, 10));
  const closing = day < card.closingDay ? m : addMonths(m, 1);
  return card.dueDay && card.dueDay > card.closingDay ? closing : addMonths(closing, 1);
}

/**
 * Cartão de crédito sem dias de fechamento/vencimento: o app pergunta, a cada compra avulsa,
 * em qual mês ela é cobrada. Pix/dinheiro e cartões marcados como "sem fatura" nunca perguntam.
 */
export const needsBillQuestion = (card) => !!card && card.key !== 'pix' && card.credit !== false && !card.closingDay;

/**
 * Mês em que o avulso é pago: o escolhido na hora (billMonth do lançamento), senão o
 * calculado pela fatura do cartão; sem data, o mês informado (ex.: água e luz).
 */
export const expenseMonth = (e, cards) => (e.date ? (e.billMonth || billMonth(cards && cards[e.card], e.date)) : e.month);
export const expenseInMonth = (e, m, cards) => expenseMonth(e, cards) === m;

// ---------- Lançamentos repetidos ----------

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Procura um lançamento já existente que pareça o mesmo que `item`.
 * Avulso: mesma descrição + valor no mesmo mês, ou mesmo valor + data + cartão.
 * Parcelado: mesma descrição + nº de parcelas + valor (total ou da parcela).
 * Fixo ativo: mesma descrição, ou mesmo valor + cartão + vencimento.
 */
export function findDuplicate(kind, item, data, excludeId = null) {
  const same = (a, b) => norm(a) && norm(a) === norm(b);
  const list = (data && data[kind]) || [];
  if (kind === 'expenses') {
    const ym = (e) => (e.date ? e.date.slice(0, 7) : e.month);
    return list.find((e) => e.id !== excludeId && e.amountCents === item.amountCents && (
      (same(e.description, item.description) && ym(e) === ym(item)) ||
      (item.date && e.date === item.date && e.card === item.card))) || null;
  }
  if (kind === 'installments') {
    return list.find((i) => i.id !== excludeId && !i.settled && same(i.description, item.description) &&
      i.totalInstallments === item.totalInstallments &&
      (i.totalCents === item.totalCents || i.installmentCents === item.installmentCents)) || null;
  }
  if (kind === 'fixedBills') {
    return list.find((f) => f.id !== excludeId && !f.endedMonth && (
      same(f.description, item.description) ||
      (f.amountCents === item.amountCents && f.card === item.card && f.dueDay && f.dueDay === item.dueDay))) || null;
  }
  return null;
}

function personMatches(itemPerson, filter) {
  return !filter || itemPerson === filter;
}

/**
 * Resumo do mês. `person` = null (todos) ou 'guilherme' | 'flavia'.
 * Fixos do "Casal" entram no geral, mas não no individual.
 */
export function monthSummary(data, m, person = null) {
  const fixed = data.fixedBills
    .filter((f) => fixedInMonth(f, m) && personMatches(f.person, person))
    .map((f) => ({ kind: 'fixo', item: f, amount: f.amountCents, paid: (f.paidMonths || []).includes(m) }))
    .sort((a, b) => (a.item.dueDay || 99) - (b.item.dueDay || 99) || a.item.description.localeCompare(b.item.description));

  const inst = [];
  for (const i of data.installments) {
    if (!personMatches(i.person, person)) continue;
    const hit = installmentInMonth(i, m);
    if (hit) inst.push({ kind: 'parcela', item: i, amount: hit.amount, number: hit.number });
  }
  inst.sort((a, b) => a.item.description.localeCompare(b.item.description));

  const cards = cardIndex(data.cards);
  const avulsos = data.expenses
    .filter((e) => expenseInMonth(e, m, cards) && personMatches(e.person, person))
    .map((e) => ({ kind: 'avulso', item: e, amount: e.amountCents }))
    .sort((a, b) => (b.item.date || '').localeCompare(a.item.date || ''));

  const sum = (arr) => arr.reduce((s, r) => s + r.amount, 0);
  const totals = { fixed: sum(fixed), inst: sum(inst), avulso: sum(avulsos) };
  totals.total = totals.fixed + totals.inst + totals.avulso;

  const activeKeys = data.cards && data.cards.length
    ? data.cards.filter((c) => !c.archived).map((c) => c.key)
    : CARDS.map((c) => c.id);
  const byCard = Object.fromEntries(activeKeys.map((k) => [k, 0]));
  for (const r of [...fixed, ...inst, ...avulsos]) {
    byCard[r.item.card] = (byCard[r.item.card] || 0) + r.amount;
  }

  let casalFixed = 0;
  if (person) {
    casalFixed = data.fixedBills
      .filter((f) => f.person === 'casal' && fixedInMonth(f, m))
      .reduce((s, f) => s + f.amountCents, 0);
  }

  return { fixed, inst, avulsos, totals, byCard, casalFixed };
}

/**
 * Salário do mês M: o lançado para M; se não houver, o último anterior
 * marcado para repetir. Retorna { amountCents, own: lançado no próprio mês } ou null.
 */
export function incomeFor(incomes, m) {
  const exact = (incomes || []).find((i) => i.month === m);
  if (exact) return { amountCents: exact.amountCents, own: true, record: exact };
  const prev = (incomes || []).filter((i) => i.month < m && i.recurring)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  return prev ? { amountCents: prev.amountCents, own: false, record: prev } : null;
}

/** Fixos, parcelas e faturas de cartão já comprometidos nos próximos `count` meses após `from`. */
export function upcoming(data, from, count = 6, person = null) {
  const rows = [];
  const cards = cardIndex(data.cards);
  for (let k = 1; k <= count; k++) {
    const m = addMonths(from, k);
    const fixed = data.fixedBills
      .filter((f) => fixedInMonth(f, m) && personMatches(f.person, person))
      .reduce((s, f) => s + f.amountCents, 0);
    let inst = 0;
    let instCount = 0;
    for (const i of data.installments) {
      if (!personMatches(i.person, person)) continue;
      const hit = installmentInMonth(i, m);
      if (hit) { inst += hit.amount; instCount++; }
    }
    // compras no cartão feitas antes, mas que caem na fatura deste mês
    const avulso = data.expenses
      .filter((e) => expenseInMonth(e, m, cards) && personMatches(e.person, person))
      .reduce((s, e) => s + e.amountCents, 0);
    rows.push({ month: m, fixed, inst, instCount, avulso, total: fixed + inst + avulso });
  }
  return rows;
}
