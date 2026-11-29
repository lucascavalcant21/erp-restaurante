// Rode: node --test app/lib/revenda-bar.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { revendaPorPadrao, produtosDeRevenda, fichaDeRevenda, ehIdDeRevenda } from "./revenda-bar.mjs";
import { custoDeProduzirFicha } from "./ficha-calculos.mjs";

const cerveja = { id: "c1", nome: "Antarctica Original", categoria: "Cervejas", departamento: "bar", unidade_medida: "ml", unidade_comercial: "garrafa", tamanho_embalagem: 600, preco_normalizado: 11.5, custo_unitario: 0.01 };
const po = { id: "p1", nome: "Guaraná em pó", categoria: "Refrigerantes", departamento: "bar", unidade_medida: "kg", tamanho_embalagem: 1, custo_unitario: 35 };
const gin = { id: "g1", nome: "Gin", categoria: "Destilados", departamento: "bar", unidade_medida: "ml", tamanho_embalagem: 1000, custo_unitario: 0.1 };
const agua = { id: "a1", nome: "Água sem gás", categoria: "Água", departamento: "bar", unidade_medida: "ml", tamanho_embalagem: 500, preco_normalizado: 4 };

test("revenda: cerveja, refrigerante e água entram; pó e destilado não", () => {
  assert.equal(revendaPorPadrao(cerveja), true);
  assert.equal(revendaPorPadrao(agua), true);
  assert.equal(revendaPorPadrao(po), false);
  assert.equal(revendaPorPadrao(gin), false);
  assert.equal(revendaPorPadrao({ ...cerveja, departamento: "cozinha" }), false);
});

test("revenda: o dono põe e tira; quem já tem ficha não repete", () => {
  const lista = (cfg, fichas) => produtosDeRevenda([cerveja, po, gin, agua], cfg, fichas).map((i) => i.id);
  assert.deepEqual(lista({}), ["c1", "a1"]);
  assert.deepEqual(lista({ incluir: ["g1"], excluir: ["a1"] }), ["c1", "g1"]);
  assert.deepEqual(lista({}, [{ nome_receita: "antarctica original" }]), ["a1"]);
});

test("revenda: a ficha de uma linha custa 1 embalagem", () => {
  const f = fichaDeRevenda(cerveja);
  assert.ok(ehIdDeRevenda(f.id));
  assert.deepEqual([f.dose.quantidade, f.dose.unidade], [600, "ml"]);
  const custo = custoDeProduzirFicha(f, []);
  assert.ok(custo > 0, `custo ${custo}`);
});
