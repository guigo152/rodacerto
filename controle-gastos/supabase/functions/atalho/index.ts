// Lançar gastos pela Siri / app Atalhos do iPhone (Supabase Edge Function).
//
// O atalho envia (POST, formulário ou JSON):
//   chave  a chave pessoal criada no app (Ajustes → Siri e Atalhos)
//   texto  a frase falada ou digitada, ex.: "mercado 50 no nubank"
// e recebe de volta um texto simples para a Siri ler. Se a resposta tiver "?", é uma
// pergunta: o atalho pergunta de novo e envia a resposta.
//
// A chave é guardada só como hash (tabela shortcut_keys). Sem a chave certa, nada é gravado.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { converse, sha256Hex } from '../_shared/engine.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

const reply = (text: string, status = 200) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

async function readInput(req: Request): Promise<{ chave: string; texto: string }> {
  const type = req.headers.get('content-type') ?? '';
  let chave = '';
  let texto = '';
  try {
    if (type.includes('application/json')) {
      const j = await req.json();
      chave = String(j.chave ?? j.key ?? '');
      texto = String(j.texto ?? j.text ?? '');
    } else if (type.includes('form')) {
      const f = await req.formData();
      chave = String(f.get('chave') ?? '');
      texto = String(f.get('texto') ?? '');
    } else {
      texto = await req.text();
    }
  } catch { /* corpo inválido: tratado abaixo */ }
  const auth = req.headers.get('authorization') ?? '';
  if (!chave && /^Bearer\s+cg_/i.test(auth)) chave = auth.replace(/^Bearer\s+/i, '');
  return { chave: chave.trim(), texto: texto.trim() };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply('Use o atalho "Lançar gasto" do iPhone.', 405);
  const { chave, texto } = await readInput(req);
  if (!/^cg_[0-9a-f]{48}$/.test(chave)) {
    return reply('A chave do atalho está faltando ou incompleta. No app, abra Ajustes, Siri e Atalhos, e copie a chave de novo.');
  }
  const { data: key } = await sb.from('shortcut_keys').select('*').eq('key_hash', await sha256Hex(chave)).maybeSingle();
  if (!key) return reply('Esta chave não vale mais. No app, abra Ajustes, Siri e Atalhos, e crie uma chave nova.');
  if (!texto) return reply('Não ouvi nenhum gasto. Diga, por exemplo: mercado 50 reais no Nubank.');

  try {
    const answer = await converse(sb, { owner: key.user_id, text: texto.slice(0, 500), stateTable: 'shortcut_keys', state: key, voice: true });
    await sb.from('shortcut_keys').update({ last_used_at: new Date().toISOString() }).eq('user_id', key.user_id);
    return reply(answer.replace(/\*/g, ''));
  } catch (e) {
    console.error(e);
    return reply('Tive um problema para lançar agora. Tente de novo em instantes.');
  }
});
