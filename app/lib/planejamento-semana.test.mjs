// Rode: node --test app/lib/planejamento-semana.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { avisosDeHoje, semana, inicioDaSemana, normalizarCompromisso, limparAntigos } from "./planejamento-semana.mjs";

const hoje = "2026-12-01"; // terça
const lista = [
  { id: "a", titulo: "Festa da empresa X", tipo: "evento", data: "2026-12-08" },            // 7 dias
  { id: "b", titulo: "Reunião com contador", tipo: "reuniao", data: "2026-12-06", hora: "10:00" }, // 5 dias
  { id: "c", titulo: "Aumento da Ana", tipo: "conversa", pessoa: "Ana", data: "2026-12-03" },   // 2 dias: dentro da janela
  { id: "d", titulo: "Pagar fornecedor", data: "2026-12-01" },                               // hoje
  { id: "e", titulo: "Ligar para gráfica", data: "2026-11-29" },                             // atrasado
  { id: "f", titulo: "Feito", data: "2026-12-01", feito: true },
  { id: "g", titulo: "Daqui a 20 dias", data: "2026-12-21" },
];

test("avisosDeHoje: 1 semana, 5 dias, perto, hoje e atrasado; feito e longe não avisam", () => {
  const av = avisosDeHoje(lista, hoje);
  assert.deepEqual(av.map((a) => [a.id, a.nivel]), [["e", "atrasado"], ["d", "hoje"], ["c", "perto"], ["b", "aviso"], ["a", "aviso"]]);
  assert.match(av.find((a) => a.id === "a").texto, /falta 1 semana/);
  assert.match(av.find((a) => a.id === "b").texto, /às 10:00.*faltam 5 dias/);
  assert.match(av.find((a) => a.id === "c").texto, /Conversa com Ana/);
});

test("semana: segunda a domingo, compromissos no dia certo", () => {
  assert.equal(inicioDaSemana(hoje), "2026-11-30");
  const s = semana(lista, "2026-11-30");
  assert.equal(s.length, 7);
  assert.deepEqual(s[1].itens.map((c) => c.id), ["d", "f"], "terça: não feito antes do feito");
  assert.deepEqual(s[6].itens.map((c) => c.id), ["b"], "domingo 06/12");
});

test("normalizar e limpar antigos", () => {
  assert.equal(normalizarCompromisso({ titulo: "x", tipo: "festa" }).tipo, "tarefa");
  assert.deepEqual(normalizarCompromisso({ avisar: [3, 7, 3, 99] }).avisar, [7, 3]);
  assert.equal(limparAntigos([{ titulo: "velho", data: "2026-09-01", feito: true }, { titulo: "velho aberto", data: "2026-09-01" }], hoje).length, 1);
});
