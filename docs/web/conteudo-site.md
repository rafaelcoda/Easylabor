# Site EasyLabor (web): conteúdo e fontes de dados

Rascunho de conteúdo para a primeira fase do site, **voltado principalmente a empresas** (e também a pessoas). Cada bloco diz de onde vem o
texto, para o site nunca prometer o que o produto não faz. Itens marcados **[CONFIRMAR]** dependem de decisão do jurídico, do contador ou do negócio.

**Estado:** a fase 1 pública está construída em `apps/web` (lançamento no **Rio de Janeiro**). Falta a área do cliente (login e pedido pelo site), o pagamento e a nota fiscal.

## Páginas da fase 1

| Página | Conteúdo | Fonte |
| --- | --- | --- |
| Home | Proposta de valor, busca (serviço, cidade e dia), serviços em destaque, como funciona, garantias, perguntas frequentes, pedir proposta | texto fixo + `GET /v1/categories` + `GET /v1/policies` |
| Serviço (uma por serviço) | Descrição, faixa de preço, **o que está incluso**, **por conta do cliente**, jornada da diária, adicionais de fim de semana, garantias, botão de pedir proposta | `GET /v1/categories` e `GET /v1/policies` |
| Como funciona | Passos do pedido (escolher, confirmar, acompanhar, aprovar), prova do serviço (GPS e fotos) | texto fixo |
| Garantias e cancelamento | Lista completa das regras | `GET /v1/policies` (sem texto escrito à mão) |
| Seja profissional | Benefícios, requisitos, links do app, cadastro de interesse | texto fixo **[CONFIRMAR: modelo autônomo x vínculo, após revisão trabalhista]** |
| Pedir proposta (empresas) | Formulário: empresa, CNPJ, cidade, serviço, quantidade de profissionais, dias, contato | nova rota de leads (a criar) |
| Termos e privacidade | Termos de uso e política de privacidade | **[CONFIRMAR: jurídico/LGPD]** |

## Regras que o site pode afirmar (vêm de `GET /v1/policies`)

Cancelamento gratuito até 24 horas antes; retenção de 20% da diária entre 24 e 4 horas e de 50% abaixo disso ou com o profissional a caminho (a taxa de serviço
é sempre devolvida); falta do profissional com reembolso integral e advertência; reenvio a outro profissional em até 3 tentativas, e reembolso integral se ninguém aceitar;
confirmação de chegada por GPS e fotos do resultado; 24 horas para contestar; ausência do cliente (50% da diária ao profissional); adicional de sábado (+25%) e de domingo e feriado (+50%).
Os números mudam com a configuração e o texto acompanha.

## O que o site **não** deve prometer hoje

- **Troca de profissional depois de aceito:** não existe no sistema.
- **Pagamento protegido, Pix, cartão, faturamento e nota fiscal:** o pagamento online ainda não está ativo (a API só inclui "pagamento protegido" quando `PAYMENTS_ENABLED=true`). **[CONFIRMAR: nota fiscal e retenções para empresas, com contador]**
- **Prazo "em 48 horas" ou "no mesmo dia":** depende de haver profissionais na região; sem oferta, mostrar "ainda não atendemos aqui" e captar o contato.
- **Números de confiança (profissionais, empresas, avaliações):** só usar números reais.
- **Responsabilidade por danos, EPI e uniforme:** a Russel assume esses custos por ser a empregadora; no modelo autônomo do EasyLabor isso é diferente. **[CONFIRMAR: jurídico]**

## Perguntas frequentes para empresas (rascunho)

| Pergunta | Resposta sugerida | Situação |
| --- | --- | --- |
| Como cancelo um pedido? | Pelo app ou pelo site, até 24 horas antes sem custo; depois disso há retenção parcial (ver Garantias). | Pronto (vem de `/v1/policies`) |
| E se o profissional faltar? | Reembolso integral, o profissional recebe uma advertência e a operação é avisada. | Pronto |
| Como sei que o serviço foi feito? | O profissional confirma a chegada por GPS e envia fotos do resultado; você aprova ou contesta em até 24 horas. | Pronto |
| O que está incluso na diária? | Depende do serviço (jornada, o que vem incluso e o que fica por sua conta), mostrado na página de cada serviço. | Pronto (vem de `/v1/categories`) |
| Quanto custa nos fins de semana e feriados? | Adicional de sábado e de domingo e feriado, já mostrado no valor antes de confirmar. | Pronto |
| Vocês emitem nota fiscal? | — | **[CONFIRMAR com contador]** |
| Quem responde por danos no local? | — | **[CONFIRMAR com jurídico]** |
| O profissional é funcionário? | — | **[CONFIRMAR com jurídico]** |
| Preciso fornecer EPI e ferramentas? | Mostrado por serviço em "por conta do cliente". Para atividades com EPI obrigatório, a regra deve ser confirmada. | **[CONFIRMAR]** |
| Como funciona o pagamento? | — | Depende do provedor de pagamentos |

## Ordem sugerida

1. Garantias, "o que está incluso" e preço por dia (feitos): o site apenas lê os dados.
2. Site fase 1 (páginas acima, login por celular e área do cliente), lançando com **proposta e atendimento humano**.
3. Pedido de equipe (várias pessoas e dias), depois financeiro (Pix, cartão, faturado, nota fiscal).
