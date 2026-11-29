import test from "node:test";
import assert from "node:assert/strict";
import { normalizarJanta, cardapioDoDia, rotuloPeso, pessoasDoDia } from "./janta-funcionarios.mjs";

const insumos = new Map([
  ["mac", { id: "mac", nome: "Macarrão", unidade_medida: "kg", preco_normalizado: 8 }],
  ["car", { id: "car", nome: "Carne moída", unidade_medida: "kg", preco_normalizado: 30 }],
]);
const janta = normalizarJanta({ pessoas_padrao: 10, dias: { seg: { pessoas: "", pratos: [{ nome: "Macarronada", preparo: "Cozinhe a massa…", itens: [
  { nome: "Macarrão", insumo_id: "mac", g_pessoa: "120" },
  { nome: "Carne moída", insumo_id: "car", g_pessoa: "100" },
  { nome: "Queijo ralado", g_pessoa: "15" },
] }] } } });

test("macarrão: 1 pessoa e 6 pessoas pela gramatura por pessoa", () => {
  const um = cardapioDoDia(janta, "seg", { pessoas: 1, insumos });
  assert.deepEqual(um.pratos[0].itens.map((i) => i.totalG), [120, 100, 15]);
  const seis = cardapioDoDia(janta, "seg", { pessoas: 6, insumos });
  assert.deepEqual(seis.pratos[0].itens.map((i) => i.rotulo), ["720 g", "600 g", "90 g"]);
  // 0,72 kg × R$ 8 + 0,6 kg × R$ 30 = 5,76 + 18 = 23,76; queijo sem produto ligado
  assert.equal(seis.custo, 23.76);
  assert.equal(seis.custoPorPessoa, 3.96);
  assert.equal(seis.semCusto, 1);
  assert.equal(seis.natureza, "ESTIMATIVA");
});

test("sem número do dia vale o padrão; kg a partir de 1.000 g", () => {
  assert.equal(pessoasDoDia(janta, "seg"), 10);
  assert.equal(cardapioDoDia(janta, "seg", { insumos }).pratos[0].itens[0].rotulo, "1,2 kg");
  assert.equal(rotuloPeso(0), "—");
  assert.equal(normalizarJanta(null).dias.dom.pratos.length, 0);
});


import { receitaDoItem, rendimentoNaMedida, normalizarItem } from "./janta-funcionarios.mjs";

// Pedido do dono (14/11/2026): arroz, feijão e salada fixos; porção do produto
// pronto em g, un ou ml; receita refeita para dar as porções certas.
const fichas = new Map([
  ["arroz", { id: "arroz", nome_receita: "Arroz branco", rendimento_porcoes: 2, rendimento_unidade: "kg", modo_preparo: "Refogue e cozinhe.",
    fichas_ingredientes: [{ quantidade: 0.8, insumos: { nome: "Arroz", unidade_medida: "kg" } }, { quantidade: 0.02, insumos: { nome: "Sal", unidade_medida: "kg" } }] }],
  ["feijao", { id: "feijao", nome_receita: "Feijão", rendimento_porcoes: 3, rendimento_unidade: "l",
    fichas_ingredientes: [{ quantidade: 0.5, insumos: { nome: "Feijão carioca", unidade_medida: "kg" } }] }],
  ["almon", { id: "almon", nome_receita: "Almôndegas", rendimento_porcoes: 1, rendimento_unidade: "kg", peso_porcao_g: 25,
    fichas_ingredientes: [{ quantidade: 0.8, insumos: { nome: "Carne moída", unidade_medida: "kg" } }] }],
  ["sobre", { id: "sobre", nome_receita: "Sobrecoxa assada", rendimento_porcoes: 10, rendimento_unidade: "un",
    fichas_ingredientes: [{ quantidade: 10, insumos: { nome: "Sobrecoxa", unidade_medida: "un" } }] }],
]);
const semana = normalizarJanta({
  pessoas_padrao: 6,
  fixos: [
    { nome: "Arroz", ficha_id: "arroz", modo: "g", porcao: "200" },
    { nome: "Feijão", ficha_id: "feijao", modo: "g", porcao: "100" },
    { nome: "Salada", modo: "g", porcao: "60" },
  ],
  dias: { qua: { pessoas: "6", pratos: [{ nome: "Almôndegas ao molho", itens: [
    { nome: "Almôndegas", ficha_id: "almon", modo: "un", porcao: "5" },
    { nome: "Molho", modo: "ml", porcao: "80" },
  ] }] }, qui: { pratos: [{ nome: "Sobrecoxa", itens: [{ nome: "Sobrecoxa", ficha_id: "sobre", modo: "un", porcao: 1 }] }] } },
});

test("fixos entram todo dia, primeiro, como 'Todo dia'", () => {
  const qua = cardapioDoDia(semana, "qua", { fichas });
  assert.deepEqual(qua.pratos.map((p) => p.nome), ["Todo dia", "Almôndegas ao molho"]);
  assert.deepEqual(cardapioDoDia(semana, "seg", { fichas }).pratos.map((p) => p.nome), ["Todo dia"]);
});

