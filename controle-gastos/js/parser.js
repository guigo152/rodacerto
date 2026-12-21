// Interpreta uma frase falada ou digitada e devolve os campos de um lançamento.
// Nunca inventa: o que não for identificado vai para `missing`.

import { CATEGORIES, addMonths, currentMonth, today as todayIso } from './calc.js';

/** Remove acentos mantendo o mesmo comprimento, para cortar o texto original. */
export function fold(s) {
  let out = '';
  for (const ch of s.toLowerCase()) out += ch.normalize('NFD')[0];
  return out;
}

// ---------- Números por extenso -> dígitos ----------

const UNITS = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
  sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14,
  catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70,
  oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200,
  trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600,
  setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800,
  novecentos: 900, novecentas: 900,
};

function wordsToDigits(text) {
  const tokens = text.split(/(\s+)/);
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const w = tokens[i];
    if (!(w in UNITS) && w !== 'mil') { out.push(w); i++; continue; }
    // "um/uma" sozinho é artigo ("um tênis"), não número
    if ((w === 'um' || w === 'uma')) {
      const next = tokens[i + 2];
      if (next !== 'mil' && next !== 'e') { out.push(w); i++; continue; }
    }
    let total = 0;
    let group = 0;
    let j = i;
    let lastNumIdx = i;
    while (j < tokens.length) {
      const t = tokens[j];
      if (t in UNITS) { group += UNITS[t]; lastNumIdx = j; j += 2; continue; }
      if (t === 'mil') { total += (group || 1) * 1000; group = 0; lastNumIdx = j; j += 2; continue; }
      if (t === 'e' && (tokens[j + 2] in UNITS || tokens[j + 2] === 'mil')) { j += 2; continue; }
      break;
    }
    out.push(String(total + group));
    i = lastNumIdx + 1;
  }
  return out.join('');
}

// ---------- Dicionários ----------

const CARD_RULES = [
  ['sicredi', /\bsicredi\b|\bsicred\b/],
  ['amazon', /\bamazon\b|\bamazonas?\b/],
  ['bb', /\bbanco do brasil\b|\bbb\b|\bourocard\b|\bbe be\b/],
  ['pix', /\bpix\b|\bdinheiro\b|\bdebito\b|\ba vista em especie\b|\bespecie\b/],
];

const CATEGORY_RULES = [
  ['Mercado', /\bmercado\b|supermercado|\bfeira\b|atacad|hortifruti|acougue|padaria/],
  ['Alimentação', /restaurante|lanche|\bifood\b|pizza|hamburguer|almoco|jantar|cafe\b|\bcomida\b|delivery|sorvete|marmita/],
  ['Combustível', /gasolina|combustivel|etanol|alcool|diesel|abasteci|posto\b/],
  ['Transporte', /\buber\b|\b99 ?(pop|taxi)\b|corrida|onibus|estacionamento|pedagio|metro\b|taxi|mecanico|oficina|pneu|ipva|seguro do carro/],
  ['Moradia', /aluguel|condominio|financiamento da casa|prestacao da casa|\biptu\b/],
  ['Contas', /\bluz\b|energia|\bagua\b|internet|telefone|conta d[oe] celular|plano d[oe] celular|\bgas\b|conta de|fatura/],
  ['Saúde', /farmacia|remedio|medic|consulta|dentista|exame|plano de saude|hospital|academia|unimed/],
  ['Educação', /escola|faculdade|curso|livro|material escolar|mensalidade da escola/],
  ['Assinaturas', /netflix|spotify|disney|prime video|amazon prime|youtube premium|globoplay|max\b|hbo|assinatura|icloud|deezer|apple/],
  ['Lazer', /cinema|show\b|ingresso|\bbar\b|cerveja|balada|passeio|parque|jogo|festa/],
  ['Vestuário', /tenis|\bbota\b|roupa|camis|calca|sapato|vestido|bermuda|blusa|jaqueta|chinelo|bolsa\b|cueca|meia\b/],
  ['Casa', /movel|moveis|sofa|geladeira|fogao|microondas|panela|decoracao|cama\b|colchao|eletrodomestico|lavadora|maquina de lavar/],
  ['Pets', /\bpet\b|racao|veterinari|cachorro|gato\b|banho e tosa/],
  ['Beleza', /cabelo|salao|manicure|unha|barbeiro|perfume|maquiagem|cosmetic|estetica/],
  ['Presentes', /presente|aniversario/],
  ['Viagem', /viagem|hotel|passagem|pousada|airbnb|hospedagem/],
  ['Compras', /celular|iphone|notebook|fone|eletronico|tv\b|televisao|shopee|shein|mercado livre|magalu|loja/],
];

