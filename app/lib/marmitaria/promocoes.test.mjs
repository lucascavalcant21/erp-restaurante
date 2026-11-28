import test from "node:test";
import assert from "node:assert/strict";
import { pedidoDaOferta, simularOferta, cardapioDeVendas, catalogoParaCombo, normalizarCombo, itensDoCombo, CANAL_DIRETO } from "./promocoes.mjs";

const marmita = { nome: "Frango", preco: 40, custo: 15, qtd: 1 };

test("2 por 1: o cliente leva 2, paga 1; custo de 2", () => {
  const p = pedidoDaOferta([marmita], { tipo: "leve_pague", leve: 2, pague: 1 });
  assert.deepEqual([p.cheio, p.paga, p.desconto, p.custo, p.unidades], [80, 40, 40, 30, 2]);
});

test("desconto % e R$, preço fixo", () => {
  assert.equal(pedidoDaOferta([marmita], { tipo: "desconto_pct", valor: "20" }).paga, 32);
  assert.equal(pedidoDaOferta([marmita], { tipo: "desconto_rs", valor: "5" }).paga, 35);
  assert.equal(pedidoDaOferta([marmita, { nome: "Suco", preco: 10, custo: 3 }], { tipo: "preco_fixo", valor: "45" }).paga, 45);
});

test("lucro tirando todos os custos: impostos, canal, equipe e fixos", () => {
  const canal = { id: "ifood", nome: "iFood", comissao_pct: 20, taxa_pagamento_pct: 0 };
  const s = simularOferta({ itens: [marmita], oferta: { tipo: "desconto_pct", valor: 20 }, canal, tributosPct: 6, embutidos: { cmoPorMarmita: 1, fixosPorMarmita: 3 } });
  // Sem promoção: 40 − 2,40 imposto − 8 comissão − 15 custo − 1 equipe − 3 fixos = 10,60
  assert.equal(s.sem.lucro, 10.6);
  // Com 20%: 32 − 1,92 − 6,40 − 15 − 1 − 3 = 4,68
  assert.equal(s.com.lucro, 4.68);
  assert.equal(s.vezesParaEmpatar, 2.26);
  assert.equal(s.prejuizo, false);
});

test("2 por 1 que dá prejuízo aparece como prejuízo", () => {
  const s = simularOferta({ itens: [{ ...marmita, custo: 25 }], oferta: { tipo: "leve_pague", leve: 2, pague: 1 }, canal: CANAL_DIRETO, tributosPct: 0 });
  assert.equal(s.com.lucro, -10);
  assert.equal(s.prejuizo, true);
  assert.equal(s.vezesParaEmpatar, null);
});

test("catálogo e combo comida + bebida + sobremesa", () => {
  const cat = catalogoParaCombo({
    marmitas: [{ id: "m1", nome_receita: "Frango", preco_venda: 30, precos: { ifood: 35 } }],
    custos: new Map([["m1", { total: 12 }]]),
    fichas: [
      { id: "b1", nome_receita: "Suco", departamento: "bar", preco_venda: 8 },
      { id: "s1", nome_receita: "Pudim", departamento: "cozinha", categoria: "Sobremesas", preco_venda: 10 },
      { id: "p1", nome_receita: "Base", departamento: "cozinha", eh_base: true },
    ],
    custoFicha: (f) => ({ b1: 2, s1: 3 })[f.id] ?? null,
    canalId: "ifood",
  });
  assert.equal(cat.marmita[0].preco, 35);
  assert.equal(cat.bebida.length, 1);
  assert.equal(cat.sobremesa[0].nome, "Pudim");
  const combo = normalizarCombo({ nome: "Combo", modelo: "comida_bebida_sobremesa", itens: [{ grupo: "marmita", id: "m1" }, { grupo: "bebida", id: "b1" }, { grupo: "sobremesa", id: "s1" }], preco: "45" });
  const itens = itensDoCombo(combo, cat);
  assert.equal(itens.length, 3);
  const s = simularOferta({ itens, oferta: { tipo: "preco_fixo", valor: combo.preco }, tributosPct: 0 });
  assert.equal(s.sem.pedido.paga, 53);
  assert.equal(s.com.lucro, 28);
  assert.equal(itensDoCombo(normalizarCombo({ modelo: "comida_bebida" }), cat), null);
});

test("cardápio de vendas: preço cheio, promoção 2x1 e combo, com veredito", async () => {
  const { cardapioDeVendas, veredito } = await import("./promocoes.mjs");
  const catalogo = { marmita: [{ id: "m1", nome: "Frango", preco: 40, custo: 15 }], bebida: [{ id: "b1", nome: "Suco", preco: 10, custo: 3 }], sobremesa: [] };
  const linhas = cardapioDeVendas({
    catalogo, ofertas: [{ id: "o1", ficha_id: "m1", tipo: "leve_pague", leve: "2", pague: "1" }],
    combos: [{ id: "c1", nome: "Frango + suco", modelo: "comida_bebida", itens: [{ grupo: "marmita", id: "m1" }, { grupo: "bebida", id: "b1" }], preco: "45" }],
    tributosPct: 0, metaPct: 20,
  });
  const por = Object.fromEntries(linhas.map((l) => [l.id, l]));
  assert.equal(por["m-m1"].lucro, 25);           // 40 − 15
  assert.equal(por["m-m1"].veredito.id, "ok");
  assert.equal(por.o1.lucro, 10);                // paga 40, sai 2 × 15
  assert.equal(por.o1.rotulo, "2 por 1");
  assert.equal(por.o1.veredito.id, "ok");        // 25% ≥ 20%
  assert.equal(por.c1.lucro, 27);                // 45 − 18
  assert.equal(veredito(-1, 20).id, "prejuizo");
  assert.equal(veredito(10, 20).id, "baixo");
});

test("marmita com custo incompleto não aparece como lucro de 100%", async () => {
  const { catalogoParaCombo, cardapioDeVendas } = await import("./promocoes.mjs");
  const cat = catalogoParaCombo({ marmitas: [{ id: "m1", nome_receita: "Frango", preco_venda: 38 }], custos: new Map([["m1", { total: 0, completo: false }]]) });
  assert.equal(cat.marmita[0].custo, null);
  const [l] = cardapioDeVendas({ catalogo: cat, tributosPct: 0 });
  assert.equal(l.veredito.id, "sem_dados");
  assert.equal(l.lucro, null);
});

test("custos variáveis por marmita (gás, talher…) saem do lucro do pedido", async () => {
  const { lucroDoPedido } = await import("./promocoes.mjs");
  const sem = lucroDoPedido({ paga: 30, custo: 10, tributosPct: 0, embutidos: { cmoPorMarmita: 5, fixosPorMarmita: 3 }, marmitas: 2 });
  const com = lucroDoPedido({ paga: 30, custo: 10, tributosPct: 0, embutidos: { cmoPorMarmita: 5, fixosPorMarmita: 3, variaveisPorMarmita: 0.5 }, marmitas: 2 });
  assert.equal(com.extras, 1);
  assert.equal(Math.round((sem.lucro - com.lucro) * 100) / 100, 1);
});

test("combo: preço fixo por plataforma", async () => {
  const { normalizarCombo, precoDoComboNoCanal } = await import("./promocoes.mjs");
  const c = normalizarCombo({ modelo: "comida_bebida", preco: "30", precos_canal: { ifood: "36", keeta: "" } });
  assert.deepEqual(c.precos_canal, { ifood: "36" });
  assert.equal(precoDoComboNoCanal(c, "ifood"), "36");
  assert.equal(precoDoComboNoCanal(c, "balcao"), "30");
});
