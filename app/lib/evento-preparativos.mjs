// PREPARATIVOS DOS EVENTOS (pedido do dono, 28/11/2026): "assim que eu abrir a
// página de eventos, notificações para os eventos: falta tantos dias para esse
// evento, como se fosse uma barrinha carregando. Perguntando como estão os
// preparativos, como está a organização, o que eu já comprei, se eu não
// comprei nada ainda, lista de compras."
//
// Funções puras (testes em evento-preparativos.test.mjs). Cada item sai de um
// dado do evento — nunca inventado:
//   - automáticos: cardápio montado (orçamento), equipe escalada (orçamento),
//     sinal recebido (historico_pagamentos), compras (marcações da lista de
//     compras, gravadas em operacao_detalhes.compras);
//   - marcados pelo dono: os itens de organização, gravados em
//     operacao_detalhes.preparativos.
// Lista de compras que nunca foi aberta não vira "nada comprado": diz que a
// lista ainda não foi conferida.

import { faseDaEtapa, normalizarEtapa } from "./evento-financeiro.mjs";

const dia = (e) => String(e?.data_evento || "").slice(0, 10);
const ehData = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const diasEntre = (de, ate) => Math.round((new Date(`${ate}T12:00:00Z`) - new Date(`${de}T12:00:00Z`)) / 86400000);

/** Itens de organização que o dono marca. */
export const ITENS_ORGANIZACAO = [
  { id: "cliente_confirmou", rotulo: "Cliente confirmou horário e número de convidados" },
  { id: "local", rotulo: "Local e montagem combinados" },
  { id: "material", rotulo: "Material, louça e aluguel reservados" },
  { id: "equipe_avisada", rotulo: "Equipe avisada do dia e do horário" },
  { id: "bebidas", rotulo: "Bebidas e gelo garantidos" },
];

/** Eventos que precisam de preparativo: fechados ou confirmados, de hoje em diante. */
export function eventosEmPreparo(eventos = [], hoje = "", { dias = 60 } = {}) {
  return (Array.isArray(eventos) ? eventos : [])
    .filter((e) => {
      const d = dia(e);
      if (!ehData(d) || !ehData(hoje) || d < hoje) return false;
      if (diasEntre(hoje, d) > dias) return false;
      const fase = faseDaEtapa(e?.funil_status).id;
      return fase === "fechamento" || fase === "confirmados";
    })
    .sort((a, b) => dia(a).localeCompare(dia(b)));
}

/* Contagem regressiva. A barra enche do dia em que o evento entrou no sistema
 * até o dia do evento: cheia = é hoje. Sem data de criação, usa 30 dias antes.
 */
export function contagemDoEvento(evento = {}, hoje = "") {
  const d = dia(evento);
  if (!ehData(d) || !ehData(hoje)) return null;
  const faltam = diasEntre(hoje, d);
  const criado = String(evento.created_at || "").slice(0, 10);
  const inicio = ehData(criado) && criado < d ? criado : null;
  const total = inicio ? Math.max(1, diasEntre(inicio, d)) : 30;
  const pct = Math.max(0, Math.min(100, Math.round(((total - Math.max(0, faltam)) / total) * 100)));
  const urgencia = faltam <= 0 ? "hoje" : faltam <= 3 ? "urgente" : faltam <= 7 ? "semana" : "tranquilo";
  const texto = faltam === 0 ? "É hoje" : faltam === 1 ? "Falta 1 dia" : faltam > 1 ? `Faltam ${faltam} dias` : `Foi há ${-faltam} dias`;
  return { faltam, pct, urgencia, texto };
}

/* Compras do evento: as marcações da lista (operacao_detalhes.compras).
 * total = quantos itens a lista tinha quando foi aberta pela última vez.
 */
export function comprasDoEvento(evento = {}) {
  const c = evento?.operacao_detalhes?.compras;
  const marcados = c && typeof c.marcados === "object" && c.marcados ? Object.keys(c.marcados).filter((k) => c.marcados[k]) : [];
  const total = Math.max(0, Math.round(Number(c?.total) || 0));
  if (!c || !(total > 0)) return { estado: "nao_conferida", comprados: marcados.length, total: 0 };
  const comprados = Math.min(marcados.length, total);
  const estado = comprados === 0 ? "nada" : comprados >= total ? "tudo" : "parcial";
  return { estado, comprados, total, atualizado: c.atualizado_em || null };
}

