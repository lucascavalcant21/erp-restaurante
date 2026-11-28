import { test } from "node:test";
import assert from "node:assert/strict";
import { blocoDaData, inicioDosEventos, pagamentoDoEvento, quandoFalta, somarDias } from "./eventos-inicio.mjs";

const HOJE = "2026-11-24";
const ev = (id, data, status, valor = 0, pags = []) => ({ id, data_evento: data, funil_status: status, valor_contratado: valor, historico_pagamentos: pags });

test("somarDias atravessa o mês", () => {
  assert.equal(somarDias("2026-11-28", 5), "2026-12-03");
});

test("blocoDaData e quandoFalta", () => {
  const b = blocoDaData("2026-11-28");
  assert.equal(b.dia, "28");
  assert.match(b.mes, /NOV/);
  assert.equal(blocoDaData(""), null);
  assert.equal(quandoFalta(HOJE, HOJE), "Hoje");
  assert.equal(quandoFalta("2026-11-25", HOJE), "Amanhã");
  assert.equal(quandoFalta("2026-11-29", HOJE), "Em 5 dias");
  assert.equal(quandoFalta("2026-11-22", HOJE), "Há 2 dias");
});

test("início separa hoje, próximos, abertos, mês e a receber", () => {
  const lista = [
    ev("a", HOJE, "CONFIRMADO", 5000, [{ valor: 2000 }]),
    ev("b", "2026-11-30", "SINAL PAGO", 8000, [{ valor: 3000 }]),
    ev("c", "2026-12-10", "PROPOSTA ENVIADA", 4000),
    ev("d", "", "NOVO CONTATO"),
    ev("e", "2026-11-26", "CANCELADO", 9000),
    ev("f", "2027-03-01", "CONFIRMADO", 7000),
    ev("g", "2026-11-10", "FINALIZADO", 3000, [{ valor: 3000 }]),
  ];
  const r = inicioDosEventos(lista, HOJE);
  assert.deepEqual(r.hoje.map((e) => e.id), ["a"]);
  assert.deepEqual(r.proximos.map((e) => e.id), ["b", "c"]); // cancelado e longe ficam de fora
  assert.equal(r.abertos.n, 2);
  assert.equal(r.abertos.valor, 4000);
  assert.equal(r.abertos.semValor, 1);
  assert.equal(r.fechadosMes.n, 3); // a, b e g (finalizado no mês)
  assert.equal(r.fechadosMes.valor, 16000);
  assert.equal(r.aReceber, 3000 + 5000 + 7000); // finalizado não conta
  assert.equal(r.semData, 1);
});

test("sem evento fechado, a receber é null (não zero inventado)", () => {
  const r = inicioDosEventos([ev("x", "2026-12-01", "NOVO CONTATO")], HOJE);
  assert.equal(r.aReceber, null);
  assert.equal(r.fechadosMes.n, 0);
});

test("evento atrasado sem atualizar a etapa", () => {
  const r = inicioDosEventos([ev("x", "2026-11-01", "PROPOSTA ENVIADA")], HOJE);
  assert.equal(r.atrasados, 1);
});

test("pagamento do evento", () => {
  assert.deepEqual(pagamentoDoEvento(ev("a", HOJE, "CONFIRMADO", 1000, [{ valor: 400 }])), { valor: 1000, recebido: 400, falta: 600, quitado: false });
  assert.equal(pagamentoDoEvento(ev("a", HOJE, "CONFIRMADO")).falta, null);
});

import { resultadoDosEventos } from "./eventos-inicio.mjs";

test("resultado dos eventos: realizado quando lançado, senão o orçado", () => {
  const eventos = [
    { id: "a", nome: "Casamento", data_evento: "2026-11-20", funil_status: "FINALIZADO", operacao_detalhes: { resumo: { receita: 10000, lucro: 3000 }, resultado: { receita: 10000, lucro_real: 2500, lancadas: 2 } } },
    { id: "b", nome: "Aniversário", data_evento: "2026-11-10", funil_status: "EVENTO", operacao_detalhes: { resumo: { receita: 2000, lucro: 3 } } },
    { id: "c", nome: "Formatura", data_evento: "2026-03-01", funil_status: "FINALIZADO", operacao_detalhes: { resumo: { receita: 5000, lucro: -400 } } },
    { id: "d", nome: "Futuro", data_evento: "2026-12-20", funil_status: "CONFIRMADO", operacao_detalhes: { resumo: { receita: 1, lucro: 1 } } },
    { id: "e", nome: "Cancelado", data_evento: "2026-11-05", funil_status: "CANCELADO" },
    { id: "f", nome: "Proposta", data_evento: "2026-11-06", funil_status: "PROPOSTA ENVIADA" },
  ];
  const r = resultadoDosEventos(eventos, "2026-11-28");
  assert.deepEqual(r.lista.map((x) => [x.id, x.status, x.natureza]), [["a", "lucro", "REAL"], ["b", "empate", "ESTIMATIVA"], ["c", "prejuizo", "ESTIMATIVA"]]);
  assert.equal(r.mes.eventos, 2);
  assert.equal(r.mes.resultado, 2503);
  assert.equal(r.ano.prejuizo, 1);
  assert.equal(r.ano.resultado, 2103);
});
