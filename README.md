# diária — plataforma de diárias de serviços

Marketplace de diárias: o cliente busca um profissional livre por serviço e localização, paga pela plataforma,
o profissional executa, o serviço é validado (GPS e fotos) e o repasse sai em até 48 h.

Documentação de produto: PRD, especificação técnica, protótipo e guia de estilo (links no documento
"Documentação do projeto — Plataforma de Diárias").

## Estado atual (sprint 1 concluída)

| Parte | Situação |
| --- | --- |
| `packages/core` | Regras de negócio puras em TypeScript: preço, antecipação, máquina de estados do pedido, cancelamento e no-show, check-in por GPS, ranking, ledger em partidas dobradas, prazos. **60 testes passando.** |
| `db/migrations` | Esquema PostgreSQL + PostGIS com as 27 tabelas da especificação, travas de integridade (horários sobrepostos, ledger balanceado, tabelas só de inserção). **15 testes SQL passando.** |
| Banco na nuvem | Projeto **EasyLabor** no Supabase (região São Paulo, `sa-east-1`) com o esquema, o RLS e o seed aplicados. Ver seção abaixo. |
| `packages/client` | Cliente tipado da API, compartilhado pelo app e pelo painel. **19 testes passando.** |
| `apps/panel` | Painel web da operação (Next.js). Compila. |
| `apps/mobile` | App em Expo (cliente e profissional). Tipos ok e empacotamento Android ok; **não testado em aparelho**. |
| `packages/api` | API em TypeScript (Hono + PostgreSQL): busca, cotação, pedido completo até o repasse, cancelamento. **275 testes de integração passando** contra um PostgreSQL real (inclui a função da Netlify). |
| `netlify/` | Função que expõe a API na Netlify (`handler.ts` + `functions/api.mts`). Site `easylabor-api` ligado ao GitHub. |


## Banco na nuvem: Supabase (projeto EasyLabor)

| Item | Valor |
| --- | --- |
| Projeto | EasyLabor, referência `hbyzutbpkzaiuutgiaqs` |
| Região | São Paulo (`sa-east-1`), por latência e por manter os dados pessoais no Brasil (LGPD) |
| Organização | GrupoRicci/Apoio |
| Custo | US$ 10 por mês (confirmado na criação) |
| Migrações aplicadas | `init_schema` (0001) e `security_rls` (0002); o seed foi executado em seguida |
| Extensões | PostGIS e btree_gist, no schema `extensions` (fora da API pública) |

**Segurança (importante):**
- As 27 tabelas têm RLS ligado e **nenhuma política**: a chave pública (`anon`) e os usuários autenticados não leem nem
  escrevem nada. O acesso é só pela API do servidor, com a chave `service_role`.
- A chave `service_role` ignora o RLS: fica apenas em variável de ambiente do servidor, **nunca no app nem no painel web**.
- As políticas por perfil (cada usuário vê os próprios pedidos, perfil público do profissional etc.) entram com a API, na sprint 2.
- O verificador de segurança do Supabase só aponta o aviso informativo "RLS sem política", que é intencional nesta fase.

**Verificação feita no projeto:** 27 tabelas, 27 com RLS, 3 categorias e 12 parâmetros no seed; teste de integridade
(horários sobrepostos, ledger desbalanceado e histórico imutável rejeitados) com a transação revertida, sem deixar dados.

As faixas de preço das categorias no seed são **placeholders**: substituir pelos valores da cidade piloto.

## Painel web da operação (`apps/panel`)

Next.js (exportação estática) que fala direto com a API e com o Supabase Auth. Telas: **Painel ao vivo** (indicadores do dia e
pedidos), **Agenda** (profissionais x pedidos por hora, mais as ofertas aguardando aceite), **Pedidos** (filtros por dia e
estado), **Profissionais** (lista única, com filtros por verificação, serviço, visibilidade e origem; mostra as contas e também os
colaboradores do Protheus convidados que ainda não entraram, e o filtro "Base Protheus" lista quem ainda pode ser convidado;
detalhe com desempenho, advertências, pedidos, dados do Protheus e histórico; aprovar, reprovar, ocultar da busca, suspender e reativar), **Clientes** (lista e detalhe com pedidos, valor contratado e
suspensão), **Verificação** (fila de aprovação) e **Plataforma** (indicadores e filas de atenção, serviços e faixas de diária,
parâmetros de negócio editáveis e registro de auditoria) e **Equipe** (membros, níveis de acesso e convites) e, em **Plataforma → Integrações**, a carga diária do Protheus (situação, histórico e "Sincronizar agora"). Só entra quem tem conta de **admin**.