/** Marca/desmarca um item da lista de compras; devolve o novo bloco de compras. */
export function marcarCompra(comprasAtual = {}, chave, comprado, { total = 0, agora = new Date().toISOString() } = {}) {
  const marcados = { ...((comprasAtual && comprasAtual.marcados) || {}) };
  if (comprado) marcados[chave] = true; else delete marcados[chave];
  return { marcados, total: Math.max(0, Math.round(Number(total) || Number(comprasAtual?.total) || 0)), atualizado_em: agora };
}

const recebidoDe = (e) => (Array.isArray(e?.historico_pagamentos) ? e.historico_pagamentos : [])
  .reduce((t, p) => t + (Number(p?.valor) || 0), 0);

/* Checklist do evento: automáticos + organização. Devolve também as
 * perguntas que a tela faz, na ordem do que mais falta.
 */
export function preparativosDoEvento(evento = {}) {
  const orc = evento?.operacao_detalhes?.orcamento || {};
  const marcados = evento?.operacao_detalhes?.preparativos || {};
  const cardapio = Array.isArray(orc.cardapio) ? orc.cardapio : Array.isArray(evento.cardapio_itens) ? evento.cardapio_itens : [];
  const equipe = Array.isArray(orc.equipe) ? orc.equipe.filter((p) => p && (p.nome || p.funcao || p.colaborador_id || Number(p.quantidade) > 0)) : [];
  const recebido = recebidoDe(evento);
  const compras = comprasDoEvento(evento);

  const itens = [
    { id: "cardapio", rotulo: "Cardápio montado", auto: true, feito: cardapio.length > 0, detalhe: cardapio.length ? `${cardapio.length} ${cardapio.length === 1 ? "item" : "itens"}` : "nenhum item", etapa: "cardapio" },
    { id: "equipe", rotulo: "Equipe escalada", auto: true, feito: equipe.length > 0, detalhe: equipe.length ? `${equipe.length} ${equipe.length === 1 ? "pessoa ou função" : "pessoas ou funções"}` : "ninguém escalado", etapa: "equipe" },
    { id: "sinal", rotulo: "Sinal recebido", auto: true, feito: recebido > 0, detalhe: recebido > 0 ? "recebido" : "nada recebido", etapa: "pagamentos" },
    { id: "compras", rotulo: "Compras feitas", auto: true, feito: compras.estado === "tudo",
      detalhe: compras.estado === "nao_conferida" ? "lista não conferida" : compras.estado === "nada" ? "nada comprado" : `${compras.comprados} de ${compras.total} itens`, etapa: "compras" },
    ...ITENS_ORGANIZACAO.map((i) => ({ ...i, auto: false, feito: !!marcados[i.id] })),
  ];
  const feitos = itens.filter((i) => i.feito).length;

  const perguntas = [];
  if (compras.estado === "nao_conferida") perguntas.push("O que você já comprou? Abra a lista de compras e marque.");
  else if (compras.estado === "nada") perguntas.push("Nada comprado ainda. Quer abrir a lista de compras?");
  else if (compras.estado === "parcial") perguntas.push(`Faltam ${compras.total - compras.comprados} itens da lista de compras.`);
  const orgFalta = ITENS_ORGANIZACAO.filter((i) => !marcados[i.id]);
  if (orgFalta.length) perguntas.push(`Como está a organização? Falta confirmar: ${orgFalta.map((i) => i.rotulo.toLowerCase()).join("; ")}.`);
  if (!cardapio.length) perguntas.push("O cardápio ainda não foi montado.");
  if (!equipe.length) perguntas.push("Quem vai trabalhar? A equipe ainda não foi escalada.");
  if (!(recebido > 0) && normalizarEtapa(evento.funil_status) !== "APROVADO") perguntas.push("O sinal ainda não entrou.");

  return { itens, feitos, total: itens.length, pct: Math.round((feitos / itens.length) * 100), compras, perguntas };
}
