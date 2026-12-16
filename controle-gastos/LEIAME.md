# Controle de Gastos (Guilherme e Flávia)

App web instalável (PWA) de controle de gastos: avulsos, parcelados e fixos,
com visão em planilha e lançamento por voz. Cada pessoa entra com o próprio
e-mail e vê **só os próprios lançamentos** (separação garantida no banco).
Não precisa de build: são arquivos estáticos (HTML, CSS e JS).

## 1. Criar o banco compartilhado (Supabase, grátis) — uma vez só

1. Crie uma conta em https://supabase.com e um projeto novo (região São Paulo).
2. **SQL Editor > New query**: cole o conteúdo de `supabase/schema.sql`,
   troque os dois e-mails no final pelos de vocês e clique em **Run**.
3. **Authentication > Sign In / Providers > Email**: deixe *Allow new users to sign up*
   ligado e *Confirm email* desligado. Cada um cria a própria senha no app, em
   **"Primeiro acesso: criar senha"**. Quem não está em `membros` até consegue
   criar conta, mas não vê nem grava nada.
4. (Opcional) Depois que os dois criarem a senha, desligue *Allow new users to sign up*.
5. **Project Settings > API** (ou *API Keys*): copie a *Project URL* e a chave
   *anon* / *publishable* e cole em `config.js`:

   ```js
   window.APP_CONFIG = {
     supabaseUrl: 'https://xxxx.supabase.co',
     supabaseAnonKey: 'eyJ...ou sb_publishable_...',
   };
   ```

   Essa chave é pública por natureza; quem protege os dados é o login e as
   regras (RLS): só os e-mails da tabela `membros` leem e gravam.

Sem `config.js` preenchido o app roda em **modo local** (dados só no aparelho,
sem compartilhar) — bom apenas para testar.

## 2. Rodar no computador

```bash
cd controle-gastos
python3 -m http.server 8080     # ou: npx serve .
```

Abra http://localhost:8080.

## 3. Publicar

**GitHub Pages (já configurado neste repositório):**
1. No GitHub: *Settings > Pages > Build and deployment > Source*: **GitHub Actions**.
2. Leve as mudanças para a branch `main`. O workflow
   *Publicar Controle de Gastos* publica a pasta `controle-gastos/` em
   `https://guigo152.github.io/rodacerto/`.

**Netlify:** em https://app.netlify.com/drop arraste a pasta `controle-gastos`.

**Vercel:** *Add New > Project*, importe o repositório e em *Root Directory*
escolha `controle-gastos` (Framework: *Other*, sem comando de build).

Precisa ser HTTPS (todos acima são) para instalar e usar o microfone.

## 4. Instalar no iPhone (os dois celulares)

1. Abra o endereço publicado no **Safari**.
2. Toque em **Compartilhar** (quadrado com seta) > **Adicionar à Tela de Início** > **Adicionar**.
3. Abra pelo ícone "Gastos". Na primeira vez toque em **Primeiro acesso: criar senha**,
   use o seu e-mail e escolha uma senha. Depois escolha quem usa o celular.

Cada um vê só o que é seu; o app reconhece a pessoa pelo e-mail do login.

## Áudio

Toque no microfone e fale, por exemplo:
- "comprei um tênis de 150 reais, parcelado em 3 vezes no Sicredi"
- "Netflix 55,90 por mês no Banco do Brasil"
- "geladeira em 10x de 320 reais no Sicredi, estou na parcela 4"
- "gastei 89,50 no mercado ontem no Pix"

O app preenche o formulário para você conferir antes de salvar e avisa o que
faltou (nunca inventa). Se o reconhecimento de voz não estiver disponível no
app instalado, toque no campo de texto e use o **microfone do teclado do iPhone**
— depois toque em *Interpretar*.

## Regras de cálculo

- Valores em centavos (inteiros) no banco, exibidos em R$.
- Parcela conta no mês M se `firstMonth <= M < firstMonth + totalInstallments`
  e não estiver quitada. Ao quitar antecipadamente, deixa de contar a partir do
  mês da quitação (`settled_month`); os meses anteriores ficam no histórico.
  Se o valor total não divide exato, a última parcela absorve os centavos.
- Fixo conta no mês M se `startMonth <= M` e (`endedMonth` nulo ou `M < endedMonth`).
- Total do mês = fixos + parcelas + avulsos (da pessoa logada).

## Backup

Ajustes (⚙︎) > *Exportar backup (JSON)*. *Importar backup* adiciona os
lançamentos de um arquivo exportado (útil para levar dados do modo local para o Supabase).

## Arquivos

- `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, `icons/` — app e PWA
- `js/calc.js` — regras de cálculo · `js/parser.js` — interpretação da fala
- `js/store.js` — Supabase / modo local · `js/app.js` — telas
- `supabase/schema.sql` — tabelas e regras de acesso
- `vendor/supabase.js` — cliente do Supabase (v2)
