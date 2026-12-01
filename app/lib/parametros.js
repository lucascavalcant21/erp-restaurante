import { parametrosDoResultado, sobreporParametros } from "./resultado-mes.mjs";
import { supabase, isSupabaseReady } from "./supabase";

// Parâmetros ajustáveis do sistema (Configurações > Parâmetros). Sem registro
// no banco (ou sem a tabela), valem os padrões — nada quebra.
export const PARAMS_PADRAO = {
  // Ponto
  tolerancia_entrada: 2,   // min antes do turno em que a entrada libera
  tolerancia_marcacao: 5,  // min de tolerância na entrada/saída (Súmula 366)
  tolerancia_retorno: 2,   // min de tolerância na volta do intervalo
  limite_atraso: 60,       // min de atraso que viram falta (bloqueia a batida)
  lembrete_min: 10,        // antecedência dos lembretes de WhatsApp
  // RH / Consumo
  desconto_func_pct: 30,   // % de desconto do funcionário no consumo/vales
  // Financeiro
  meta_cmv: 30,            // % alvo máximo de CMV
  faturamento_minimo_cmo: 1000, // piso de entradas p/ exibir o CMO %
  // Estoque
  fator_reposicao: 2,      // lista de compras repõe até (fator × mínimo)
  // Custos operacionais do mês (para o Ponto de Equilíbrio e a "pizza" do prato)
  custo_aluguel_mes: 0,
  custo_luz_mes: 0,        // energia elétrica
  custo_gas_mes: 0,
  custo_agua_mes: 0,
  custo_limpeza_mes: 0,    // produtos de limpeza
  custo_cmo_mes: 0,        // folha (mão de obra) do mês
  custo_outros_mes: 0,
  imposto_pct: 0,          // % de imposto sobre a venda
  taxa_cartao_pct: 0,      // % que a maquininha fica, sobre a venda
  embalagem_pct: 0,        // % de embalagem sobre a venda (antigo; ver embalagem_valor)
  embalagem_valor: 0,      // R$ de embalagem por prato — substitui o percentual
  margem_alvo_pct: 20,     // META DE LUCRO (%): o que o dono quer que sobre; alvo do preço sugerido
  dias_operacao_mes: 26,   // dias que a loja abre no mês
  pratos_por_dia: 100,     // média de pratos vendidos por dia (rateio dos fixos)
  // Composição do preço (app/lib/composicao-preco.mjs)
  custo_internet_mes: 0,
  custo_contabilidade_mes: 0,
  custo_sistemas_mes: 0,
  custo_manutencao_mes: 0,
  custo_seguros_mes: 0,
  comissao_pct: 0,         // % de comissão sobre a venda
  marketplace_pct: 0,      // % de marketplace/iFood sobre a venda
  outras_variaveis_pct: 0, // outras despesas que acompanham a venda (%)
  encargos_folha_pct: 0,   // encargos patronais + provisões, % sobre a folha (configurado)
  cmo_folha_mes: 0,        // retrato do RH gravado pela Pizza do Lucro: salários + benefícios
  cmo_extras_mes: 0,       //   diárias de extras pagas
  cmo_encargos_mes: 0,     //   encargos calculados pelo % acima
  rateio_por_faturamento: 1, // 1 = proporcional ao faturamento (Alternativa 1); 0 = por prato
  // Faturamento mensal de referência: SÓ o que o usuário informar. O padrão era
  // R$ 160.000 (número da primeira casa); para um cliente novo isso é número
  // inventado. Sem valor, a Pizza do Lucro pede o número (14/11/2026).
  faturamento_mes_ref: 0,
};

