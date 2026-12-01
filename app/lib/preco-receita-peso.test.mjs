// Rode com: node --test app/lib/preco-receita-peso.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fichaDaReceitaPorPeso, precoDaQuantidade, comPrecoDaReceita, textoPeso, unidadeDaReceita } from "./preco-receita-peso.mjs";
import { resumoFinanceiroDaFicha, produtosComPrecoSalvo } from "./ficha-financeiro.mjs";
import { custoDeProduzirFicha } from "./ficha-calculos.mjs";

const arroz = { id: "b1", nome_receita: "Arroz branco (base)", departamento: "cozinha", eh_base: true, rendimento_porcoes: 5, rendimento_unidade: "kg",
  fichas_ingredientes: [{ id: "i1", insumo_id: "n1", quantidade: 2, unidade: "kg", insumos: { id: "n1", nome: "Arroz", unidade_medida: "kg", custo_unitario: 6, preco_compra: 6 } }] };

test("1,8 kg de arroz pronto custa 1,8/5 da receita e entra na conta dos pratos", () => {
  assert.equal(unidadeDaReceita(arroz), "kg");
  const f = fichaDaReceitaPorPeso(arroz, "1,8");
  assert.equal(f.nome_receita, "Arroz branco · 1.800 g");
  const custoReceita = custoDeProduzirFicha(arroz, [arroz]);
  const r = resumoFinanceiroDaFicha(f, { fichas: [arroz, f], produtos: produtosComPrecoSalvo([], { fichaId: f.id, nome: f.nome_receita, preco: 30 }), params: { imposto_pct: 9 } });
  assert.ok(Math.abs(r.cmvValor - custoReceita * 1.8 / 5) < 0.01, `${r.cmvValor} vs ${custoReceita * 1.8 / 5}`);
  assert.equal(r.preco, 30);
  assert.ok(r.cmvPct > 0);
  assert.equal(fichaDaReceitaPorPeso(arroz, 0), null);
});

test("preço guardado por kg e recalculado pela quantidade", () => {
  const mapa = comPrecoDaReceita({}, "b1", "45", "1,5");
  assert.equal(mapa.b1, 30);
  assert.equal(precoDaQuantidade({ precos_receita_peso: mapa }, "b1", 1.8), 54);
  assert.equal(precoDaQuantidade({}, "b1", 1), null);
  assert.deepEqual(comPrecoDaReceita(mapa, "b1", "", 1), {});
  assert.equal(textoPeso(0.5, "l"), "500 ml");
});
