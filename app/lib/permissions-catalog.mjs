// Catálogo único de módulos, páginas e ações do Hefisto.
// É usado pelo menu, pelo guard de rotas e pelo montador de permissões.

export const ACTION_LABELS = {
  view: "Visualizar",
  create: "Criar",
  edit: "Editar",
  delete: "Excluir",
  confirm: "Confirmar",
  cancel: "Cancelar",
  approve: "Aprovar",
  reject: "Reprovar",
  print: "Imprimir",
  export: "Exportar",
  import: "Importar",
  view_values: "Ver valores",
  view_costs: "Ver custos",
  view_margin: "Ver margem de lucro",
  adjust_stock: "Alterar estoque",
  inventory: "Fazer inventário",
  close_inventory: "Fechar inventário",
  transfer: "Transferir produtos",
  record_loss: "Registrar perdas",
  record: "Registrar o que foi feito",
  view_history: "Consultar histórico",
  settings: "Alterar configurações",
  manage_settings: "Configurar bobina e impressão",
  manage_printers: "Configurar impressoras",
  manage_templates: "Editar modelos de etiqueta",
  upload_image: "Enviar imagem na etiqueta",
};

const CRUD = ["view", "create", "edit", "delete"];
const VIEW_EXPORT = ["view", "print", "export"];