// Pró-labore dos sócios: lista (não número), no mesmo JSON de parâmetros.
// [{ id, socio, valor_mensal, competencia: "AAAA-MM" (a partir de, opcional) }]
export function normalizarProLabore(lista) {
  return (Array.isArray(lista) ? lista : [])
    .map((p, i) => ({
      id: String(p?.id || `pl${i + 1}`),
      socio: String(p?.socio || "").trim(),
      valor_mensal: Math.max(0, Number(p?.valor_mensal) || 0),
      competencia: /^\d{4}-\d{2}$/.test(String(p?.competencia || "")) ? String(p.competencia) : "",
    }))
    .filter(p => p.socio || p.valor_mensal > 0);
}

// Categorias de validade usadas na tela de etiquetas. Ficam dentro do JSON
// `config_sistema.params`, portanto são compartilhadas por toda a unidade.
export const VALIDADES_ETIQUETA_PADRAO = [
  { id: "resfriados", nome: "Resfriados", dias: 3 },
  { id: "congelados", nome: "Congelados", dias: 30 },
  { id: "ambiente", nome: "Temperatura ambiente", dias: 1 },
];

function normalizarValidades(lista) {
  if (!Array.isArray(lista)) return VALIDADES_ETIQUETA_PADRAO.map((item) => ({ ...item }));
  const usadas = new Set();
  const normalizadas = lista
    .map((item, indice) => {
      const nome = String(item?.nome || "").trim();
      const dias = Number(item?.dias);
      if (!nome || !Number.isFinite(dias) || dias < 0 || dias > 3650) return null;
      let id = String(item?.id || `validade-${indice + 1}`).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
      if (!id || usadas.has(id)) id = `validade-${indice + 1}-${Date.now()}`;
      usadas.add(id);
      return { id, nome, dias: Math.round(dias) };
    })
    .filter(Boolean);
  return normalizadas.length ? normalizadas : VALIDADES_ETIQUETA_PADRAO.map((item) => ({ ...item }));
}

async function fetchRegistroConfig(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return null;
  const { data, error } = await supabase.from("config_sistema")
    .select("id, params").eq("unidade_id", unidadeId).limit(1);
  if (error || !data?.length) return null;
  return data[0];
}

async function tentarMergeAtomico(unidadeId, patch) {
  try {
    const { data, error } = await supabase.rpc("merge_config_sistema_params", {
      p_unidade_id: unidadeId,
      p_patch: patch,
    });
    return error ? null : data;
  } catch {
    return null;
  }
}

export async function fetchParams(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: { ...PARAMS_PADRAO, pro_labore: [] } };
  try {
    const { data, error } = await supabase.from("config_sistema")
      .select("params").eq("unidade_id", unidadeId).limit(1);
    if (error || !data || !data.length || !data[0].params) return { data: { ...PARAMS_PADRAO, pro_labore: [] } };
    const salvos = data[0].params;
    const merged = { ...PARAMS_PADRAO };
    Object.keys(PARAMS_PADRAO).forEach(k => {
      const v = Number(salvos[k]);
      if (Number.isFinite(v) && v >= 0) merged[k] = v;
    });
    merged.pro_labore = normalizarProLabore(salvos.pro_labore);
    // Contas fixas como cadastro: nomes trocados, padrão escondidas e as do dono.
    merged.rotulos_custos = salvos.rotulos_custos && typeof salvos.rotulos_custos === "object" ? salvos.rotulos_custos : {};
    merged.custos_ocultos = Array.isArray(salvos.custos_ocultos) ? salvos.custos_ocultos.map(String) : [];
    merged.custos_proprios = Array.isArray(salvos.custos_proprios)
      ? salvos.custos_proprios.filter((c) => c && c.id).map((c) => ({ id: String(c.id), nome: String(c.nome || "").slice(0, 60), valor: Math.max(0, Number(c.valor) || 0) }))
      : [];
    // Preço fixo por canal (Precificação) e produtos de revenda do bar: sem
    // isto voltavam vazios e a próxima gravação apagava os outros.
    merged.precos_canal = salvos.precos_canal && typeof salvos.precos_canal === "object" ? salvos.precos_canal : {};
    const rv = salvos.revenda_bar && typeof salvos.revenda_bar === "object" ? salvos.revenda_bar : {};
    merged.revenda_bar = { incluir: Array.isArray(rv.incluir) ? rv.incluir.map(String) : [], excluir: Array.isArray(rv.excluir) ? rv.excluir.map(String) : [] };
    return { data: merged };
  } catch {
    return { data: { ...PARAMS_PADRAO, pro_labore: [] } };
  }
}

