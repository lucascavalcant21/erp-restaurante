// Rode: node --test app/lib/ficha-modos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { modosDoSetor, fichaDoModo, tipoBaseDoForm, sentinelaDoModo } from "./ficha-modos.mjs";

test("abas por setor como o dono pediu", () => {
  const t = (s) => modosDoSetor(s).map((m) => m.titulo);
  assert.deepEqual(t("bar"), ["Receitas", "Drinks"]);
  assert.deepEqual(t("cozinha"), ["Receitas", "Pratos", "Porções"]);
  assert.deepEqual(t("marmitaria"), ["Receitas", "Pratos", "Porções"]);
  assert.deepEqual(t("evento"), ["Receitas", "Pratos", "Porções", "Drinks"]);
});

test("cada ficha numa aba só; produto pronto fora", () => {
  const base = { eh_base: true, tipo_base: "pre" }, prato = { eh_base: false, tipo_base: null }, porcao = { eh_base: false, tipo_base: "porcao" }, pronto = { eh_base: false, tipo_base: "produto_pronto" };
  assert.deepEqual(["preparos", "principais", "porcoes"].map((m) => [base, prato, porcao, pronto].map((f) => fichaDoModo(f, m))),
    [[true, false, false, false], [false, true, false, false], [false, false, true, false]]);
  assert.equal(tipoBaseDoForm({ porcao: true }), "porcao");
  assert.equal(tipoBaseDoForm({ eh_base: true, porcao: true }), "pre");
  assert.equal(tipoBaseDoForm({}), null);
  assert.equal(sentinelaDoModo("porcoes"), "Porções");
});
