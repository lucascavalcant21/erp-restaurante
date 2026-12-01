// Rode: node --test app/lib/lista-compras-salva.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  comoComprar, itemDaLista, qtdTxt, itensParaSalvar, repetirLista, marcarComprado, desmarcar, resumoDaLista,
  itensDaCompraOficial, comprasPorProduto, unidadeDoSetor, produtosDoSetor, dataDaLista,
} from "./lista-compras-salva.mjs";

const limao = { id: "lim", nome: "Limão", unidade_medida: "kg", tamanho_embalagem: 1, custo_compra: 10, custo_unitario: 10, preco_normalizado: 10, departamento: "cozinha" };
const leite = { id: "lei", nome: "Leite", unidade_medida: "l", tamanho_embalagem: 1, unidade_comercial: "caixa", custo_compra: 5, custo_unitario: 5, preco_normalizado: 5, departamento: "bar" };
const heineken = { id: "hei", nome: "Heineken 600", unidade_medida: "ml", tamanho_embalagem: 600, custo_compra: 9, departamento: "bar" };
const pimenta = { id: "pim", nome: "Pimenta", unidade_medida: "g", tamanho_embalagem: 1, custo_compra: 0.05, departamento: "cozinha" };
const tucupi = { id: "tuc", nome: "Tucupi", unidade_medida: "l", tamanho_embalagem: 1, departamento: "cozinha" };
const pote = { id: "pot", nome: "Pote 200ml", unidade_medida: "un", tamanho_embalagem: 1, unidade_comercial: "un", departamento: "embalagens" };

test("comoComprar: limão em kg, leite em caixas de 1 L, cerveja em garrafas, pimenta em kg", () => {
  assert.deepEqual([comoComprar(limao).rotulo, comoComprar(limao).conteudo], ["kg", 1]);
  assert.deepEqual([comoComprar(leite).rotulo, comoComprar(leite).conteudo], ["caixa de 1 L", 1]);
  assert.deepEqual([comoComprar(heineken).rotulo, comoComprar(heineken).conteudo], ["embalagem de 600 ml", 600]);
  assert.deepEqual([comoComprar(pimenta).rotulo, comoComprar(pimenta).conteudo], ["kg", 1000]);
  assert.deepEqual([comoComprar(tucupi).rotulo, comoComprar(tucupi).modo], ["L", "volume"]);
  assert.equal(comoComprar(pote).rotulo, "un");
});

test("lista: sem zero, sem repetido; repetir zera o que foi comprado", () => {
  const itens = itensParaSalvar([itemDaLista(limao, 3), itemDaLista(limao, 2), itemDaLista(leite, 0)]);
  assert.deepEqual(itens.map((i) => [i.insumo_id, i.qtd]), [["lim", 3]]);
  const comprado = { ...itens[0], comprado: true, qtd_comprada: 3, valor_pago: 45 };
  assert.deepEqual(repetirLista([comprado]).map((i) => [i.qtd, i.comprado, i.valor_pago]), [[3, false, null]]);
});

test("comprei: limão a R$ 15/kg atualiza o cadastro e mostra +50%", () => {
  const it = itemDaLista(limao, 3);
  const r = marcarComprado(it, limao, { qtd: "3", valor: "45", quem: "Ana", agora: "2026-12-01T12:00:00Z" });
  assert.equal(r.item.comprado, true);
  assert.equal(r.item.valor_pago, 45);
  assert.equal(r.item.preco_antes, 10);
  assert.equal(r.item.variacao_pct, 50);
  assert.equal(r.atualizarCadastro.custo_compra, 15);
  assert.equal(r.atualizarCadastro.tamanho_embalagem, 1);
  assert.equal("fornecedor_atual_id" in r.atualizarCadastro, false);
  assert.match(marcarComprado(it, limao, { qtd: "", valor: "10" }).erro, /quanto comprou/);
  assert.match(marcarComprado(it, limao, { qtd: "1", valor: "0" }).erro, /quanto pagou/);
  assert.equal(desmarcar(r.item).comprado, false);
});

test("comprei: mesmo preço não mexe no cadastro", () => {
  const r = marcarComprado(itemDaLista(leite, 6), leite, { qtd: 6, valor: 30 });
  assert.equal(r.atualizarCadastro, null);
});

test("resumo e compra oficial: só os comprados, embalagens × conteúdo, pedido = lista", () => {
  const a = marcarComprado(itemDaLista(pimenta, 2), pimenta, { qtd: 1.5, valor: 60 }).item;
  const b = itemDaLista(limao, 3);
  assert.deepEqual(resumoDaLista([a, b]), { total: 2, comprados: 1, faltam: 1, gasto: 60 });
  const { linhas, faltando } = itensDaCompraOficial([a, b], new Map([["pim", pimenta]]), () => "est-coz");
  assert.deepEqual(faltando, []);
  assert.deepEqual(linhas.map((l) => [l.insumo.id, l.embalagens, l.conteudo, l.valor_total, l.quantidade_pedida, l.estoque_id]), [["pim", 1.5, 1000, 60, 2, "est-coz"]]);
  assert.deepEqual(itensDaCompraOficial([a], new Map()).faltando, ["Pimenta"]);
});

test("histórico: limão comprado mais nos últimos 30 dias do que nos 30 anteriores", () => {
  const listas = [
    { data: "2026-11-28", itens: [{ ...itemDaLista(limao, 3), comprado: true, qtd_comprada: 4, valor_pago: 60 }] },
    { data: "2026-11-20", itens: [itemDaLista(limao, 2)] },
    { data: "2026-10-15", itens: [itemDaLista(limao, 3)] },
    { data: "2026-08-01", itens: [itemDaLista(leite, 9)] },
  ];
  const h = comprasPorProduto(listas, "2026-12-01", 30);
  assert.equal(h.length, 1);
  assert.deepEqual([h[0].nome, h[0].atual, h[0].anterior, h[0].variacao_pct, h[0].gasto, h[0].vezes], ["Limão", 6, 3, 100, 60, 2]);
});

test("setor → unidade e produtos do setor", () => {
  const unidades = [{ id: "seldeestrela" }, { id: "marmitaria" }, { id: "eventos" }];
  assert.equal(unidadeDoSetor("cozinha", unidades, "marmitaria"), "seldeestrela");
  assert.equal(unidadeDoSetor("bar", unidades, "seldeestrela"), "seldeestrela");
  assert.equal(unidadeDoSetor("delivery", unidades, "seldeestrela"), "marmitaria");
  assert.equal(unidadeDoSetor("evento", [{ id: "seldeestrela" }], "seldeestrela"), "");
  assert.deepEqual(produtosDoSetor([limao, leite, pote], "cozinha").map((i) => i.id), ["lim", "pot"]);
  assert.deepEqual(produtosDoSetor([limao, leite, pote], "bar").map((i) => i.id), ["lei", "pot"]);
  assert.deepEqual(dataDaLista("2026-12-01"), { dia: "Terça-feira", data: "01/12/2026" });
});

test("qtdTxt: plural da embalagem, unidade de medida sem plural", () => {
  assert.equal(qtdTxt(12, "caixa de 1 L"), "12 caixas de 1 L");
  assert.equal(qtdTxt(1, "caixa de 1 L"), "1 caixa de 1 L");
  assert.equal(qtdTxt(3, "kg"), "3 kg");
  assert.equal(qtdTxt(2, "embalagem de 600 ml"), "2 embalagens de 600 ml");
  assert.equal(qtdTxt(1.5, "kg"), "1,5 kg");
});