/* Resultado do mês (financeiro/resultado): { "AAAA-MM": modelo }. Leitura
 * própria porque fetchParams só devolve os campos numéricos conhecidos — sem
 * isto o mês salvo não voltava e a próxima gravação apagava os outros meses. */
export async function fetchResultadoMensal(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: {}, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: {}, error: error.message };
  const v = data?.[0]?.params?.resultado_mensal;
  return { data: v && typeof v === "object" && !Array.isArray(v) ? v : {}, error: null };
}

export async function salvarParams(unidadeId, paramsEntrada) {
  if (!isSupabaseReady()) return { error: "Offline" };
  // O pró-labore é lista: vai normalizado; os demais seguem como vieram.
  const params = paramsEntrada && "pro_labore" in paramsEntrada
    ? { ...paramsEntrada, pro_labore: normalizarProLabore(paramsEntrada.pro_labore) }
    : paramsEntrada;
  const mergeAtomico = await tentarMergeAtomico(unidadeId, params);
  if (mergeAtomico) return { error: undefined };
  const registro = await fetchRegistroConfig(unidadeId);
  const paramsMesclados = { ...(registro?.params || {}), ...params };
  if (registro) {
    const { error } = await supabase.from("config_sistema").update({ params: paramsMesclados }).eq("id", registro.id);
    return { error: error?.message };
  }
  const { error } = await supabase.from("config_sistema").insert([{ unidade_id: unidadeId, params: paramsMesclados }]);
  return { error: error?.message };
}

// Modelos de orçamento de evento ("Buffet casamento"), compartilhados entre os
// aparelhos da unidade. Lista em params.eventos_modelos; cada alteração relê a
// lista atual antes de gravar, para não apagar o modelo que outro salvou.
export async function fetchModelosEvento(unidadeId, chave = "eventos_modelos") {
  const registro = await fetchRegistroConfig(unidadeId);
  const lista = registro?.params?.[chave];
  return { data: Array.isArray(lista) ? lista : [] };
}

async function gravarModelosEvento(unidadeId, alterar, chave = "eventos_modelos") {
  if (!isSupabaseReady()) return { error: "Sistema sem conexão com o banco" };
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade" };
  const { data: atuais } = await fetchModelosEvento(unidadeId, chave);
  const lista = alterar(atuais);
  const patch = { [chave]: lista };
  const mergeAtomico = await tentarMergeAtomico(unidadeId, patch);
  if (mergeAtomico) return { data: lista };
  const registro = await fetchRegistroConfig(unidadeId);
  const params = { ...(registro?.params || {}), ...patch };
  const { error } = registro
    ? await supabase.from("config_sistema").update({ params }).eq("id", registro.id)
    : await supabase.from("config_sistema").insert([{ unidade_id: unidadeId, params }]);
  return error ? { error: error.message } : { data: lista };
}

export function adicionarModeloEvento(unidadeId, modelo) {
  return gravarModelosEvento(unidadeId, (l) => [...l.filter((m) => m.id !== modelo.id), modelo]);
}

export function removerModeloEvento(unidadeId, id) {
  return gravarModelosEvento(unidadeId, (l) => l.filter((m) => m.id !== id));
}

// Bases do cardápio do evento (buffet base, mesa de comidas, bebidas base).
export const fetchBasesEvento = (unidadeId) => fetchModelosEvento(unidadeId, "eventos_bases");
export const adicionarBaseEvento = (unidadeId, base) =>
  gravarModelosEvento(unidadeId, (l) => [...l.filter((m) => m.id !== base.id), base], "eventos_bases");