- Rodar: `cd apps/panel && npm install && npm run dev` (abre em `http://localhost:3001`).
- Os endereços públicos (API, Supabase e chave pública) estão em `apps/panel/src/lib/config.ts`. Nenhum segredo.
- **Publicação:** site Netlify `easylabor-painel` (`https://easylabor-painel.netlify.app`). Ligue o repositório e use
  *Base directory* `apps/panel` (o `apps/panel/netlify.toml` já define build `npm run build` e publish `out`).
- A API só aceita chamadas do navegador vindas das origens da variável `CORS_ORIGINS` (já definida para o painel).

## App móvel (`apps/mobile`)

Expo SDK 57 (React Native) com Expo Router. **Cliente:** login por telefone, cadastro, endereços (com GPS), tela **Explorar** (busca com localização e dia, categorias em carrossel e vitrine de profissionais com selo de disponibilidade, nota, distância e valor), solicitação, lista e detalhe dos pedidos (cancelar, aprovar). **Profissional:** cadastro em três blocos (**1. serviços e valor**, com seletor com busca e vários serviços; **2. perfil**; **3. disponibilidade da semana**, com caixas de marcação) e um único botão "Salvar cadastro", botão "disponível", pedidos recebidos (aceitar, recusar, a caminho, check-in com GPS). A sessão fica
no armazenamento seguro do aparelho.

- Rodar: `cd apps/mobile && npm install && npx expo start` e abrir no app **Expo Go** (celular na mesma rede).
- Conferir o empacotamento: `npm run bundle-check` (gera o pacote Android sem precisar de aparelho).
- **Ainda não existe:** pagamento, chat, avaliações e notificações push. As telas avisam isso ao usuário.
- **Fotos do serviço:** o profissional fotografa o resultado (câmera), a foto vai para um bucket **privado** do Supabase Storage
  (`booking-photos`) e o check-out só aceita fotos que realmente existem no armazenamento, dentro da pasta dele e do pedido.
  Cliente, profissional e operação veem as fotos por endereços temporários. As regras de acesso estão no banco
  (`db/migrations/0004_booking_photos.sql`).
- **Excluir conta:** Conta > Excluir minha conta (exigência das lojas e da LGPD).
- **Lojas:** veja `docs/lojas/` (checklist, ficha da loja e rascunhos de política de privacidade e termos de uso). O app já tem
  `eas.json` (builds `preview` em APK, e `production`). O ícone e o nome são provisórios.

## API (`packages/api`)

Hono + `postgres` + `zod`, sobre o núcleo `@diaria/core`. Roda em Node (`src/serve.ts`) ou como Edge Function do
Supabase (`src/edge.ts`). A API conecta direto ao PostgreSQL com credencial de servidor, então o RLS fechado não a afeta.

