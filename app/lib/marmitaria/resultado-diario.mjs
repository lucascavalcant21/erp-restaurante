// RESULTADO DE CADA DIA DA OPERAÇÃO (pedido do dono, 28/11/2026): "Não é um
// simulador, é a minha operação funcionando. Quanto eu preciso vender, quanto
// eu estou lucrando. Hoje eu fiquei no prejuízo, lucrei ou fiquei no ponto de
// equilíbrio. E o diagnóstico do mês e do ano: tantos dias no vermelho, tantos
// no lucro, tantos no ponto de equilíbrio, e no final quanto sobrou."
//
// Funções puras (testes em resultado-diario.test.mjs). Cada dia com movimento:
//   receita   = valor bruto − descontos − cancelamentos (REAL, das vendas)
//   taxas     = imposto + comissão + pagamento + entrega + promoções + outras
//               (como registradas na venda; estimadas quando a venda diz)
//   cmv       = marmitas × custo da ficha (com embalagem) (ESTIMATIVA)
//   variáveis = marmitas × custos por marmita do cadastro (gás, talher, sachê…)
//   extras    = recibos de diária com a data do dia (REAL)
//   fixos     = (contas fixas + equipe contratada do mês) ÷ dias de operação
//   resultado = receita − tudo isso
// Dia sem venda e sem recibo não entra: a casa estava fechada.
// Ponto de equilíbrio: resultado entre −tolerância e +tolerância (R$ 5 ou 1% da
// receita, o que for maior), para um centavo não virar "lucro".

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pos = (v) => Math.max(0, num(v));
const r2 = (v) => Math.round(num(v) * 100) / 100;
const dia = (d) => String(d || "").slice(0, 10);

export const TOLERANCIA_MINIMA = 5;

export function statusDoResultado(resultado, receita) {
  const tol = Math.max(TOLERANCIA_MINIMA, pos(receita) * 0.01);
  if (resultado > tol) return "lucro";
  if (resultado < -tol) return "prejuizo";
  return "empate";
}

const receitaDaVenda = (v) => pos(v.valor_bruto) - pos(v.descontos) - pos(v.cancelamentos);
const taxasDaVenda = (v) => pos(v.tributos) + pos(v.comissao) + pos(v.taxa_pagamento) + pos(v.entrega_subsidiada) + pos(v.promocoes) + pos(v.outras_taxas);

/**
 * vendas: linhas de marmitaria_vendas.
 * custoPorFicha: Map ficha_id → custo de 1 marmita (ficha + embalagem), ou null.
 * recibos: recibos de diária ({ data_trabalho, valor_total }).
 * fixosMes: contas fixas + equipe contratada do mês. diasOperacao: dias que abre.
 */
/*
 * Para quem não tem venda item a item (restaurante com faturamento do dia):
 * cmvPct = CMV estimado em % da receita (meta de CMV, ESTIMATIVA) e taxasPct =
 * maquininha + imposto + outras despesas variáveis em % da receita.
 */