const FIXED_RX = /\b(fix[oa]s?|todo mes|todos os meses|mensal(mente)?|mensalidade|por mes|assinatura|conta fixa|recorrente)\b/;
const FIRST_PERSON_RX = /\b(eu|comprei|gastei|paguei|assinei|parcelei|abasteci|fiz|peguei|meu|minha)\b/;

// Trechos que encerram a descrição
const NUMWORD = '(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent|trezent|quatrocent|quinhent|seiscent|setecent|oitocent|novecent|mil)';
const STOP_RX = new RegExp(String.raw`\s(?:de|por)\s+${NUMWORD}|` + /\s(de\s+r\$|de\s+\d|por\s+\d|por\s+r\$|r\$|\d|parcelad|parcela|em\s+\d|no\s+cart|no\s+credito|no\s+debito|no\s+pix|pelo\s+pix|via\s+pix|no\s+sicred|na\s+amazon|no\s+cartao|no\s+banco|no\s+bb|com\s+o\s+cart|com\s+cart|no\s+dinheiro|em\s+dinheiro|que\s+vence|vence|todo\s+mes|todo\s+dia|por\s+mes|mensal|fix[oa]\b|ontem|hoje|anteontem|dia\s+\d|pra\s+(o|a)\s+casa|categoria|,|\.|;)/.source);

const BUILTIN_ALIASES = Object.fromEntries(CARD_RULES);
const GENERIC_WORDS = new Set(['cartao', 'de', 'do', 'da', 'credito', 'debito', 'banco', 'conta', 'card']);

/** Acha o cartão falado entre os cartões da pessoa (por nome ou apelido conhecido). */
export function matchCard(fn, cards) {
  if (!cards) {
    for (const [id, rx] of CARD_RULES) if (rx.test(fn)) return id;
    return null;
  }
  // O nome completo do cartão vale mais que apelidos genéricos ("débito itaú" ≠ Pix)
  for (const c of cards) {
    const name = fold(c.name).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (name && fn.includes(` ${name} `)) return c.key;
  }
  for (const c of cards) {
    if (BUILTIN_ALIASES[c.key] && BUILTIN_ALIASES[c.key].test(fn)) return c.key;
  }
  for (const c of cards) {
    const words = fold(c.name).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w));
    if (words.some((w) => new RegExp(`\\b${w}\\b`).test(fn))) return c.key;
  }
  return null;
}

// ---------- Interpretação ----------