| Método e rota | Perfil | O que faz |
| --- | --- | --- |
| `GET /health`, `GET /v1/categories` | público | Saúde e categorias |
| `GET /v1/me`, `POST /v1/me/register` | login (mesmo sem cadastro) | Consulta o perfil; cadastra cliente (por telefone ou e-mail verificado) ou profissional (só celular verificado) |
| `GET/POST/DELETE /v1/client/addresses` | cliente | Endereços (o app informa latitude e longitude) |
| `PUT /v1/professional/profile`, `offers/:categoria`, `availability/weekly`, `availability/:dia`, `status`; `GET /v1/professional/setup`; `DELETE offers/:categoria` | profissional | Perfil e raio, serviços e valores (dentro da faixa), disponibilidade da semana (dias 1 = segunda a 7 = domingo e horário), ajuste de um dia, "disponível", leitura do cadastro para preencher a tela e remoção de serviço |
| `GET /v1/admin/kyc/queue`, `POST /v1/admin/kyc/:id/decision` | admin | Fila e decisão de verificação, com log de auditoria |
| `GET /v1/search/professionals` | cliente | Busca por categoria, data e endereço, ordenada pelo score do PRD |
| `POST /v1/bookings/quote` | login | Cotação (diária, taxa, comissão, líquido) |
| `POST /v1/bookings` | cliente | Cria o pedido aguardando pagamento, com Pix pendente |
| `GET /v1/bookings`, `GET /v1/bookings/:id` | partes e admin | Lista e detalhe; o endereço só aparece ao profissional depois do aceite |
| `POST /v1/bookings/:id/accept`, `decline`, `en-route` | profissional | Aceite (com prazo), recusa e deslocamento |
| `POST /v1/bookings/:id/check-in`, `check-out` | profissional | GPS a até 300 m e janela de 30 min; fotos mínimas por categoria |
| `POST /v1/bookings/:id/approve` | cliente | Aprova; cria o repasse e os lançamentos do ledger |
| `POST /v1/bookings/:id/cancel` | cliente ou profissional | Regras de cancelamento, estorno, compensação e strike |
| `POST /v1/dev/bookings/:id/confirm-payment` | só com `DEV_ROUTES=true` | Simula o webhook de pagamento confirmado |

Erros seguem o formato `{ error: { code, message, details, request_id } }` da especificação.

**Variáveis de ambiente:** `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `DEV_ROUTES` (só em desenvolvimento), `MOCK_WEBHOOK_SECRET` (só para testar o webhook), `PORT`.

**Ainda não feito na API:** `Idempotency-Key`, reenvio automático ao próximo profissional após recusa ou prazo vencido
(depende dos jobs da sprint 3), disputa, avaliações, chat, upload de arquivos, cadastro e KYC do profissional,
antecipação, rotas de admin e webhooks reais do provedor.

**Colaborador e profissional são a mesma pessoa:** o painel tem uma só lista (**Profissionais**). `GET /v1/admin/professionals` junta, numa
consulta só (paginação e contagens certas), as contas de profissional e os colaboradores convidados que ainda não fizeram o 1º
acesso (`kind = 'collaborator'`, estado "Aguardando 1º acesso"). A base inteira do Protheus não entra em "Todos" (são centenas de
pessoas): fica em `view=base` e só mostra quem ainda pode ser convidado (ativo, presente na base, sem convite). Filtros `origin`
(`protheus` ou `direct`) e `view` (`prereg` ou `base`). A conta continua sendo criada só no primeiro acesso, porque exige um celular
verificado por SMS e a Easy365 não devolve telefone; por isso o passo é o **convite** (a operação informa o celular).

**Carga diária de colaboradores (Easy365/Protheus):** a função agendada (`jobs`, a cada 5 min) chama a API Easy365 (`GET /collaborators`)
e grava em `collaborators` (um registro por colaborador, chave `external_id`). Autenticação: nas rotas de colaboradores a documentação da Easy365 declara **só o login de pessoa** (`POST /auth/login`, onde `id` é o **CPF**
do colaborador e `secret` a senha dele, gerando um Bearer que expira e é renovado sozinho). A chave de API (`X-Api-Key`, de uma credencial do tipo
API) é aceita em outras 25 rotas (GED, MV) e **não** nas de colaboradores; fica como alternativa para quando a Easy365 a liberar. Por isso o cliente
usa o login primeiro e, se ele for recusado (401/403) e houver chave, passa a usá-la (aviso `login_rejected` no log). Variáveis do Netlify (site
da API, **secretas**): `EASY365_CLIENT_ID` (CPF) com `EASY365_CLIENT_SECRET`, e/ou `EASY365_API_KEY`; `EASY365_API_URL` é opcional (padrão
`https://easy365-api.fly.dev`). Sem elas a integração fica desligada e o painel avisa. Credencial recusada (401/403) **não é repetida no mesmo
dia** pela carga automática (para não bloquear o acesso); depois de corrigir, use "Sincronizar agora".
Regras: começa depois das 03h de São Paulo e faz uma carga bem-sucedida por dia (até 5 tentativas, 15 min de espera após erro);
cada rodada tem 20 s de limite e, se não terminar, fica **parcial** com o cursor salvo e continua na rodada seguinte; "Sincronizar
agora" no painel entra na fila. Só grava o que mudou (`payload_hash`). Quem deixa de vir na API recebe `missing_since`; travas:
lista vazia, ou menos da metade dos conhecidos, é erro e não marca ninguém. Salário e ficha médica vão para `collaborator_private`
(sem nenhuma rota que os leia); campos novos da API ficam em `extra`. Paginação: o cursor é procurado em cabeçalhos
(`X-Next-Cursor`...), no `Link` e no corpo; se a API devolver página cheia sem cursor a carga para com erro explicando. Vínculo: a
operação informa o celular do colaborador (`PUT /v1/admin/collaborators/:id/link`); ao se cadastrar como profissional com esse
celular o vínculo é automático. Desligado ou fora da base não vincula, e um profissional vinculado que for desligado some da busca
(registro `collaborator.auto_hidden`). Migração `0007_collaborators.sql` (já aplicada no Supabase).

