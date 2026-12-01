import test from "node:test";
import assert from "node:assert/strict";
import { montarEstoqueBases, filtrarBases, textoSaldo, lerQuantidade, unidadesDeDigitar, paraUnidadeDoSaldo } from "./estoque-bases.mjs";

const EST = [{ id: "ec", slug: "pre-preparos-cozinha" }, { id: "eb", slug: "pre-preparos-bar" }];
const LINHAS = [
  { id: "1", estoque_id: "ec", insumo_id: "i1", ficha_tecnica_id: "f1", quantidade_atual: 0, insumos: { nome: "Arroz branco (base)", unidade_medida: "kg" } },
  { id: "2", estoque_id: "ec", insumo_id: "i2", ficha_tecnica_id: "f2", quantidade_atual: 2.5, insumos: { nome: "Vatapá de camarão (base)", unidade_medida: "kg" } },
  { id: "3", estoque_id: "eb", insumo_id: "i3", ficha_tecnica_id: "f3", quantidade_atual: 0.75, insumos: { nome: "Xarope de cupuaçu (base)", unidade_medida: "l" } },
  { id: "4", estoque_id: "ec", insumo_id: "i4", ficha_tecnica_id: null, quantidade_atual: 0, insumos: { nome: "Item antigo" } },
  { id: "5", estoque_id: "ec", insumo_id: "i5", ficha_tecnica_id: null, quantidade_atual: 1, insumos: { nome: "Antigo com saldo", unidade_medida: "un" } },
  { id: "6", estoque_id: "outro", insumo_id: "i6", ficha_tecnica_id: "f6", quantidade_atual: 9, insumos: { nome: "Arroz cru" } },
];

test("lista: bases atuais e qualquer saldo; com saldo primeiro", () => {
  const l = montarEstoqueBases(LINHAS, EST);
  assert.deepEqual(l.map((b) => b.id), ["5", "2", "3", "1"]);
  assert.equal(l.find((b) => b.id === "3").setor, "bar");
  assert.deepEqual(filtrarBases(l, { setor: "bar" }).map((b) => b.id), ["3"]);
  assert.deepEqual(filtrarBases(l, { busca: "vatapa" }).map((b) => b.id), ["2"]);
});

test("saldo legível e quantidade digitada", () => {
  assert.equal(textoSaldo(2.5, "kg"), "2,5 kg");
  assert.equal(textoSaldo(0.75, "l"), "750 ml");
  assert.equal(textoSaldo(0.4, "kg"), "400 g");
  assert.equal(textoSaldo(0, "kg"), "0 kg");
  assert.equal(textoSaldo(18000, "g"), "18 kg");
  assert.equal(textoSaldo(1500, "ml"), "1,5 L");
  assert.equal(lerQuantidade("1,8"), 1.8);
  assert.equal(lerQuantidade("1.8"), 1.8);
  assert.equal(lerQuantidade("0"), null);
  assert.deepEqual(unidadesDeDigitar("kg").map((u) => u.id), ["kg", "g"]);
  assert.equal(paraUnidadeDoSaldo(1800, unidadesDeDigitar("kg")[1].fator), 1.8);
  assert.equal(paraUnidadeDoSaldo(500, unidadesDeDigitar("l")[1].fator), 0.5);
});

test("producaoNoSaldo: converte kg↔g e L↔ml; unidades que não conversam não viram número", async () => {
  const { producaoNoSaldo, nomeSemBase } = await import("./estoque-bases.mjs");
  assert.equal(producaoNoSaldo(2.64, "kg", "kg"), 2.64);
  assert.equal(producaoNoSaldo(2.64, "kg", "g"), 2640);
  assert.equal(producaoNoSaldo(500, "ml", "l"), 0.5);
  assert.equal(producaoNoSaldo(1, "kg", "l"), null);
  assert.equal(producaoNoSaldo(3, "un", "kg"), null);
  assert.equal(producaoNoSaldo(0, "kg", "kg"), null);
  assert.equal(nomeSemBase("Arraia (base)"), "Arraia");
  assert.equal(nomeSemBase("Arroz branco baião - Freezer 1"), "Arroz branco baião");
});

test("historicoDeProducao: produção + baixas por dia, sem contar a entrada da produção duas vezes", async () => {
  const { historicoDeProducao } = await import("./estoque-bases.mjs");
  const prod = [{ id: 1, created_at: "2026-12-01T11:30:00Z", quantidade_produzida: 2.5, fichas_tecnicas: { nome_receita: "Arroz Branco (base)", rendimento_unidade: "kg" }, colaboradores: { nome: "Ana" } }];
  const movs = [
    { id: "a", tipo: "entrada", motivo: "producao", quantidade: 2.5, unidade_medida: "kg", insumo_id: "arroz", data_movimento: "2026-12-01T11:30:01Z" },
    { id: "b", tipo: "saida", motivo: "consumo", quantidade: 0.8, unidade_medida: "kg", insumo_id: "arroz", data_movimento: "2026-12-01T18:10:00Z", responsavel_nome: "Lucas" },
    { id: "c", tipo: "saida", motivo: "vencimento", quantidade: 1, unidade_medida: "l", insumo_id: "molho", data_movimento: "2026-11-30T02:00:00Z" },
  ];
  const h = historicoDeProducao(prod, movs, new Map([["arroz", "Arroz Branco (base)"], ["molho", "Molho branco (base)"]]));
  assert.deepEqual(h.map((d) => d.dia), ["2026-12-01", "2026-11-29"]);
  assert.deepEqual(h[0].itens.map((i) => [i.hora, i.acao, i.nome, i.qtd, i.quem]), [["15:10", "Usou", "Arroz Branco", "800 g", "Lucas"], ["08:30", "Produziu", "Arroz Branco", "2,5 kg", "Ana"]]);
  assert.deepEqual([h[0].produziu, h[0].baixas], [1, 1]);
  assert.equal(h[1].itens[0].acao, "Venceu");
});