export function parsePhrase(raw, { me = null, now = new Date(), cards = null } = {}) {
  const original = ` ${raw.trim().replace(/\s+/g, ' ')} `;
  let f = fold(original);
  // número por extenso -> dígitos (só para extrair valores; não usado para cortar o original)
  const fn = ` ${wordsToDigits(f.trim().replace(/([a-z])([,.;!?])/g, '$1 $2').replace(/(\d)\s*x\b/g, '$1x'))} `
    .replace(/(\d)\s+reais\s+e\s+(\d{1,2})\s+centavos/g, '$1,$2 reais');

  const result = {
    type: 'avulso',
    description: '',
    amountCents: null,
    amountKind: 'total',
    installments: null,
    currentInstallment: null,
    firstMonth: currentMonth(now),
    card: null,
    category: null,
    person: null,
    date: todayIso(now),
    dueDay: null,
    missing: [],
    notes: [],
  };

  // --- parcelas ---
  let m;
  if ((m = fn.match(/parcela\s+(\d{1,2})\s*(?:de|\/)\s*(\d{1,3})/))) {
    result.currentInstallment = Number(m[1]);
    result.installments = Number(m[2]);
  }
  if (!result.installments && (m = fn.match(/(\d{1,3})\s*(?:x\b|vezes\b|parcelas\b|prestacoes\b|meses\b)/))) {
    result.installments = Number(m[1]);
  }
  if (!result.installments && (m = fn.match(/parcelad[oa]\s+em\s+(\d{1,3})/))) {
    result.installments = Number(m[1]);
  }
  if (!result.currentInstallment) {
    if ((m = fn.match(/(?:to|tou|estou|esta|ta)\s+na\s+(\d{1,3})\s*(?:a|ª|o)?\s*parcela/)) ||
        (m = fn.match(/na\s+parcela\s+(\d{1,3})/)) ||
        (m = fn.match(/(\d{1,3})\s*(?:a|ª)\s+parcela/))) {
      result.currentInstallment = Number(m[1]);
    } else if ((m = fn.match(/(?:ja\s+)?paguei\s+(\d{1,3})\s*(?:parcelas)?/)) && /ja\s+paguei/.test(fn)) {
      result.currentInstallment = Number(m[1]) + 1;
    }
  }
  if (result.installments && result.installments > 1) result.type = 'parcelado';
  else if (FIXED_RX.test(fn)) result.type = 'fixo';
  if (result.type === 'parcelado' && result.currentInstallment) {
    if (result.currentInstallment > result.installments) {
      result.notes.push(`Parcela atual (${result.currentInstallment}) maior que o total; confira.`);
    } else {
      result.firstMonth = addMonths(currentMonth(now), -(result.currentInstallment - 1));
    }
  }

  // --- vencimento (fixo) e data (avulso) ---
  if ((m = fn.match(/(?:vence|vencimento|todo dia|vencendo)\s+(?:no\s+)?(?:dia\s+)?(\d{1,2})\b/))) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) result.dueDay = d;
  }
  if (/\banteontem\b/.test(fn)) result.date = todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2));
  else if (/\bontem\b/.test(fn)) result.date = todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  else if (result.type === 'avulso' && (m = fn.match(/\bdia\s+(\d{1,2})\b/))) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) {
      const base = d > now.getDate() ? new Date(now.getFullYear(), now.getMonth() - 1, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      result.date = todayIso(new Date(base.getFullYear(), base.getMonth(), Math.min(d, lastDay)));
    }
  }

  // --- valor ---
  const money = [
    /r\$\s*(\d[\d.]*(?:,\d{1,2})?)/,
    /(\d[\d.]*(?:,\d{1,2})?)\s*(?:reais|real|conto|contos|pila|pilas)\b/,
    /(?:de|por|custou|deu|foi|valor(?: de)?|paguei|gastei)\s+(\d[\d.]*(?:,\d{1,2})?)(?!\s*(?:x\b|vezes|parcelas|prestacoes|meses|a\s+parcela|ª))/,
  ];
  let moneyMatch = null;
  for (const rx of money) {
    const mm = fn.match(rx);
    if (mm && !(result.dueDay && new RegExp(`dia\\s+${mm[1]}\\b`).test(fn))) { moneyMatch = mm; break; }
  }
  if (!moneyMatch) {
    // remove números que já têm outro papel (parcelas, dia, parcela atual) e pega o primeiro que sobrar
    const masked = fn
      .replace(/parcela\s+\d{1,3}\s*(?:de|\/)\s*\d{1,3}/g, (x) => ' '.repeat(x.length))
      .replace(/\d{1,3}\s*(?:x\b|vezes\b|parcelas\b|prestacoes\b|meses\b|a\s+parcela|ª)/g, (x) => ' '.repeat(x.length))
      .replace(/(?:dia|parcela|em)\s+\d{1,3}\b/g, (x) => ' '.repeat(x.length))
      .replace(/paguei\s+\d{1,3}\s+parcelas/g, (x) => ' '.repeat(x.length));
    const mm = masked.match(/(\d[\d.]*(?:,\d{1,2})?)/);
    if (mm) moneyMatch = mm;
  }
  if (moneyMatch) {
    let v = moneyMatch[1];
    if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
    else if (!v.includes(',') && /\.\d{1,2}$/.test(v)) v = v.replace('.', ',');
    result.amountCents = Math.round(Number(v.replace(/\./g, '').replace(',', '.')) * 100);
    const before = fn.slice(Math.max(0, moneyMatch.index - 30), moneyMatch.index);
    const after = fn.slice(moneyMatch.index + moneyMatch[0].length, moneyMatch.index + moneyMatch[0].length + 25);
    if (result.type === 'parcelado' &&
        (/parcelas?\s+de\s*$|prestac\w*\s+de\s*$|vezes\s+de\s*$|x\s+de\s*$/.test(before) ||
         /^\s*(por mes|cada|mensais|a parcela|por parcela)/.test(after))) {
      result.amountKind = 'parcela';
    }
  }

  // --- cartão ---
  result.card = matchCard(fn, cards);

  // --- pessoa ---
  const saysG = /\bguilherme\b|\bgui\b/.test(fn);
  const saysF = /\bflavia\b|\bflavinha\b|\bflavi\b/.test(fn);
  const saysCasal = /\bcasal\b|\bnos dois\b|\ba gente\b|\bnosso\b|\bnossa\b|\bnos\b|\bda casa\b|\bjuntos\b/.test(fn);
  if (saysG && !saysF) result.person = 'guilherme';
  else if (saysF && !saysG) result.person = 'flavia';
  else if (saysCasal && result.type === 'fixo') result.person = 'casal';
  else if (!saysG && !saysF && me && FIRST_PERSON_RX.test(fn)) result.person = me;

  // --- categoria ---
  for (const [cat, rx] of CATEGORY_RULES) if (rx.test(fn)) { result.category = cat; break; }
  if (/\bcategoria\s+(\w+)/.test(fn)) {
    const said = fn.match(/\bcategoria\s+(\w+)/)[1];
    const hit = CATEGORIES.find((c) => fold(c).startsWith(said.slice(0, 4)));
    if (hit) result.category = hit;
  }

  // --- descrição ---
  result.description = extractDescription(original, f);

  // --- o que falta ---
  if (!result.description) result.missing.push('descrição');
  if (result.amountCents == null || result.amountCents <= 0) result.missing.push('valor');
  if (result.type === 'parcelado' && !result.installments) result.missing.push('número de parcelas');
  if (!result.card) result.missing.push(result.type === 'fixo' ? 'forma de pagamento' : 'cartão');
  if (!result.person) result.missing.push(result.type === 'fixo' ? 'quem paga' : 'quem gastou');
  if (!result.category) result.missing.push('categoria');

  return result;
}

