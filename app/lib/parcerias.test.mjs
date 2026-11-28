import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarCodigo, validarParceria, ganhoDaIndicacao, resumoDoParceiro, situacaoDoAgendamento } from "./parcerias.mjs";

test("código a partir do nome, sem repetir", () => {
  assert.equal(gerarCodigo("João da Silva"), "JOAODASILV");
  assert.equal(gerarCodigo("Pousada Sol", ["POUSADASOL"]), "POUSADASOL2");
  assert.equal(gerarCodigo("", []), "PARCEIRO");
});

test("validação do cadastro pela modalidade", () => {
  assert.deepEqual(validarParceria({ nome: "João", tipo: "pessoa", modalidade: "percentual", percentual: 10, codigo: "JOAO" }), {});
  assert.ok(validarParceria({ nome: "João", tipo: "pessoa", modalidade: "percentual", codigo: "JOAO" }).percentual);
  assert.ok(validarParceria({ nome: "João", tipo: "pessoa", modalidade: "por_pessoa", codigo: "JOAO" }).valor_por_pessoa);
  assert.deepEqual(validarParceria({ nome: "Pousada", tipo: "empresa", modalidade: "beneficio_cliente", codigo: "POUSADA" }), {});
  assert.ok(validarParceria({ nome: "x", tipo: "pessoa", modalidade: "refeicao", codigo: "a" }).codigo);
});

test("ganho de cada modalidade", () => {
  const ind = { pessoas: 15, valor_vendas: 3000, valor_refeicao: 45 };
  assert.deepEqual(ganhoDaIndicacao({ modalidade: "percentual", percentual: 10 }, ind), { dinheiro: 300, refeicao: 0, custoTotal: 300 });
  assert.deepEqual(ganhoDaIndicacao({ modalidade: "por_pessoa", valor_por_pessoa: 20 }, ind), { dinheiro: 300, refeicao: 0, custoTotal: 300 });
  assert.deepEqual(ganhoDaIndicacao({ modalidade: "refeicao" }, ind), { dinheiro: 0, refeicao: 45, custoTotal: 45 });
  assert.deepEqual(ganhoDaIndicacao({ modalidade: "refeicao_percentual", percentual: 5 }, ind), { dinheiro: 150, refeicao: 45, custoTotal: 195 });
  assert.equal(ganhoDaIndicacao({ modalidade: "beneficio_cliente" }, ind).custoTotal, 0);
});

test("resumo: dia, semana, mês, ano, a pagar e agendamentos", () => {
  const parceria = { modalidade: "percentual", percentual: 10 };
  const indicacoes = [
    { data: "2026-11-28", pessoas: 10, valor_vendas: 1000, pago: false },        // hoje (sábado)
    { data: "2026-11-24", pessoas: 5, valor_vendas: 500, pago: true },           // segunda: semana
    { data: "2026-11-02", pessoas: 4, valor_vendas: 400, pago: false },          // mês
    { data: "2026-03-10", pessoas: 2, valor_vendas: 200, pago: true },           // ano
  ];
  const agendamentos = [
    { data: "2026-11-20", pessoas_previstas: 30, pessoas_vieram: 20 },
    { data: "2026-11-21", pessoas_previstas: 10, pessoas_vieram: 0 },
    { data: "2026-12-05", pessoas_previstas: 25, pessoas_vieram: null },
    { data: "2026-12-01", pessoas_previstas: 8, status: "cancelado" },
  ];
  const r = resumoDoParceiro({ parceria, indicacoes, agendamentos, hoje: "2026-11-28" });
  assert.deepEqual([r.periodos.hoje.pessoas, r.periodos.semana.pessoas, r.periodos.mes.pessoas, r.periodos.ano.pessoas], [10, 15, 19, 21]);
  assert.equal(r.periodos.mes.ganho, 190);
  assert.equal(r.periodos.ano.vendas, 2100);
  assert.equal(r.aPagar, 140);
  assert.equal(r.pago, 70);
  assert.equal(r.agendamentos.previstas, 40);
  assert.equal(r.agendamentos.vieram, 20);
  assert.equal(r.agendamentos.comparecimentoPct, 50);
  assert.deepEqual(r.agendamentos.proximos.map((a) => a.data), ["2026-12-05"]);
  assert.equal(r.historico[0].data, "2026-11-28");
});

