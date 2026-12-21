// Parte comum do robô (WhatsApp e Siri): dado o dono da conta e o texto, interpreta,
// grava ou pergunta o que falta, e devolve a resposta. O estado da conversa (pergunta
// pendente e último lançamento, para "desfazer") fica na tabela do canal.

import { handleMessage } from './bot.js';

const TABLE: Record<string, string> = { expenses: 'expenses', installments: 'installments', fixedBills: 'fixed_bills' };
const PENDING_MINUTES = 30;
const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const snakeRow = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [toSnake(k), v]));

/** Data e hora de Brasília (a função roda em UTC). */
export function brNow(): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return new Date(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'));
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

const toCamel = (k: string) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const camelRow = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [toCamel(k), v]));

/** Lançamentos recentes da conta, para avisar quando um novo parecer repetido. */
// deno-lint-ignore no-explicit-any
async function loadExisting(sb: any, owner: string) {
  const since = new Date(Date.now() - 62 * 86_400_000).toISOString().slice(0, 10);
  const [e1, e2, i, f] = await Promise.all([
    sb.from('expenses').select('id,description,amount_cents,date,month,card').eq('owner', owner).gte('date', since),
    sb.from('expenses').select('id,description,amount_cents,date,month,card').eq('owner', owner).is('date', null),
    sb.from('installments').select('id,description,total_cents,installment_cents,total_installments,first_month,card,settled').eq('owner', owner).eq('settled', false),
    sb.from('fixed_bills').select('id,description,amount_cents,card,due_day,ended_month').eq('owner', owner).is('ended_month', null),
  ]);
  const rows = (r: { data: Record<string, unknown>[] | null }) => (r.data ?? []).map(camelRow);
  return { expenses: [...rows(e1), ...rows(e2)], installments: rows(i), fixedBills: rows(f) };
}

type State = { pending: unknown; pending_at: string | null; last_kind: string | null; last_id: string | null };

/**
 * @param stateTable tabela com as colunas pending, pending_at, last_kind, last_id e user_id
 * @param state linha atual dessa tabela para o dono
 */
// deno-lint-ignore no-explicit-any
export async function converse(sb: any, opts: { owner: string; text: string; stateTable: string; state: State; voice?: boolean }): Promise<string> {
  const { owner, text, stateTable, state, voice = false } = opts;
  const saveState = (patch: Record<string, unknown>) => sb.from(stateTable).update(patch).eq('user_id', owner);

  const { data: profile } = await sb.from('profiles').select('status').eq('user_id', owner).maybeSingle();
  if (!profile || profile.status !== 'ativo') return 'Sua conta está bloqueada. Fale com o administrador.';

  const { data: cardRows } = await sb.from('cards').select('key,name,position,closing_day,due_day,credit').eq('owner', owner).eq('archived', false).order('position');
  const cards = (cardRows ?? []).map((c: any) => ({ key: c.key, name: c.name, closingDay: c.closing_day, dueDay: c.due_day, credit: c.credit }));
  const fresh = state.pending_at && Date.now() - new Date(state.pending_at).getTime() < PENDING_MINUTES * 60_000;
  const existing = await loadExisting(sb, owner);
  const res = handleMessage({ text, cards, pending: fresh ? state.pending : null, now: brNow(), voice, existing });

  if (res.undo) {
    let reply = 'Não há lançamento recente para desfazer.';
    if (state.last_kind && state.last_id && TABLE[state.last_kind]) {
      const { data: gone } = await sb.from(TABLE[state.last_kind]).delete().eq('id', state.last_id).eq('owner', owner).select('description');
      if (gone && gone.length) reply = voice ? `Apaguei ${gone[0].description}.` : `🗑️ Apaguei: *${gone[0].description}*`;
    }
    await saveState({ pending: null, pending_at: null, last_kind: null, last_id: null });
    return reply;
  }

  if (res.save) {
    const row = { ...snakeRow(res.save.item), owner };
    const { data: saved, error } = await sb.from(TABLE[res.save.kind]).insert(row).select('id').single();
    if (error) { console.error(error); return 'Não consegui salvar agora. Tente de novo em instantes.'; }
    await saveState({ pending: null, pending_at: null, last_kind: res.save.kind, last_id: saved.id });
    return res.reply;
  }

  await saveState({ pending: res.pending, pending_at: res.pending ? new Date().toISOString() : null });
  return res.reply;
}