export const removerBaseEvento = (unidadeId, id) =>
  gravarModelosEvento(unidadeId, (l) => l.filter((m) => m.id !== id), "eventos_bases");

// Designer da ficha de montagem. Fica no mesmo JSON de configurações da
// unidade, mas separado dos parâmetros numéricos para poder guardar opções
// visuais (fonte, cor, foto, campos exibidos etc.).
export async function fetchModeloMontagem(unidadeId) {
  const registro = await fetchRegistroConfig(unidadeId);
  const modelo = registro?.params?.modelo_montagem;
  return { data: modelo && typeof modelo === "object" ? modelo : null };
}

export async function salvarModeloMontagem(unidadeId, modelo) {
  if (!isSupabaseReady()) return { error: "Sistema sem conexão com o banco" };
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade" };
  const patch = { modelo_montagem: modelo };
  const mergeAtomico = await tentarMergeAtomico(unidadeId, patch);
  if (mergeAtomico) return { error: undefined };
  const registro = await fetchRegistroConfig(unidadeId);
  const params = { ...(registro?.params || {}), ...patch };
  if (registro) {
    const { error } = await supabase.from("config_sistema").update({ params }).eq("id", registro.id);
    return { error: error?.message };
  }
  const { error } = await supabase.from("config_sistema").insert([{ unidade_id: unidadeId, params }]);
  return { error: error?.message };
}

// Categorias personalizadas das fichas técnicas, compartilhadas entre todos os
// aparelhos da unidade. Mantém também as categorias padrão que o usuário optou
// por ocultar, sem alterar as fichas já cadastradas.
export async function fetchCategoriasFichas(unidadeId) {
  const registro = await fetchRegistroConfig(unidadeId);
  const config = registro?.params?.categorias_fichas;
  return { data: config && typeof config === "object" ? config : {} };
}

export async function salvarCategoriasFichas(unidadeId, categorias_fichas) {
  if (!isSupabaseReady()) return { error: "Sistema sem conexão com o banco" };
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade" };
  const patch = { categorias_fichas };
  const mergeAtomico = await tentarMergeAtomico(unidadeId, patch);
  if (mergeAtomico) return { error: undefined, data: categorias_fichas };
  const registro = await fetchRegistroConfig(unidadeId);
  const params = { ...(registro?.params || {}), ...patch };
  if (registro) {
    const { error } = await supabase.from("config_sistema").update({ params }).eq("id", registro.id);
    return { error: error?.message, data: categorias_fichas };
  }
  const { error } = await supabase.from("config_sistema").insert([{ unidade_id: unidadeId, params }]);
  return { error: error?.message, data: categorias_fichas };
}

// Fotos REAIS dos copos do bar (tiradas pelo usuário): { idCopo: url }.
// A foto vale para todos os drinks que usam aquele copo — substitui o desenho
// no Guia de Drinks.
export async function fetchFotosCopos(unidadeId) {
  const registro = await fetchRegistroConfig(unidadeId);
  const fotos = registro?.params?.fotos_copos;
  return { data: fotos && typeof fotos === "object" ? fotos : {} };
}

export async function salvarFotoCopo(unidadeId, idCopo, url) {
  if (!isSupabaseReady()) return { error: "Offline" };
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade" };
  const registro = await fetchRegistroConfig(unidadeId);
  const fotos_copos = { ...(registro?.params?.fotos_copos || {}) };
  if (url) fotos_copos[idCopo] = url; else delete fotos_copos[idCopo];
  const mergeAtomico = await tentarMergeAtomico(unidadeId, { fotos_copos });
  if (mergeAtomico) return { error: undefined, data: fotos_copos };
  const params = { ...(registro?.params || {}), fotos_copos };
  if (registro) {
    const { error } = await supabase.from("config_sistema").update({ params }).eq("id", registro.id);
    return { error: error?.message, data: fotos_copos };
  }
  const { error } = await supabase.from("config_sistema").insert([{ unidade_id: unidadeId, params }]);
  return { error: error?.message, data: fotos_copos };
}

