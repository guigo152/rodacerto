// Cérebro do robô de WhatsApp: recebe o texto da mensagem e devolve a resposta,
// o lançamento a gravar (se estiver completo) e a pergunta pendente (se faltar algo).
// Usa o mesmo entendedor de frases do app ("Lançar por áudio") e nunca inventa dados:
// o que faltar é perguntado.
//
// Sem acesso a banco ou rede: quem chama (index.ts) grava e envia.

import { parsePhrase, matchCard, fold } from '../../../js/parser.js';
import { CATEGORIES, currentMonth, monthLabel, dateLabel, findDuplicate, isCardPayment, addMonths } from '../../../js/calc.js';

const brl = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pad = (s) => ` ${fold(String(s)).replace(/[^a-z0-9,. ]/g, ' ').replace(/\s+/g, ' ').trim()} `;

export const HELP = [
  'Oi! Me mande seus gastos em uma frase. Exemplos:',
  '• *mercado 230,50 no nubank*',
  '• *tênis 450 em 3x no sicredi*',
  '• *netflix 55,90 por mês no nubank*',
  '• *conta de luz 180 sem data no pix*',
  '• *farmácia 32 ontem no pix*',
  '',
  'Se faltar alguma informação, eu pergunto.',
  'Responda *desfazer* para apagar o último lançamento.',
].join('\n');

/** Perguntas, na ordem em que são feitas. */
/** Ajuda curta para a Siri (sem listas nem formatação). */
export const HELP_VOICE = 'Diga o gasto em uma frase, por exemplo: mercado 230 reais no Nubank, ou tênis 450 em 3 vezes no Sicredi. Se faltar alguma informação, eu pergunto.';

