# Status atual

_Atualizado em 08/10/2026 pela sessão da Missão 000. O bloco "Agente autônomo" no fim é regenerado pelo runner._

## 01/12/2026 — Pedidos do dono do dia (PRs #356–#368, todos em produção)

- Planejamento da semana; produção do dia com histórico; estoque de bases redesenhado; tablet do Nico (só equipe fixa do setor).
- Compras por setor (lista → "O que comprar" → compra oficial); etiquetas em lista; CMV pelo consumo a partir de 01/12.
- Fichas: Receitas / Pratos (Drinks) / Porções, troca de tipo ao editar, impressão 2 por folha, rendimento em g/ml.
- Produção: "calcular pelo que tem" de um ingrediente; **fila do dia** (escolhe na Produção do dia, produz no Estoque de bases). A fila mora em `memorandos_operacao` (a RPC `salvar_plano_producao` **não existe** no banco).
- Precificação: abas por tipo, receita pelo peso (`params.precos_receita_peso`), Balcão (Pix) com imposto e Balcão (Dinheiro) sem nada, linhas dos canais clicáveis.
- Custo por dia: Restaurante / Delivery / Eventos e Cozinha / Bar / Salão; "vender R$ X/dia para pagar" cada pessoa (ESTIMATIVA).
- Evidência: TESTADO LOCAL (testes + build + Playwright com dados simulados); deploys READY sem erro de execução. Fluxos com escrita NÃO VALIDADOS no banco real.
- 01/12 15h30, com o pedido do dono ("atualize você mesmo"): `config_sistema.params` do Seldeestrela, CMO de R$ 20.357,44 para R$ 26.613,00 (folha RH R$ 10.885,60 + extras pagos em novembro R$ 15.727,40; encargos 0). Antes: só `custo_cmo_mes` = 20357.44. TESTADO NO SUPABASE REAL (lido de volta). Atenção: salvar a Pizza do Lucro recalcula pelo mês corrente (extras de dezembro).
- Achados para o dono: CMO salvo desatualizado (Pizza do Lucro → salvar), encargos 0%, faltam contas (internet, contador, pró-labore); Delivery e Eventos sem custos cadastrados no Financeiro.

## 24/11/2026 — Um sistema só (BLQ-024)

