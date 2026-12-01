// Rode com: node --test app/lib/fila-producao.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { comItemNaFila, semItemNaFila, marcarProduzido, itensDaFila, setorDaFila } from "./fila-producao.mjs";

const fichas = [{ id: "a", nome_receita: "Vatapá (base)" }, { id: "b", nome_receita: "Arroz branco (base)" }];

test("pôr, mudar, tirar e marcar como produzido", () => {
  let p = comItemNaFila({}, "a", "2,5");
  p = comItemNaFila(p, "b", 3);
  assert.deepEqual(p.a, { qtd: 2.5, feito: false });
  p = comItemNaFila(p, "b", 0);
  assert.equal(p.b, undefined);
  p = comItemNaFila(p, "b", 1);
  p = marcarProduzido(p, "a", { qtd: 2.4, quem: "Ana", em: "2026-12-01T15:00:00Z" });
  assert.equal(p.a.feito, true); assert.equal(p.a.feito_qtd, 2.4); assert.equal(p.a.qtd, 2.5);
  const f = itensDaFila(p, fichas);
  assert.deepEqual(f.faltam.map((i) => i.fichaId), ["b"]);
  assert.deepEqual(f.feitos.map((i) => [i.fichaId, i.quem]), [["a", "Ana"]]);
  assert.deepEqual(Object.keys(semItemNaFila(p, "a")), ["b"]);
  // ficha apagada some da fila, sem quebrar
  assert.equal(itensDaFila({ x: { qtd: 1 } }, fichas).faltam.length, 0);
  assert.equal(setorDaFila("bar"), "bar"); assert.equal(setorDaFila("marmitaria"), "cozinha");
});