test("6 pessoas: arroz 1,2 kg pronto → 60% da receita de 2 kg", () => {
  const arroz = cardapioDoDia(semana, "qua", { fichas }).pratos[0].itens[0];
  assert.equal(arroz.rotulo, "1,2 kg");
  assert.equal(arroz.receita.status, "ok");
  assert.equal(arroz.receita.rotuloFator, "60% da receita");
  assert.deepEqual(arroz.receita.ingredientes, [{ nome: "Arroz", quantidade: "480 g" }, { nome: "Sal", quantidade: "12 g" }]);
  assert.equal(arroz.receita.natureza, "REAL");
});

test("feijão com caldo: porção em g e ficha em litro vira ESTIMATIVA (1 ml ≈ 1 g)", () => {
  const feijao = cardapioDoDia(semana, "qua", { fichas }).pratos[0].itens[1];
  assert.equal(feijao.rotulo, "600 g");
  assert.equal(feijao.receita.rotuloFator, "20% da receita");
  assert.equal(feijao.receita.natureza, "ESTIMATIVA");
});

test("almôndega 5 por pessoa: 30 unidades; molho em ml; sobrecoxa 1 por pessoa", () => {
  const qua = cardapioDoDia(semana, "qua", { fichas }).pratos[1].itens;
  assert.equal(qua[0].rotulo, "30 un");
  // 1 kg ÷ 25 g = 40 almôndegas por receita → 30 = 75%
  assert.equal(qua[0].receita.rotuloFator, "75% da receita");
  assert.equal(qua[1].rotulo, "480 ml");
  assert.equal(qua[1].receita.status, "sem_ficha");
  const sobre = cardapioDoDia(semana, "qui", { fichas }).pratos[1].itens[0];
  assert.equal(sobre.rotulo, "6 un");
  assert.deepEqual(sobre.receita.ingredientes, [{ nome: "Sobrecoxa", quantidade: "6 un" }]);
});

test("mudou a porção (150 g → 200 g) ou as pessoas: tudo se ajusta", () => {
  const j = structuredClone(semana);
  j.fixos[0].porcao = "150";
  assert.equal(cardapioDoDia(j, "qua", { fichas }).pratos[0].itens[0].rotulo, "900 g");
  assert.equal(cardapioDoDia(j, "qua", { fichas, pessoas: 8 }).pratos[0].itens[0].rotulo, "1,2 kg");
});

test("ficha sem peso da unidade: DADOS INSUFICIENTES com o motivo, nunca número inventado", () => {
  const r = receitaDoItem({ ficha_id: "x", modo: "un" }, { rendimento_porcoes: 2, rendimento_unidade: "kg" }, 30);
  assert.equal(r.status, "insuficiente");
  assert.match(r.motivo, /peso da porção/);
  assert.equal(rendimentoNaMedida({ rendimento_porcoes: 0 }, "g"), null);
  assert.equal(receitaDoItem({ ficha_id: "x", modo: "g" }, null, 100).status, "insuficiente");
});

test("formato antigo (g_pessoa) continua valendo", () => {
  assert.deepEqual(normalizarItem({ nome: "Macarrão", g_pessoa: "120" }).porcao, "120");
  assert.equal(normalizarItem({ nome: "x", g_pessoa: "120" }).modo, "g");
});

test("janta do exemplo do dono (22/11/2026): por pessoa, geral, cru → pronto e o prato de cada um", async () => {
  const { pratoDaPessoa, diaDaData, temJantaNoDia } = await import("./janta-funcionarios.mjs");
  const j = normalizarJanta({
    fixos: [
      { nome: "Arroz branco", modo: "g", porcao: "200" },
      { nome: "Salada", modo: "geral", geral: "½ pé de alface, 1 tomate em rodelas, 1 cebola em tiras" },
    ],
    dias: { seg: { pratos: [{ nome: "Almôndega ao molho com macarrão", itens: [
      { nome: "Almôndega frita", modo: "un", porcao: "5" },
      { nome: "Molho", modo: "ml", porcao: "150" },
      { nome: "Macarrão", modo: "g", porcao: "200", rend_cozimento: "3" },
    ] }] } },
  });
  const c = cardapioDoDia(j, "seg", { pessoas: 12 });
  const itens = c.pratos.flatMap((p) => p.itens);
  const por = Object.fromEntries(itens.map((i) => [i.nome, i]));
  assert.equal(por["Arroz branco"].rotulo, "2,4 kg");
  assert.equal(por["Salada"].rotulo, "½ pé de alface, 1 tomate em rodelas, 1 cebola em tiras"); // não multiplica
  assert.equal(por["Almôndega frita"].rotulo, "60 un");
  assert.equal(por["Molho"].rotulo, "1,8 L");
  assert.equal(por["Macarrão"].rotulo, "2,4 kg");
  assert.equal(por["Macarrão"].cru.rotulo, "800 g");   // 2,4 kg pronto ÷ 3
  assert.equal(por["Arroz branco"].cru, null);         // sem rendimento de cozimento: não inventa
  assert.deepEqual(pratoDaPessoa(c).map((x) => `${x.nome}: ${x.texto}`), [
    "Arroz branco: 200 g", "Salada: à parte, para todos", "Almôndega frita: 5 un", "Molho: 150 ml", "Macarrão: 200 g",
  ]);
  assert.equal(diaDaData("2026-11-23"), "seg");
  assert.equal(temJantaNoDia(j, "ter"), true); // os fixos valem todo dia
  assert.equal(temJantaNoDia(normalizarJanta(null), "ter"), false);
});

