// Rode: node --test app/lib/cmv-consumo.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { apurarConsumo, periodos, cmvPct, segundaDe, estimarPeloCadastro } from "./cmv-consumo.mjs";

test("periodos: semanas de segunda a domingo e meses, desde 01/12/2026", () => {
  const s = periodos("semana", "2026-12-09");
  assert.deepEqual(s.map((p) => [p.de, p.ateExcl, p.emAndamento]), [["2026-12-07", "2026-12-14", true], ["2026-12-01", "2026-12-07", false]]);
  assert.equal(s[1].rotulo, "01/12 a 06/12");
  const m = periodos("mes", "2027-01-05");
  assert.deepEqual(m.map((p) => [p.id, p.de, p.ateExcl]), [["2027-01", "2027-01-01", "2027-02-01"], ["2026-12", "2026-12-01", "2027-01-01"]]);
  assert.equal(segundaDe("2026-12-01"), "2026-11-30");
});

test("apurarConsumo: retiradas pelo custo; perdas à parte; bases, transferências e antes do início fora; sem custo nunca vira zero", () => {
  const slug = new Map([["coz", "cozinha"], ["pp", "pre-preparos-cozinha"]]);
  const nomes = new Map([["lim", "Limão"], ["car", "Carne"], ["arr", "Arroz (base)"]]);
  const movs = [
    { tipo: "saida", motivo: "consumo", valor_total: 30, insumo_id: "lim", estoque_id: "coz", data_movimento: "2026-12-01T15:00:00Z" },
    { tipo: "saida", motivo: "perda", valor_total: 12.5, insumo_id: "car", estoque_id: "coz", data_movimento: "2026-12-02T15:00:00Z" },
    { tipo: "saida", motivo: "consumo", valor_total: null, insumo_id: "car", estoque_id: "coz", data_movimento: "2026-12-02T16:00:00Z" },
    { tipo: "saida", motivo: "consumo", valor_total: 99, insumo_id: "arr", estoque_id: "pp", data_movimento: "2026-12-02T16:00:00Z" },
    { tipo: "saida", motivo: "transferencia_enviada", valor_total: 50, insumo_id: "lim", estoque_id: "coz", data_movimento: "2026-12-02T16:00:00Z" },
    { tipo: "entrada", motivo: "compra", valor_total: 200, insumo_id: "lim", estoque_id: "coz", data_movimento: "2026-12-01T13:00:00Z" },
    { tipo: "saida", motivo: "consumo", valor_total: 7, insumo_id: "lim", estoque_id: "coz", data_movimento: "2026-12-01T02:00:00Z" }, // 30/11 em SP
  ];
  const r = apurarConsumo({ de: "2026-12-01", ateExcl: "2026-12-07" }, movs, { slugPorEstoque: slug, nomePorInsumo: nomes });
  assert.deepEqual([r.consumo, r.perdas, r.compras, r.parcial, r.semCusto], [42.5, 12.5, 200, true, ["Carne"]]);
  assert.deepEqual(r.porProduto.map((p) => [p.nome, p.valor]), [["Limão", 30], ["Carne", 12.5]]);
});

test("cmvPct: só com faturamento", () => {
  assert.deepEqual(cmvPct(300, { valor: 1000 }), { valor: 30, motivo: null });
  assert.equal(cmvPct(300, { valor: null, motivo: "Sem fonte" }).motivo, "Sem fonte");
});

test("sem custo médio: ESTIMATIVA pelo preço do cadastro, convertida para a unidade do movimento", () => {
  assert.equal(estimarPeloCadastro({ quantidade: 500, unidade_medida: "g" }, { custo_unitario: 40, unidade_medida: "kg" }), 20);
  assert.equal(estimarPeloCadastro({ quantidade: 2, unidade_medida: "kg" }, { custo_unitario: 40, unidade_medida: "kg" }), 80);
  assert.equal(estimarPeloCadastro({ quantidade: 600, unidade_medida: "ml" }, { custo_unitario: 0.02, unidade_medida: "ml" }), 12);
  assert.equal(estimarPeloCadastro({ quantidade: 1, unidade_medida: "kg" }, { custo_unitario: 5, unidade_medida: "l" }), null);
  assert.equal(estimarPeloCadastro({ quantidade: 1, unidade_medida: "kg" }, { custo_unitario: 0, unidade_medida: "kg" }), null);
  const r = apurarConsumo({ de: "2026-12-01", ateExcl: "2026-12-07" },
    [{ tipo: "saida", motivo: "consumo", valor_total: null, quantidade: 500, unidade_medida: "g", insumo_id: "lp", estoque_id: "coz", data_movimento: "2026-12-01T15:00:00Z" }],
    { insumoPorId: new Map([["lp", { nome: "Lemon pepper", custo_unitario: 40, unidade_medida: "kg" }]]) });
  assert.deepEqual([r.consumo, r.estimado, r.parcial], [20, 20, false]);
});
