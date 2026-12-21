// Robô de WhatsApp do Controle de Gastos (Supabase Edge Function).
//
// A Meta (WhatsApp Business Platform) chama esta função a cada mensagem enviada ao número
// do robô. A função confere a assinatura da Meta, identifica a conta pelo número já
// vinculado (Ajustes → Conectar WhatsApp), interpreta o texto, grava e responde.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   WA_TOKEN            token de acesso permanente da Meta
//   WA_APP_SECRET       "App secret" do app da Meta (confere que a mensagem veio da Meta)
//   WA_PHONE_NUMBER_ID  identificação do número do robô
//   WA_VERIFY_TOKEN     texto combinado para a Meta validar o endereço (webhook)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { converse } from '../_shared/engine.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const GRAPH = `https://graph.facebook.com/${env('WA_GRAPH_VERSION') || 'v23.0'}`;
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

// ---------- Segurança: só aceita mensagens assinadas pela Meta ----------

async function validSignature(raw: string, header: string | null): Promise<boolean> {
  const secret = env('WA_APP_SECRET');
  if (!secret || !header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  const got = header.slice(7).toLowerCase();
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// ---------- Envio de resposta ----------

async function send(to: string, body: string) {
  const post = (n: string) => fetch(`${GRAPH}/${env('WA_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('WA_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: n, type: 'text', text: { body, preview_url: false } }),
  });
  let res = await post(to);
  // Celulares do Brasil às vezes chegam sem o 9 (55 + DDD + 8 dígitos); tenta com o 9.
  if (!res.ok && /^55\d{10}$/.test(to)) res = await post(`${to.slice(0, 4)}9${to.slice(4)}`);
  if (!res.ok) console.error('envio falhou', res.status, await res.text());
}

// ---------- Mensagem recebida ----------

type Msg = { id: string; from: string; type: string; text?: { body: string } };

async function processMessage(m: Msg) {
  // A Meta pode repetir a mesma mensagem: grava o id e ignora repetidas.
  const { error: dup } = await sb.from('whatsapp_seen').insert({ msg_id: m.id });
  if (dup) return;
  const from = m.from;
  if (m.type !== 'text' || !m.text?.body) {
    return send(from, 'Por enquanto eu só entendo mensagens de texto. Ex.: *mercado 50 no nubank*');
  }
  const text = m.text.body.trim();

  // Vincular: "vincular 482913" (ou só o código)
  const code = text.match(/^\s*(?:vincular|conectar|c[oó]digo)?\s*:?\s*(\d{6})\s*$/i);
  if (code) {
    const { data, error } = await sb.rpc('whatsapp_link', { p_phone: from, p_code: code[1] });
    if (error) { console.error(error); return send(from, 'Tive um problema para conectar. Tente de novo em instantes.'); }
    const r = data as { ok: boolean; name?: string; error?: string };
    if (r.ok) return send(from, `✅ Pronto, ${r.name || 'tudo certo'}! Seu WhatsApp está ligado à sua conta.\n\nAgora é só me mandar seus gastos. Ex.: *mercado 50 no nubank*\nMande *ajuda* para ver mais exemplos.`);
    const msg: Record<string, string> = {
      codigo: 'Código inválido ou vencido. Gere um novo no app: Ajustes → Conectar WhatsApp.',
      limite: 'Muitas tentativas erradas. Espere uma hora e gere um código novo no app.',
      outro: 'Este WhatsApp já está ligado a outra conta. Desconecte por lá primeiro (Ajustes → WhatsApp → Desconectar).',
      bloqueado: 'Esta conta está bloqueada. Fale com o administrador.',
    };
    return send(from, msg[r.error ?? ''] ?? 'Não consegui conectar.');
  }

  const { data: link } = await sb.from('whatsapp_links').select('*').eq('wa_phone', from).maybeSingle();
  if (!link) {
    return send(from, 'Olá! Este número ainda não está conectado a uma conta.\n\nAbra o app Controle de Gastos → Ajustes ⚙️ → *Conectar WhatsApp* e me mande o código que aparecer.');
  }
  const answer = await converse(sb, { owner: link.user_id, text, stateTable: 'whatsapp_links', state: link });
  return send(from, answer);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    // Validação do endereço pela Meta
    const token = env('WA_VERIFY_TOKEN');
    if (token && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === token) {
      return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
    }
    return new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });

  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get('x-hub-signature-256')))) return new Response('invalid signature', { status: 401 });

  let body: any;
  try { body = JSON.parse(raw); } catch { return new Response('ok'); }
  const myNumber = env('WA_PHONE_NUMBER_ID');
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      if (myNumber && v.metadata?.phone_number_id !== myNumber) continue;
      for (const m of v.messages ?? []) {
        try { await processMessage(m); } catch (e) { console.error('erro ao processar', e); }
      }
    }
  }
  return new Response('ok');
});
