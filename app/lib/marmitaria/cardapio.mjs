// CARDÁPIO DA MARMITARIA (pedido do dono, 05/11/2026): a Ficha técnica mostra
// só o custo; o Cardápio forma o preço e mostra o que sobra. A equipe (CMO) e
// os custos fixos entram em cada marmita pela conta do mês ÷ marmitas por mês
// (ESTIMATIVA). Sem base, o valor fica null e a tela diz o que falta: nada é
// presumido. Funções puras (testes em cardapio.test.mjs).

import { MODELOS_CANAL, PLATAFORMAS_PADRAO, normalizarCanal, r2 } from "./nucleo.mjs";

export const CATEGORIAS_FICHA = ["Marmitas de frango", "Marmitas de carne", "Sobremesas", "Refrigerantes", "Sucos"];

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const preenchido = (v) => v !== null && v !== undefined && String(v).trim() !== "";
const numero = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const t = String(v ?? "").trim();
  const x = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(x) ? x : 0;
};

/** Em que parte de um combo o item entra, pela categoria da ficha. */
export function grupoDaCategoria(categoria) {
  const c = semAcento(categoria);
  if (/refrigerante|refri|suco|bebida|agua|cerveja|energetico|drink/.test(c)) return "bebida";
  if (/sobremesa|doce|pudi[mn]|mousse|bolo|torta|sorvete|acai/.test(c)) return "sobremesa";
  return "marmita";
}

/** Categorias na ordem do cardápio: as combinadas com o dono e depois as outras. */
export function ordenarCategorias(categorias = []) {
  const ordem = (c) => { const i = CATEGORIAS_FICHA.indexOf(c); return i < 0 ? CATEGORIAS_FICHA.length : i; };
  return [...new Set(categorias)].sort((a, b) => ordem(a) - ordem(b) || String(a).localeCompare(String(b), "pt-BR"));
}

/** Plataformas ligadas; sem cadastro, as quatro de sempre, ainda sem taxa. */
// Canal desligado mas com a taxa média preenchida também entra na comparação
// (dono, 28/11/2026: "ter o iFood e Keeta também"): dá para ver quanto o prato
// lucraria lá antes de ligar. Vem marcado como simulado.
export function canaisDoCardapio(config) {
  const lista = config?.canais || [];
  const ativos = lista.filter((c) => c.ativo);
  const simulados = lista.filter((c) => !c.ativo && Number(c.taxa_media_pct) > 0).map((c) => ({ ...c, simulado: true }));
  const todos = [...ativos, ...simulados];
  return todos.length ? todos : MODELOS_CANAL.filter((m) => PLATAFORMAS_PADRAO.includes(m.id)).map(normalizarCanal);
}

export const ehMei = (config) => config?.rateio?.regime === "mei";

