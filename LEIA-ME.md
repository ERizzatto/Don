# Don: como colocar no ar

Leva uns 15 minutos e é tudo gratuito. Você vai precisar de:
- uma conta no **Supabase**, onde ficam os dados e o login;
- uma conta no **GitHub**, onde fica o site.

## 1. Criar o banco no Supabase

1. Entre em https://supabase.com e crie uma conta.
2. Clique em **New project**.
   - Dê um nome, por exemplo `don`.
   - Crie uma senha forte para o banco e guarde. O app não usa essa senha.
   - Em **Region**, escolha **South America (São Paulo)**.
3. Quando o projeto terminar de criar, vá em **SQL Editor** → **New query**.
4. Cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**. A mensagem esperada é "Success. No rows returned".
5. Copie dois valores:
   - **Project URL**, algo como `https://abcd1234.supabase.co`. Fica em **Project Settings → Data API**, ou no botão **Connect** no topo do painel;
   - a **Publishable key** (`sb_publishable_...`), em **Project Settings → API Keys**. Use o botão de copiar ao lado dela.
6. Abra `config.js` e cole esses dois valores no lugar indicado.

> A **Publishable key** foi feita para ficar no app. Quem protege os dados são as regras do banco.
> **Nunca** coloque a **Secret key** (`sb_secret_...`) no app nem mande para ninguém.

## 2. Publicar no GitHub Pages

1. Crie um repositório no GitHub, por exemplo `don`. Pode ser **privado** se a sua conta permitir Pages em repositório privado; se não, público mesmo. O código não tem nenhum segredo, e os dados ficam no Supabase, protegidos.
2. Envie todos os arquivos desta pasta para o repositório: `index.html`, `app.js`, `style.css`, `config.js`, `sw.js`, `manifest.webmanifest`, `gerar-chaves.html` e as pastas `icons/`, `vendor/`, `supabase/` e `widget/`.
3. No repositório, vá em **Settings → Pages**.
   - Em **Source**, escolha **Deploy from a branch**.
   - Escolha a branch `main` e a pasta `/ (root)`, e clique em **Save**.
4. Depois de 1 ou 2 minutos, o endereço aparece no topo da página, algo como `https://seu-usuario.github.io/don/`.

## 3. Avisar o Supabase do endereço do site

Isso faz o link de confirmação do e-mail voltar para o app.

No Supabase, vá em **Authentication → URL Configuration**:
- **Site URL**: cole o endereço do GitHub Pages.
- **Redirect URLs**: adicione o mesmo endereço.

## 4. Instalar no iPhone (cada um no seu)

1. Abra o endereço no **Safari**. Tem que ser o Safari, não o Chrome.
2. Toque em **Compartilhar** (o quadrado com a seta) → **Adicionar à Tela de Início** → **Adicionar**.
   - Se o botão Compartilhar não aparecer na barra, toque primeiro em **•••** (no iOS 26, usado no iPhone 17, ele fica dentro desse menu).
   - Se aparecer a opção **Abrir como app web**, deixe ligada.
3. Abra o app pelo ícone e toque em **Criar conta**. Use e-mail e uma senha de pelo menos 8 caracteres.
4. Confirme pelo link que chega no e-mail. Depois volte ao app e entre.

## 5. Juntar os dois calendários

1. **Você:** escreva seu apelido, escolha sua cor (**Azul** ou **Rosa**) e toque em **Criar o nosso Don**. A outra pessoa fica automaticamente com a outra cor; dá para trocar depois em ⚙︎ Ajustes. Aparece um **código de 10 letras**. Ele também fica em ⚙︎ Ajustes.
2. **Ela:** depois de criar a conta, escreve o apelido dela, cola o código em **Recebi um código** e toca em **Entrar no calendário**.

Quando ela entra, o código para de funcionar. Ninguém mais consegue entrar no calendário de vocês.

## 6. Trancar novos cadastros (recomendado)

Depois que vocês dois tiverem conta, vá no Supabase em **Authentication → Sign In / Providers**. Desligue **Allow new users to sign up**. Assim ninguém mais consegue nem criar conta no seu projeto.

## 7. Notificações (opcional, uns 15 minutos)

Com isso, o Don avisa:
- **antes de cada compromisso** que tenha horário (você escolhe quanto tempo antes);
- **na hora exata de cada lembrete 🔔** que tenha horário;
- **às 7h**, com um resumo do dia: seus compromissos, os eventos juntos e o que a outra pessoa tem;
- **quando a outra pessoa marca ou muda um evento juntos**.