**Carga incremental:** a Easy365 só filtra por **data de criação** (`startCreatedAt`); não há filtro nem ordenação por alteração. Por
isso a leitura é em duas partes. (1) A gravação já era incremental: cada colaborador tem um resumo (`payload_hash`) e só é regravado
se mudou. (2) A leitura agora também: no dia a dia a carga **incremental** busca só os criados desde a última carga (com folga de 1
dia) e confere em `GET /collaborators/stats` se o total e a contagem por situação são os da carga anterior mais os novos; se forem,
terminou (2 ou 3 chamadas em vez de ler tudo). Se não forem (alguém desligado, afastado, removido), a incremental fecha e a carga
**completa** roda em seguida, no mesmo dia. Também lê tudo: na primeira carga, **uma vez por semana** (conferência: pega edições que
não mudam contagem, como cargo, contrato e turno, em colaboradores antigos), quando o total diminuiu, quando a carga anterior falhou,
quando a API não informa estatísticas, sem referência anterior, e quando o operador pede **"Recarregar tudo"**. A incremental nunca
marca ninguém como ausente (isso só a completa faz) e a mudança em quem foi criado recentemente é pega já na incremental. Cada
execução registra `mode`, `mode_reason` e `stats_snapshot` em `sync_runs`. Migração `0009_sync_incremental.sql` (já aplicada).
Página cheia sem cursor: se o total das estatísticas já foi lido, é o fim legítimo; sem como provar, a carga completa para com erro.

**Preço por tipo de dia, garantias e "o que está incluso"** (migração `0011_service_info_day_pricing.sql`, já aplicada):
- *Adicional por dia.* A diária que o profissional cadastra é a de **dia útil**. Sábado ganha um adicional (padrão **+25%**) e domingo e feriado outro (padrão **+50%**),
  editáveis em Plataforma → Parâmetros (`saturday_surcharge_bps`, `holiday_surcharge_bps`; 0 desliga). Taxa de serviço e comissão incidem sobre o valor com adicional. O pedido
  grava a diária base, o tipo do dia e o multiplicador (`base_rate_cents`, `day_kind`, `rate_multiplier_bps`), então mudar o parâmetro depois não altera pedidos que já existem, e o
  reenvio a outro profissional compara valores do mesmo dia. `daily_rate_cents` continua sendo o valor cobrado, por isso ledger, comissão e estornos não mudaram.
- *Feriados.* Os nacionais são calculados no núcleo (`dayKind.ts`: fixos e Sexta-feira Santa pela Páscoa). Estaduais, municipais e pontos facultativos (Carnaval, Corpus Christi) são
  cadastrados em Plataforma → Feriados (tabela `holidays`; `uf` vazia vale para todo o Brasil; só o administrador cadastra; fica na auditoria). A busca e o orçamento usam o estado do endereço.
  `POST /v1/bookings/quote` aceita `date` e `address_id` e devolve `baseRateCents`, `dayKind`, `multiplierBps` e `holiday`; a busca devolve `base_rate_cents`, `day_kind` e `multiplier_bps`.
- *Garantias.* `GET /v1/policies` (pública) devolve as regras em texto, geradas da configuração em vigor (`policies.ts`): cancelamento, falta do profissional, reenvio, prova do serviço,
  cliente ausente e adicionais. **Só descreve o que o sistema faz hoje** (não há troca de profissional depois de aceito, e "pagamento protegido" só aparece com `PAYMENTS_ENABLED=true`).
