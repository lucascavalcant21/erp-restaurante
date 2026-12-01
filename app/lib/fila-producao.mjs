// FILA DE PRODUÇÃO (dono, 01/12/2026): "a produção do dia é apenas para você
// selecionar o que tem que ser produzido para vir para cá [estoque de bases].
// Aí aqui eu vou produzindo e vou apertando que já foi produzido."
//
// Mora em memorandos_operacao (uma linha por unidade e dia; colunas cozinha e
// bar em JSON): { [ficha_id]: { qtd, feito, feito_qtd, feito_em, quem } }.
// Funções puras; a gravação está em fila-producao-dados.js.

const n = (v) => { const x = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : 0; };

export const SETORES_FILA = ["cozinha", "bar"];
export const setorDaFila = (s) => (s === "bar" ? "bar" : "cozinha");

/** Põe (ou muda a quantidade) na fila. Quantidade zero tira. */
export function comItemNaFila(plano = {}, fichaId, qtd) {
  const novo = { ...(plano || {}) };
  const q = Math.round(n(qtd) * 1000) / 1000;
  if (!(q > 0)) { delete novo[fichaId]; return novo; }
  novo[fichaId] = { ...(novo[fichaId] || {}), qtd: q, feito: false };
  return novo;
}

export function semItemNaFila(plano = {}, fichaId) {
  const novo = { ...(plano || {}) };
  delete novo[fichaId];
  return novo;
}

/** Marca como produzido (com a quantidade feita, quem e quando). */
export function marcarProduzido(plano = {}, fichaId, { qtd, quem = "", em = new Date().toISOString() } = {}) {
  const atual = (plano || {})[fichaId] || {};
  return { ...(plano || {}), [fichaId]: { ...atual, qtd: n(atual.qtd) || n(qtd), feito: true, feito_qtd: Math.round(n(qtd) * 1000) / 1000, feito_em: em, quem } };
}

/** A fila para a tela: primeiro o que falta, depois o que já foi feito. */
export function itensDaFila(plano = {}, fichas = []) {
  const porId = new Map((fichas || []).map((f) => [String(f.id), f]));
  const itens = Object.entries(plano || {})
    .map(([id, d]) => ({ fichaId: id, ficha: porId.get(String(id)) || null, qtd: n(d?.qtd), feito: !!d?.feito, feitoQtd: n(d?.feito_qtd), feitoEm: d?.feito_em || null, quem: d?.quem || "" }))
    .filter((i) => i.ficha && i.qtd > 0);
  const nome = (i) => String(i.ficha.nome_receita || "");
  return {
    faltam: itens.filter((i) => !i.feito).sort((a, b) => nome(a).localeCompare(nome(b), "pt-BR")),
    feitos: itens.filter((i) => i.feito).sort((a, b) => String(b.feitoEm || "").localeCompare(String(a.feitoEm || ""))),
  };
}