test("repetir o dia: copia os pratos, mantém as pessoas e avisa o que substituiu", async () => {
  const { repetirDia, normalizarJanta } = await import("./janta-funcionarios.mjs");
  const janta = normalizarJanta({ dias: {
    seg: { pessoas: "8", pratos: [{ id: "p1", nome: "Almôndegas ao molho", preparo: "Frite", itens: [{ id: "i1", nome: "Almôndega", modo: "un", porcao: "5" }] }] },
    ter: { pessoas: "6", pratos: [{ id: "p2", nome: "Frango", itens: [] }] },
  } });
  const { janta: j, substituidos } = repetirDia(janta, "seg", ["ter", "qua", "seg"]);
  assert.deepEqual(substituidos, ["ter"]);
  assert.equal(j.dias.qua.pratos[0].nome, "Almôndegas ao molho");
  assert.equal(j.dias.qua.pratos[0].itens[0].porcao, "5");
  assert.notEqual(j.dias.qua.pratos[0].id, "p1");               // id novo: editar um não mexe no outro
  assert.notEqual(j.dias.qua.pratos[0].itens[0].id, j.dias.ter.pratos[0].itens[0].id);
  assert.equal(j.dias.ter.pessoas, "6");                          // pessoas do dia ficam
  assert.equal(j.dias.seg.pratos[0].id, "p1");                    // o dia de origem não muda
});

import { normalizarCombinacao, marcarDia, mudarTurno, combinacaoDoTurno, cardapioDaCombinacao, pessoasDoTurno } from "./janta-funcionarios.mjs";

test("combinações: um dia+turno é de uma combinação só", () => {
  let cs = [normalizarCombinacao({ id: "a", dias: ["seg", "qua", "sex"] }), normalizarCombinacao({ id: "b", dias: ["qui", "sab"] }), normalizarCombinacao({ id: "m", turno: "manha", dias: ["dom"] })];
  cs = marcarDia(cs, "b", "seg");
  assert.deepEqual(cs.map((c) => c.dias), [["qua", "sex"], ["qui", "sab", "seg"], ["dom"]]);
  cs = marcarDia(cs, "a", "dom"); // noite de domingo não mexe na manhã
  assert.deepEqual(cs.find((c) => c.id === "m").dias, ["dom"]);
  cs = mudarTurno(cs, "m", "noite"); // dom passa a ser da m à noite: sai da a
  assert.deepEqual(cs.find((c) => c.id === "a").dias, ["qua", "sex"]);
  const j = { combinacoes: cs };
  assert.equal(combinacaoDoTurno(j, "dom", "noite").id, "m");
  assert.equal(combinacaoDoTurno(j, "dom", "manha"), null);
});

test("combinações: a porção vem da receita e dobra com as pessoas", () => {
  const janta = normalizarJanta({
    pessoas_padrao: "10",
    producao: [
      { id: "fe", nome: "Feijão", rendimento: "2.5", rendimento_unidade: "kg", porcao: "100", porcao_modo: "g", ingredientes: [{ nome: "Feijão cru", quantidade: "1", unidade: "kg", principal: true }] },
      { id: "bi", nome: "Bife", rendimento: "20", rendimento_unidade: "un", porcao: "1", porcao_modo: "un", ingredientes: [{ nome: "Patinho", quantidade: "2", unidade: "kg" }] },
    ],
    combinacoes: [{ id: "c1", nome: "Feijão e bife", dias: ["seg"], receitas: ["fe", "bi"] }],
  });
  const um = cardapioDaCombinacao(janta, janta.combinacoes[0], { pessoas: 1 });
  const dois = cardapioDaCombinacao(janta, janta.combinacoes[0], { pessoas: 2 });
  const itens = (r) => r.pratos[0].itens;
  assert.deepEqual(itens(um).map((i) => [i.nome, i.total]), [["Feijão", 100], ["Bife", 1]]);
  assert.deepEqual(itens(dois).map((i) => i.total), [200, 2]);
  assert.equal(itens(dois)[0].receita.fator, 0.08, "200 g de 2,5 kg");
  assert.equal(itens(dois)[1].receita.ingredientes[0].quantidade.replace(/\s/g, ""), "200g", "2 bifes de 20: 10% de 2 kg");
  assert.equal(pessoasDoTurno(janta, "seg", "manha"), 10, "sem número da manhã, o padrão");
});