- *O que está incluso.* Cada serviço tem descrição, jornada da diária (`hours_per_day`, padrão 8), lista "incluso" e lista "por conta do cliente", editáveis em Plataforma → Serviços e
  entregues por `GET /v1/categories`. O app mostra esses blocos e as garantias na tela de solicitar.

**Log de erros da carga:** toda falha e todo aviso da carga é gravado em `sync_errors` (90 dias; migração `0010_sync_errors.sql`, já aplicada) e
sai também no log do Netlify, uma linha JSON por ocorrência (`evt: "collaborator_sync"`, com carga, etapa, código, página, tentativa e modo).
Cada registro tem etapa (`login`, `stats`, `list`, `write`, `finish`, `sync`), código (`http_401`, `timeout`, `network`, `invalid_json`,
`no_cursor`, `repeated_cursor`, `empty_list`, `below_half`, `stale`, `unexpected`...), status HTTP, caminho chamado, página, cursor,
tentativa, modo, tempo até ali e detalhes (trecho curto da resposta da API; nome e começo da pilha nos erros inesperados). Avisos
(`level = warning`) são o que não impediu a carga: estatísticas fora do ar, token renovado, estatísticas que mudaram além dos novos.
**Nada sensível é gravado:** tudo passa por `redact()` (Bearer, JWT, strings de conexão, valores de senha/segredo/token/chave, CPF,
e-mail e os segredos da própria integração, apagados literalmente), e o corpo bruto das respostas nunca é guardado. Registrar não pode
derrubar a carga (falha ao gravar o log só gera uma linha no Netlify). `GET /v1/admin/collaborators/sync-errors?run=&level=&limit=`
(equipe). No painel: Plataforma → Integrações → "Log de erros", com detalhes por ocorrência, filtro por carga e "Copiar log".

**Andamento da carga em tempo real:** `sync_runs` guarda o total esperado (`expected_total`) e sua origem (`api` ou `previous`). No início
da carga a API pergunta o total à Easy365 (`GET /collaborators/stats`, lido de `total` ou da soma por situação); se ela não informar,
usa o total da última carga concluída (estimativa); sem nenhum dos dois não há percentual, só o contador de lidos. O percentual é
`lidos / esperado`, no máximo 99 até a carga terminar de verdade (então vira 100), e é gravado página a página (100 colaboradores por
página). No painel (Plataforma → Integrações) o cartão da carga atualiza a cada 2 s enquanto há carga em andamento, mostra barra, "X de
Y", tempo decorrido e, na fila ou pausada, a contagem até a próxima rodada de 5 minutos. Migração `0008_sync_progress.sql` (já aplicada).

**Equipe da operação:** `users.admin_level` define dois níveis para `role = 'admin'`: **owner** (Administrador: tudo, inclusive equipe,
serviços e parâmetros) e **operator** (Operador: rotina; consulta tudo, verifica cadastros, suspende contas e oculta da busca). Admin
sem nível vale como operador. Novos membros entram por **convite** (`admin_invites`, validade de 7 dias, um por telefone): o
administrador informa nome, telefone e nível; a pessoa entra no painel com esse telefone (código por SMS) e o acesso é criado na
hora (`POST /v1/admin/accept-invite`). Só convida quem ainda não tem conta (ninguém troca de papel). Regras: nunca pode faltar um
administrador ativo; ninguém desativa o próprio acesso. Rotas: `GET /v1/admin/team`, `POST|DELETE /v1/admin/team/invites`,
`PUT /v1/admin/team/members/:id`, `POST .../deactivate|reactivate`. Migração `0006_staff_team.sql` (já aplicada no Supabase).

**Gestão (painel):** rotas `GET /v1/admin/professionals[/:id]`, `clients[/:id]`, `platform/overview`, `categories`, `config`, `audit`;
`POST /v1/admin/users/:id/suspend|reactivate`; `PUT /v1/admin/professionals/:id/visible`, `categories/:slug`, `config/:key`;
`DELETE /v1/admin/config/:key`. **Parâmetros de negócio** (`config_settings`): 12 parâmetros ajustáveis, com limites fixos em
`services/settings.ts`; a API lê o banco a cada requisição (cache de 20 s), então valem para pedidos novos em até 1 minuto. Toda
ação de gestão grava em `audit_logs` (quem, o quê, antes e depois, motivo). A chave Pix aparece mascarada e o endereço do
cliente só com bairro e cidade.