export async function fetchValidadesEtiqueta(unidadeId) {
  const registro = await fetchRegistroConfig(unidadeId);
  return { data: normalizarValidades(registro?.params?.validade_categorias) };
}

export async function salvarValidadesEtiqueta(unidadeId, categorias) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const validade_categorias = normalizarValidades(categorias);
  const mergeAtomico = await tentarMergeAtomico(unidadeId, { validade_categorias });
  if (mergeAtomico) return { error: undefined, data: validade_categorias };
  const registro = await fetchRegistroConfig(unidadeId);
  const params = { ...(registro?.params || {}), validade_categorias };
  if (registro) {
    const { error } = await supabase.from("config_sistema").update({ params }).eq("id", registro.id);
    return { error: error?.message, data: validade_categorias };
  }
  const { error } = await supabase.from("config_sistema").insert([{ unidade_id: unidadeId, params }]);
  return { error: error?.message, data: validade_categorias };
}

export async function fetchPerfisEtiquetas(unidadeId) {
  const registro = await fetchRegistroConfig(unidadeId);
  const perfis = registro?.params?.perfis_etiquetas;
  return { data: Array.isArray(perfis) ? perfis : [] };
}

export async function salvarPerfisEtiquetas(unidadeId, perfis) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const perfis_etiquetas = Array.isArray(perfis) ? perfis : [];
  const mergeAtomico = await tentarMergeAtomico(unidadeId, { perfis_etiquetas });
  if (mergeAtomico) return { error: undefined, data: perfis_etiquetas };
  const registro = await fetchRegistroConfig(unidadeId);
  const params = { ...(registro?.params || {}), perfis_etiquetas };
  if (registro) {
    const { error } = await supabase.from("config_sistema").update({ params }).eq("id", registro.id);
    return { error: error?.message, data: perfis_etiquetas };
  }
  const { error } = await supabase.from("config_sistema").insert([{ unidade_id: unidadeId, params }]);
  return { error: error?.message, data: perfis_etiquetas };
}

/* Parâmetros de preço da casa (impostos, maquininha, meta de lucro) para o
 * evento, o orçamento rápido e as marmitas: o Resultado do mês substituiu a
 * Pizza do Lucro, então o que estiver preenchido lá vale; o resto segue o
 * cadastro antigo. `origem_parametros` diz de onde veio, para a tela mostrar. */
export async function fetchParamsDaCasa(unidadeId) {
  const [rP, rR] = await Promise.all([fetchParams(unidadeId), fetchResultadoMensal(unidadeId)]);
  const base = { ...PARAMS_PADRAO, ...(rP.data || {}) };
  const mes = new Date().toISOString().slice(0, 7);
  return { data: sobreporParametros(base, parametrosDoResultado(rR.data || {}, mes)), error: rP.error || null };
}

/* Combos da marmitaria (comida + bebida [+ sobremesa]) em config_sistema.params
 * .marmitaria_combos. Leitura própria (fetchParams só devolve os numéricos). */
export async function fetchCombosMarmitaria(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: [], error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: [], error: error.message };
  const v = data?.[0]?.params?.marmitaria_combos;
  return { data: Array.isArray(v) ? v : [], error: null };
}
export const salvarCombosMarmitaria = (unidadeId, combos) => salvarParams(unidadeId, { marmitaria_combos: Array.isArray(combos) ? combos.slice(0, 30) : [] });

/* Processos de montagem da marmitaria: config_sistema.params.marmitaria_processos,
 * um objeto { ficha_id: processo }. */
