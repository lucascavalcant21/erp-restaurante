// Produtos de revenda do bar (dono, 28/11/2026): "uma água não precisa de uma
// ficha, ela já vai na precificação. Uma cerveja, um refrigerante… já vão
// direto para a precificação."
//
// Cada produto vendido como vem (garrafa, lata) vira uma "ficha" de uma
// linha só, montada aqui e nunca gravada: 1 embalagem do cadastro do
// ingrediente. O custo sai da mesma conta das fichas (custoDeProduzirFicha).
// Quem entra: Cervejas, Refrigerantes, Água e Vinhos, menos o que é insumo de
// drink (pó, xarope, suco, polpa). O dono tira ou põe com params.revenda_bar.

import { unidadeOperacional } from "./estoque-unidades.mjs";
import { unidadeDoSaldo } from "./estoque-movimento.mjs";

const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const CATEGORIAS = ["cerveja", "cervejas", "refrigerante", "refrigerantes", "agua", "aguas", "vinho", "vinhos", "espumante", "espumantes", "energetico", "energeticos"];
const NAO_REVENDA = /\b(po|xarope|suco|polpa|poupa|concentrado)\b/;

export const PREFIXO_REVENDA = "revenda:";
export const ehIdDeRevenda = (id) => String(id || "").startsWith(PREFIXO_REVENDA);

/** O produto entra sozinho na lista de revenda? (sem a escolha do dono) */
export function revendaPorPadrao(insumo) {
  if (!insumo || semAcento(insumo.departamento) !== "bar") return false;
  if (!CATEGORIAS.includes(semAcento(insumo.categoria))) return false;
  if (NAO_REVENDA.test(semAcento(insumo.nome))) return false;
  return !/^(kg|g)$/i.test(String(insumo.unidade_medida || "").trim());
}

/** Lista final: padrão + incluídos − excluídos − os que já têm ficha com o mesmo nome. */
export function produtosDeRevenda(insumos = [], { incluir = [], excluir = [] } = {}, fichas = []) {
  const inc = new Set(incluir.map(String));
  const exc = new Set(excluir.map(String));
  const comFicha = new Set((fichas || []).map((f) => semAcento(f.nome_receita)));
  return (insumos || []).filter((i) => i && i.id && !exc.has(String(i.id))
    && (inc.has(String(i.id)) || revendaPorPadrao(i))
    && !comFicha.has(semAcento(i.nome)));
}

/** 1 embalagem do produto: quantidade e unidade da linha (600 ml, 1 un). */
export function doseDeVenda(insumo) {
  const op = unidadeOperacional(insumo);
  if (op.embalagem && Number(op.fatorSaldo) > 0) return { quantidade: Number(op.fatorSaldo), unidade: String(unidadeDoSaldo(insumo) || insumo.unidade_medida || "un").toLowerCase(), nome: op.nome };
  return { quantidade: 1, unidade: String(insumo.unidade_medida || "un").toLowerCase(), nome: String(insumo.unidade_medida || "un").toLowerCase() };
}

/** A "ficha" de uma linha que a Precificação usa para o produto de revenda. */
export function fichaDeRevenda(insumo) {
  const dose = doseDeVenda(insumo);
  return {
    id: `${PREFIXO_REVENDA}${insumo.id}`,
    revenda: true,
    insumo_id: insumo.id,
    nome_receita: insumo.nome,
    departamento: "bar",
    categoria: insumo.categoria || "Revenda",
    tipo_base: "produto_pronto",
    eh_base: false,
    rendimento_porcoes: 1,
    rendimento_unidade: "un",
    cmv_meta: 30,
    dose,
    fichas_ingredientes: [{ id: `${PREFIXO_REVENDA}${insumo.id}:1`, insumo_id: insumo.id, quantidade: dose.quantidade, unidade: dose.unidade, fator_correcao: 0, insumos: insumo }],
  };
}
