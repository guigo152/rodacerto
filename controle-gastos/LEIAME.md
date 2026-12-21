# Controle de Gastos (Guilherme e Flávia)

App web instalável (PWA) de controle de gastos: avulsos, parcelados e fixos,
com visão em planilha e lançamento por voz.

- Qualquer pessoa com o link cria a conta (e-mail e senha, ou Google) e já usa.
- Cada conta vê **só os próprios lançamentos** (garantido no banco).
- No cadastro pedimos só nome e celular (o CPF não é mais pedido nem guardado).
  Quem entra pelo Google informa o celular no primeiro acesso.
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

## Lançar pelo WhatsApp (opcional)

Cada pessoa manda os gastos **do próprio WhatsApp** para o número do robô, por exemplo
"mercado 50 no nubank". O robô entende a frase do mesmo jeito que "Lançar por áudio",
pergunta o que faltar (cartão, categoria, valor…) e grava na conta de quem mandou.
"desfazer" apaga o último lançamento.

**Como funciona por dentro:** a Meta (WhatsApp Business Platform) entrega cada mensagem à
função `supabase/functions/whatsapp`, que confere a assinatura da Meta, acha a conta pelo
número vinculado, grava e responde. O vínculo número ↔ conta é feito uma vez em
**Ajustes → Conectar WhatsApp**: o app mostra um código de 6 números (vale 10 minutos, uso
único) e a pessoa o envia ao robô. Isso prova que ela tem aquele WhatsApp.

### Configurar (uma vez)

1. Em developers.facebook.com: **Meus apps → Criar app**, tipo **Empresa/Business**, e
   adicione o produto **WhatsApp**. A Meta cria um **número de teste** grátis (aceita até 5
   destinatários cadastrados em "Para").
2. Em **WhatsApp → Configuração da API**: anote o **número de teste** (o número do robô) e a
   **Identificação do número de telefone** (Phone number ID). Em "Para", cadastre os
   números de quem vai usar (cada um confirma com o código que chega no WhatsApp).
3. Em **WhatsApp → Configuração → Webhook**:
   - URL de callback: `https://<seu-projeto>.supabase.co/functions/v1/whatsapp`
   - Token de verificação: o valor do segredo `WA_VERIFY_TOKEN` da função
   - Depois, em "Campos do webhook", assine **messages**.
4. **Configurações do app → Básico → Chave secreta do aplicativo** (App secret).
5. Token permanente: business.facebook.com → **Usuários do sistema** → crie um (Admin),
   atribua o app e a conta do WhatsApp e gere um token **sem expiração** com as permissões
   `whatsapp_business_messaging` e `whatsapp_business_management`.
6. No painel do Supabase → **Edge Functions → Secrets**, crie:
   `WA_TOKEN` (passo 5), `WA_APP_SECRET` (passo 4) e `WA_PHONE_NUMBER_ID` (passo 2).
   Nunca coloque esses valores no código nem no repositório.
7. Em `config.js`, preencha `whatsappNumber` com o número do robô (só dígitos, com código
   do país). Com ele vazio, a seção WhatsApp fica escondida no app.

Publicar a função (pela CLI do Supabase): `supabase functions deploy whatsapp --no-verify-jwt`
(ela usa `supabase/functions/_shared/` e importa `js/parser.js` e `js/calc.js` do app).

## Lançar pela Siri (Atalhos do iPhone)

Em **Ajustes → Siri e Atalhos → Configurar a Siri** cada pessoa cria a própria **chave**
(o banco guarda só o hash) e monta o atalho "Lançar gasto" seguindo os passos mostrados no
app: Pedir Entrada → Obter Conteúdo do URL (POST, formulário com `chave` e `texto`) →
Mostrar Resultado. A função `supabase/functions/atalho` usa o mesmo robô do WhatsApp:
entende a frase, pergunta o que faltar (basta chamar o atalho de novo e responder),
avisa se parecer repetido e aceita "desfazer".

Publicar: `supabase functions deploy atalho --no-verify-jwt`.

## Cartão: débito ou crédito

No gasto avulso com data pago num cartão (qualquer um, menos Pix/dinheiro), o formulário mostra
**Débito | Crédito**. A data guardada é sempre a **data real da compra** (para conferir no banco).
- **Débito:** conta no mês da compra.
- **Crédito:** ao salvar, o app sempre pergunta se a compra cai no **mês da compra** ou no
  **próximo mês** — e ela passa a contar nos gastos do mês escolhido.

Em **Menu → Meus cartões → Débito/Crédito** você escolhe qual opção já vem marcada em cada cartão.
A Siri e o WhatsApp perguntam o mesmo ("Foi no débito ou no crédito? Se foi crédito, dezembro
ou janeiro?"), a não ser que a frase já diga, ex.: "mercado 50 no nubank no débito".

## Lançamentos repetidos

Ao salvar (app, Siri ou WhatsApp), se já existir um lançamento igual — mesma descrição e valor
no mesmo mês, mesmo valor/data/cartão, mesma compra parcelada ou o mesmo gasto fixo — o app
avisa e pergunta se quer salvar mesmo assim.

## Símbolos dos bancos

Ao cadastrar um cartão, o app reconhece o banco pelo nome (ex.: "Sicredi", "Itaú", "Nubank", "Banco do Brasil", "C6", "Cora"...) e mostra o símbolo dele. São cerca de 75 bancos e instituições. Para um banco que o app não conhece, aparece a sigla colorida.

Os arquivos ficam em `icons/banks/` e vêm da coleção pública [Tgentil/Bancos-em-SVG](https://github.com/Tgentil/Bancos-em-SVG), reduzidos com svgo. As marcas pertencem aos respectivos bancos e só são usadas para identificar o cartão.
