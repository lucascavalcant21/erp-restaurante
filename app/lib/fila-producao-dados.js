// Gravação da fila de produção em memorandos_operacao (RLS por unidade).
// Relê antes de gravar para não apagar o que outro aparelho pôs na fila.
import { supabase, isSupabaseReady } from "./supabase";
import { setorDaFila } from "./fila-producao.mjs";

export async function fetchFilaProducao(unidadeId, data) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: { cozinha: {}, bar: {} }, error: null };
  const { data: linha, error } = await supabase.from("memorandos_operacao").select("cozinha, bar")
    .eq("unidade_id", unidadeId).eq("data_referencia", data).maybeSingle();
  if (error) return { data: { cozinha: {}, bar: {} }, error: error.message };
  return { data: { cozinha: linha?.cozinha || {}, bar: linha?.bar || {} }, error: null };
}

/** alterar(planoAtualDoSetor) → novo plano do setor. */
export async function alterarFilaProducao(unidadeId, data, setor, alterar) {
  if (!isSupabaseReady()) return { data: null, error: "Offline" };
  const col = setorDaFila(setor);
  const atual = await fetchFilaProducao(unidadeId, data);
  if (atual.error) return { data: null, error: atual.error };
  const novo = alterar(atual.data[col] || {});
  const { error } = await supabase.from("memorandos_operacao")
    .upsert({ unidade_id: unidadeId, data_referencia: data, [col]: novo, updated_at: new Date().toISOString() }, { onConflict: "unidade_id,data_referencia" });
  return { data: novo, error: error?.message || null };
}
