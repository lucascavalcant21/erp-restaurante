// Rode com: node --test app/lib/espelhos-lote.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mesAnterior, fixosParaEspelho, nomeDoArquivoLote, encaixarNaFolha } from "./espelhos-lote.mjs";

test("mês anterior, fixos, nome do arquivo e encaixe na A4", () => {
  assert.equal(mesAnterior(new Date(2026, 11, 2)), "2026-11");
  assert.equal(mesAnterior(new Date(2027, 0, 1)), "2026-12");
  const f = fixosParaEspelho([
    { id: 1, nome: "Zé", tipo_contrato: "Fixo", status: "ativo" },
    { id: 2, nome: "Ana", tipo_contrato: "Fixo" },
    { id: 3, nome: "Bia", tipo_contrato: "Freelancer" },
    { id: 4, nome: "Cid", tipo_contrato: "Fixo", status: "inativo" },
  ]);
  assert.deepEqual(f.map((c) => c.nome), ["Ana", "Zé"]);
  // tirados pelo dono não entram
  assert.deepEqual(fixosParaEspelho([{ id: 1, nome: "Zé", tipo_contrato: "Fixo" }, { id: 2, nome: "Ana", tipo_contrato: "Fixo" }], ["1"]).map((c) => c.nome), ["Ana"]);
  assert.equal(nomeDoArquivoLote("2026-11", "Seldeestrela"), "Espelhos de ponto - Seldeestrela - 11-2026.pdf");
  const e = encaixarNaFolha(800, 1200);
  assert.ok(e.altura <= 287 && e.largura <= 200); assert.equal(e.y, 5);
  assert.equal(encaixarNaFolha(0, 10), null);
});
