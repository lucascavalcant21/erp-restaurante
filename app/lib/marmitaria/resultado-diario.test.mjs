import { test } from "node:test";
import assert from "node:assert/strict";
import { resultadoDosDias, statusDoResultado, pontoDeEquilibrioDoDia, margemMediaPorMarmita, diagnosticoDoPeriodo, porMes } from "./resultado-diario.mjs";

const custoPorFicha = new Map([["m1", 8]]);
const base = {
  custoPorFicha, variaveisPorMarmita: 1, fixosMes: 2600, diasOperacao: 26,
  vendas: [
    // dia 1: 20 marmitas a R$ 25, taxas R$ 50 → receita 500, cmv 160, var 20, margem 270
    { data: "2026-11-01", ficha_id: "m1", quantidade: 20, valor_bruto: 500, comissao: 50 },
    // dia 2: 5 marmitas → receita 125, taxas 10, cmv 40, var 5
    { data: "2026-11-02", ficha_id: "m1", quantidade: 5, valor_bruto: 130, descontos: 5, comissao: 10 },
  ],
  recibos: [
    { data_trabalho: "2026-11-01", valor_total: 130 },
    { data_trabalho: "2026-11-03", valor_total: 130 },
  ],
};

test("resultado de cada dia: receita − taxas − cmv − variáveis − extras − fixos", () => {
  const r = resultadoDosDias(base);
  assert.equal(r.fixosDia, 100);
  assert.deepEqual(r.dias.map((d) => d.data), ["2026-11-01", "2026-11-02", "2026-11-03"]);
  const [d1, d2, d3] = r.dias;
  assert.equal(d1.margem, 270);
  assert.equal(d1.resultado, 270 - 130 - 100);
  assert.equal(d1.status, "lucro");
  assert.equal(d2.receita, 125);
  assert.equal(d2.resultado, 125 - 10 - 40 - 5 - 100);
  assert.equal(d2.status, "prejuizo");
  // dia só com extra (sem venda lançada): a conta existe, mas falta a venda
  assert.equal(d3.resultado, -230);
  assert.equal(d3.completo, false);
  assert.equal(d3.semVenda, true);
  assert.equal(d3.status, "incompleto");
});

test("ponto de equilíbrio: tolerância de R$ 5 ou 1% da receita", () => {
  assert.equal(statusDoResultado(4, 100), "empate");
  assert.equal(statusDoResultado(-4.99, 100), "empate");
  assert.equal(statusDoResultado(6, 100), "lucro");
  assert.equal(statusDoResultado(9, 1000), "empate");
  assert.equal(statusDoResultado(-11, 1000), "prejuizo");
});

test("venda sem custo de ficha não completa o dia; sem fixos também não", () => {
  const r = resultadoDosDias({ ...base, vendas: [{ data: "2026-11-05", ficha_id: "x", quantidade: 3, valor_bruto: 60 }], recibos: [] });
  assert.equal(r.dias[0].semCusto, 3);
  assert.equal(r.dias[0].completo, false);
  assert.equal(r.dias[0].status, "incompleto");
  const s = resultadoDosDias({ ...base, fixosMes: null });
  assert.equal(s.dias[0].status, "incompleto");
  assert.equal(diagnosticoDoPeriodo(s.dias).incompleto, 3);
  assert.equal(diagnosticoDoPeriodo(s.dias).status, "incompleto");
  assert.equal(s.temFixos, false);
  assert.equal(s.dias[0].completo, false);
});

test("marmitas para empatar hoje pela margem média", () => {
  const r = resultadoDosDias(base);
  const m = margemMediaPorMarmita(r.dias); // (270 + 70) ÷ 25
  assert.equal(m, 13.6);
  const p = pontoDeEquilibrioDoDia({ hoje: r.dias[0], margemPorMarmita: m, fixosDia: 100, extrasHoje: 130 });
  assert.equal(p.marmitasParaEmpatar, 17); // 230 ÷ 13,6 = 16,9
  assert.equal(p.faltam, 0);
  assert.equal(pontoDeEquilibrioDoDia({ margemPorMarmita: null }).status, "DADOS INSUFICIENTES");
});

test("diagnóstico do mês e do ano", () => {
  const r = resultadoDosDias(base);
  const d = diagnosticoDoPeriodo(r.dias, { diasOperacao: 26 });
  assert.equal(d.dias, 3);
  assert.equal(d.lucro, 1);
  assert.equal(d.prejuizo, 1);
  assert.equal(d.incompleto, 1);
  assert.equal(d.empate, 0);
  assert.equal(d.resultado, 40 - 30 - 230);
  assert.equal(d.previsaoMes, Math.round(((40 - 30 - 230) / 3) * 26 * 100) / 100);
  const ano = porMes([...r.dias, { ...r.dias[0], data: "2026-12-01" }]);
  assert.deepEqual(ano.map((m) => [m.mes, m.dias]), [["2026-11", 3], ["2026-12", 1]]);
});

test("restaurante: faturamento do dia com CMV e taxas em % da receita", () => {
  const r = resultadoDosDias({
    vendas: [{ data: "2026-11-10", valor_bruto: 3000, descontos: 100, cancelamentos: 0 }],
    cmvPct: 30, taxasPct: 11.5, fixosMes: 26000, diasOperacao: 26,
    recibos: [{ data_trabalho: "2026-11-10", valor_total: 150 }],
  });
  const d = r.dias[0];
  assert.equal(d.receita, 2900);
  assert.equal(d.cmv, 870);
  assert.equal(d.taxas, 333.5);
  assert.equal(d.resultado, 2900 - 870 - 333.5 - 150 - 1000);
  assert.equal(d.status, "lucro");
  assert.equal(d.completo, true);
});
