// Banco das listas de compras salvas (tabela listas_compras, COMPRAS-LISTA-1).
// Regras puras em lista-compras-salva.mjs. A unidade é validada pelo RLS
// (sec_unidade); autor e datas vêm do gatilho do banco.

import { supabase, isSupabaseReady } from "./supabase";
import { itensParaSalvar } from "./lista-compras-salva.mjs";

const semBanco = { data: null, error: "Sistema sem conexão com o banco." };
const msg = (e) => (e ? e.message || String(e) : null);

/** Listas das unidades dadas, das mais novas para as mais velhas. */
export async function fetchListasCompras(unidadeIds = [], { desde = null, limite = 200 } = {}) {
  if (!isSupabaseReady()) return { data: [], error: semBanco.error };
  const ids = [...new Set((unidadeIds || []).filter(Boolean))];
  if (!ids.length) return { data: [], error: null };
  let q = supabase.from("listas_compras").select("*").in("unidade_id", ids).order("data", { ascending: false }).order("created_at", { ascending: false }).limit(limite);
  if (desde) q = q.gte("data", desde);
  const { data, error } = await q;
  if (error && /listas_compras/.test(error.message || "") && /exist|schema cache/i.test(error.message || "")) {
    return { data: [], error: "O banco ainda não tem as listas de compras salvas (COMPRAS-LISTA-1)." };
  }
  return { data: data || [], error: msg(error) };
}

export async function criarListaCompras({ unidadeId, setor, data, itens, criadoPorNome = "" }) {
  if (!isSupabaseReady()) return semBanco;
  const limpos = itensParaSalvar(itens);
  if (!limpos.length) return { data: null, error: "Escolha pelo menos um produto com quantidade." };
  const { data: linha, error } = await supabase.from("listas_compras")
    .insert({ unidade_id: unidadeId, setor, data, itens: limpos, criado_por_nome: String(criadoPorNome || "").slice(0, 120) || null })
    .select().single();
  return { data: linha, error: msg(error) };
}

/**
 * Muda os itens relendo a lista do banco antes (duas pessoas comprando ao
 * mesmo tempo não apagam o "comprei" uma da outra). `alterar(itensAtuais)`.
 */
export async function alterarItensDaLista(listaId, alterar) {
  if (!isSupabaseReady()) return semBanco;
  const { data: atual, error: e1 } = await supabase.from("listas_compras").select("*").eq("id", listaId).single();
  if (e1) return { data: null, error: msg(e1) };
  if (atual.status !== "aberta") return { data: atual, error: "Esta lista já foi finalizada." };
  const itens = alterar(Array.isArray(atual.itens) ? atual.itens : []);
  const { data, error } = await supabase.from("listas_compras").update({ itens }).eq("id", listaId).select().single();
  return { data, error: msg(error) };
}

export async function apagarListaCompras(listaId) {
  if (!isSupabaseReady()) return semBanco;
  const { error } = await supabase.from("listas_compras").delete().eq("id", listaId);
  return { data: null, error: msg(error) };
}

export async function finalizarListaCompras(listaId, { compraId, localNome = null }) {
  if (!isSupabaseReady()) return semBanco;
  const { data, error } = await supabase.from("listas_compras")
    .update({ status: "finalizada", compra_id: compraId || null, local_nome: localNome ? String(localNome).slice(0, 120) : null })
    .eq("id", listaId).eq("status", "aberta").select().single();
  return { data, error: msg(error) };
}

/**
 * "Comprei" com preço diferente: atualiza o produto pelo salvarInsumo de
 * sempre (grava o histórico de preço; fichas e precificação usam o novo na
 * hora). Manda os fornecedores já ligados para não apagar nenhum.
 */
export async function atualizarPrecoDoProduto(insumoId, campos) {
  if (!isSupabaseReady()) return semBanco;
  const { salvarInsumo } = await import("./operacao");
  const { data: vinculos } = await supabase.from("insumos_fornecedores").select("fornecedor_id").eq("insumo_id", insumoId);
  const fornecedorIds = [...new Set((vinculos || []).map((v) => v.fornecedor_id).filter(Boolean))];
  const r = await salvarInsumo({ id: insumoId, ...campos, fornecedor_ids: fornecedorIds }, { origem: "Lista de compras" });
  return { data: r.data || null, error: r.error || null, fichasAtualizadas: r.fichasAtualizadas || 0 };
}