test("situação do agendamento", () => {
  assert.equal(situacaoDoAgendamento({ pessoas_previstas: 30 }), "agendado");
  assert.equal(situacaoDoAgendamento({ pessoas_previstas: 30, pessoas_vieram: 30 }), "veio");
  assert.equal(situacaoDoAgendamento({ pessoas_previstas: 30, pessoas_vieram: 20 }), "veio_parcial");
  assert.equal(situacaoDoAgendamento({ pessoas_previstas: 30, pessoas_vieram: 0 }), "nao_veio");
  assert.equal(situacaoDoAgendamento({ status: "cancelado", pessoas_vieram: 3 }), "cancelado");
});

import { abreviarNome, idadeEm, cpfValido, cnpjValido, validarPerfil, sugerirLogin, situacaoDaVaga } from "./parcerias.mjs";

test("perfil: abrevia o nome completo", () => {
  assert.equal(abreviarNome("João da Silva Souza"), "João Souza");
  assert.equal(abreviarNome("Maria Santos"), "Maria Santos");
  assert.equal(abreviarNome("Ana dos Santos"), "Ana Santos");
  assert.equal(abreviarNome("  "), "");
});

test("perfil: idade pela data de nascimento", () => {
  assert.equal(idadeEm("1990-12-01", "2026-11-28"), 35);
  assert.equal(idadeEm("1990-11-28", "2026-11-28"), 36);
  assert.equal(idadeEm("", "2026-11-28"), null);
});

test("perfil: CPF e CNPJ pelos dígitos verificadores", () => {
  assert.equal(cpfValido("529.982.247-25"), true);
  assert.equal(cpfValido("529.982.247-24"), false);
  assert.equal(cpfValido("111.111.111-11"), false);
  assert.equal(cnpjValido("11.222.333/0001-81"), true);
  assert.equal(cnpjValido("11.222.333/0001-80"), false);
});

test("perfil: validação", () => {
  assert.deepEqual(validarPerfil({ tipo: "pessoa", documento: "52998224725", data_nascimento: "1990-01-01" }, "2026-11-28"), {});
  assert.ok(validarPerfil({ tipo: "pessoa", documento: "123" }).documento);
  assert.ok(validarPerfil({ tipo: "empresa", documento: "52998224725" }).documento, "empresa pede CNPJ");
  assert.ok(validarPerfil({ tipo: "pessoa", data_nascimento: "2015-01-01" }, "2026-11-28").data_nascimento, "menor de idade");
  assert.ok(validarPerfil({ tipo: "empresa", criar_login: true }).contato_nome, "empresa precisa de responsável");
  assert.ok(validarPerfil({ horarios: ["madrugada"] }).horarios);
});

test("perfil: login sugerido sem repetir", () => {
  assert.equal(sugerirLogin("João da Silva Souza"), "joaosouza");
  assert.equal(sugerirLogin("João da Silva Souza", ["joaosouza"]), "joaosouza2");
  assert.match(sugerirLogin("Lu"), /^[a-z0-9]{3,30}$/);
});

test("vagas: o que sobra e quando esgota", () => {
  assert.deepEqual(situacaoDaVaga({ vagas: 20, reservadas: 12 }), { total: 20, reservadas: 12, restantes: 8, esgotada: false, texto: "8 vagas" });
  assert.equal(situacaoDaVaga({ vagas: 20, reservadas: 20 }).texto, "Não temos mais reservas");
  assert.equal(situacaoDaVaga({ vagas: 20, reservadas: 19 }).texto, "1 vaga");
});