**Disponibilidade da semana:** o profissional marca os dias (um, vários ou todos; 1 = segunda ... 7 = domingo) e o horário. A API
cria as linhas de `availabilities` dos próximos 28 dias (`source = 'weekly'`) e a rotina de 5 em 5 minutos mantém essa janela
sempre cheia. Ajuste de um dia específico (`source = 'manual'`) e dias reservados nunca são sobrescritos. A busca continua
olhando só para `availabilities`. Migração `db/migrations/0005_weekly_availability.sql` (já aplicada no Supabase).

**Rotinas automáticas (função agendada `jobs`, a cada 5 minutos):** expiram o Pix não pago; passam a oferta ao próximo
profissional quando o aceite vence ou há recusa (até 3 tentativas, mantendo o valor pago e só para quem cobra igual ou menos);
marcam a ausência do profissional 60 min depois do horário (estorno integral e penalidade); aprovam sozinhas 24 h após o
check-out; e pedem os estornos pendentes. `POST /v1/bookings/:id/report-client-no-show` registra a ausência do cliente
(depois de 30 min: 50% da diária ao profissional, o resto volta ao cliente).

**Pagamentos (adiados):** a integração com um provedor real **foi pulada por decisão do projeto**. Existe a interface
`PaymentProvider` (`packages/api/src/payments`) com uma versão simulada que não movimenta dinheiro; webhook seguro e
idempotente em `POST /webhooks/payments` (assinatura obrigatória; sem `MOCK_WEBHOOK_SECRET` responde 503); repasses
(`runPayouts`) **desligados** na função agendada. Escolher o provedor depois = escrever um adaptador dessa interface.

**Login e cadastro:** o login é por telefone (Supabase Auth). O token vale para `/v1/me` e `/v1/me/register` mesmo sem
cadastro; as demais rotas exigem usuário cadastrado e ativo, e cada rota confere o perfil (cliente, profissional ou admin).
`users.id` é o mesmo id do Supabase Auth. Admin não se cadastra pela API: promova a conta por SQL
(`UPDATE users SET role = 'admin' WHERE phone = '+55...'`).

**Página de teste no navegador (sem instalar nada):** `https://easylabor-api.netlify.app/teste-interno.html` faz o login com um
número de teste e chama a API por botões (cadastro, endereço, perfil, busca, pedido). É temporária: **apague
`public/teste-interno.html` e os números de teste do Supabase antes de abrir o produto ao público.**

**Testar o login sem SMS e sem app (alternativa por terminal):** habilite o login por telefone no Supabase (*Authentication > Sign In / Providers > Phone*)
e cadastre um número de teste com código fixo (*Test Phone Numbers and OTPs*, formato `5527999990001=123456`). Depois:
`SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/login-teste.mjs +5527999990001 123456` imprime o token, e
`curl https://easylabor-api.netlify.app/v1/me -H "Authorization: Bearer <token>"` consulta o perfil.

**Autenticação (detalhe técnico):** a API valida o token do Supabase Auth (`supabaseAuthenticator`) e exige que `users.id` seja o id do
usuário no Supabase Auth. O login por SMS depende de configurar um provedor de SMS no painel do Supabase. Essa parte
**não foi testada de ponta a ponta** (os testes usam um autenticador falso).

## Site público (`apps/web`)