Cada um liga, desliga e ajusta isso em ⚙︎ Ajustes. Precisa de **iPhone com iOS 16.4 ou mais novo** e do Don **aberto pelo ícone da tela de início**: pelo Safari não funciona.

**7.1 Gerar as chaves**
1. Abra `https://seu-usuario.github.io/don/gerar-chaves.html`.
2. A página mostra 3 valores: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `CRON_SECRET`. Copie e guarde até terminar.
3. As chaves são criadas no seu navegador e não vão para lugar nenhum.

**7.2 Publicar a função no Supabase**
1. No Supabase, vá em **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Dê o nome `notify` (exatamente assim).
3. Apague o exemplo, cole todo o conteúdo de `supabase/functions/notify/index.ts` e clique em **Deploy**.
4. Nos detalhes da função, desligue **Verify JWT** (às vezes chamado de "Enforce JWT verification"). A função confere o acesso sozinha, pelo `CRON_SECRET`.
5. Vá em **Edge Functions → Secrets** e adicione 5 segredos:
   - `DON_SECRET_KEY`: a **Secret key** (`sb_secret_...`) de **Project Settings → API Keys**. Ela fica só aqui, no servidor;
   - `CRON_SECRET`: o valor gerado em 7.1.
   - `VAPID_PUBLIC_KEY`: o valor gerado em 7.1.
   - `VAPID_PRIVATE_KEY`: o valor gerado em 7.1.
   - `APP_URL`: o endereço do app, por exemplo `https://seu-usuario.github.io/don/`.

**7.3 Agendar a cada 5 minutos**
1. Abra `supabase/notificacoes.sql` e troque os pontos marcados com `<<< TROQUE`:
   - o `CRON_SECRET` (aparece duas vezes);
   - o endereço do seu projeto Supabase.
2. Cole tudo no **SQL Editor** e clique em **Run**.

**7.4 Ligar no app**
1. No `config.js`, preencha `VAPID_PUBLIC_KEY` com a chave **pública** e envie para o GitHub.
2. No iPhone, abra o Don pelo ícone e vá em ⚙︎ Ajustes → **Ativar neste iPhone** → **Permitir**.
3. Toque em **Enviar teste**. A notificação deve chegar em segundos.

> O painel do Supabase muda de vez em quando. Se algum nome de botão estiver diferente, procure pelo item equivalente.
> Os três segredos (`DON_SECRET_KEY`, `VAPID_PRIVATE_KEY` e `CRON_SECRET`) ficam só no Supabase, nunca no `config.js`.

## 8. Widget na tela de início (opcional)

Um site instalado no iPhone não pode virar widget; isso é limitação da Apple. O widget usa o app gratuito **Scriptable**.

1. Instale o **Scriptable** pela App Store.
2. Copie o conteúdo de `widget/instalar.js` (são poucas linhas).
3. No Scriptable, toque em **+**, cole o instalador e toque no ▶︎.
   - Ele baixa o widget do GitHub e cria sozinho um script chamado **Don**, já com os dados do seu Supabase e o endereço do app.
   - Se aparecer "Não deu certo", confira a internet e toque no ▶︎ de novo.
   - Depois, o instalador pode ser apagado.
4. Volte para a lista de scripts, toque em **Don** e entre com seu e-mail e senha do Don.
   - A senha **não** fica guardada: só um código de acesso, no Keychain do iPhone.
5. Na tela de início, segure num espaço vazio → **+** → **Scriptable** → escolha o tamanho → **Adicionar Widget**.
6. Segure o widget → **Editar Widget**:
   - **Script:** Don;
   - **When Interacting:** Open URL (abre o Don ao tocar);
   - **Parameter:**
     - `meus` (padrão): seus compromissos;
     - `outro`: os da outra pessoa;
     - `juntos`: os eventos juntos.

Dá para ter um widget de cada. O iPhone atualiza os widgets sozinho, mais ou menos a cada 15 minutos.

**Atualização automática do widget.**
- A cada 6 horas, mais ou menos, o widget confere se há versão nova dele no GitHub. Se houver, grava por cima do script **Don** no Scriptable.
- Ele só troca se o arquivo chegou inteiro, sem erro e com número de versão maior. Senão, continua com o que tem.
- Para atualizar na hora, abra o Scriptable e toque no script **Don**. Se houver novidade, aparece "Widget atualizado".
- Para quem mexe no código: ao mudar `widget/don-widget.js`, aumente o número em `const VERSAO = …`. É ele que avisa os iPhones.

---

## O que protege os dados