export const PERMISSION_MODULES = [
  {
    id: "dashboard", label: "Dashboard",
    pages: [
      { id: "overview", label: "Painel geral", route: "/dashboard", actions: ["view", "view_values", "export"] },
      // Telas pessoais da barra inferior (14/11/2026): quem vê o Painel geral
      // abre o próprio Menu e a própria conta. O conteúdo já sai filtrado pelas
      // permissões de cada área, e a parte de empresa só aparece para quem
      // administra usuários.
      { id: "menu", label: "Menu (liberado com o Painel geral)", route: "/dashboard/menu", actions: ["view"], comInicio: true },
      { id: "account", label: "Minha conta (liberada com o Painel geral)", route: "/dashboard/conta", actions: ["view"], comInicio: true },
      { id: "checkout", label: "Assinar o Héfisto (liberada com o Painel geral)", route: "/dashboard/assinar", actions: ["view"], comInicio: true },
      { id: "onboarding", label: "Primeiros passos (liberada com o Painel geral)", route: "/dashboard/implantacao", actions: ["view"], comInicio: true },
      // Central de Inteligência e "Pergunte ao Héfisto". Só abre a porta: cada
      // número ainda exige a permissão da tela de onde ele vem, conferida no
      // servidor (app/lib/intelligence/permissions/mapa.mjs).
      // settings = metas de faturamento, alertas e sensibilidade da unidade (Inteligência > Configurações)
      { id: "intelligence", label: "Central de Inteligência (Héfisto)", route: "/dashboard/inteligencia", actions: ["view", "settings"] },
      // Histórico das conversas com o Jhon e o Nico (17/11/2026). Mesma porta da Central; o banco (RLS) mostra
      // a cada um só as próprias conversas, e as de todos só a quem tem a auditoria (relatorios.audit.view).
      { id: "intelligence_history", label: "Histórico das conversas (Jhon e Nico)", route: "/dashboard/inteligencia/historico", actions: ["view"] },
    ],
  },
  {
    id: "ponto", label: "Ponto eletrônico",
    pages: [
      { id: "clock", label: "Relógio de ponto", route: "/dashboard/rh/ponto", actions: ["view", "create", "edit", "delete", "view_history", "export"] },
      // Tela de bater ponto do colaborador (usa geolocalizacao), diferente do
      // painel de ponto do gestor acima.
      { id: "kiosk", label: "Bater ponto (quiosque)", route: "/dashboard/ponto", actions: ["view", "create"] },
    ],
  },
  {
    id: "estoque", label: "Estoque",
    pages: [
      // HDEV-EST-001: painel e produtos/locais (mostram custo e valor). A tela que
      // abre em Operacional → Estoque é a movimentação (operation/movements abaixo).
      { id: "overview", label: "Painel, produtos e locais (com custo)", route: "/dashboard/operacao/estoque/painel", actions: ["view", "create", "edit", "delete", "adjust_stock", "view_values", "view_costs", "export"] },
      // Entrada propria de proposito, e ela e o ponto da separacao: a tela de
      // operacao (10 campos, linguagem de cozinha) herdava a permissao da
      // visao geral, que mostra custo e valor de estoque. Sem separar, dar ao
      // cozinheiro a tela simples obrigava a dar junto a tela com dinheiro.
      { id: "operation", label: "Estoque — movimentação (sem custo)", route: "/dashboard/operacao/estoque", actions: ["view", "create", "adjust_stock"] },
      // Contagem física (inventário, F2.4A): quem conta não precisa ver custo;
      // finalizar (valorizar e congelar) é ação separada.
      { id: "counts", label: "Contagem de estoque (inventário)", route: "/dashboard/operacao/estoque/contagens", actions: ["view", "inventory", "close_inventory"] },
      // Todos os produtos (27/10/2026): saldo por local, ritmo de saída/entrada
      // e mínimo/máximo sugerido. Sem custo; "edit" = gravar mínimo e máximo.
      { id: "all_products", label: "Todos os produtos e mínimo/máximo", route: "/dashboard/operacao/estoque/produtos", actions: ["view", "edit"] },
      // Compras (F2.4B): registro oficial, custo médio e conta a pagar. Vê custo.
      { id: "purchases", label: "Compras e custo médio", route: "/dashboard/operacao/estoque/compras", actions: ["view", "create", "confirm", "cancel", "view_costs"] },
      // CMV real (F2.4C): leitura; "edit" = lançar o faturamento diário (se habilitado).
      { id: "cmv", label: "CMV real", route: "/dashboard/operacao/estoque/cmv", actions: ["view", "edit"] },
      // EST-MOV-1: lançar ENTRADA/RETIRADA (o banco confere esta chave). Sem
      // editar nem apagar: correção é estorno, e estorno é da página abaixo.
      { id: "movements", label: "Entrada e retirada de estoque", route: "/dashboard/operacao/estoque", actions: ["view", "create"] },
      // Segurança da contagem: approve = estornar/ajustar com o PIN do
      // administrador; settings = trocar o PIN e ligar/desligar contagem cega.
      { id: "security", label: "Segurança do estoque (PIN, estorno e ajuste)", route: "/dashboard/configuracoes/estoque", actions: ["view", "approve", "settings"] },
      { id: "products", label: "Produtos", route: "/dashboard/operacao/ingredientes", actions: [...CRUD, "import", "export", "view_costs"] },
      { id: "entries", label: "Entrada de estoque", route: "/dashboard/operacao/notas", actions: [...CRUD, "confirm", "cancel", "view_costs"] },
      { id: "outputs", label: "Saída de estoque", route: "/dashboard/operacao/estoque", actions: ["view", "create", "confirm", "cancel", "adjust_stock"] },
      { id: "inventory", label: "Inventário", route: "/dashboard/gestao/inventario", actions: ["view", "create", "edit", "inventory", "close_inventory", "export"] },
      { id: "transfers", label: "Transferências", route: "/dashboard/operacao/estoque", actions: ["view", "create", "confirm", "cancel", "transfer"] },
      { id: "losses", label: "Perdas", route: "/dashboard/operacao/estoque", actions: ["view", "create", "approve", "record_loss", "view_history"] },
      { id: "suppliers", label: "Fornecedores", route: "/dashboard/operacao/fornecedores", actions: CRUD },
      /* Etiquetas: imprimir é do operacional; mexer em bobina, impressora,
         modelo e imagem é administrativo. Separado de propósito — quem está na
         cozinha não deve nem enxergar a configuração técnica. */
      { id: "labels", label: "Etiquetas e validade", route: "/dashboard/operacao/etiquetas", actions: ["view", "create", "edit", "delete", "print", "manage_settings", "manage_printers", "manage_templates", "upload_image"] },
    ],
  },
  {
    id: "cozinha", label: "Cozinha",
    pages: [
      { id: "search", label: "Busca da cozinha", route: "/dashboard/operacao/consulta?dept=cozinha", actions: ["view"] },
      { id: "notes", label: "Anotações da cozinha", route: "/dashboard/operacao/anotacoes?dept=cozinha", actions: ["view", "create"] },
      { id: "recipes", label: "Fichas técnicas", route: "/dashboard/operacao/fichas?dept=cozinha", actions: [...CRUD, "view_costs", "print", "export"] },
      // Precificação separada da ficha, como no Delivery (dono, 27/11/2026).
      { id: "pricing", label: "Precificação (preço, CMV e lucro)", route: "/dashboard/operacao/precificacao?dept=cozinha", actions: ["view", "edit", "view_costs"] },
      // Lista de compras com pesquisa de preço por lugar (dono, 28/11/2026).
      { id: "shopping_list", label: "Lista de compras (pesquisa de preço)", route: "/dashboard/operacao/lista-de-compras?dept=cozinha", actions: ["view", "create", "edit", "view_costs"] },
      { id: "assembly", label: "Guia de montagem", route: "/dashboard/operacao/montagem?dept=cozinha", actions: [...CRUD, "print"] },
      { id: "portioning", label: "Porcionamento (gramas no prato)", route: "/dashboard/operacao/posicionamento", actions: [...CRUD, "print"] },
      { id: "brines", label: "Calculadora de salmoura", route: "/dashboard/operacao/salmouras", actions: CRUD },
      { id: "breading", label: "Empanados", route: "/dashboard/operacao/empanados", actions: CRUD },
      { id: "sauces", label: "Molhos (lista de bases de molho)", route: "/dashboard/operacao/molhos", actions: ["view"] },
      { id: "base_stock", label: "Estoque de bases (entrada e saída)", route: "/dashboard/operacao/estoque-bases", actions: ["view", "create"] },
      { id: "production", label: "Produção do dia", route: "/dashboard/operacao/producao?dept=cozinha", actions: ["view", "create", "edit", "confirm", "cancel", "print"] },
      { id: "cleaning", label: "Controles de limpeza", route: "/dashboard/operacao/controles", actions: CRUD },
      // Fritadeira e coifa (24/11/2026): abastecer, filtrar e limpar com passo a passo, agenda e registros.
      { id: "equipment", label: "Fritadeira e coifa (agenda e passo a passo)", route: "/dashboard/operacao/equipamentos", actions: [...CRUD, "record"] },
      // A entrada de producao acima traz ?dept=cozinha. Quando a URL vem SEM
      // dept, o filtro descarta as duas variantes e a rota caia na entrada
      // generica /dashboard. Esta entrada sem dept cobre esse caso e, por
      // prefixo, o memorando.
      { id: "production_all", label: "Produção do dia (todos os setores)", route: "/dashboard/operacao/producao", actions: ["view", "create", "edit", "confirm", "cancel", "print"] },
      { id: "expiry", label: "Controle de validade", route: "/dashboard/operacao/validade", actions: [...CRUD, "print"] },
      { id: "guides", label: "Guias de uso e função", route: "/dashboard/operacao/guias", actions: ["view", "print"] },
      { id: "kds", label: "KDS — telão da cozinha", route: "/dashboard/kds", actions: ["view", "confirm", "cancel"] },
      // Cobre por prefixo /dashboard/cozinha/kds e /dashboard/cozinha/producao.
      { id: "sector", label: "Operação da cozinha (tablet)", route: "/dashboard/cozinha", actions: ["view", "create", "edit", "confirm"] },
    ],
  },
  {
    id: "bar", label: "Bar",
    pages: [
      { id: "products", label: "Produtos", route: "/dashboard/operacao/ingredientes?dept=bar", actions: [...CRUD, "view_costs"] },
      { id: "search", label: "Busca do bar", route: "/dashboard/operacao/consulta?dept=bar", actions: ["view"] },
      { id: "notes", label: "Anotações do bar", route: "/dashboard/operacao/anotacoes?dept=bar", actions: ["view", "create"] },
      { id: "recipes", label: "Fichas de drinks", route: "/dashboard/operacao/fichas?dept=bar", actions: [...CRUD, "view_costs", "print"] },
      { id: "pricing", label: "Precificação dos drinks", route: "/dashboard/operacao/precificacao?dept=bar", actions: ["view", "edit", "view_costs"] },
      { id: "shopping_list", label: "Lista de compras do bar (pesquisa de preço)", route: "/dashboard/operacao/lista-de-compras?dept=bar", actions: ["view", "create", "edit", "view_costs"] },
      { id: "assembly", label: "Guia de montagem", route: "/dashboard/operacao/montagem?dept=bar", actions: [...CRUD, "print"] },
      { id: "production", label: "Produção do dia", route: "/dashboard/operacao/producao?dept=bar", actions: ["view", "create", "edit", "confirm", "cancel"] },
      // Cobre por prefixo /dashboard/bar/producao e /dashboard/bar/tablet.
      { id: "sector", label: "Operação do bar (tablet)", route: "/dashboard/bar", actions: ["view", "create", "edit", "confirm"] },
      { id: "drinks_legacy", label: "Drinks (redireciona para as fichas)", route: "/dashboard/operacao/drinks", actions: ["view"] },
    ],
  },
  {
    id: "salao", label: "Salão",
    pages: [
      { id: "overview", label: "Visão do salão", route: "/dashboard/modulo/salao", actions: ["view"] },
      { id: "tables", label: "Mesas", route: "/dashboard/mesas", actions: ["view", "create", "edit", "cancel", "view_values"] },
      { id: "training", label: "Treinamentos", route: "/dashboard/salao/treinamento", actions: CRUD },
      { id: "training_pick", label: "Escolher área de treinamento", route: "/dashboard/treinamentos", actions: CRUD },
      { id: "notes", label: "Observações", route: "/dashboard/operacao/observacoes", actions: CRUD },
      // Cobre por prefixo /dashboard/salao/mesas e /dashboard/salao/online.
      // cancel: cancelar venda já recebida (COM-4, 07/11/2026). Só gerente: o caixa recebe, não desfaz.
      { id: "sector", label: "Operação do salão", route: "/dashboard/salao", actions: ["view", "create", "edit", "confirm", "cancel", "view_values"] },
    ],
  },
  {
    id: "treinamento", label: "Treinamento",
    pages: [
      { id: "my", label: "Meu treinamento", route: "/dashboard/treinamento", actions: ["view"] },
      { id: "team", label: "Treinamento da equipe", route: "/dashboard/treinamento/equipe", actions: ["view", "create", "cancel", "approve"] },
      { id: "content", label: "Héfisto Estúdio", route: "/dashboard/treinamento/estudio", actions: ["view", "edit", "approve"] },
    ],
  },
  {
    id: "rh", label: "RH",
    pages: [
      { id: "overview", label: "Painel de RH", route: "/dashboard/rh", actions: ["view", "view_values", "export"] },
      { id: "extras", label: "Cadastro de extras", route: "/dashboard/rh/extra", actions: [...CRUD, "view_values", "view_history"] },
      { id: "employees", label: "Funcionários", route: "/dashboard/rh/gestao", actions: [...CRUD, "view_values", "view_history"] },
      // PIN do ponto (14/11/2026): quem edita funcionários define o PIN de 4 números de cada um.
      { id: "employees_pin", label: "PIN do ponto", route: "/dashboard/rh/pins", actions: ["view", "edit"] },
      // Ações rápidas do RH (23/11/2026): folga de domingo, folga, atestado, feriado e atalho para corrigir ponto.
      { id: "quick", label: "Ações rápidas do RH (folga, domingo, atestado, feriado)", route: "/dashboard/rh/rapido", actions: ["view", "edit"] },
      { id: "payroll", label: "Folha de pagamento", route: "/dashboard/rh/fechamento", actions: [...CRUD, "confirm", "view_values", "export"] },
      { id: "orgchart", label: "Organograma", route: "/dashboard/rh/organograma", actions: CRUD },
      { id: "recruiting", label: "Recrutamento", route: "/dashboard/rh/recrutamento", actions: CRUD },
      { id: "minutes", label: "Atas de reunião", route: "/dashboard/rh/atas", actions: [...CRUD, "print"] },
      // Entrada propria de proposito: sem ela, o cardapio do refeitorio herdava
      // a permissao do Painel de RH, que mostra salario. Quem cozinha para a
      // equipe precisa ver o cardapio, nao a folha.
      { id: "staff_menu", label: "Janta dos funcionários", route: "/dashboard/rh/cardapio-funcionarios", actions: [...CRUD, "print"] },
      { id: "employee_portal", label: "Portal do colaborador", route: "/dashboard/rh/colaborador", actions: ["view", "edit", "view_history"] },
      { id: "admin_expenses", label: "Compras do mês", route: "/dashboard/rh/gastos-admin", actions: [...CRUD, "approve", "view_values", "export"] },
    ],
  },
  {
    id: "financeiro", label: "Financeiro",
    pages: [
      { id: "cashflow", label: "Fluxo de caixa", route: "/dashboard/financeiro", actions: [...CRUD, "approve", "reject", "view_values", "export"] },
      // A tela foi absorvida pela Pizza do Lucro; a rota segue viva como
      // redirecionamento, entao continua no catalogo para nao virar 403.
      { id: "breakeven", label: "Ponto de equilíbrio (redireciona)", route: "/dashboard/financeiro/equilibrio", actions: VIEW_EXPORT },
      { id: "dre", label: "Resultado (DRE)", route: "/dashboard/financeiro/dre", actions: [...VIEW_EXPORT, "confirm", "view_values", "view_margin"] },
      { id: "cmv", label: "CMV", route: "/dashboard/financeiro/cmv", actions: [...VIEW_EXPORT, "view_costs", "view_margin"] },
      // Resultado do mês: faturamento, custos um por um, CMO do RH, CMV das contagens, equilíbrio (27/10/2026).
      { id: "monthly_result", label: "Resultado do mês (lucro e ponto de equilíbrio)", route: "/dashboard/financeiro/resultado", actions: [...VIEW_EXPORT, "edit", "view_costs", "view_margin"] },
      // Custo por dia: cada conta, pessoa e equipe por dia, venda mínima e simulador do dia (28/11/2026).
      { id: "daily_cost", label: "Custo por dia", route: "/dashboard/financeiro/custo-do-dia", actions: [...VIEW_EXPORT, "view_costs"] },
      { id: "pizza_lucro", label: "Pizza do Lucro", route: "/dashboard/financeiro/pizza", actions: [...VIEW_EXPORT, "view_costs", "view_margin"] },
      { id: "fiscal", label: "Dados fiscais", route: "/dashboard/gestao/fiscal", actions: [...CRUD, "view_values", "settings"] },
    ],
  },
  {
    id: "compras", label: "Compras",
    pages: [
      // Lista de compras salva + O que comprar (dono, 01/12/2026).
      { id: "shopping_lists", label: "Lista de compras (montar e salvar)", route: "/dashboard/operacao/listas-de-compras", actions: ["view", "create", "edit", "delete"] },
      { id: "shopping_run", label: "O que comprar (marcar compras e lançar)", route: "/dashboard/operacao/o-que-comprar", actions: ["view", "edit", "confirm", "view_costs"] },
      { id: "price_research", label: "Pesquisa de preço por mercado", route: "/dashboard/operacao/lista-de-compras", actions: ["view", "create", "edit", "view_costs"] },
      { id: "orders", label: "Pedidos aos fornecedores", route: "/dashboard/operacao/compras", actions: [...CRUD, "approve", "reject", "confirm", "view_costs", "export"] },
      { id: "invoices", label: "Entrada de notas", route: "/dashboard/operacao/notas", actions: [...CRUD, "confirm", "cancel", "view_costs"] },
      { id: "suppliers", label: "Fornecedores", route: "/dashboard/operacao/fornecedores", actions: CRUD },
    ],
  },
  {
    id: "checklist", label: "Checklist",
    pages: [
      { id: "pick_area", label: "Escolher área", route: "/dashboard/checklists", actions: ["view", "create", "edit", "confirm", "view_history"] },
      { id: "execution", label: "Execução", route: "/dashboard/operacao/rotina", actions: ["view", "create", "edit", "confirm", "view_history"] },
      { id: "templates", label: "Modelos", route: "/dashboard/checklists/gerenciar", actions: CRUD },
    ],
  },
  {
    id: "fichas", label: "Fichas técnicas",
    pages: [
      { id: "search", label: "Busca da equipe (todas as áreas)", route: "/dashboard/operacao/consulta", actions: ["view"] },
      { id: "notes", label: "Anotações da equipe (todas as áreas)", route: "/dashboard/operacao/anotacoes", actions: ["view", "create"] },
      { id: "recipes", label: "Fichas técnicas", route: "/dashboard/operacao/fichas", actions: [...CRUD, "view_costs", "view_margin", "print", "export", "import"] },
      { id: "pricing", label: "Precificação", route: "/dashboard/operacao/precificacao", actions: ["view", "edit", "view_costs"] },
      { id: "assembly", label: "Guia de montagem", route: "/dashboard/operacao/montagem", actions: [...CRUD, "print"] },
    ],
  },
  {
    id: "relatorios", label: "Relatórios",
    pages: [
      { id: "reports", label: "Relatórios gerenciais", route: "/dashboard/relatorios", actions: VIEW_EXPORT },
      { id: "audit", label: "Auditoria", route: "/dashboard/gestao/auditoria", actions: ["view", "view_history", "export"] },
    ],
  },
  {
    id: "tarefas", label: "Tarefas e notificações",
    pages: [
      { id: "tasks", label: "Tarefas", route: "/dashboard/tarefas", actions: CRUD },
      { id: "weekly_plan", label: "Planejamento da semana", route: "/dashboard/planejamento", actions: CRUD },
      { id: "notifications", label: "Notificações", route: "/dashboard/notificacoes", actions: ["view", "edit", "delete"] },
    ],
  },
  {
    id: "vendas", label: "Vendas",
    pages: [
      { id: "pdv", label: "Vendas / PDV", route: "/dashboard/vendas", actions: [...CRUD, "confirm", "cancel", "view_values", "print"] },
      { id: "delivery", label: "Delivery", route: "/dashboard/delivery", actions: [...CRUD, "confirm", "cancel", "view_values"] },
      { id: "ifood", label: "iFood", route: "/dashboard/canais/ifood", actions: ["view", "edit", "settings"] },
    ],
  },
  {
    id: "clientes", label: "Clientes e marketing",
    pages: [
      { id: "overview", label: "Clientes", route: "/dashboard/clientes", actions: [...CRUD, "view_values", "export"] },
      { id: "crm", label: "CRM", route: "/dashboard/clientes/crm", actions: CRUD },
      { id: "campaigns", label: "Campanhas", route: "/dashboard/clientes/campanhas", actions: CRUD },
      { id: "nps", label: "NPS", route: "/dashboard/clientes/nps", actions: ["view", "edit", "export"] },
      // Fidelidade: ver saldos (view), lançar selo de balcão/ajuste (edit), entregar prêmio e usar cashback (confirm).
      // As mesmas chaves (clientes.loyalty.*) são conferidas no banco pelas funções da FIDELIDADE-1.
      { id: "loyalty", label: "Fidelidade e cadastro", route: "/dashboard/clientes/fidelidade", actions: ["view", "edit", "confirm"] },
      { id: "coupons", label: "Cupons", route: "/dashboard/marketing/cupons", actions: CRUD },
      // Sinalização digital (TVs de marketing, 07/11/2026): parear TV (create),
      // enviar arte/vídeo (create), trocar conteúdo, playlists e programação
      // (edit), excluir (delete). Conferido no servidor em /api/sinalizacao.
      { id: "signage", label: "Sinalização digital (TVs)", route: "/dashboard/marketing/sinalizacao", actions: CRUD },
    ],
  },
  // Parcerias (dono, 28/11/2026): quem traz clientes e o que ganha. As mesmas
  // chaves (parcerias.partners.*) são conferidas no banco pelas políticas da PARC-1.
  {
    id: "parcerias", label: "Parcerias",
    pages: [
      { id: "partners", label: "Parcerias", route: "/dashboard/parcerias", actions: [...CRUD, "view_values"] },
    ],
  },
  {
    id: "eventos", label: "Eventos",
    pages: [
      { id: "events", label: "Eventos", route: "/dashboard/eventos", actions: [...CRUD, "approve", "cancel", "view_values", "view_costs", "print", "export"] },
      // Orçamento rápido por pessoa: vê custo das fichas e cria o evento (27/10/2026).
      { id: "quick_budget", label: "Simulador do evento (mesa, buffet, bar, equipe)", route: "/dashboard/reservas-eventos/rapido", actions: ["view", "create", "view_costs"] },
      // Metas do mês e do ano: lucro e faturamento contratados (06/11/2026). Mostra valores e custos.
      { id: "goals", label: "Metas dos eventos", route: "/dashboard/reservas-eventos/metas", actions: ["view", "edit"] },
      // Dashboard gerencial dos eventos (08/11/2026): contratado, margens, custos e funil. Mostra valores e custos.
      { id: "management", label: "Dashboard gerencial dos eventos", route: "/dashboard/reservas-eventos/gerencial", actions: ["view"] },
      { id: "budget", label: "Eventos e Reservas", route: "/dashboard/reservas-eventos/eventos", actions: [...CRUD, "approve", "reject", "view_values", "view_costs", "print"] },
      { id: "operation", label: "Eventos na operação", route: "/dashboard/operacao/eventos", actions: [...CRUD, "confirm", "cancel"] },
      // Cobre por prefixo /dashboard/reservas-eventos/agenda, /reservas e
      // /contatos (a de /eventos tem entrada própria acima). A raiz abre o funil.
      { id: "overview", label: "Reservas e Eventos (visão geral)", route: "/dashboard/reservas-eventos", actions: ["view"] },
      // Orçamento de buffet: monta o cardápio do evento com o custo das fichas.
      { id: "quote", label: "Orçamento de buffet", route: "/dashboard/operacao/orcamento", actions: [...CRUD, "view_costs", "print"] },
    ],
  },
  {
    id: "cardapio", label: "Cardápio e produção",
    pages: [
      { id: "menu", label: "Cardápio", route: "/dashboard/operacao/cardapio", actions: [...CRUD, "view_costs", "view_margin", "import", "export"] },
      { id: "campaigns", label: "Campanhas IA (Experience)", route: "/dashboard/experience/campanhas", actions: [...CRUD, "view_values", "export"] },
      { id: "intelligence_exp", label: "Intelligence (Experience)", route: "/dashboard/experience/intelligence", actions: ["view", "view_values", "export"] },
      { id: "products", label: "Produtos de venda", route: "/dashboard/operacao/produtos", actions: [...CRUD, "view_costs", "view_margin"] },
      { id: "engineering", label: "Engenharia de cardápio", route: "/dashboard/operacao/engenharia", actions: ["view", "edit", "view_costs", "view_margin", "export"] },
      { id: "packaging", label: "Embalagens", route: "/dashboard/operacao/embalagens", actions: CRUD },
      { id: "beers", label: "Cervejas", route: "/dashboard/cervejas", actions: CRUD },
    ],
  },
  {
    id: "gestao", label: "Gestão",
    pages: [
      { id: "overview", label: "Painel de gestão", route: "/dashboard/gestao", actions: ["view"] },
      { id: "maintenance", label: "Manutenção", route: "/dashboard/gestao/manutencao", actions: CRUD },
      { id: "documents", label: "Documentos", route: "/dashboard/gestao/documentos", actions: [...CRUD, "view_values", "print"] },
      { id: "supplies", label: "Suprimentos", route: "/dashboard/gestao/suprimentos", actions: CRUD },
      { id: "units", label: "Gestão de unidades", route: "/dashboard/rede/gestao", actions: [...CRUD, "settings"] },
      { id: "network", label: "Visão da rede", route: "/dashboard/rede", actions: ["view", "view_values", "export"] },
      { id: "ai", label: "Assistente Heitor", route: "/dashboard/ia/heitor", actions: ["view", "create"] },
      // Green Dot Assist (tablet da loja): conversa, fichas, manutenção e escala.
      { id: "store_assistant", label: "Green Dot Assist (assistente da loja)", route: "/dashboard/assistente", actions: ["view", "create"] },
      { id: "maintenance_assist", label: "Manutenção de equipamentos (assistente)", route: "/dashboard/operacao/manutencao", actions: ["view", "create"] },
      // Cobre por prefixo processos, rankings, nao-conformidades e a TV.
      { id: "operational_center", label: "Central Operacional", route: "/dashboard/operacao/inteligente", actions: [...CRUD, "confirm", "approve", "export"] },
      { id: "cleaning_supplies", label: "Produtos de limpeza na despensa", route: "/dashboard/operacao/limpeza", actions: [...CRUD, "adjust_stock"] },
      // Cadastro e estoque de limpeza, produtos da máquina de lavar (cozinha e bar) e embalagens (27/10).
      { id: "home_materials", label: "Limpeza, máquina de lavar e embalagens (entrada)", route: "/dashboard/operacao/materiais", actions: ["view"] },
      { id: "cleaning_products", label: "Produtos de limpeza (cadastro e estoque)", route: "/dashboard/operacao/materiais/limpeza", actions: [...CRUD, "adjust_stock"] },
      { id: "dishwasher_products", label: "Produtos da máquina de lavar (cadastro e estoque)", route: "/dashboard/operacao/materiais/maquina", actions: [...CRUD, "adjust_stock"] },
      { id: "packaging_stock", label: "Embalagens (cadastro e estoque)", route: "/dashboard/operacao/materiais/embalagens", actions: [...CRUD, "adjust_stock"] },
      { id: "areas", label: "Áreas de trabalho", route: "/dashboard/area", actions: ["view"] },
    ],
  },
  {
    id: "configuracoes", label: "Configurações",
    pages: [
      { id: "store", label: "Dados da loja", route: "/dashboard/configuracoes", actions: ["view", "edit", "settings"] },
      // Modelos das vias (cozinha, bar, conferência, recibo), impressora de cada setor no aparelho e observações prontas (07/11/2026).
      { id: "printing", label: "Impressão e observações prontas", route: "/dashboard/configuracoes/impressao", actions: ["view", "edit"] },
      { id: "users", label: "Usuários e acessos", route: "/dashboard/configuracoes/usuarios", actions: [...CRUD, "settings", "view_history"] },
      // Pedidos de cadastro da página inicial (21/11/2026). O banco só mostra ao administrador da plataforma.
      { id: "signup_requests", label: "Pedidos de cadastro", route: "/dashboard/configuracoes/pedidos-cadastro", actions: ["view", "edit"] },
      { id: "profiles", label: "Perfis de acesso", route: "/dashboard/configuracoes/perfis", actions: [...CRUD, "settings"] },
      { id: "units", label: "Empresas e unidades", route: "/dashboard/configuracoes", actions: [...CRUD, "settings"] },
      { id: "stores", label: "Lojas", route: "/dashboard/lojas", actions: [...CRUD, "settings"] },
      { id: "departments", label: "Departamentos", route: "/dashboard/departamentos", actions: [...CRUD, "settings"] },
    ],
  },
  {
    // Consultório médico (21/11/2026). Dado de saúde: além da permissão da
    // rota, o banco só mostra pacientes a quem tem a unidade do consultório
    // (CONS-1) e a ficha só ao médico que escreveu.
    id: "consultorio", label: "Consultório",
    pages: [
      { id: "schedule", label: "Agenda do consultório", route: "/dashboard/consultorio", actions: [...CRUD] },
      { id: "care", label: "Atendimento (fila e ficha de retorno)", route: "/dashboard/consultorio/atendimento", actions: [...CRUD] },
      { id: "patients", label: "Pacientes", route: "/dashboard/consultorio/pacientes", actions: [...CRUD] },
      { id: "financial", label: "Preço e lucro da consulta", route: "/dashboard/consultorio/financeiro", actions: ["view", "edit", "view_values"] },
      { id: "settings", label: "Tipos de consulta e convênios", route: "/dashboard/consultorio/cadastros", actions: ["view", "edit", "settings"] },
    ],
  },
  {
    id: "marmitaria", label: "Delivery",
    pages: [
      // Seis áreas (14/10/2026). Os ids antigos que continuam servem às mesmas
      // funções; os que sumiram (pedidos, cardápio, precificação…) viraram abas.
      { id: "overview", label: "Visão Geral", route: "/dashboard/marmitaria", actions: [...VIEW_EXPORT, "view_values"] },
      // Dashboard gerencial (08/11/2026): margens, custos fixos, ponto de equilíbrio e resultado.
      { id: "management", label: "Dashboard gerencial", route: "/dashboard/marmitaria/gerencial", actions: ["view", "view_values", "view_margin"] },
      { id: "recipes", label: "Ficha técnica, embalagens, cardápio e preços", route: "/dashboard/marmitaria/marmitas", actions: [...CRUD, "view_costs", "view_margin"] },
      { id: "stock", label: "Estoque e Produção", route: "/dashboard/marmitaria/estoque", actions: [...CRUD, "transfer", "confirm", "view_costs"] },
      { id: "hr", label: "Funcionários e CMO", route: "/dashboard/marmitaria/funcionarios", actions: [...CRUD, "view_values"] },
      { id: "financial", label: "Financeiro, DRE e Simulador", route: "/dashboard/marmitaria/financeiro", actions: [...CRUD, "view_values", "view_margin", "export"] },
      { id: "settings", label: "Configurações da Marmitaria", route: "/dashboard/marmitaria/configuracoes", actions: ["view", "edit", "settings"] },
      // Cardápios dos concorrentes do delivery (17/11/2026): o Jhon lê o print, guarda e compara com as nossas marmitas.
      { id: "competitors", label: "Concorrentes do delivery", route: "/dashboard/marmitaria/concorrentes", actions: [...CRUD] },
      // Treinamento do delivery (21/11/2026): manual de operação por posição, impresso para o funcionário.
      { id: "training", label: "Treinamento do delivery", route: "/dashboard/marmitaria/treinamento", actions: [...CRUD, "export"] },
    ],
  },
];

