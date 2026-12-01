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

test("só fixos: tablet do Nico mostra só a equipe contratada do setor", async () => {
  const { equipeDoSetor, ehFixo } = await import("./equipe-do-setor.mjs");
  const lista = [
    { id: 1, cargo: "Cozinheiro III", tipo_contrato: "Fixo" },
    { id: 2, cargo: "Auxiliar de cozinha", tipo_contrato: "Freelancer" },
    { id: 3, cargo: "Extra", tipo_contrato: "Freelancer" },
    { id: 4, cargo: "Auxiliar de Cozinha", tipo_contrato: "Fixo" },
    { id: 5, cargo: "Bartender", tipo_contrato: "Fixo" },
  ];
  assert.deepEqual(equipeDoSetor(lista, "cozinha", { soFixos: true }).map((c) => c.id), [1, 4]);
  assert.deepEqual(equipeDoSetor(lista, "cozinha").map((c) => c.id), [1, 2, 4]);
  assert.deepEqual(equipeDoSetor(lista, "bar", { soFixos: true }).map((c) => c.id), [5]);
  assert.equal(ehFixo({ cargo: "Garçom", tipo_contrato: "" }), true);
});
