import { test } from "node:test";
import assert from "node:assert/strict";
import { eventosEmPreparo, contagemDoEvento, comprasDoEvento, marcarCompra, preparativosDoEvento, ITENS_ORGANIZACAO } from "./evento-preparativos.mjs";

const hoje = "2026-11-28";

test("em preparo: só fechados/confirmados, de hoje até 60 dias, por data", () => {
  const ev = [
    { id: 1, data_evento: "2026-12-10", funil_status: "CONFIRMADO" },
    { id: 2, data_evento: "2026-12-01", funil_status: "SINAL PAGO" },
    { id: 3, data_evento: "2026-12-05", funil_status: "PROPOSTA ENVIADA" },
    { id: 4, data_evento: "2026-11-20", funil_status: "CONFIRMADO" },
    { id: 5, data_evento: "2027-03-01", funil_status: "CONFIRMADO" },
    { id: 6, data_evento: "2026-11-28", funil_status: "EVENTO" },
  ];
  assert.deepEqual(eventosEmPreparo(ev, hoje).map((e) => e.id), [6, 2, 1]);
});

test("contagem: barra enche da criação até o dia do evento", () => {
  const c = contagemDoEvento({ data_evento: "2026-12-08", created_at: "2026-11-18T10:00:00Z" }, hoje);
  assert.equal(c.faltam, 10);
  assert.equal(c.pct, 50); // 20 dias no total, 10 já passaram
  assert.equal(c.texto, "Faltam 10 dias");
  assert.equal(c.urgencia, "tranquilo");
  assert.equal(contagemDoEvento({ data_evento: "2026-11-29" }, hoje).texto, "Falta 1 dia");
  assert.equal(contagemDoEvento({ data_evento: "2026-11-29" }, hoje).urgencia, "urgente");
  const h = contagemDoEvento({ data_evento: hoje }, hoje);
  assert.equal(h.texto, "É hoje");
  assert.equal(h.pct, 100);
  assert.equal(contagemDoEvento({ data_evento: "" }, hoje), null);
});

test("compras: lista nunca aberta não vira 'nada comprado'", () => {
  assert.equal(comprasDoEvento({}).estado, "nao_conferida");
  const vazio = { operacao_detalhes: { compras: { marcados: {}, total: 12 } } };
  assert.equal(comprasDoEvento(vazio).estado, "nada");
  let c = marcarCompra({}, "arroz", true, { total: 3, agora: "x" });
  c = marcarCompra(c, "feijao", true, { total: 3 });
  assert.deepEqual(comprasDoEvento({ operacao_detalhes: { compras: c } }), { estado: "parcial", comprados: 2, total: 3, atualizado: c.atualizado_em });
  c = marcarCompra(c, "feijao", false, { total: 3 });
  assert.equal(comprasDoEvento({ operacao_detalhes: { compras: c } }).comprados, 1);
  c = marcarCompra(marcarCompra(c, "feijao", true), "carne", true);
  assert.equal(comprasDoEvento({ operacao_detalhes: { compras: c } }).estado, "tudo");
});

test("preparativos: automáticos pelos dados, organização pelo que o dono marcou", () => {
  const ev = {
    funil_status: "CONFIRMADO",
    historico_pagamentos: [{ valor: 500 }],
    operacao_detalhes: {
      orcamento: { cardapio: [{ nome: "Arroz" }, { nome: "Feijão" }], equipe: [] },
      preparativos: { local: true },
      compras: { marcados: {}, total: 5 },
    },
  };
  const p = preparativosDoEvento(ev);
  const por = Object.fromEntries(p.itens.map((i) => [i.id, i]));
  assert.equal(por.cardapio.feito, true);
  assert.equal(por.equipe.feito, false);
  assert.equal(por.sinal.feito, true);
  assert.equal(por.compras.detalhe, "nada comprado");
  assert.equal(por.local.feito, true);
  assert.equal(p.total, 4 + ITENS_ORGANIZACAO.length);
  assert.equal(p.feitos, 3);
  assert.match(p.perguntas[0], /Nada comprado/);
  assert.ok(p.perguntas.some((q) => /organização/.test(q) && !/local e montagem/.test(q)));
  assert.ok(p.perguntas.some((q) => /equipe/.test(q)));
});