export function mesAnterior(diaIso) {
  const [a, m] = String(diaIso).split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

/** Tira do DRE do mês o que é equipe e o que é custo fixo. */
/** Da equipe alocada na marmitaria: parte fixa (salário, encargos, provisões, benefícios) e extras/diárias. */
export function partesDaEquipe(linhas = []) {
  let fixa = 0, extras = 0;
  for (const l of linhas) {
    const total = numero(l.custoTotal), naMarmitaria = numero(l.marmitaria);
    if (!(naMarmitaria > 0)) continue;
    const fracao = total > 0 ? naMarmitaria / total : 1;
    const ext = Math.min(naMarmitaria, numero(l.extras) * fracao);
    extras += ext;
    fixa += naMarmitaria - ext;
  }
  return [{ nome: "Equipe fixa", valor: r2(fixa) }, { nome: "Extras e diárias", valor: r2(extras) }].filter((p) => p.valor > 0);
}

export function baseDosCustos(mesApurado) {
  const op = (mesApurado?.dre?.linhas || []).find((l) => l.id === "operacionais");
  const filhos = op?.filhos || [];
  const ehEquipe = (f) => /^(CMO|Pessoal)/.test(f.rotulo || "");
  const somar = (lista) => r2(lista.reduce((t, f) => t + numero(f.valor), 0));
  return {
    cmoMes: somar(filhos.filter(ehEquipe)),
    cmoLinhas: (mesApurado?.cmo?.linhas || []).filter((l) => numero(l.marmitaria) > 0).map((l) => ({ nome: l.nome, valor: numero(l.marmitaria) })),
    // Equipe fixa × extras e diárias (dono, 22/11/2026: "na equipe sai aparecendo fixos e extras").
    cmoPartes: partesDaEquipe(mesApurado?.cmo?.linhas || []),
    fixosContasMes: somar(filhos.filter((f) => !ehEquipe(f))),
    vendidasMes: r2((mesApurado?.vendas || []).reduce((t, v) => t + numero(v.quantidade), 0)),
  };
}

/**
 * Quanto a equipe e os custos fixos pesam em cada marmita. O que o dono digita
 * em Configurações vale sobre o que veio do sistema; o volume digitado vale
 * sobre as vendas do mês. ESTIMATIVA.
 */
export function custosEmbutidos({ cmoMes = 0, cmoLinhas = [], cmoPartes = [], fixosContasMes = 0, vendidasMes = 0, config = {} } = {}) {
  const r = config?.rateio || {};
  const mapa = (Array.isArray(r.custos_fixos) ? r.custos_fixos : []).filter((c) => String(c?.nome || "").trim() && numero(c?.valor) > 0).map((c) => ({ nome: String(c.nome).trim(), valor: numero(c.valor) }));
  const marmitasMes = numero(r.marmitas_mes) > 0 ? numero(r.marmitas_mes) : numero(vendidasMes) > 0 ? numero(vendidasMes) : null;
  const equipe = preenchido(r.cmo_mes) ? numero(r.cmo_mes) : numero(cmoMes) > 0 ? numero(cmoMes) : null;
  // O que o dono mapeou em Configurações manda; sem mapa, valem as contas do mês.
  const fixos = mapa.length ? r2(mapa.reduce((t, c) => t + c.valor, 0)) : preenchido(r.fixos_mes) ? numero(r.fixos_mes) : numero(fixosContasMes) > 0 ? numero(fixosContasMes) : null;
  const porMarmita = (v) => (v === null || marmitasMes === null ? null : r2(v / marmitasMes));
  const cmoPorMarmita = porMarmita(equipe);
  const fixosPorMarmita = porMarmita(fixos);
  // Pró-labore (dono, 21/11/2026): é um custo fixo, mas aparece separado na conta do preço.
  const proLaboreMes = r2(mapa.filter((c) => /pr[oó][\s-]*labore/i.test(c.nome)).reduce((t, c) => t + c.valor, 0));
  const proLaborePorMarmita = proLaboreMes > 0 ? porMarmita(proLaboreMes) : 0;
  // Custos variáveis por marmita (dono, 16/11/2026): gás, talher, sachê,
  // etiqueta… valor que o dono informa por unidade, REAL. A embalagem não
  // entra aqui: já está na ficha técnica de cada marmita.
  const variaveisLinhas = (Array.isArray(r.custos_variaveis) ? r.custos_variaveis : [])
    .filter((c) => String(c?.nome || "").trim() && numero(c?.valor) > 0)
    .map((c) => ({ nome: String(c.nome).trim(), valor: r2(numero(c.valor)) }));
  const variaveisPorMarmita = variaveisLinhas.length ? r2(variaveisLinhas.reduce((t, c) => t + c.valor, 0)) : 0;
  const faltando = [];
  if (marmitasMes === null) faltando.push("marmitas por mês");
  if (equipe === null) faltando.push("equipe");
  if (fixos === null) faltando.push("custos fixos");
  return {
    marmitasMes, cmoMes: equipe, fixosMes: fixos, fixosLinhas: mapa, cmoLinhas: preenchido(r.cmo_mes) ? [] : cmoLinhas, cmoPartes: preenchido(r.cmo_mes) ? [] : cmoPartes, cmoPorMarmita, fixosPorMarmita,
    variaveisLinhas, variaveisPorMarmita, proLaboreMes, proLaborePorMarmita,
    totalPorMarmita: cmoPorMarmita === null && fixosPorMarmita === null && !variaveisPorMarmita ? null : r2((cmoPorMarmita || 0) + (fixosPorMarmita || 0) + variaveisPorMarmita),
    faltando, completo: faltando.length === 0,
  };
}

/** O nome do número diz o que ainda não foi descontado dele. */
export function rotuloDoLucro(embutidos) {
  if (embutidos?.completo) return "Lucro";
  if (!embutidos || embutidos.marmitasMes === null) return "Lucro antes da equipe e dos custos fixos";
  return `Lucro antes de ${embutidos.faltando.join(" e ")}`;
}

export const markupEmPct = (markup) => (markup == null ? null : r2((numero(markup) - 1) * 100));

const pedacos = (lista, total, valorPedido) => (total > 0 ? lista.map((l) => ({ rotulo: l.nome, valor: r2((l.valor / total) * valorPedido) })) : []);

/**
 * Do que o cliente paga, quanto vai para cada coisa. Cada linha abre o detalhe:
 * CMO por funcionário, custos fixos por conta, taxas por tipo.
 * custoFicha: { embalagens } de 1 unidade, quando a linha é um item da ficha.
 */
export function composicaoDoPreco({ linha, custoFicha = null, embutidos = null }) {
  const r = linha?.sim?.com;
  if (!r?.valido || r.custo == null) return null;
  const base = r.preco;
  const emb = custoFicha ? r2(numero(custoFicha.embalagens) * (r.pedido?.unidades || 1)) : 0;
  const pct = (v) => (base > 0 ? r2((v / base) * 100) : null);
  const taxas = [["Comissão da plataforma", r.comissao], ["Maquininha e pagamento", r.taxaPagamento], ["Taxa fixa", r.taxaFixa], ["Entrega", r.entrega]].filter(([, v]) => v > 0).map(([rotulo, valor]) => ({ rotulo, valor }));
  const brutas = [
    { id: "cmv", rotulo: "CMV", valor: r2(r.custo - emb) },
    { id: "embalagens", rotulo: "Embalagens", valor: emb },
    { id: "cmo", rotulo: "CMO (equipe)", valor: r.cmo, filhos: pedacos(embutidos?.cmoLinhas || [], embutidos?.cmoMes, r.cmo || 0) },
    { id: "fixos", rotulo: "Custos fixos", valor: r.fixos, filhos: pedacos(embutidos?.fixosLinhas || [], embutidos?.fixosMes, r.fixos || 0) },
    { id: "variaveis", rotulo: "Custos variáveis", valor: r.extras || 0, filhos: pedacos(embutidos?.variaveisLinhas || [], embutidos?.variaveisPorMarmita, r.extras || 0) },
    { id: "taxas", rotulo: "Taxas e entrega", valor: r2(r.variaveis), filhos: taxas },
    { id: "impostos", rotulo: "Impostos", valor: r.tributos },
    { id: "promocao", rotulo: "Promoção", valor: r.promocao },
    { id: "lucro", rotulo: "Lucro", valor: r.lucro },
  ];
  const linhas = brutas.filter((l) => l.id === "lucro" || l.valor > 0).map((l) => ({
    ...l, pct: pct(l.valor), filhos: (l.filhos || []).map((f) => ({ ...f, pct: pct(f.valor) })),
  }));
  return { preco: base, markupPct: markupEmPct(r.markup), linhas };
}