Site de contratação para **empresas e pessoas**, com lançamento no **Rio de Janeiro**. Next.js estático (como o painel), fontes embutidas (nada vai ao Google) e sem cookies nem análise de visitas.
- *Páginas:* início, serviços (uma por serviço), como funciona, garantias e cancelamento, pedir proposta, seja profissional, termos e privacidade (**rascunhos**, com aviso visível até a revisão jurídica).
- *Dados vivos:* serviços (`GET /v1/categories`) e regras (`GET /v1/policies`) são lidos na publicação (bom para o Google) e atualizados no navegador, então o que a operação muda no painel aparece sem nova publicação. Se a API estiver fora, o site usa textos de reserva (`lib/data.ts`; o das regras vem do núcleo). Um serviço novo ganha página própria na próxima publicação.
- *Propostas:* o formulário envia `POST /v1/leads` (público, sem login). Valida telefone e CNPJ, exige o consentimento (LGPD), descarta robôs (campo isca), conta como uma só o mesmo telefone em 10 minutos e limita 10 envios por hora por origem (guarda só um hash do IP). Cidade fora do Rio entra como **lista de espera** (`in_launch_area = false`). Fica em `leads` (migração `0012_leads.sql`) e a equipe trata em **Propostas** no painel (estado, anotação, WhatsApp com um toque).
- *CORS:* `/v1/categories`, `/v1/policies` e `POST /v1/leads` aceitam qualquer origem (públicas, sem login nem cookies); o restante continua restrito ao painel.
- *Publicar:* novo site no Netlify ligado a este repositório, **Base directory = `apps/web`** (o `netlify.toml` já traz o build e a pasta `out`). Variáveis opcionais: `NEXT_PUBLIC_SITE_URL` (domínio próprio), `NEXT_PUBLIC_WHATSAPP` (55 + DDD + número, só dígitos) e `NEXT_PUBLIC_CONTACT_EMAIL`; sem elas, os botões de contato não aparecem.
- *Propostas de página de serviço:* `/exemplos/` traz sete protótipos interativos para escolher o desenho (A: página de contratação com painel "monte a sua diária"; B: busca com filtros e "Sua equipe"; C: mapa em anéis por distância; D: assistente que indica a equipe; E: grade de escala por profissional e dia; F: mapa da C com escala por dia; G: mapa de obras, com a equipe de cada endereço). Usam o serviço e os adicionais reais, mas profissionais, avaliações e distâncias são **ilustrativos** (rostos desenhados; com `?fotos=reais` leem fotos de `apps/web/public/exemplos/fotos/p1.jpg` a `p6.jpg`, se existirem, e voltam ao desenho se faltar alguma; ver o LEIA-ME da pasta sobre direitos de imagem), com aviso na tela, `noindex` e fora do mapa do site. Ao escolher, a versão real passa a ler a oferta da API; a taxa de serviço (hoje fixa em 5% no protótipo) deve vir de `/v1/policies`.
- *Ainda não tem:* login e área do cliente no site (pedido pelo próprio site), pagamento e nota fiscal. A fase 1 lança com proposta e atendimento humano.

## Hospedagem: Netlify

| Item | Valor |
| --- | --- |
| Site | `easylabor-api` (equipe Apoio, plano Pro), endereço `https://easylabor-api.netlify.app` depois da publicação |
| Função | `netlify/functions/api.mts`, atendendo `/health` e `/v1/*`. A lógica fica em `netlify/handler.ts` e o build (`npm run build:functions`) a empacota com esbuild em um único arquivo, porque a Netlify não empacota pacotes do monorepo em TypeScript |
| Variáveis já definidas | `SUPABASE_URL` e `SUPABASE_ANON_KEY` (chave pública) |
| Variável que falta | `DATABASE_URL` (secreta) |

**`DATABASE_URL`:** no painel do Supabase, em *Connect*, copie a string do **Transaction pooler** (porta 6543) e troque a
senha pela senha do banco (em *Project Settings > Database* dá para redefinir). Cadastre no Netlify, em *Site configuration >
Environment variables*, como variável **secreta** com escopo *Functions*. Não cole a senha em conversas nem no código.

Enquanto `DATABASE_URL` não existir, `/health` responde `configured: false` e as demais rotas respondem `503 not_configured`.

**Publicar:** dentro da pasta do repositório, `npx -y @netlify/mcp@latest --site-id <ID_DO_SITE> --proxy-path <URL>`
(o conector da Netlify gera o comando) ou, preferível para o time, conectar o repositório Git ao site e publicar a cada commit.

Não há cabeçalhos CORS: o app em Expo não precisa deles, mas o painel web, em outro domínio, vai precisar (sprint 5).

## Como rodar