export const permissionKey = (moduleId, pageId, action = "view") =>
  `${moduleId}.${pageId}.${action}`;

export const allPermissionKeys = () => PERMISSION_MODULES.flatMap((module) =>
  module.pages.flatMap((page) => page.actions.map((action) => permissionKey(module.id, page.id, action)))
);

export function permissionMatches(granted, wanted) {
  if (granted === "*" || granted === wanted) return true;
  const [moduleId, pageId] = wanted.split(".");
  return granted === `${moduleId}.*` || granted === `${moduleId}.${pageId}.*`;
}

export function hasPermission(session, wanted) {
  if (!session) return false;
  if (session.papel === "admin" || session.super_admin || session.permissions === "*") return true;
  const permissions = Array.isArray(session.permissions) ? session.permissions : [];
  return permissions.some((granted) => permissionMatches(granted, wanted));
}

function routeParts(route = "") {
  const [path, query = ""] = route.split("?");
  return { path, params: new URLSearchParams(query) };
}

export function pagesForRoute(pathname, search = "") {
  const currentParams = search instanceof URLSearchParams ? search : new URLSearchParams(String(search).replace(/^\?/, ""));
  let candidates = PERMISSION_MODULES.flatMap((module) =>
    module.pages.map((page) => ({ module, page, parsed: routeParts(page.route) }))
  ).filter(({ parsed }) => pathname === parsed.path || pathname.startsWith(`${parsed.path}/`));

  const currentDept = currentParams.get("dept");
  if (currentDept) {
    candidates = candidates.filter(({ parsed }) => !parsed.params.has("dept") || parsed.params.get("dept") === currentDept);
  } else if (candidates.some(({ parsed }) => !parsed.params.has("dept"))) {
    candidates = candidates.filter(({ parsed }) => !parsed.params.has("dept"));
  }
  candidates.sort((a, b) => {
    const deptA = a.parsed.params.has("dept") && a.parsed.params.get("dept") === currentParams.get("dept") ? 1 : 0;
    const deptB = b.parsed.params.has("dept") && b.parsed.params.get("dept") === currentParams.get("dept") ? 1 : 0;
    return deptB - deptA || b.parsed.path.length - a.parsed.path.length;
  });
  return candidates;
}