export function resultadoDosDias({ vendas = [], custoPorFicha = new Map(), variaveisPorMarmita = 0, recibos = [], fixosMes = null, diasOperacao = 0, cmvPct = null, taxasPct = 0 } = {}) {
  const dias = new Map();
  const doDia = (d) => {
    if (!dias.has(d)) dias.set(d, { data: d, marmitas: 0, receita: 0, taxas: 0, cmv: 0, variaveis: 0, extras: 0, semCusto: 0, recibos: 0 });
    return dias.get(d);
  };
  for (const v of vendas || []) {
    const d = dia(v?.data);
    if (!d) continue;
    const x = doDia(d);
    const q = pos(v.quantidade);
    x.marmitas += q;
    const rec = receitaDaVenda(v);
    x.receita += rec;
    x.taxas += taxasDaVenda(v) + rec * (pos(taxasPct) / 100);
    if (cmvPct !== null && cmvPct !== undefined) x.cmv += rec * (pos(cmvPct) / 100);
    else {
      const c = custoPorFicha.get(v.ficha_id);
      if (c != null && c > 0) x.cmv += q * c; else if (q > 0) x.semCusto += q;
    }
    x.variaveis += q * pos(variaveisPorMarmita);
  }
  for (const r of recibos || []) {
    const d = dia(r?.data_trabalho);
    if (!d || !(pos(r.valor_total) > 0)) continue;
    const x = doDia(d);
    x.extras += pos(r.valor_total);
    x.recibos++;
  }
  const temFixos = fixosMes !== null && fixosMes !== undefined && pos(diasOperacao) > 0;
  const fixosDia = temFixos ? pos(fixosMes) / pos(diasOperacao) : null;
  const lista = [...dias.values()].sort((a, b) => a.data.localeCompare(b.data)).map((x) => {
    const fixos = fixosDia ?? 0;
    const resultado = x.receita - x.taxas - x.cmv - x.variaveis - x.extras - fixos;
    const margem = x.receita - x.taxas - x.cmv - x.variaveis; // o que as marmitas deixam
    return {
      ...x,
      receita: r2(x.receita), taxas: r2(x.taxas), cmv: r2(x.cmv), variaveis: r2(x.variaveis), extras: r2(x.extras),
      fixos: r2(fixos), margem: r2(margem), resultado: r2(resultado),
      // Sem custo de ficha ou sem os custos fixos, a conta fica otimista: não
      // vira "lucro" (regra: nunca inventar número).
      // Dia só com recibo de extra e sem venda lançada: falta a venda, não é
      // prejuízo de verdade (a venda costuma ser lançada no fim do dia).
      status: temFixos && x.semCusto === 0 && x.receita > 0 ? statusDoResultado(resultado, x.receita) : "incompleto",
      semVenda: !(x.receita > 0),
      completo: temFixos && x.semCusto === 0 && x.receita > 0,
    };
  });
  return { dias: lista, fixosDia: fixosDia === null ? null : r2(fixosDia), temFixos };
}

/* Quantas marmitas faltam hoje para pagar o dia, pela margem média por marmita
 * do período (o que cada marmita deixa depois de CMV, taxas e variáveis). */
export function pontoDeEquilibrioDoDia({ hoje = null, margemPorMarmita = null, fixosDia = 0, extrasHoje = 0 } = {}) {
  const custoDia = pos(fixosDia) + pos(extrasHoje);
  if (!(num(margemPorMarmita) > 0)) return { status: "DADOS INSUFICIENTES", motivo: "Sem margem por marmita: faltam vendas com custo de ficha.", custoDia: r2(custoDia) };
  const total = Math.ceil(custoDia / margemPorMarmita);
  const vendidas = hoje ? pos(hoje.marmitas) : 0;
  return { status: "OK", custoDia: r2(custoDia), marmitasParaEmpatar: total, vendidas, faltam: Math.max(0, total - vendidas), margemPorMarmita: r2(margemPorMarmita) };
}

/** Margem média por marmita nos dias com custo completo. */
export function margemMediaPorMarmita(dias = []) {
  const ok = (dias || []).filter((d) => d.marmitas > 0 && d.semCusto === 0);
  const q = ok.reduce((s, d) => s + d.marmitas, 0);
  return q > 0 ? r2(ok.reduce((s, d) => s + d.margem, 0) / q) : null;
}

/* Diagnóstico de um período (mês ou ano): quantos dias em cada situação e o
 * resultado final. Previsão do mês (ESTIMATIVA): resultado médio dos dias com
 * movimento × dias de operação do mês. */
export function diagnosticoDoPeriodo(dias = [], { diasOperacao = 0 } = {}) {
  const conta = { lucro: 0, prejuizo: 0, empate: 0, incompleto: 0 };
  for (const d of dias || []) conta[d.status]++;
  const resultado = r2((dias || []).reduce((s, d) => s + d.resultado, 0));
  const receita = r2((dias || []).reduce((s, d) => s + d.receita, 0));
  const marmitas = (dias || []).reduce((s, d) => s + d.marmitas, 0);
  const n = (dias || []).length;
  const previsao = n > 0 && pos(diasOperacao) >= n ? r2((resultado / n) * pos(diasOperacao)) : null;
  return {
    dias: n, ...conta, resultado, receita, marmitas,
    status: n && !conta.incompleto ? statusDoResultado(resultado, receita) : n ? "incompleto" : null,
    previsaoMes: previsao,
  };
}

/** Por mês (AAAA-MM), para o diagnóstico do ano. */
export function porMes(dias = []) {
  const m = new Map();
  for (const d of dias || []) {
    const k = d.data.slice(0, 7);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(d);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([mes, lista]) => ({ mes, ...diagnosticoDoPeriodo(lista) }));
}