const say = (name) => String(name).replace(/\s*\/\s*/g, ' e ');
const listOu = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ou ${xs[xs.length - 1]}` : xs.join(''));
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const spokenDate = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d} de ${MONTHS_FULL[m - 1]}`; };
const spokenMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS_FULL[m - 1]} de ${y}`; };

/** Índices (0-11) do mês da compra e do seguinte. */
function billOptions(p) {
  const m0 = p.date.slice(0, 7);
  return [Number(m0.slice(5)) - 1, Number(addMonths(m0, 1).slice(5)) - 1];
}

const ASK_ORDER = ['amount', 'description', 'installments', 'card', 'category'];

function missingOf(p) {
  const out = [];
  if (!(p.amountCents > 0)) out.push('amount');
  if (!p.description) out.push('description');
  if (p.type === 'parcelado' && !(p.installments > 1)) out.push('installments');
  if (!p.card) out.push('card');
  if (!p.category) out.push('category');
  return ASK_ORDER.filter((k) => out.includes(k));
}

function question(ask, p, cards, voice = false) {
  if (voice) {
    switch (ask) {
      case 'amount': return `Qual o valor${p.description ? ` de ${p.description}` : ''}?`;
      case 'description': return `O que foi esse gasto de ${brl(p.amountCents)}?`;
      case 'installments': return 'Em quantas parcelas?';
      case 'confirmDup': return 'Quer lançar mesmo assim? Diga sim ou não.';
      case 'bill': { const [a, b] = billOptions(p); return `No crédito, cai em ${MONTHS_FULL[a]} ou em ${MONTHS_FULL[b]}?`; }
      case 'pay': { const [a, b] = billOptions(p); return `Foi no débito ou no crédito? Se foi no crédito, diga o mês em que cai: ${MONTHS_FULL[a]} ou ${MONTHS_FULL[b]}?`; }
      case 'card': return `${p.type === 'fixo' ? 'Paga com o quê' : 'Em qual cartão'}? ${listOu(cards.map((c) => say(c.name)))}?`;
      case 'category': return 'Qual a categoria? Por exemplo: mercado, alimentação, contas, transporte, lazer ou outros?';
      default: return '';
    }
  }
  switch (ask) {
    case 'amount': return `Qual o valor${p.description ? ` de *${p.description}*` : ''}?${p.type === 'parcelado' ? ' (total da compra, ou diga "parcela de 50")' : ''}`;
    case 'description': return `O que foi esse gasto de ${brl(p.amountCents)}? (ex.: mercado, farmácia)`;
    case 'installments': return 'Em quantas parcelas? (ex.: 10)';
    case 'confirmDup': return 'Quer lançar mesmo assim? Responda *sim* ou *não*.';
    case 'bill': { const [a, b] = billOptions(p); return `No crédito, em qual mês cai? Responda *${MONTHS_FULL[a]}* (mês da compra) ou *${MONTHS_FULL[b]}* (próximo mês).`; }
    case 'pay': { const [a, b] = billOptions(p); return `Foi no *débito* ou no *crédito*?\nSe foi crédito, responda o mês em que cai: *${MONTHS_FULL[a]}* (mês da compra) ou *${MONTHS_FULL[b]}* (próximo mês).`; }
    case 'card': return [`${p.type === 'fixo' ? 'Paga com o quê' : 'Em qual cartão'}? Responda o número ou o nome:`,
      ...cards.map((c, i) => `${i + 1}. ${c.name}`)].join('\n');
    case 'category': return ['Qual a categoria? Responda o número ou o nome:',
      CATEGORIES.map((c, i) => `${i + 1}. ${c}`).join('  ')].join('\n');
    default: return '';
  }
}

/** Valor em reais escrito na resposta (ex.: "180", "R$ 55,90", "1.200"). */
function readAmount(text) {
  const parsed = parsePhrase(`gasto ${text}`, {});
  return parsed.amountCents > 0 ? parsed.amountCents : null;
}

function pickNumbered(text, list) {
  const m = text.trim().match(/^(\d{1,2})[.)]?$/);
  if (m) { const i = Number(m[1]) - 1; return i >= 0 && i < list.length ? list[i] : null; }
  return null;
}

function readCategory(text) {
  const byNum = pickNumbered(text, CATEGORIES);
  if (byNum) return byNum;
  const t = fold(text).trim();
  if (t.length < 3) return null;
  return CATEGORIES.find((c) => fold(c) === t) || CATEGORIES.find((c) => fold(c).startsWith(t.slice(0, 4))) || null;
}

/** Aplica a resposta a uma pergunta pendente. Devolve true se entendeu. */
function answer(ask, text, p, cards) {
  if (ask === 'amount') {
    const v = readAmount(text);
    if (!v) return false;
    p.amountCents = v;
    if (p.type === 'parcelado' && /\bparcela/.test(fold(text))) p.amountKind = 'parcela';
    return true;
  }
  if (ask === 'description') {
    const d = text.trim().replace(/^(foi|era|com|de|no|na)\s+/i, '');
    if (!d || /^\d/.test(d)) return false;
    p.description = d.charAt(0).toUpperCase() + d.slice(1);
    return true;
  }
  if (ask === 'installments') {
    const m = fold(text).match(/(\d{1,3})/);
    if (!m || Number(m[1]) < 2) return false;
    p.installments = Number(m[1]);
    return true;
  }
  if (ask === 'card') {
    const c = pickNumbered(text, cards);
    const key = c ? c.key : matchCard(pad(text), cards);
    if (!key) return false;
    p.card = key;
    return true;
  }
  if (ask === 'pay') {
    const t = fold(text);
    if (/\bdebito\b/.test(t)) { p.payDebit = true; return true; }
    if (answer('bill', text, p, cards)) return true; // "janeiro", "crédito janeiro", "próximo"
    if (/\bcredito\b/.test(t)) { p.payCredit = true; return true; } // pergunta o mês em seguida
    return false;
  }
  if (ask === 'bill') {
    const t = fold(text);
    const m0 = p.date.slice(0, 7);
    const m1 = addMonths(m0, 1);
    const [a, b] = billOptions(p);
    const n0 = fold(MONTHS_FULL[a]); const n1 = fold(MONTHS_FULL[b]);
    if (t.includes(n1) || /\b(proxim[oa]|seguinte|que vem|depois|2)\b/.test(t)) p.billMonth = m1;
    else if (t.includes(n0) || /\b(atual|este|esse|mesmo|deste|desse|agora|1)\b/.test(t)) p.billMonth = m0;
    else return false;
    return true;
  }
  if (ask === 'confirmDup') {
    if (!/^(sim|s|pode|pode sim|lanca|lancar|lanca sim|confirmo|confirma|isso|claro|ok|quero)$/.test(fold(text).replace(/[!.]+$/, '').trim())) return false;
    p.dupOk = true;
    return true;
  }
  if (ask === 'category') {
    const c = readCategory(text);
    if (!c) return false;
    p.category = c;
    return true;
  }
  return false;
}

/** Converte a frase interpretada no registro a gravar. */
export function toRecord(p, now) {
  const base = { description: p.description, category: p.category, card: p.card };
  if (p.type === 'parcelado') {
    const n = p.installments;
    const v = p.amountCents;
    const amounts = p.amountKind === 'parcela'
      ? { installmentCents: v, totalCents: v * n }
      : { installmentCents: Math.round(v / n), totalCents: v };
    const firstMonth = p.firstMonth;
    return { kind: 'installments', item: { ...base, ...amounts, totalInstallments: n, firstMonth, settled: false, settledMonth: null } };
  }
  if (p.type === 'fixo') {
    return { kind: 'fixedBills', item: { ...base, amountCents: p.amountCents, dueDay: p.dueDay || null, startMonth: currentMonth(now), endedMonth: null, active: true, paidMonths: [] } };
  }
  return { kind: 'expenses', item: { ...base, amountCents: p.amountCents, date: p.noDate ? null : p.date, month: p.noDate ? currentMonth(now) : null, billMonth: p.noDate ? null : (p.billMonth || null) } };
}

/** Texto de confirmação para o que foi gravado. */
export function describeRecord({ kind, item }, cards, voice = false) {
  const cardObj = cards.find((c) => c.key === item.card);
  const cardName = (cardObj || { name: item.card }).name;
  const card = cardName;
  if (voice) {
    const card = say(cardName);
    if (kind === 'installments') {
      return `Lancei o parcelado ${item.description}: ${item.totalInstallments} vezes de ${brl(item.installmentCents)}, total de ${brl(item.totalCents)}, no ${card}, começando em ${spokenMonth(item.firstMonth)}.`;
    }
    if (kind === 'fixedBills') return `Lancei o gasto fixo ${item.description}: ${brl(item.amountCents)} por mês, no ${card}.`;
    const billTxt = item.billMonth
      ? `, no crédito${item.billMonth !== item.date.slice(0, 7) ? `, contando em ${spokenMonth(item.billMonth)}` : ''}`
      : item.date && isCardPayment(cardObj) ? ', no débito' : '';
    return `Lancei ${item.description}: ${brl(item.amountCents)}, no ${card}, categoria ${item.category}, ${item.date ? `em ${spokenDate(item.date)}` : `sem data, em ${spokenMonth(item.month)}`}${billTxt}.`;
  }
  if (kind === 'installments') {
    const last = item.totalCents - item.installmentCents * (item.totalInstallments - 1);
    const lastTxt = last !== item.installmentCents && last > 0 ? ` (última de ${brl(last)})` : '';
    return `✅ Parcelado: *${item.description}*\n${item.totalInstallments}x de ${brl(item.installmentCents)}${lastTxt} = ${brl(item.totalCents)}\n${card} · ${item.category} · 1ª parcela em ${monthLabel(item.firstMonth, { short: true })}`;
  }
  if (kind === 'fixedBills') {
    return `✅ Gasto fixo: *${item.description}* — ${brl(item.amountCents)} por mês\n${card} · ${item.category}${item.dueDay ? ` · vence dia ${item.dueDay}` : ''}`;
  }
  const when = (item.date ? dateLabel(item.date) : `sem data (${monthLabel(item.month, { short: true })})`) +
    (item.billMonth ? ` · crédito${item.billMonth !== item.date.slice(0, 7) ? ` · conta em ${monthLabel(item.billMonth, { short: true })}` : ''}`
      : item.date && isCardPayment(cardObj) ? ' · débito' : '');
  return `✅ Lançado: *${item.description}* — ${brl(item.amountCents)}\n${card} · ${item.category} · ${when}`;
}

const UNDO_RX = /^(desfazer|desfaz|apagar|apaga|apague|excluir|remover)( (o )?ultimo( lancamento)?)?$/;
const CANCEL_RX = /^(cancelar|cancela|deixa|esquece|nao)$/;
const HELP_RX = /^(oi|ola|ajuda|help|menu|\?|bom dia|boa tarde|boa noite|como funciona)$/;

/**
 * @param {{ text: string, cards: {key:string,name:string}[], pending: null|{p:object, ask:string}, now: Date }} input
 * @returns {{ reply: string, save?: {kind:string,item:object}, undo?: boolean, pending: null|{p:object, ask:string} }}
 */
export function handleMessage({ text, cards, pending, now, voice = false, existing = null }) {
  const help = voice ? HELP_VOICE : HELP;
  const clean = String(text || '').trim();
  const f = fold(clean).replace(/[!.?]+$/, '').trim();
  if (!clean) return { reply: help, pending };
  if (UNDO_RX.test(f)) return { undo: true, reply: '', pending: null };
  if (HELP_RX.test(f)) return { reply: help, pending };
  if (CANCEL_RX.test(f)) return { reply: pending ? 'Ok, cancelei esse lançamento.' : 'Nada para cancelar.', pending: null };

  let p;
  if (pending) {
    // Uma frase completa (descrição + valor) é um gasto novo, não a resposta da pergunta.
    const fresh = parse(clean, cards, now);
    // Também é novo: "geladeira parcelado no sicredi" (coisa + cartão) quando o robô esperava só o cartão.
    const thingPlusCard = fresh.card && fresh.description && !matchCard(pad(fresh.description), cards);
    const isNew = pending.ask !== 'amount' && !/^\d/.test(clean) &&
      ((fresh.amountCents > 0 && fresh.description) || thingPlusCard);
    if (isNew) p = fresh;
    else {
      p = pending.p;
      if (!answer(pending.ask, clean, p, cards)) {
        return { reply: voice ? `Não entendi. ${question(pending.ask, p, cards, true)} Ou diga cancelar.` : `Não entendi. ${question(pending.ask, p, cards)}\n\n(ou mande *cancelar*)`, pending };
      }
    }
  } else {
    p = parse(clean, cards, now);
    if (!(p.amountCents > 0) && !p.description) return { reply: `Não entendi esse gasto.${voice ? ' ' : '\n\n'}${help}`, pending: null };
  }

  const missing = missingOf(p);
  if (missing.length) {
    if (missing[0] === 'card' && !cards.length) return { reply: 'Você ainda não tem cartões cadastrados. Abra o app, Menu, Meus cartões.', pending: null };
    return { reply: question(missing[0], p, cards, voice), pending: { p, ask: missing[0] } };
  }
  const cardObj = cards.find((c) => c.key === p.card);
  if (p.type === 'avulso' && !p.noDate && !p.billMonth && !p.payDebit && isCardPayment(cardObj)) {
    // Débito: mês da compra. Crédito: sempre pergunta o mês em que cai.
    const debitDefault = cardObj.credit === false && !p.payCredit;
    if (!debitDefault) {
      const ask = p.payCredit ? 'bill' : 'pay';
      return { reply: question(ask, p, cards, voice), pending: { p, ask } };
    }
  }
  const rec = toRecord(p, now);
  const dup = !p.dupOk && existing ? findDuplicate(rec.kind, rec.item, existing) : null;
  if (dup) {
    const what = describeExisting(rec.kind, dup, cards, voice);
    return {
      reply: voice ? `Parece repetido: já existe ${what}. Quer lançar mesmo assim? Diga sim ou não.`
        : `⚠️ Parece repetido. Já existe:\n${what}\n\nQuer lançar mesmo assim? Responda *sim* ou *não*.`,
      pending: { p, ask: 'confirmDup' },
    };
  }
  return { save: rec, reply: voice ? `${describeRecord(rec, cards, true)} Para apagar, diga desfazer.` : `${describeRecord(rec, cards)}\n\nResponda *desfazer* para apagar.`, pending: null };
}

function describeExisting(kind, it, cards, voice) {
  const card = (cards.find((c) => c.key === it.card) || { name: it.card }).name;
  const cardTxt = voice ? say(card) : card;
  if (kind === 'installments') return `${it.description}, ${it.totalInstallments} vezes de ${brl(it.installmentCents)}, no ${cardTxt}`;
  if (kind === 'fixedBills') return `${it.description}, ${brl(it.amountCents)} por mês, no ${cardTxt}`;
  const when = it.date ? (voice ? `em ${spokenDate(it.date)}` : dateLabel(it.date)) : (voice ? `sem data, em ${spokenMonth(it.month)}` : `sem data (${monthLabel(it.month, { short: true })})`);
  return voice ? `${it.description} de ${brl(it.amountCents)} ${when}, no ${cardTxt}` : `${it.description} — ${brl(it.amountCents)} — ${when} — ${cardTxt}`;
}

function parse(text, cards, now) {
  const noDate = /\bsem data\b/.test(fold(text));
  const t = noDate ? text.replace(/\bsem data\b/i, ' ') : text;
  const p = parsePhrase(t, { me: 'eu', now, cards });
  // "parcelado" sem dizer em quantas vezes: é parcelado, e o robô pergunta as parcelas
  if (p.type === 'avulso' && /\bparcelad[oa]\b|\bparcelei\b|\bvezes\b/.test(fold(t))) p.type = 'parcelado';
  // Sem cartão dito na frase, "no débito"/"dinheiro" etc. já são tratados pelo matchCard.
  return { type: p.type, description: p.description, amountCents: p.amountCents, amountKind: p.amountKind,
    installments: p.installments, currentInstallment: p.currentInstallment, firstMonth: p.firstMonth, card: p.card, category: p.category,
    date: p.date, dueDay: p.dueDay, noDate: noDate && p.type === 'avulso',
    payDebit: /\bdebito\b/.test(fold(t)), payCredit: /\bcredito\b/.test(fold(t)) };
}