const LEAD_RX = /^\s*(?:(?:hoje|ontem|anteontem|olha|entao|bom|e|ai)\s+)*(?:(?:o|a)\s+)?(?:eu|guilherme|gui|flavia|flavinha|nos|a gente|o casal)?\s*(?:ja\s+)?(?:comprei|comprou|compramos|gastei|gastou|gastamos|paguei|pagou|pagamos|assinei|assinou|assinamos|parcelei|parcelou|peguei|pegou|fiz|fez|tem|temos|tenho|lanca|lancar|adiciona|adicionar|anota|anotar|coloca|registrar|registra)?\s*(?:um|uma|uns|umas|o|a|os|as|com|em|no|na|de)?\s+/;

function extractDescription(original, folded) {
  let start = 0;
  const lead = folded.match(LEAD_RX);
  if (lead) start = lead[0].length;
  const rest = folded.slice(start);
  const stop = (' ' + rest).search(STOP_RX);
  const end = stop >= 0 ? start + Math.max(0, stop - 1) : folded.length;
  let desc = original.slice(start, end).trim();
  if (!desc || /^\d/.test(desc) || new RegExp(`^${NUMWORD}\\b`, 'i').test(fold(desc))) {
    desc = descriptionAfterAmount(original, folded);
  }
  desc = desc.replace(/^(um|uma|uns|umas|o|a|os|as|de|do|da|com|no|na)\s+/i, '').replace(/\s+(de|do|da|no|na|em|com|e|pra|para)$/i, '').trim();
  if (/^(gasto|conta|compra|despesa)$/i.test(desc)) desc = '';
  if (!desc || /^\d/.test(desc)) return '';
  return desc[0].toUpperCase() + desc.slice(1);
}

/** Para frases como "gastei 89,50 no mercado": a descrição vem depois do valor. */
function descriptionAfterAmount(original, folded) {
  const amountRx = new RegExp(String.raw`(?:r\$\s*)?(?:\d[\d.,]*|${NUMWORD}\w*(?:\s+(?:e\s+)?${NUMWORD}\w*)*)\s*(?:reais|real|contos?|pilas?)?(?:\s+e\s+\S+\s+centavos)?`);
  const mm = folded.match(amountRx);
  if (!mm) return '';
  let start = mm.index + mm[0].length;
  const lead = folded.slice(start).match(/^\s*(?:,\s*)?(?:de|do|da|no|na|com|em|num|numa|pra|para)?\s*(?:um|uma|o|a)?\s+/);
  if (lead) start += lead[0].length;
  const rest = folded.slice(start);
  const stop = (' ' + rest).search(STOP_RX);
  const end = stop >= 0 ? start + Math.max(0, stop - 1) : folded.length;
  const desc = original.slice(start, end).trim();
  return /^\d/.test(desc) ? '' : desc;
}