export async function fetchProcessosMarmitaria(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: {}, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: {}, error: error.message };
  const v = data?.[0]?.params?.marmitaria_processos;
  return { data: v && typeof v === "object" && !Array.isArray(v) ? v : {}, error: null };
}
export const salvarProcessosMarmitaria = (unidadeId, processos) => salvarParams(unidadeId, { marmitaria_processos: processos || {} });

/* Treinamento do delivery (manual de operação por posição, 21/11/2026):
 * config_sistema.params.marmitaria_treinamento. */
export async function fetchTreinamentoMarmitaria(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: null, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: null, error: error.message };
  const v = data?.[0]?.params?.marmitaria_treinamento;
  return { data: v && typeof v === "object" && !Array.isArray(v) ? v : null, error: null };
}
export const salvarTreinamentoMarmitaria = (unidadeId, manual) => salvarParams(unidadeId, { marmitaria_treinamento: manual || null });

/* Promoções da marmitaria no cardápio de vendas (desconto, 2 por 1…):
 * config_sistema.params.marmitaria_ofertas. */
export async function fetchOfertasMarmitaria(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: [], error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: [], error: error.message };
  const v = data?.[0]?.params?.marmitaria_ofertas;
  return { data: Array.isArray(v) ? v : [], error: null };
}
export const salvarOfertasMarmitaria = (unidadeId, ofertas) => salvarParams(unidadeId, { marmitaria_ofertas: Array.isArray(ofertas) ? ofertas.slice(0, 60) : [] });

/* Janta dos funcionários (cardápio da semana, gramas por pessoa e preparo):
 * config_sistema.params.janta_funcionarios. */
export async function fetchJantaFuncionarios(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: null, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: null, error: error.message };
  return { data: data?.[0]?.params?.janta_funcionarios || null, error: null };
}
export const salvarJantaFuncionarios = (unidadeId, janta) => salvarParams(unidadeId, { janta_funcionarios: janta });

/* Posicionamento da cozinha (quanto de cada produto vai no prato, 23/11/2026):
 * config_sistema.params.posicionamento = { versao, itens: [...] }. */
export async function fetchPosicionamento(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: null, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: null, error: error.message };
  return { data: data?.[0]?.params?.posicionamento || null, error: null };
}
export const salvarPosicionamento = (unidadeId, posicionamento) => salvarParams(unidadeId, { posicionamento });

/* Salmouras e empanados "por quilo" (23/11/2026): config_sistema.params.formulas_cozinha
 * = { versao, salmouras: [...], empanados: [...] }. Relê antes de gravar para
 * não apagar a lista do outro tipo salva em outro aparelho. */
export async function fetchFormulasCozinha(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: null, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: null, error: error.message };
  return { data: data?.[0]?.params?.formulas_cozinha || null, error: null };
}
export async function salvarListaFormulas(unidadeId, chave, lista) {
  if (chave !== "salmouras" && chave !== "empanados") return { error: "Lista inválida" };
  const { data, error } = await fetchFormulasCozinha(unidadeId);
  if (error) return { error };
  return salvarParams(unidadeId, { formulas_cozinha: { versao: 1, salmouras: [], empanados: [], ...(data || {}), [chave]: lista } });
}

// Modelo da proposta de evento para o cliente (condições gerais, empresa,
// assinatura, pagamento). Um só para a casa, usado em todas as propostas.
// Sem logo próprio, usa o logo do Cardápio digital.
export async function fetchModeloProposta(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: null, logoCardapio: "", error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: null, logoCardapio: "", error: error.message };
  const params = data?.[0]?.params || {};
  const cd = params.cardapio_digital || {};
  return { data: params.proposta_eventos || null, logoCardapio: cd.tema?.logo_url || cd.logo_url || "", error: null };
}
export const salvarModeloProposta = (unidadeId, modelo) => salvarParams(unidadeId, { proposta_eventos: modelo });