export function pageForRoute(pathname, search = "") {
  return pagesForRoute(pathname, search)[0] || null;
}

/* As entradas MAIS ESPECÍFICAS que casaram com a rota.
 *
 * `pagesForRoute` casa por prefixo, então uma rota como
 * /dashboard/rh/fechamento casa com três entradas: a própria, o painel de RH
 * (/dashboard/rh) e a tela inicial (/dashboard). Como /dashboard é prefixo de
 * TODO o sistema, perguntar "o usuário tem permissão em alguma delas?" fazia
 * `dashboard.overview.view` — a permissão básica que todo funcionário recebe
 * para ver a tela inicial — abrir folha de pagamento, DRE e a própria tela de
 * usuários e acessos.
 *
 * Quem manda é a entrada mais específica, como em qualquer roteador. Empates
 * (duas entradas para a mesma rota, ou as variantes ?dept=) continuam valendo
 * como alternativas: ter a permissão de qualquer uma delas basta.
 */
function maisEspecificas(candidatas) {
  if (!candidatas.length) return candidatas;
  const alvo = candidatas[0].parsed.path.length;
  return candidatas.filter((c) => c.parsed.path.length === alvo);
}

export function canAccessRoute(session, pathname, search = "") {
  if (!session) return false;
  if (session.papel === "admin" || session.super_admin || session.permissions === "*") return true;
  if (session.is_app && Array.isArray(session.allowed_routes)) {
    return session.allowed_routes.some((r) => {
      const [path] = r.split("?");
      return pathname === path || pathname.startsWith(`${path}/`);
    });
  }
  const found = maisEspecificas(pagesForRoute(pathname, search));
  if (!found.length) return false;
  return found.some(({ module, page }) => hasPermission(session, permissionKey(module.id, page.id, "view"))
    || (page.comInicio && hasPermission(session, permissionKey("dashboard", "overview", "view"))));
}

export function permittedRoutes(session) {
  if (!session || session.permissions === "*" || session.papel === "admin" || session.super_admin) return null;
  if (session.is_app && Array.isArray(session.allowed_routes)) {
    return session.allowed_routes;
  }
  return PERMISSION_MODULES.flatMap((module) =>
    module.pages
      .filter((page) => hasPermission(session, permissionKey(module.id, page.id, "view")))
      .map((page) => page.route)
  );
}
