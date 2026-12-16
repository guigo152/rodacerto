# Controle de Gastos (Guilherme e Flávia)

App web instalável (PWA) de controle de gastos: avulsos, parcelados e fixos,
com visão em planilha e lançamento por voz.

- Qualquer pessoa com o link cria a conta (e-mail e senha, ou Google) e já usa.
- Cada conta vê **só os próprios lançamentos** (garantido no banco).
- No cadastro pedimos nome, CPF (validado) e celular. Quem entra pelo Google
  completa CPF e celular no primeiro acesso.
- Cada pessoa gerencia os próprios cartões em **⋮ > Meus cartões** (adicionar,
  renomear, remover). Remover não apaga o histórico do que já foi lançado nele.
- Salário do mês (opcional): uma linha no total mostra quanto sobra; pode repetir
  nos meses seguintes.
- O olho no topo oculta/mostra os valores. Todas as seções ficam no menu **⋮**.
- O administrador tem a seção **Administração**: vê quem se cadastrou e pode bloquear ou
  liberar o acesso. Ele não vê os gastos dos outros.
Não precisa de build: são arquivos estáticos (HTML, CSS e JS).

## 1. Criar o banco (Supabase, grátis) — uma vez só

1. Crie uma conta em https://supabase.com e um projeto novo.
2. **SQL Editor > New query**: cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. **Authentication > Sign In / Providers > Email**: deixe *Allow new users to sign up*
   ligado e *Confirm email* desligado.
4. **Authentication > URL Configuration**: em *Site URL* e *Redirect URLs* coloque o
   endereço publicado do app (ex.: `https://guigo152.github.io/rodacerto/`).
5. **Project Settings > API Keys**: copie a *Project URL* e a chave *publishable*
   (ou *anon*) para o `config.js`. Essa chave é pública por natureza; quem
   protege os dados é o login e as regras (RLS).
6. Crie a sua conta pelo app e rode no SQL Editor (com o seu e-mail):
   `update public.profiles set role = 'admin' where email = 'seu-email';`

### Login com Google (opcional)

1. Em https://console.cloud.google.com crie um projeto e, em
   **APIs e serviços > Tela de consentimento OAuth**, configure o app como *Externo*
   (nome do app e e-mail de suporte bastam) e publique.
2. **APIs e serviços > Credenciais > Criar credenciais > ID do cliente OAuth**,
   tipo **Aplicativo da Web**. Em *URIs de redirecionamento autorizados* coloque
   `https://SEU-PROJETO.supabase.co/auth/v1/callback`.
3. Copie o *ID do cliente* e a *Chave secreta do cliente* para o Supabase em
   **Authentication > Sign In / Providers > Google** e ative.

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
3. Abra pelo ícone "Gastos" e entre com o Google ou toque em
   **Não tenho conta: cadastrar** (nome, e-mail e senha).

Cada um vê só o que é seu.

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
- Total do mês = fixos + parcelas + avulsos (da conta logada).

## Backup

Ajustes (⚙︎) > *Exportar backup (JSON)*. *Importar backup* adiciona os
lançamentos de um arquivo exportado (útil para levar dados do modo local para o Supabase).

## Arquivos

- `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, `icons/` — app e PWA
- `js/calc.js` — regras de cálculo · `js/parser.js` — interpretação da fala
- `js/store.js` — Supabase / modo local · `js/app.js` — telas
- `supabase/schema.sql` — tabelas e regras de acesso
- `vendor/supabase.js` — cliente do Supabase (v2)