/* Metas dos eventos (pedido do dono, 06/11/2026): lucro e faturamento por mês,
 * em reais, em config_sistema.params.eventos_metas. Leitura própria porque
 * fetchParams só devolve os campos numéricos conhecidos. */
export async function fetchMetasEventos(unidadeId) {
  // + custos do mês do negócio de eventos (24/11/2026): equipe fixa e custos fixos
  const vazio = { meta_lucro_mes: "", meta_faturamento_mes: "", equipe_fixa_mes: "", custos_fixos_mes: "" };
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: vazio, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: vazio, error: error.message };
  const v = data?.[0]?.params?.eventos_metas;
  return { data: v && typeof v === "object" && !Array.isArray(v) ? { ...vazio, ...v } : vazio, error: null };
}

export const salvarMetasEventos = (unidadeId, metas) => salvarParams(unidadeId, {
  eventos_metas: {
    meta_lucro_mes: String(metas?.meta_lucro_mes ?? ""), meta_faturamento_mes: String(metas?.meta_faturamento_mes ?? ""),
    equipe_fixa_mes: String(metas?.equipe_fixa_mes ?? ""), custos_fixos_mes: String(metas?.custos_fixos_mes ?? ""),
  },
});

/* Modelos de impressão e observações prontas (07/11/2026), em
 * config_sistema.params da unidade: valem para todos os aparelhos. */
async function lerObjetoDosParams(unidadeId, chave) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: null, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: null, error: error.message };
  const v = data?.[0]?.params?.[chave];
  return { data: v && typeof v === "object" && !Array.isArray(v) ? v : null, error: null };
}

export const fetchModelosImpressao = (unidadeId) => lerObjetoDosParams(unidadeId, "modelos_impressao");
export const salvarModelosImpressao = (unidadeId, modelos) => salvarParams(unidadeId, { modelos_impressao: modelos });
export const fetchObservacoesProntas = (unidadeId) => lerObjetoDosParams(unidadeId, "observacoes_prontas");
export const salvarObservacoesProntas = (unidadeId, obs) => salvarParams(unidadeId, { observacoes_prontas: obs });

// Meta de vendas do Início do dono (pedido do dono, 14/11/2026: "pode ser
// mensal, diária ou semanal"). Fica em params.meta_vendas = { periodo, valor }.
export async function fetchMetaVendas(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: null };
  const registro = await fetchRegistroConfig(unidadeId);
  const meta = registro?.params?.meta_vendas;
  return { data: meta && typeof meta === "object" ? meta : null };
}

export async function salvarMetaVendas(unidadeId, meta) {
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade" };
  return salvarParams(unidadeId, { meta_vendas: { periodo: meta.periodo, valor: Number(meta.valor) } });
}

// Plano do dia aprovado pelo dono (Jhon + Nico, 14/11/2026). Um por unidade:
// { data, pedido, plano: [tarefas], aprovadoPor, aprovadoEm }. O Nico da
// equipe lê daqui.
export async function fetchPlanoDoDia(unidadeId) {
  const registro = await fetchRegistroConfig(unidadeId);
  return { data: registro?.params?.plano_do_dia || null };
}
export const salvarPlanoDoDia = (unidadeId, plano) => salvarParams(unidadeId, { plano_do_dia: plano });

/* Porções do estoque (dono, 24/11/2026): como o saldo de cada produto está
 * dividido em pacotes. params.estoque_porcoes = { "<estoque>:<insumo>": { linhas } }.
 * Cada gravação relê o mapa atual e troca só a chave do produto (outro aparelho
 * pode ter dividido outro produto). */