```bash
npm install
npm test            # núcleo + API (a API precisa de PostgreSQL local com PostGIS; ver abaixo)
npm run typecheck

# testes da API: criam o banco diaria_api_test com as migrações (variáveis TEST_PG_HOST e TEST_PG_USER ajustam a conexão)

# banco: precisa de PostgreSQL 15+ com PostGIS e de um banco de teste VAZIO
DATABASE_URL=postgres://usuario@localhost/diaria_test npm run db:test
```

## Estrutura

```
packages/core/src
  config.ts               parâmetros de negócio (taxas em pontos-base, prazos, raios)
  money.ts, pricing.ts    dinheiro em centavos inteiros; cotação e antecipação
  bookingStateMachine.ts  estados e transições permitidas, por ator
  cancellation.ts         cancelamento, no-show, strikes, reenvio do pedido
  checkin.ts              distância (haversine) e validação de check-in
  ranking.ts              score de relevância da busca
  ledger.ts               lançamentos em partidas dobradas
  timing.ts               prazos (aceite, Pix, no-show, aprovação automática, repasse)
db/
  migrations/0001_init.sql
  seed.sql                categorias e parâmetros (faixas de preço são placeholders)
  tests.sql, test.sh
```

## Decisões desta sprint

- **Expo (React Native)** para o app, confirmado; Flutter descartado para reaproveitar o núcleo e a linguagem.
- **API com Hono**, sem framework pesado (mudança em relação ao NestJS do plano inicial), hospedada em **função da Netlify**; o mesmo código roda em Node e em Edge Function.
- Os jobs da sprint 3 (expiração do aceite, no-show, aprovação automática, repasses) usarão **funções agendadas da Netlify**.
- **TypeScript em tudo** (núcleo, API, painel web com Next.js e app com React Native/Expo): um só idioma e o núcleo
  compartilhado entre back-end e apps, para que a regra de preço, cancelamento e estados seja a mesma em todo lugar.
- **Dinheiro em centavos inteiros e taxas em pontos-base**, sem ponto flutuante.
- **Supabase** como banco (PostgreSQL + PostGIS, login por SMS e armazenamento de arquivos), em projeto novo.
- **Regras puras e sem I/O** no núcleo: a API só orquestra (banco, provedor de pagamentos, filas).

## Desvios da especificação técnica (a refletir no documento)

1. `bookings` usa `starts_at` e `ends_at` (timestamptz) no lugar de `service_date`, `start_time` e `duration_minutes`,
   para permitir a restrição de exclusão de horários sobrepostos.
2. A máquina de estados permite `cancel_by_client` também em `awaiting_payment` e `requested` (cancelamento sem custo
   antes do aceite, RF-35), que a tabela 4.1 não listava.
3. `config_settings` tem chave composta (`key`, `scope`) para permitir valores por cidade e categoria.

## Premissas a confirmar

- Cancelamento tardio do cliente: a compensação retida vai **integralmente** ao profissional, e a taxa de serviço é
  devolvida ao cliente.
- No-show do cliente: o profissional recebe 50% da diária; o restante do total pago é devolvido.
- Todos os percentuais, prazos e raios estão em `config.ts` e em `seed.sql` como valores de partida do PRD.

## Próximas sprints

| Sprint | Entrega |
| --- | --- |
| 2 (em andamento) | API sobre o Supabase. Feito: busca, cotação, pedido e ciclo completo, função da Netlify. Falta: publicar (DATABASE_URL e deploy), login por OTP (Supabase Auth com SMS), perfis, categorias, busca por proximidade, cotação e criação de pedido, aceitar e recusar, check-in e check-out, aprovação, disputa |
| 3 | Pagamentos: integração com o provedor (Pix e cartão em modo de teste), webhooks idempotentes, ledger, repasse; filas e jobs (expiração do aceite, no-show, aprovação automática) |
| 4 | App do cliente e do profissional (Expo): cadastro, busca, pedido, pagamento, acompanhamento, aprovação, execução, carteira |
| 5 | Painel web de operação (Next.js): cadastros (KYC), pedidos ao vivo, agenda, disputas, financeiro |
| 6 | KYC, notificações push, conformidade (LGPD), testes de carga e piloto fechado |

## Antes de publicar qualquer coisa

Parecer jurídico (vínculo trabalhista), contratos com o provedor de pagamentos e de KYC, e política de privacidade.