- O código do novo sistema (`hefisto-teste`) roda no **app.hefisto.com.br** sobre o **banco do restaurante** (PR #287, deploy `dpl_79qpaEg27W7Mi9Yk1aRvtpNXH1vF`). RH, ponto, fichas e demais dados ficaram onde estavam.
- 11 migrações aditivas aplicadas no banco do restaurante com o OK do dono; estrutura igual à do banco do novo (impressão `12c41846…`, 3.642 itens). TESTADO NO SUPABASE REAL.
- Ponto: tablet com PIN aceita o nome de quem ainda não tem PIN.
- Daqui em diante `main` e `hefisto-teste` andam juntas; o `hefisto-staging` vira só banco de teste (pausar quando o dono confirmar).
- Pendente do dono: logins "Héfisto Ponto" e "Héfisto Nico", PIN de cada funcionário.

## Em uma frase

O ERP está em produção (`app.hefisto.com.br`, deploy da `main` `c3d45cb`).
- O **Intelligence Core está pronto e validado no banco real, mas ainda não publicado**: PR #127 em rascunho.
- O deploy espera acesso para o smoke test e a aprovação do dono.

## Produção

| Item | Estado | Evidência |
|---|---|---|
| App em produção | Deploy `dpl_AqdMC…` (main `c3d45cb`, 07/10) | Vercel |
| Tabelas `intelligence_*` | Aplicadas (IC_01 v ic-01.2, impressão `d55eda66…`) | TESTADO NO SUPABASE REAL |
| Código do Intelligence Core | **Não publicado** (PR #127 draft) | — |
| Empresa/unidades | 1 empresa, 1 unidade (`seldeestrela`), 16 usuários ativos | TESTADO NO SUPABASE REAL |
| Dados para inteligência | Sem faturamento lançado, sem compras em 90 dias, 1 contagem aberta, 5 contas vencidas (R$ 7.930,98), 653 etiquetas ativas vencidas | TESTADO NO SUPABASE REAL |

## Branch de trabalho

`claude/fervent-bell-t363k5` → PR #127 (rascunho). Contém:
- Intelligence Core (HI-01);
- IC-1P;
- HI-02 (fallback de contexto, correções com dado real, evidências);
- fix de permissões de eventos;
- Missão 000 (este sistema);
- `main` de 08/10 trazida (estoque: unidades, embalagens, entrada/retirada);
- política de publicação e banco ([[HDEV-PUBLISH-001]], DONE).

**08/10 (noite, sessão acompanhada):**
- O runner passou a ter **AUTO SAFE / APPROVAL REQUIRED** ([[POLITICA_PUBLICACAO]]):
  - o push do preview só sai com testes, build e varredura de segredo verdes;
  - migração e produção viram pedido em [[APROVACOES_PENDENTES]] (0 pendentes agora).
- Testes: `test:intelligence` 130/130 com PGLITE; `test:agent` 56/56; build OK.
- **Segurança ([[HDEV-SEC-001]]):**
  - 121 tabelas com RLS aberto no banco real;
  - fase 1 **aplicada no banco real em 08/10** (88 tabelas isoladas por unidade; APR-001), verificada com usuários reais;
  - a fase 2 ([[HDEV-SEC-002]]: 33 tabelas, CPF/salário, `pode_ver_todas`, `token_nfe`) está pronta e testada e aguarda a **APR-002**;
  - a trava contra regressão já está ativa (`test:seguranca` em toda rodada e `AUDITORIA_RLS.sql`).

Preview do Vercel: READY.

## 17/10/2026 — Marmitaria e Eventos (pedido do dono)

Branch `claude/sharp-meitner-0i36gu` (PR em rascunho):
- **Eventos:** módulo em três áreas (Funil, Agenda, Reservas); funil sem caixa de altura fixa, etapas vazias recolhidas, lista por etapa no celular; reservas com busca, confirmar e cancelar.
- **Banco:** `eventos` não tinha as colunas do orçamento (B-019). **APR-012 aplicada em 17/10** (EVENTOS_ORC_1, impressão 3ae8f62e…, TESTADO NO SUPABASE REAL): o orçamento, os pagamentos e a hora do evento gravam. Os 28 boletos antigos sem unidade de `documentos` foram arquivados (APR-013, nada apagado).
- **Marmitaria:** primeiros passos no topo da visão geral, lista de marmitas legível em 390 px, marmita fora do cardápio de volta (B-020, B-021).
- Evidência: TESTADO EM MOCK (Playwright 390/1366 px com Supabase falso), TESTADO LOCAL (app/lib 530/531; a falha é a trava de RLS dos SQLs da Experience, já vermelha antes), build OK. Preview e produção: NÃO VALIDADO.
- **Rodada 2 (Estoque, Financeiro, painel):** Financeiro com barra de áreas (Visão geral, A pagar, A receber, Caixa, DRE, Pizza, CMV); `/fluxo`, `/documentos` e `/margem` redirecionam (gravavam/liam tabelas fora do financeiro novo, B-024); CMV sem 0% inventado (B-023); Contas a Pagar em cartões no celular; Pizza do Lucro visível no celular; paleta sem fundo preto no Estoque e no Financeiro; abas do Estoque à vista no celular; painel inicial com faturamento vazio compacto. Simulador com o **esquema e o volume reais** (369 produtos, 374 saldos, 350 movimentos; leitura só). Mesmo resultado de testes; build OK.

## 08/11/2026 — Marmitaria e Eventos: identidade "Gestão" e Dashboard gerencial (pedido do dono)

Branch `claude/painel-gerencial-marmitaria-eventos` (PR em rascunho):
- **Identidade "Gestão"** (vermelho, barra de áreas preta com ícone, fundo areia) só nos dois módulos, por `.tema-gestao`.
- **Dashboard gerencial** da Marmitaria e dos Eventos: KPIs, maiores margens com foto, rosca de custos, análise do produto/evento, faturamento × custos fixos (lucro × meta nos eventos), maiores custos, custo operacional por dia/hora/minuto e ponto de equilíbrio sem e com lucro (marmitaria), funil e ano (eventos). Contas em `app/lib/painel-gerencial.mjs`.
- **Precificação** da marmitaria com a foto do prato em cima, código da ficha e selo "Margem alcançada". Configurações ganha "Horas de operação por dia".
- Evidência: TESTADO LOCAL (`painel-gerencial.test.mjs` 11/11; `app/lib` 990 ok, as 13 falhas são as mesmas da `main`, testes de banco sem PGLITE; catálogo de permissões e navegação OK), build OK (Google Fonts simulado). TESTADO EM MOCK (Playwright 390/820/1366 px, Supabase falso com marmitas, vendas e eventos de exemplo: sem rolagem lateral, sem erro de página). Preview e produção: NÃO VALIDADO.

## 07/11/2026 — Visual inspirado no Nina (pedido do dono)

Branch `claude/visual-nina-modulos` (PR em rascunho):
- Fonte do app: **Inter** (antes Plus Jakarta Sans).
- **Cores de módulo** (`hf-tile-*`, `app/lib/cores-modulo.mjs`, `ui/IconeModulo.js`): ícone colorido por função, só no quadradinho do ícone.
- **Cozinha, Bar e Salão:** trilha e data no topo, card grafite de destaque (KDS com a fila real do setor; Comandas no Salão), cards com ícone, título, descrição e seta.
- **Início:** cabeçalho plano e lançador de módulos (mesmas permissões do menu do topo).
- Evidência: TESTADO LOCAL (`cores-modulo.test.mjs` 5/5, menu 13/13, catálogo de permissões e navegação OK; as 13 falhas de `app/lib` são as mesmas da `main`, testes de banco sem PGLITE), build OK (fontes do Google simuladas: a sandbox não alcança o Google Fonts). TESTADO EM MOCK (Playwright 390/820/1366 px, Supabase falso: sem rolagem lateral, sem erro de página, toques ≥ 44 px nas telas novas). Preview e produção: NÃO VALIDADO.

## 27/10/2026 (noite) — Estoque organizado, fundo cinza

- **Todos os produtos** (aba nova do Estoque): saldo por local, ritmo REAL de saída/entrada (dia/semana/mês), cobertura e mínimo/máximo sugerido (ESTIMATIVA) pelo prazo de reposição + folga + intervalo de compra; grava só `estoque_minimo/estoque_maximo`. TESTADO LOCAL (6 testes) + TESTADO EM MOCK (cópia do estoque real, Playwright 11/11).
- **Movimentar:** Retirar/Adicionar escolhidos no produto (não mais no topo). TESTADO EM MOCK (7/7).
- **Estoque desligado do inventário:** sem "não conferido" na movimentação e no painel.
- **Visual:** fundo cinza claro #E8EAEE, sombras mais fundas, botões com relevo.
- PR #189 mesclado na `main` (50b903e) com o sim do dono. Produção: NÃO VALIDADO daqui (Vercel 403, BLQ-002).
- **Eventos — Orçamento rápido por pessoa** (`/dashboard/reservas-eventos/rapido`): todas as fichas da cozinha e do bar, um toque inclui, custo REAL por pessoa, preço sugerido (ESTIMATIVA), "Criar evento" grava o orçamento e abre o evento. TESTADO EM MOCK.
- **PR #192 mesclado na `main` (ef5d888)**; deploy de produção READY em app.hefisto.com.br, sem erros de runtime nas 2 h seguintes (TESTADO EM PRODUÇÃO: deploy e logs; telas NÃO VALIDADO com login). Acesso do Vercel liberado pelo dono (BLQ-002 resolvido).
- **Financeiro — Resultado do mês** (`/dashboard/financeiro/resultado`) no lugar da Pizza do Lucro.
- **Funil de eventos em 5 fases** (antes 14 colunas). **Estoque em uma tela** (Mais: histórico, inventário, locais, valor). **Cardápio**: combos (servidor cobra o combo e grava cada prato) e posição dos produtos. **Marmita**: lista de pré-preparos com um toque. Tudo TESTADO EM MOCK; produção NÃO VALIDADO.

## 27/10/2026 — Delivery com movimento, letras novas e materiais da casa

Branch `claude/sharp-meitner-0i36gu` (PR #189, com a `main` de 27/10):
- **Delivery do cardápio** com movimento e tipografia nova (pedido do dono). 1 em 167 pratos tem foto: a vitrine usa ícones por prato, nunca foto inventada. Quem pede menos movimento vê tudo parado.
- **Sticky do app de volta:** `overflow-x: hidden` em html e body (main, 18/10) quebrava `position: sticky`; agora `clip`.
- **Limpeza, máquina de lavar e embalagens:** três telas separadas, cada uma com cadastro e estoque próprios (locais novos: Máquina de lavar da Cozinha e do Bar; tipo `limpeza`, aceito pelo banco). Sem tabela nova: produto em `insumos`, saldo em `estoque_itens`, movimento por `estoque_movimentar`. Os locais novos são criados pelo app (`garantirEstoquesPadrao`) na primeira abertura.
- Evidência: TESTADO LOCAL (app/lib 647/647 com PGLITE, build), TESTADO EM MOCK (Playwright: cardápio em 3 aparelhos e com menos movimento; materiais: cadastro, entrada, saída, mínimo, mesma peça em duas máquinas, celular). Supabase real: só leitura (restrições de `estoques.tipo` e do motor conferidas). NÃO VALIDADO no preview autenticado.

## 19/10/2026 (tarde) — Chamar garçom e pedir a conta pelo QR da mesa (HEXP-001)

Branch `claude/sharp-meitner-0i36gu` (PR novo, rascunho):
- Botões "Chamar garçom" e "Pedir a conta" no cardápio da mesa (8 idiomas), sino com água e talheres; o Salão vê os chamados (faixa amarela, botão também no celular, B-036).
- Migração **CHAMADOS-1** (`db/CHAMADOS_1_MESA.sql`, só a tabela `experience_chamados`): **aplicada no banco real em 19/10** (APR-015), impressão digital conferida, ensaio de escrita desfeito OK.
- Missões com status fora do padrão corrigidas (HDEV-EST-001 → VALIDATING, HEXP-001 → IN_PROGRESS); o índice voltou a gerar.
- Evidência: TESTADO LOCAL (PGlite 5/5, servidor 13/13, app/lib 632/632, build), TESTADO EM MOCK (Playwright), TESTADO NO SUPABASE REAL (migração e ensaio desfeito).

## 19/10/2026 — Merge da main, pedidos chegando à cozinha e impressão automática

**Publicado em produção (19/10, 02:13 UTC):** PR #187 mergeado na `main` (`d3fe804`, inclui o `9cea691` de RH que entrou na `main` antes); deploy `dpl_4pLK5se77SSrdghskx5R8phdbK4f` READY com o alias `app.hefisto.com.br` (conferido pela API da Vercel). O commit mergeado passou app/lib 626/626 com PGLITE e build (TESTADO LOCAL). Teste de fumaça na produção: NÃO VALIDADO (o container não alcança o domínio e os logs da Vercel dão 403, BLQ-002/BLQ-004).

Mesmo branch (PR #187):
- **FIDELIDADE-1 aplicada no banco real em 18/10** (APR-014, sim do dono): selos, cashback e cadastro pelo QR valendo assim que o dono ligar a fidelidade no editor.
- **Merge da `main`**: o cardápio deste branch ficou (o da `main` gravava pedido como anônimo com sucesso falso). Três travas que a `main` quebrou foram corrigidas: Green Dot sem login (**S-30**) e duas telas fora do catálogo de permissões.
- **Pedidos online (B-033)**: o pedido do cardápio (`novo_online`) não aparecia em Novos, e o aceito sumia da tela. Corrigido; aba MESA (QR) com "Servido na mesa".
- **KDS (B-034)**: a cozinha não via pedido nenhum (a tela lia uma coluna que não existe). Agora lê `pedidos_itens`: salão, mesa pelo QR, delivery e iFood, por setor (Cozinha, Bar, Tudo).
- **Impressão automática** no KDS: cada item novo sai na impressora deste aparelho (assistente QZ ou navegador). Acréscimo marcado, sem reimprimir. O assistente QZ nunca tinha carregado no navegador (**B-035**, corrigido).
- **S-31**: a via impressa do pedido online deixava rodar HTML digitado pelo cliente. Corrigido.
- Evidência: TESTADO LOCAL (app/lib 626/626 com PGLITE, sec-api-1 27/27, catálogo, build), TESTADO EM MOCK (Playwright: fila do KDS, setor, outra unidade fora, aceitar, KDS, pronto, impressão automática, XSS). NÃO VALIDADO com impressora física.

## 18/10/2026 — Cardápio digital, idiomas e fidelidade (pedido do dono)

Branch `claude/sharp-meitner-0i36gu` → PR #187:
- **Cardápio digital novo** (`/cardapio/[unidade]`): pratos e drinks da ficha técnica; mesa (tablet, estilo Goomer) e delivery (estilo Cardápio Web); celular e tablet em pé ou deitado; banner com fotos e vídeos; conversa; promoções; Meus pedidos; 8 idiomas num botão.
- **Editor do dono** (`/dashboard/operacao/cardapio`): aparência, abertura, seções, pratos, promoções, textos, idiomas (traduções), entrega, fidelidade e QR Codes, com prévia por aparelho e idioma.
- **Fidelidade**: cartões de selo por produto, cashback e cadastro pelo QR (CRM, 10% de desconto). Saldos dependem da **APR-014** (FIDELIDADE-1, PGlite 16/16). Tela da equipe em Clientes → Fidelidade e cadastro.
- **Corrigidos**: B-028 (Experience falso), B-029 (cardápio inventado), B-030 (PIX falso do delivery antigo), B-031 (CRM de demonstração), B-032 (busca de cliente do orçamento), S-29 (chamados sem login).
- Evidência: TESTADO LOCAL (app/lib 608 com PGLITE, intelligence 131, agente 61, skills 47, sec_dados_2 23, sec-api-1 26), TESTADO EM MOCK (Playwright: mesa, delivery, 8 idiomas, fidelidade), build OK, bundle sem service role. Supabase real: só leitura.

## Validação por camada

| Camada | Estado |
|---|---|
| Testes locais | 130 Intelligence + 262 app/lib + 15 agente + catálogo: TESTADO LOCAL |
| Build | OK. TESTADO LOCAL; preview READY no Vercel |
| Supabase real | Migração, porta, 10 perguntas, brief, perda, idempotência, auditoria, isolamento: TESTADO NO SUPABASE REAL |
| Preview autenticado | NÃO VALIDADO (BLQ-001/002/003) |
| Produção | NÃO VALIDADO (BLQ-004) |

## Riscos abertos

Segurança crítica anterior ao Intelligence Core: S-01 e S-02 em [[SEGURANCA]]. Correção em [[HDEV-008]], aguardando aprovação.

## Próximo

[[HDEV-001]] (BLOCKED, 08/10 noite): smoke de API pronto (`npm run qa:smoke`, TESTADO EM MOCK) e checklist de deploy com rollback. Falta o harness Playwright e trazer a `main`: o runner local nega comandos com rede (BLQ-007). O smoke real roda assim que BLQ-001/003 saírem.

## 17/11/2026 (tarde) — Organizador de plataforma e várias marmitas pelo Jhon (só sistema de teste)

- **Organizador de plataforma** (Delivery): a vitrine do app de entrega montada igual ao app, com botão de copiar cada campo; Jhon lê prints da tela do app (+ › Tela da plataforma) e diz o que falta. Dados em `config_sistema.params.organizador_plataforma`. TESTADO EM MOCK + build; preview NÃO VALIDADO.
- **"Jhon, vamos montar umas marmitas"**: quantas, nesta unidade ou outra, nome de cada uma, uma após a outra; a marmita confirmada entra no Delivery e na vitrine do app. TESTADO EM MOCK; preview NÃO VALIDADO.
- Achado: o banco de teste não tem a função `merge_config_sistema_params` nem o bucket `notas-fiscais` (o código tem caminho alternativo para a função; o bucket afeta só a foto da nota). Registrado em BUGS.

## 14/11/2026 — Upgrade visual Medway e preparação para venda (pedido do dono)

Branch `claude/upgrade-visual-medway` (PR em rascunho):
- **Barra de abas no rodapé** (celular e tablet, só telas de primeiro nível): Início, Assistente, Pesquisar, Tarefas, Menu.
- **Tela Menu** em cartões por seção e **Minha conta** (conta, empresa e assinatura, indicação pelo WhatsApp, sair).
- **Achado:** `empresas` no banco real não tem plano nem situação (Control Plane SaaS não aplicado). Minha conta mostra "Não registrado". Plano de venda em [[UPGRADE_VISUAL_MEDWAY_E_VENDA_2026-11-14]].
- **Planos (decisão do dono):** Grátis e Completo por R$ 89,90/mês (semestral −20% = R$ 431,52; anual −40% = R$ 647,28; crédito, débito ou Pix). Página pública `/planos`, tela Plano e assinatura, cadeado nas áreas pagas para quem está no Grátis. Migração `SAAS_PLANOS_1` escrita e testada no PGlite, **APR-024 pendente**; cobrança online em BLQ-020.
- Evidência: TESTADO LOCAL (testes novos, PGlite 12/12, app/lib sem falhas novas, catálogo e navegação OK, build OK) e TESTADO EM MOCK (Chrome 390/820/1366 px). Preview e produção: NÃO VALIDADO.

<!-- hefisto-agent:agente:inicio -->
### Agente autônomo (gerado pelo runner)
- Estado: **AGUARDANDO** · início: 2026-10-09T15:36:36.690Z · último heartbeat: 2026-10-10T21:15:23.328Z
- Missão atual: nenhuma · último checkpoint: `411642794b`
- Último resultado: nenhuma missão READY; confere de novo
- Próxima missão READY: nenhuma
<!-- hefisto-agent:agente:fim -->

## 16/11/2026 — Marmitaria em sequência, Jhon monta marmita, raio-x do preço (pedido do dono)

- `hefisto-teste` (commits 8a9b853 → c568ca1): sequência de 9 passos na marmitaria (muda para o dia a dia quando concluída), custos variáveis por marmita, planos por app, calculadora por app, guia de montagem impresso, nome e segmento do delivery.
- Inteligência: `marmita.create` ("Jhon, vamos montar uma marmita"), `marmitaria.raio_x` (quem leva quanto do preço, componente mais caro) e `marmitaria.montagem` (Nico: como monta).
- Evidência: TESTADO LOCAL (884 testes de `app/lib` com PGlite, 219 da inteligência, build) e TESTADO EM MOCK (Chrome 390 px). No banco de teste e no preview: NÃO VALIDADO (falta a cópia da estrutura, ACESSO-008).
- Pendente: vários deliveries por unidade (HDEV-014); sobremesa no combo pela conversa; renomear "marmita" para o item do segmento (lanche, pizza) nas telas.

## 17/11/2026 — Banco de teste com a estrutura da produção; Jhon e os cardápios dos concorrentes (pedido do dono)

- **Banco de teste (`hefisto-staging`)**: estrutura da produção copiada pelo conector (sem dado do restaurante, sem tabelas de backup). Impressões digitais iguais à produção em funções, gatilhos, views, índices, policies e grants. TESTADO NO SUPABASE REAL (teste). Sobra no teste: `hefisto_user_in_company` e `hefisto_user_in_unit_strict` (antigas, sem permissão de execução).
- **Concorrentes do delivery**: + do assistente → "Cardápio de concorrente" (até 6 prints) → o Jhon lê, confere nome e app, mostra a prévia e guarda com a data (ação `competitor.menu`). "Compare o cardápio da X com as nossas marmitas" compara pratos parecidos, preço no mesmo app, preço por 100 g e adicionais. Tela Marmitaria > Concorrentes. Permissão nova `marmitaria.competitors.*` (dar aos perfis em Usuários).
- Evidência: TESTADO LOCAL (1190 testes de `app/lib` com PGlite, 231 da inteligência, build) e TESTADO EM MOCK. No banco de teste e no preview: NÃO VALIDADO (CONC-1 espera APR-029).
- Limite conhecido: o Jhon guarda e compara na unidade ativa do assistente; a tela lê a unidade da marmitaria. Para a marmitaria, usar o assistente com o negócio Marmitaria selecionado.
- Falta: aprovar APR-025 a APR-029 no banco de teste; login do dono e empresa de teste no `hefisto-staging`; testar o preview.