export async function fetchPorcoesEstoque(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: {}, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: {}, error: error.message };
  const v = data?.[0]?.params?.estoque_porcoes;
  return { data: v && typeof v === "object" && !Array.isArray(v) ? v : {}, error: null };
}
export async function salvarPorcaoEstoque(unidadeId, chave, registro) {
  const atual = await fetchPorcoesEstoque(unidadeId);
  if (atual.error) return { error: atual.error };
  const mapa = { ...atual.data };
  if (registro && (registro.linhas || []).length) mapa[chave] = { ...registro, atualizado_em: new Date().toISOString() };
  else delete mapa[chave];
  const r = await salvarParams(unidadeId, { estoque_porcoes: mapa });
  return { error: r?.error || null, data: mapa };
}

/* Histórico da janta dos funcionários (dono, 24/11/2026): params.janta_historico,
 * um registro por data. Relê a lista antes de gravar (outro aparelho pode ter
 * registrado outro dia). */
export async function fetchHistoricoJanta(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: [], error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: [], error: error.message };
  const v = data?.[0]?.params?.janta_historico;
  return { data: Array.isArray(v) ? v : [], error: null };
}
export async function alterarHistoricoJanta(unidadeId, alterar) {
  const atual = await fetchHistoricoJanta(unidadeId);
  if (atual.error) return { error: atual.error };
  const lista = alterar(atual.data);
  const r = await salvarParams(unidadeId, { janta_historico: lista });
  return { error: r?.error || null, data: lista };
}

/* Lista de compras da cozinha e do bar (dono, 28/11/2026): os ingredientes que
 * entram na próxima ida às compras. config_sistema.params.lista_compras =
 * { cozinha: [insumoId], bar: [insumoId] }. Relê antes de gravar para não
 * apagar a lista do outro setor salva em outro aparelho. */
export async function fetchListaCompras(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: {}, error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: {}, error: error.message };
  const v = data?.[0]?.params?.lista_compras;
  return { data: v && typeof v === "object" && !Array.isArray(v) ? v : {}, error: null };
}
export async function salvarListaCompras(unidadeId, setor, ids) {
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade" };
  const { data: atual } = await fetchListaCompras(unidadeId);
  const limpa = [...new Set((ids || []).filter(Boolean).map(String))].slice(0, 400);
  return salvarParams(unidadeId, { lista_compras: { ...atual, [setor]: limpa } });
}
/** Quantas embalagens comprar de cada item da lista: { [insumoId]: qtd }. */
export async function salvarQtdListaCompras(unidadeId, setor, qtds) {
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade" };
  const { data: atual } = await fetchListaCompras(unidadeId);
  const limpo = Object.fromEntries(Object.entries(qtds || {}).filter(([k, v]) => k && Number(v) > 0).slice(0, 400).map(([k, v]) => [String(k), Math.round(Number(v) * 1000) / 1000]));
  return salvarParams(unidadeId, { lista_compras: { ...atual, [`${setor}_qtd`]: limpo } });
}

/* Planejamento da semana (dono, 01/12/2026): compromissos (evento, reunião,
 * conversa, tarefa) com lembretes a 7, 5, 3, 1 dia e no dia.
 * config_sistema.params.planejamento_semanal = [compromisso]. Relê antes de
 * gravar para não apagar o que outro aparelho salvou. */
export async function fetchPlanejamentoSemanal(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: [], error: null };
  const { data, error } = await supabase.from("config_sistema").select("params").eq("unidade_id", unidadeId).limit(1);
  if (error) return { data: [], error: error.message };
  const v = data?.[0]?.params?.planejamento_semanal;
  return { data: Array.isArray(v) ? v : [], error: null };
}
/** `alterar(listaAtual)` devolve a lista nova (já relida do banco). */
export async function alterarPlanejamentoSemanal(unidadeId, alterar) {
  if (!unidadeId || unidadeId === "todas") return { error: "Selecione uma unidade", data: [] };
  const atual = await fetchPlanejamentoSemanal(unidadeId);
  if (atual.error) return { error: atual.error, data: [] };
  const lista = alterar(atual.data).slice(0, 500);
  const r = await salvarParams(unidadeId, { planejamento_semanal: lista });
  return { error: r?.error || null, data: lista };
}
