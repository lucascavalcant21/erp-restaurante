// Rode: node --test app/lib/equipe-do-setor.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { equipeDoSetor } from "./equipe-do-setor.mjs";

const gente = ["Auxiliar de Cozinha 1", "Cozinheira ", "Cozinheiro III", "Chef de Garçom", "Extra", "Garçom", "Bartender", "Gerente"].map((cargo, i) => ({ id: i, cargo }));

test("equipeDoSetor: cozinha só com quem é da cozinha; bar só com o bar", () => {
  assert.deepEqual(equipeDoSetor(gente, "cozinha").map((c) => c.cargo), ["Auxiliar de Cozinha 1", "Cozinheira ", "Cozinheiro III"]);
  assert.deepEqual(equipeDoSetor(gente, "bar").map((c) => c.cargo), ["Bartender"]);
  assert.equal(equipeDoSetor([{ cargo: "Garçom" }], "cozinha").length, 1, "ninguém do setor: mostra todos");
});