- **Login individual.** A senha é guardada pelo Supabase, com criptografia, e nunca fica no código.
- **Regras no próprio banco (Row Level Security).** Mesmo que alguém tenha o endereço e a chave pública:
  - sem login, não lê nada;
  - com login, só vê o próprio casal;
  - cada um só cria, edita e apaga os **seus** compromissos;
  - os eventos **juntos** podem ser editados pelos dois;
  - ninguém troca o dono de um compromisso nem muda de casal;
  - cada casal tem no máximo 2 pessoas.
- **Nada de terceiros.** O app não carrega fontes, scripts nem rastreadores de fora. A biblioteca do Supabase está copiada em `vendor/`. A política de segurança da página (CSP) só permite falar com o seu Supabase.
- **Conexão sempre criptografada (HTTPS)** no GitHub Pages e no Supabase.
- **Notificações:**
  - o conteúdo vai criptografado até o seu iPhone, e nem a Apple consegue ler;
  - cada um só vê e apaga os próprios aparelhos;
  - o servidor só envia para os serviços oficiais de notificação (Apple, Google, Mozilla, Microsoft).

Todas essas regras foram testadas num Postgres local. Também foi testado que um casal não consegue ler nem apagar dados de outro.

## Coisas boas de saber

- **O plano grátis do Supabase pausa o projeto depois de 7 dias sem nenhum uso.** Usando o app normalmente, isso não acontece. Se acontecer, entre no painel do Supabase e clique em **Restore**: os dados continuam lá.
- **O e-mail de confirmação** sai do servidor de e-mail grátis do Supabase. Ele tem um limite baixo de envios por hora, mas para duas pessoas é suficiente. Se o e-mail não chegar, olhe no spam.
- **Mudou o `schema.sql` numa versão nova?** Rode o arquivo inteiro de novo no SQL Editor. Ele atualiza o banco sem apagar nada.
- **Mudou a função `notify` numa versão nova?** Abra a função no Supabase, cole o conteúdo novo de `supabase/functions/notify/index.ts` e clique em **Deploy**. Os segredos continuam lá.
- **Lembretes 🔔:** um item sem horário de fim e sem turno é um lembrete. Ocupa 30 minutos no calendário, não conta como conflito e avisa na hora marcada. Sem horário, fica no topo do dia.
  - Feito? Toque na bolinha ✓ ao lado dele. Ele sai do calendário, do widget e dos avisos, e fica em "lembretes feitos", no fim do dia, onde dá para desmarcar. Se um lembrete **juntos** for marcado, a outra pessoa recebe "fez ✓".
- **Cores:** 10 fortes (vermelho, laranja, amarelo, verde, azul, anil, violeta, cinza, preto e branco) e 6 pastel (rosa, pêssego, baunilha, menta, céu e lavanda). O dourado fica só para os eventos **juntos**. Quem não escolhe cor fica com a da pessoa: azul para quem criou o casal, rosa (pastel) para quem entrou. As cores da versão antiga viram a nova mais parecida quando você roda o `schema.sql` de novo.
- **Repetir em dias soltos:** em **Repetir → Personalizar… → Escolher os dias**, toque no calendarinho em cada dia (por exemplo 15, 16 e 17). Todos ficam na mesma série. Para acrescentar ou tirar um dia depois, abra qualquer um deles e toque no dia.
- **Data de pagamento:** em cada plantão com valor dá para escolher "Sem previsão", "Numa data" ou "Mês seguinte" (um dia fixo do mês seguinte, calculado para cada plantão). Em Valores, cada mês mostra o dinheiro que entra naquele mês, dia a dia (o plantão de janeiro pago em fevereiro aparece em fevereiro). Plantões pagos no mesmo dia e no mesmo local viram uma linha só; tocando, aparecem os plantões, cada um com seu "Marcar recebido". Os plantões sem data de pagamento ficam numa lista à parte, no mês do plantão, fora da conta. No mês de hoje aparecem os atrasados, e embaixo, os próximos meses. Ao escolher um local que já tem dia de pagamento (ex.: dia 10 do mês seguinte), o "Pagamento" já vem preenchido com o mesmo dia.
- **Para atualizar o app:** envie os arquivos novos para o GitHub. Se mudar algo além do `config.js`, troque também `VERSION` em `sw.js` (por exemplo `v1` → `v2`), para o iPhone baixar a versão nova.
- **Esqueceu a senha?** O app ainda não tem a opção de redefinir senha. Dá para redefinir pelo painel do Supabase, em **Authentication → Users**.
