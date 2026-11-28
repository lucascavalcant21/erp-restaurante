import { nomeDeBase } from "./nome-base.mjs";
import { supabase, isSupabaseReady } from "./supabase";
import { calcularPrecoNormalizado, ehInsumoPrePreparo, SETORES_COMPARTILHAVEIS, insumoEstaNoSetor, setoresDoInsumo } from "./ingredientes-utils.mjs";
import { empanamentoDaComposicao, fatorCorrecaoDoItem } from "./custo-rendimento.mjs";

// ─── INSUMOS (Ingredientes Brutos) ──────────────────────────────────────────

export async function fetchInsumos(unidadeId, dept, opcoes = {}) {
  if (!isSupabaseReady()) return { data: [], error: "Offline" };
  
  // Cozinha/bar: entra também o ingrediente marcado para os dois setores
  // (coluna departamentos). Sem a coluna no banco, o filtro antigo.
  const consultar = (comCompartilhados) => {
    let query = supabase.from("insumos").select("*").is("arquivado_em", null); // duplicado unido (EST-DUP-1) sai da lista
    if (unidadeId && (opcoes?.escopoEstrito === true || unidadeId !== "matriz")) query = query.eq("unidade_id", unidadeId);
    if (dept && comCompartilhados && SETORES_COMPARTILHAVEIS.includes(dept)) query = query.or(`departamento.eq.${dept},departamentos.cs.{${dept}}`);
    else if (dept) query = query.eq("departamento", dept);
    return query;
  };
  let { data, error } = await consultar(true);
  if (error && /departamentos/.test(error.message || "")) ({ data, error } = await consultar(false));
  if (error || !data?.length) return { data: data || [], error: error?.message };

  let dadosFiltrados = data;
  if (opcoes?.excluirPrePreparos === true) {
    // Pré-preparos também existem como itens de estoque para receber as
    // produções. Eles não são ingredientes comprados e não devem reaparecer
    // no cadastro nem no seletor de ingredientes das fichas.
    const idsPrePreparos = new Set(
      data.filter(ehInsumoPrePreparo).map(item => String(item.id)),
    );
    try {
      let estoquesQuery = supabase.from("estoques").select("id");
      if (unidadeId && unidadeId !== "matriz" && unidadeId !== "todas") {
        estoquesQuery = estoquesQuery.eq("unidade_id", unidadeId);
      }
      estoquesQuery = dept === "bar" || dept === "cozinha"
        ? estoquesQuery.eq("slug", `pre-preparos-${dept}`)
        : estoquesQuery.like("slug", "pre-preparos-%");
      const { data: estoquesPreparo } = await estoquesQuery;
      const estoqueIds = (estoquesPreparo || []).map(item => item.id).filter(Boolean);
      if (estoqueIds.length) {
        const { data: vinculosPreparo } = await supabase
          .from("estoque_itens")
          .select("insumo_id")
          .in("estoque_id", estoqueIds);
        for (const vinculo of vinculosPreparo || []) {
          if (vinculo.insumo_id) idsPrePreparos.add(String(vinculo.insumo_id));
        }
      }
    } catch { /* sem a estrutura de estoques: o filtro por categoria continua valendo */ }
    dadosFiltrados = data.filter(item => !idsPrePreparos.has(String(item.id)));
  }

  if (!dadosFiltrados.length) return { data: [], error: null };

  // A tabela de vínculo foi adicionada depois do cadastro original. Se a
  // migração ainda não tiver sido aplicada, a listagem continua funcionando
  // com o fornecedor textual legado.
  const ids = dadosFiltrados.map(item => item.id);
  const { data: vinculos, error: erroVinculos } = await supabase
    .from("insumos_fornecedores")
    .select("insumo_id, fornecedor_id, fornecedor:fornecedores(id,nome)")
    .in("insumo_id", ids);
  if (erroVinculos) return { data: dadosFiltrados, error: null };

  const porInsumo = new Map();
  for (const vinculo of vinculos || []) {
    const fornecedor = Array.isArray(vinculo.fornecedor) ? vinculo.fornecedor[0] : vinculo.fornecedor;
    if (!fornecedor) continue;
    if (!porInsumo.has(vinculo.insumo_id)) porInsumo.set(vinculo.insumo_id, []);
    porInsumo.get(vinculo.insumo_id).push(fornecedor);
  }
  return {
    data: dadosFiltrados.map(item => ({
      ...item,
      fornecedores_vinculados: porInsumo.get(item.id) || (item.fornecedor ? [{ nome: item.fornecedor }] : []),
    })),
    error: null,
  };
}

// Se o banco reclamar de uma coluna ainda não criada (ex: categoria, frete,
// preco_atualizado_em), remove essa coluna do payload e tenta de novo — assim
// o cadastro nunca quebra por falta de migração.
// Ao marcar "Cozinha e bar" num cadastro, pode já existir outro com o mesmo
// nome no outro setor (dois cadastros antigos). Não junta nem apaga nada:
// só avisa, para a pessoa decidir.
async function avisoMesmoNomeNoOutroSetor(id, campos) {
  if (!Array.isArray(campos.departamentos) || campos.departamentos.length < 2 || !campos.nome) return null;
  try {
    let q = supabase.from("insumos").select("*").neq("id", id);
    if (campos.unidade_id) q = q.eq("unidade_id", campos.unidade_id);
    const { data } = await q.ilike("nome", String(campos.nome).trim());
    const outro = (data || []).find(e => insumoEstaNoSetor(e, "bar") || insumoEstaNoSetor(e, "cozinha"));
    if (!outro) return null;
    return `Atenção: ainda existe outro cadastro "${outro.nome}" ${insumoEstaNoSetor(outro, "bar") ? "no bar" : "na cozinha"}. Ele continua separado (as fichas e o estoque dele não mudam); para usar um só, troque nas fichas e deixe de usar o outro.`;
  } catch { return null; }
}

async function retrySemColunaAusente(error, tentar, campos, tentativas = 0) {
  const m = error?.message || "";
  const match = m.match(/column "?([a-z_]+)"?(?: of relation "[a-z_]+")? does not exist/i)
    || (m.includes("Could not find") && m.match(/'([a-z_]+)' column/i));
  if (error && match && tentativas < 30) {
    const col = match[1];
    if (col in campos) { delete campos[col]; return retrySemColunaAusente(await tentar(), tentar, campos, tentativas + 1); }
  }
  return error;
}

async function inserirHistoricoPreco(registro) {
  const campos = { ...registro };
  let resposta = await supabase.from("insumos_precos_historico").insert([campos]);
  const error = await retrySemColunaAusente(resposta.error, async () => {
    resposta = await supabase.from("insumos_precos_historico").insert([campos]);
    return resposta.error;
  }, campos);
  return error;
}

async function sincronizarFornecedores(insumoId, fornecedorIds = []) {
  if (!insumoId || !Array.isArray(fornecedorIds)) return;
  const ids = [...new Set(fornecedorIds.filter(Boolean))];
  const exclusao = await supabase.from("insumos_fornecedores").delete().eq("insumo_id", insumoId);
  if (exclusao.error || ids.length === 0) return;
  await supabase.from("insumos_fornecedores").insert(ids.map(fornecedor_id => ({
    insumo_id: insumoId,
    fornecedor_id,
  })));
}

function registroHistorico({ atual, campos, insumoId, usuario, origem, inicial = false }) {
  const anterior = atual || {};
  const combinado = { ...anterior, ...campos };
  const valorAnterior = inicial ? null : Number(anterior.custo_compra ?? anterior.custo_unitario) || 0;
  const valorNovo = Number(combinado.custo_compra ?? combinado.custo_unitario) || 0;
  const normalizadoAnterior = inicial ? null : (
    Number(anterior.preco_normalizado)
    || calcularPrecoNormalizado(
      Number(anterior.tamanho_embalagem) || 1,
      anterior.unidade_medida,
      valorAnterior,
    )
  );
  const normalizadoNovo = Number(combinado.preco_normalizado)
    || calcularPrecoNormalizado(
      Number(combinado.tamanho_embalagem) || 1,
      combinado.unidade_medida,
      valorNovo,
    );
  const diferenca = normalizadoAnterior === null ? null : normalizadoNovo - normalizadoAnterior;
  const percentual = normalizadoAnterior > 0 ? (diferenca / normalizadoAnterior) * 100 : null;

  return {
    unidade_id: combinado.unidade_id,
    insumo_id: insumoId,
    insumo_nome: combinado.nome,
    fornecedor_id: combinado.fornecedor_atual_id || null,
    fornecedor_nome: combinado.fornecedor || null,
    embalagem_quantidade_anterior: inicial ? null : Number(anterior.tamanho_embalagem) || 1,
    embalagem_unidade_anterior: inicial ? null : anterior.unidade_medida,
    embalagem_quantidade_nova: Number(combinado.tamanho_embalagem) || 1,
    embalagem_unidade_nova: combinado.unidade_medida,
    valor_anterior: valorAnterior,
    valor_novo: valorNovo,
    preco_normalizado_anterior: normalizadoAnterior,
    preco_normalizado_novo: normalizadoNovo,
    diferenca_valor: diferenca,
    diferenca_percentual: percentual,
    custo_anterior: normalizadoAnterior,
    custo_novo: normalizadoNovo,
    usuario_id: usuario?.id || null,
    usuario_nome: usuario?.user_metadata?.nome || usuario?.email || "Usuário do sistema",
    origem: origem || "Cadastro de ingredientes",
  };
}

export async function salvarInsumo(insumo, opcoes = {}) {
  if (!isSupabaseReady()) return { error: "Offline" };

  // Remove campos que não devem ir no payload: `id` nulo quebra o INSERT
  // (coluna id é NOT NULL com default gen_random_uuid; enviar null viola a constraint)
  // e `created_at` é gerenciado pelo banco.
  const {
    id,
    created_at,
    updated_at,
    fornecedores_vinculados,
    fornecedor_ids = [],
    ...campos
  } = insumo;
  const fornecedorIds = [...new Set([
    ...fornecedor_ids,
    campos.fornecedor_atual_id,
  ].filter(Boolean))];
  const { data: authData } = await supabase.auth.getUser();
  const usuario = authData?.user || null;

  if (id) {
    let atual = null;
    // Preço mudou? Grava no histórico e carimba a data da atualização.
    try {
      ({ data: atual } = await supabase.from("insumos").select("*").eq("id", id).single());
      const valorAntigo = Number(atual?.custo_compra ?? atual?.custo_unitario) || 0;
      const valorNovo = Number(campos.custo_compra ?? campos.custo_unitario) || 0;
      const embalagemMudou = Number(atual?.tamanho_embalagem || 1) !== Number(campos.tamanho_embalagem ?? atual?.tamanho_embalagem ?? 1)
        || String(atual?.unidade_medida || "") !== String(campos.unidade_medida ?? atual?.unidade_medida ?? "");
      if (atual && (Math.abs(valorAntigo - valorNovo) > 0.0001 || embalagemMudou)) {
        const historico = registroHistorico({
          atual,
          campos,
          insumoId: id,
          usuario,
          origem: opcoes.origem,
        });
        campos.preco_atualizado_em = new Date().toISOString();
        campos.preco_normalizado = historico.preco_normalizado_novo;
        campos.preco_normalizado_anterior = historico.preco_normalizado_anterior;
        campos.variacao_preco_pct = historico.diferenca_percentual;
        await inserirHistoricoPreco(historico);
      }
    } catch { /* histórico é acessório */ }
    const enviadas = Object.keys(campos);
    let { error } = await supabase.from("insumos").update(campos).eq("id", id);
    error = await retrySemColunaAusente(error, async () => {
      const r = await supabase.from("insumos").update(campos).eq("id", id); return r.error;
    }, campos);
    if (!error) await sincronizarFornecedores(id, fornecedorIds);
    const fichasAtualizadas = error ? 0 : await sincronizarFatorNasFichas(id, atual, campos);
    const empanadosAtualizados = error ? 0 : await recalcularEmpanadosQueUsam(id);
    const aviso = error ? null : await avisoMesmoNomeNoOutroSetor(id, campos);
    // Coluna que o banco não tem sai do envio para o resto gravar — mas quem
    // editou precisa saber que aquele campo NÃO foi salvo.
    return { id, error: error?.message, colunasIgnoradas: enviadas.filter(c => !(c in campos)), fichasAtualizadas, empanadosAtualizados, aviso };
  } else {
    // Trava de duplicidade: não permite dois ingredientes com o mesmo nome no
    // mesmo setor/unidade. Para outro preço, edite o existente e adicione um
    // fornecedor. Comparação sem acento e sem caixa.
    try {
      const norm = s => {
        const d = String(s || "").normalize("NFD");
        let out = "";
        for (const ch of d) { const c = ch.charCodeAt(0); if (c < 0x300 || c > 0x36f) out += ch; }
        return out.trim().toLowerCase();
      };
      const nomeNorm = norm(campos.nome);
      if (nomeNorm) {
        // select("*"): funciona com ou sem a coluna departamentos no banco
        let q = supabase.from("insumos").select("*");
        if (campos.unidade_id) q = q.eq("unidade_id", campos.unidade_id);
        const { data: existentes } = await q.ilike("nome", String(campos.nome || "").trim());
        const setores = setoresDoInsumo(campos);
        const repetido = (existentes || []).find(e => norm(e.nome) === nomeNorm
          && (!campos.departamento || setores.some(s => insumoEstaNoSetor(e, s))));
        if (repetido) {
          return { error: `Já existe um ingrediente com esse nome ${insumoEstaNoSetor(repetido, "bar") && !insumoEstaNoSetor(repetido, "cozinha") ? "no bar" : "na cozinha"}. Edite o existente (dá para marcar "Cozinha e bar" nele) para não ter dois cadastros.` };
        }
      }
    } catch { /* falha na checagem não bloqueia o cadastro */ }
    const normalizado = Number(campos.preco_normalizado) || calcularPrecoNormalizado(
      Number(campos.tamanho_embalagem) || 1,
      campos.unidade_medida,
      Number(campos.custo_compra ?? campos.custo_unitario) || 0,
    );
    campos.preco_normalizado = normalizado;
    if (!campos.custo_unitario || Number(campos.custo_unitario) <= 0) {
      campos.custo_unitario = normalizado;
    }
    campos.preco_normalizado_anterior = null;
    campos.variacao_preco_pct = null;
    campos.preco_atualizado_em = new Date().toISOString();
    const enviadas = Object.keys(campos);
    let res = await supabase.from("insumos").insert([campos]).select("id").single();
    let data = res.data, error = res.error;
    error = await retrySemColunaAusente(error, async () => {
      const r = await supabase.from("insumos").insert([campos]).select("id").single(); data = r.data; return r.error;
    }, campos);

    // Registro inicial no histórico de preços e criação automática no Estoque
    if (data?.id) {
      try {
        await inserirHistoricoPreco(registroHistorico({
          atual: null,
          campos,
          insumoId: data.id,
          usuario,
          origem: opcoes.origem,
          inicial: true,
        }));
        await sincronizarFornecedores(data.id, fornecedorIds);
      } catch { /* histórico é acessório */ }

      // Garante que o ingrediente/produto apareça imediatamente no Estoque com saldo 0
      try {
        if (campos.unidade_id) {
          await supabase.from("estoque_atual").upsert({
            unidade_id: campos.unidade_id,
            insumo_id: data.id,
            quantidade_atual: 0,
            updated_at: new Date().toISOString(),
          }, { onConflict: "unidade_id,insumo_id" });

          // Tenta vincular à área de estoque correspondente (Bar, Cozinha, etc.)
          const dept = (campos.departamento || "").toLowerCase();
          const { data: ests } = await supabase.from("estoques").select("id, slug, nome").eq("unidade_id", campos.unidade_id);
          if (ests?.length) {
            const alvo = ests.find(e => {
              const s = (e.slug || e.nome || "").toLowerCase();
              return (dept.includes("bar") && s.includes("bar")) ||
                     (dept.includes("limpeza") && s.includes("limpeza")) ||
                     (dept.includes("embalag") && s.includes("embalag")) ||
                     (dept.includes("cozinha") && s.includes("cozinha"));
            }) || ests[0];

            if (alvo?.id) {
              // Sem .catch(): o builder do supabase-js não tem esse método, a
              // chamada lançava TypeError e o vínculo nunca era enviado.
              // sem quantidade: nasce com saldo 0 e, se já existir, o saldo não é tocado
              await supabase.from("estoque_itens").upsert({
                unidade_id: campos.unidade_id,
                estoque_id: alvo.id,
                insumo_id: data.id,
                updated_at: new Date().toISOString(),
              }, { onConflict: "estoque_id,insumo_id" });
            }
          }
        }
      } catch (e) {
        console.warn("Aviso ao vincular novo ingrediente ao estoque:", e);
      }
    }
    return { id: data?.id, error: error?.message, colunasIgnoradas: enviadas.filter(c => !(c in campos)) };
  }
}

// A perda do cadastro vira o fator de correção gravado em cada linha de ficha
// que usa o ingrediente. As telas já calculam ao vivo pelo cadastro; isto é
// para o banco (produção integrada) baixar o bruto certo e custear igual.
// Só mexe em fator — nunca em quantidade nem em estoque. Ingrediente sem perda
// cadastrada (antes e depois) não toca nas fichas: o FC digitado nelas vale.
async function sincronizarFatorNasFichas(insumoId, atual, campos) {
  try {
    const depois = { ...(atual || {}), ...campos };
    const fatorAntes = atual ? fatorCorrecaoDoItem(atual, 0) : 0;
    const fatorDepois = fatorCorrecaoDoItem(depois, 0);
    if (fatorAntes === 0 && fatorDepois === 0) return 0;
    const { data, error } = await supabase.from("fichas_ingredientes")
      .update({ fator_correcao: Math.round(fatorDepois * 10000) / 10000 })
      .eq("insumo_id", insumoId)
      .select("id");
    if (error) { console.warn("Fator das fichas não sincronizado:", error.message); return 0; }
    return data?.length || 0;
  } catch {
    return 0;
  }
}

// Mudou o preço (ou a perda) de um componente do empanamento — farinha, ovo,
// panko: os empanados que o usam recalculam o custo com o valor atual. Grava
// só ganho_pct e custo_empanado_kg, que são o resultado da composição.
// Sem a coluna empanamento_itens no banco, a consulta falha e nada acontece.
async function recalcularEmpanadosQueUsam(insumoId) {
  try {
    const { data: dependentes, error } = await supabase.from("insumos").select("*")
      .filter("empanamento_itens", "cs", JSON.stringify([{ insumo_id: insumoId }]));
    if (error || !dependentes?.length) return 0;
    const ids = [...new Set(dependentes.flatMap(d => (d.empanamento_itens || []).map(it => it?.insumo_id)).filter(Boolean))];
    const { data: componentes } = await supabase.from("insumos").select("*").in("id", ids);
    let n = 0;
    for (const dep of dependentes) {
      const r = empanamentoDaComposicao(dep, componentes || []);
      if (!r || r.erro) continue;
      const { error: e } = await supabase.from("insumos").update({
        ganho_pct: Math.round(r.ganho_pct * 1000) / 1000,
        custo_empanado_kg: Math.round(r.custo_empanado_kg * 10000) / 10000,
      }).eq("id", dep.id);
      if (!e) n++;
    }
    return n;
  } catch {
    return 0;
  }
}

// Histórico de preços dos insumos (todas as alterações, mais recentes primeiro)
export async function fetchHistoricoPrecos(unidadeId, insumoId = null) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: [] };
  let q = supabase.from("insumos_precos_historico")
    .select("*")
    .eq("unidade_id", unidadeId)
    .order("created_at", { ascending: false })
    .limit(400);
  if (insumoId) q = q.eq("insumo_id", insumoId);
  const { data, error } = await q;
  return { data: data || [], error: error?.message };
}

// Preserva vínculos, saldos e histórico; não remove dependências em cascata.
// O registro de estoque vazio (saldo zero e nenhum movimento) não é histórico:
// sai junto, senão a exclusão travava com um erro técnico (dono, 28/11/2026).
export async function removerInsumo(id) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const contar = async (tabela) => {
    const { count, error } = await supabase.from(tabela).select("id", { count: "exact", head: true }).eq("insumo_id", id);
    return error ? null : count || 0;
  };
  const [movs, compras, contagens] = await Promise.all([contar("estoque_movimentacoes_multi"), contar("compras_itens"), contar("estoque_contagens_itens")]);
  if (movs === null || compras === null || contagens === null) return { error: "Não consegui conferir o histórico. Tente de novo." };
  if (movs + compras + contagens > 0) return { error: "Tem histórico de estoque ou de compras. Para não perder esse histórico, ele não pode ser excluído." };
  const { data: itens, error: erroItens } = await supabase.from("estoque_itens").select("id, quantidade_atual").eq("insumo_id", id);
  if (erroItens) return { error: "Não consegui conferir o estoque. Tente de novo." };
  if ((itens || []).some((i) => Math.abs(Number(i.quantidade_atual) || 0) > 0.000001)) return { error: "Ainda tem saldo no estoque. Zere o saldo pelo estoque antes de excluir." };
  if ((itens || []).length) {
    const { error: e1 } = await supabase.from("estoque_itens").delete().eq("insumo_id", id).eq("quantidade_atual", 0);
    if (e1) return { error: "Não consegui tirar o registro vazio do estoque." };
  }
  const { error } = await supabase.from("insumos").delete().eq("id", id);
  if (!error) return { error: null };
  if (/fichas_ingredientes/.test(error.message || "")) return { error: "Está em uma ficha técnica. Tire das fichas antes de excluir." };
  return { error: "Não foi possível excluir: ainda está ligado a outro registro (ficha, estoque ou compra)." };
}

export async function fetchFichas(unidadeId, dept) {
  if (!isSupabaseReady()) return { data: [], error: "Offline" };
  
  // Select aninhado: `*` nos ingredientes traz colunas novas (ex: fator_correcao)
  // sem quebrar quando a migração ainda não rodou.
  let query = supabase.from("fichas_tecnicas")
    .select(`
      *,
      fichas_ingredientes!ficha_id(
        *,
        insumos(*)
      )
    `);

  if (unidadeId && unidadeId !== "matriz") query = query.eq("unidade_id", unidadeId);
  if (dept) query = query.eq("departamento", dept);
  query = query.eq("ativo", true);
  query = query.order("nome_receita");

  let { data, error } = await query;
  // Compatibilidade durante a publicação: se a migração de inativação ainda
  // estiver propagando, a tela continua listando as fichas normalmente.
  if (error && /ativo/i.test(error.message || "")) {
    let fallback = supabase.from("fichas_tecnicas")
      .select(`
        *,
        fichas_ingredientes!ficha_id(
          *,
          insumos(*)
        )
      `);
    if (unidadeId && unidadeId !== "matriz") fallback = fallback.eq("unidade_id", unidadeId);
    if (dept) fallback = fallback.eq("departamento", dept);
    fallback = fallback.order("nome_receita");
    const resposta = await fallback;
    data = resposta.data;
    error = resposta.error;
  }
  return { data: data || [], error: error?.message };
}

// Nomes dos pratos e drinks que são montados na hora do pedido.
// Servem para manter a contagem de estoque limpa: o que sai pronto da cozinha
// ou do balcão não é coisa que se guarda e se conta — quem tem saldo é o
// ingrediente e o pré-preparo. Ficam de fora desta lista, de propósito:
//  · eh_base = pré-preparo, que tem estoque próprio e é contado lá;
//  · tipo_base 'produto_pronto' = comprado pronto (cerveja, refrigerante),
//    que é estoque de verdade e precisa continuar aparecendo.
// Nomes do que é comprado pronto (cerveja, refrigerante, bombom). Não tem
// receita nem montagem: entra no estoque e sai vendido do jeito que chegou.
// Serve para tirar esses itens do guia de montagem e do receituário.
export async function fetchNomesDeProdutosProntos(unidadeId, dept = "") {
  if (!isSupabaseReady() || !unidadeId) return { data: [] };
  let query = supabase.from("fichas_tecnicas")
    .select("nome_receita, eh_base, tipo_base").eq("unidade_id", unidadeId);
  if (dept) query = query.eq("departamento", dept);
  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  return {
    data: (data || [])
      .filter(f => !f.eh_base && f.tipo_base === "produto_pronto")
      .map(f => String(f.nome_receita || "").trim().toLowerCase())
      .filter(Boolean),
  };
}

export async function fetchNomesDePratosEDrinks(unidadeId, dept = "") {
  if (!isSupabaseReady() || !unidadeId) return { data: [] };
  let query = supabase.from("fichas_tecnicas")
    .select("nome_receita, eh_base, tipo_base").eq("unidade_id", unidadeId);
  if (dept) query = query.eq("departamento", dept);
  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  return {
    data: (data || [])
      .filter(f => !f.eh_base && f.tipo_base !== "produto_pronto")
      .map(f => String(f.nome_receita || "").trim().toLowerCase())
      .filter(Boolean),
  };
}

export async function salvarFicha(ficha, ingredientes) {
  if (!isSupabaseReady()) return { error: "Offline" };
  
  let fichaId = ficha.id;
  // `id` nulo quebra o INSERT (mesma constraint NOT NULL da tabela insumos)
  const { id: _id, created_at, ...camposFicha } = ficha;
  // base sempre com "(base)" no fim do nome (dono, 23/11/2026)
  if (camposFicha.eh_base && camposFicha.nome_receita) camposFicha.nome_receita = nomeDeBase(camposFicha.nome_receita);
  if (!camposFicha.versao) {
    camposFicha.versao = "1.0";
  }

  // 1. Salva a Capa da Ficha (retry tira colunas ainda não migradas: categoria, ordem)
  if (fichaId) {
    let { error } = await supabase.from("fichas_tecnicas").update(camposFicha).eq("id", fichaId);
    error = await retrySemColunaAusente(error, async () => {
      const r = await supabase.from("fichas_tecnicas").update(camposFicha).eq("id", fichaId); return r.error;
    }, camposFicha);
    if(error) return { error: error.message };
  } else {
    let res = await supabase.from("fichas_tecnicas").insert([camposFicha]).select("id").single();
    let error = await retrySemColunaAusente(res.error, async () => {
      const r = await supabase.from("fichas_tecnicas").insert([camposFicha]).select("id").single(); res = r; return r.error;
    }, camposFicha);
    if(error) return { error: error.message };
    fichaId = res.data.id;
  }

  // 2. Substitui os ingredientes. Guarda uma cópia antes de apagar para que
  // uma falha de banco nunca deixe uma ficha existente vazia pela metade.
  const { data: ingredientesAnteriores } = await supabase.from("fichas_ingredientes").select("*").eq("ficha_id", fichaId);
  const { error: erroExclusaoIngredientes } = await supabase.from("fichas_ingredientes").delete().eq("ficha_id", fichaId);
  if (erroExclusaoIngredientes) return { error: `Não foi possível atualizar os ingredientes: ${erroExclusaoIngredientes.message}` };
  
  if (ingredientes && ingredientes.length > 0) {
    const itens = ingredientes.map(i => ({
      ficha_id: fichaId,
      insumo_id: i.insumo_id || null,
      subficha_id: i.subficha_id || null,
      quantidade: i.quantidade,
      fator_correcao: Number(i.fator_correcao) || 0,
    }));
    let { error: errItens } = await supabase.from("fichas_ingredientes").insert(itens);
    // Coluna fator_correcao ainda não migrada? Regrava sem ela (não perde a ficha)
    if (errItens && /fator_correcao/i.test(errItens.message || "")) {
      const retry = await supabase.from("fichas_ingredientes").insert(itens.map(({ fator_correcao, ...resto }) => resto));
      errItens = retry.error;
    }
    if (errItens) {
      if (ingredientesAnteriores?.length) {
        const restaurar = ingredientesAnteriores.map(({ id, created_at, updated_at, ...item }) => item);
        await supabase.from("fichas_ingredientes").insert(restaurar);
      }
      return { error: `Não foi possível salvar os ingredientes: ${errItens.message}` };
    }
  }

  // Sincronização automática com o Guia de Montagem
  try {
    if (!ficha.eh_base && ficha.tipo_base !== "produto_pronto") {
      await sincronizarFichaComMontagem({ ...ficha, id: fichaId }, ingredientes);
    }
  } catch (errSync) {
    console.error("[salvarFicha] Erro ao sincronizar com Guia de Montagem:", errSync);
  }

  return { success: true, id: fichaId };
}

export async function sincronizarFichaComMontagem(ficha, ingredientes) {
  if (!isSupabaseReady()) return;
  const nome = String(ficha.nome_receita || ficha.nome || "").trim();
  if (!nome) return;

  const deptLower = String(ficha.departamento || ficha.tipo_base || "").toLowerCase();
  const departamento = deptLower.includes("bar") || deptLower.includes("drink") ? "bar" : "cozinha";
  const tipo = departamento === "bar" ? "drink" : "prato";
  const unidadeId = ficha.unidade_id || null;

  let nomesIngredientes = [];
  if (Array.isArray(ingredientes) && ingredientes.length > 0) {
    const insumoIds = ingredientes.map(i => i.insumo_id).filter(Boolean);
    const mapaInsumos = new Map();
    if (insumoIds.length > 0) {
      const { data: ins } = await supabase.from("insumos").select("id, nome, unidade_medida").in("id", insumoIds);
      (ins || []).forEach(item => mapaInsumos.set(item.id, item));
    }

    nomesIngredientes = ingredientes.map(i => {
      const insumo = mapaInsumos.get(i.insumo_id);
      const nomeIng = i.nome || insumo?.nome || "Ingrediente";
      const un = i.unidade_medida || insumo?.unidade_medida || "un";
      const qtd = i.quantidade != null && i.quantidade !== "" ? i.quantidade : "";
      return `• ${nomeIng}${qtd !== "" ? `: ${qtd} ${un}` : ""}`;
    });
  }

  const passosModo = ficha.modo_preparo || ficha.preparo || ficha.descritivo || "";
  const blocoIngredientes = nomesIngredientes.length > 0 ? `Ingredientes:\n${nomesIngredientes.join("\n")}` : "";

  const descritivoCompleto = [passosModo, blocoIngredientes].filter(Boolean).join("\n\n");

  const rendimentoStr = ficha.rendimento_porcoes
    ? `${ficha.rendimento_porcoes} ${ficha.rendimento_unidade || "porção(ões)"}`
    : (ficha.rendimento || null);

  const payloadMontagem = {
    nome,
    tipo,
    departamento,
    descritivo: descritivoCompleto || null,
    foto_url: ficha.foto_url || null,
    tempo_preparo: Number(ficha.tempo_preparo) || null,
    rendimento: rendimentoStr,
    observacoes: ficha.observacoes || null,
    unidade_id: unidadeId,
    updated_at: new Date().toISOString(),
  };

  let query = supabase.from("montagem").select("id").eq("nome", nome);
  if (unidadeId) query = query.eq("unidade_id", unidadeId);
  const { data: existente } = await query.maybeSingle();

  if (existente?.id) {
    await supabase.from("montagem").update(payloadMontagem).eq("id", existente.id);
  } else {
    await supabase.from("montagem").insert([payloadMontagem]);
  }
}

// Atualiza só o custo por unidade de um insumo (usado no "Recalcular custos").
export async function atualizarCustoUnitario(id, custo_unitario) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const { error } = await supabase.from("insumos").update({ custo_unitario }).eq("id", id);
  return { error: error?.message };
}

export async function removerFicha(id) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const { error } = await supabase.from("fichas_tecnicas").delete().eq("id", id);
  return { error: error?.message };
}

export async function verificarDependenciasFichas(fichas, unidadeId) {
  if (!isSupabaseReady()) return { porFicha: {}, error: "Offline" };
  const lista = (fichas || []).filter(item => item?.id);
  const ids = lista.map(item => item.id);
  const nomes = lista.map(item => item.nome_receita).filter(Boolean);
  const porFicha = Object.fromEntries(ids.map(id => [id, []]));
  if (!ids.length) return { porFicha, error: null };

  const limitarUnidade = query => unidadeId && unidadeId !== "matriz" ? query.eq("unidade_id", unidadeId) : query;
  const [produtos, referencias, producoes, montagens] = await Promise.all([
    limitarUnidade(supabase.from("produtos").select("id,nome_produto,ficha_id").in("ficha_id", ids)),
    supabase.from("fichas_ingredientes").select("ficha_id,subficha_id").in("subficha_id", ids),
    limitarUnidade(supabase.from("producao_diaria").select("id,ficha_id").in("ficha_id", ids)),
    nomes.length
      ? limitarUnidade(supabase.from("montagem").select("id,nome").in("nome", nomes))
      : Promise.resolve({ data: [], error: null }),
  ]);

  const adicionar = (id, tipo, nome) => {
    if (!id || !porFicha[id]) return;
    const rotulo = { tipo, nome: nome || tipo };
    if (porFicha[id].some(item => item.tipo === rotulo.tipo && item.nome === rotulo.nome)) return;
    porFicha[id].push(rotulo);
  };
  for (const item of produtos.data || []) adicionar(item.ficha_id, "Produto do cardápio", item.nome_produto);
  for (const item of referencias.data || []) adicionar(item.subficha_id, "Outra ficha técnica", "Utilizada como componente");
  for (const item of producoes.data || []) adicionar(item.ficha_id, "Histórico de produção", "Registro de produção existente");
  const fichaPorNome = new Map(lista.map(item => [String(item.nome_receita || "").trim().toLocaleLowerCase("pt-BR"), item.id]));
  for (const item of montagens.data || []) {
    adicionar(fichaPorNome.get(String(item.nome || "").trim().toLocaleLowerCase("pt-BR")), "Guia de montagem", item.nome);
  }

  return {
    porFicha,
    avisos: [produtos.error, referencias.error, producoes.error, montagens.error]
      .filter(Boolean).map(error => error.message),
    error: null,
  };
}

export async function registrarAuditoriaFichas({
  unidadeId,
  usuarioId = null,
  usuarioNome = "",
  acao,
  fichas,
  origem = "Tela de fichas técnicas",
  detalhes = {},
}) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const lista = (fichas || []).filter(Boolean);
  const { error } = await supabase.from("fichas_lote_auditoria").insert([{
    unidade_id: unidadeId,
    usuario_id: usuarioId,
    usuario_nome: usuarioNome || null,
    acao,
    ficha_ids: lista.map(item => item.id),
    ficha_nomes: lista.map(item => item.nome_receita),
    quantidade: lista.length,
    origem,
    detalhes,
  }]);
  return { error: error?.message || null };
}

export async function excluirFichasLote(fichas, auditoria = {}) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const lista = (fichas || []).filter(item => item?.id);
  if (!lista.length) return { error: "Nenhuma ficha para excluir." };
  const { error } = await supabase.from("fichas_tecnicas").delete().in("id", lista.map(item => item.id));
  if (error) return { error: error.message };
  await registrarAuditoriaFichas({ ...auditoria, acao: "exclusao", fichas: lista });
  return { error: null, quantidade: lista.length };
}

export async function inativarFichasLote(fichas, auditoria = {}) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const lista = (fichas || []).filter(item => item?.id);
  if (!lista.length) return { error: "Nenhuma ficha para inativar." };
  const { error } = await supabase.from("fichas_tecnicas")
    .update({ ativo: false, updated_at: new Date().toISOString() })
    .in("id", lista.map(item => item.id));
  if (error) return { error: error.message };
  await registrarAuditoriaFichas({ ...auditoria, acao: "inativacao", fichas: lista });
  return { error: null, quantidade: lista.length };
}

// Atualiza só a ordem de exibição (arrastar para reordenar). Se a coluna `ordem`
// ainda não existir, o retry a remove e a operação vira no-op silencioso.
export async function atualizarOrdemFicha(id, ordem) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const campos = { ordem };
  let { error } = await supabase.from("fichas_tecnicas").update(campos).eq("id", id);
  error = await retrySemColunaAusente(error, async () => {
    const r = await supabase.from("fichas_tecnicas").update(campos).eq("id", id); return r.error;
  }, campos);
  return { error: error?.message };
}

// Permite organizar rapidamente cada ficha nas categorias exibidas na tela.
export async function atualizarCategoriaFicha(id, categoria) {
  if (!isSupabaseReady()) return { error: "Offline" };
  const { error } = await supabase
    .from("fichas_tecnicas")
    .update({ categoria: categoria || null })
    .eq("id", id);
  return { error: error?.message || null };
}

// ── EXCLUIR O QUE ESTÁ EM USO (dono, 24/11/2026) ─────────────────────────────
// "Você quer excluir? Ou quer substituir por outro ingrediente ou outra base?
// Se eu falar que quero excluir, ele tira de todas as fichas… e só me informa
// quais vão perder." campo: "subficha_id" (base) ou "insumo_id" (ingrediente).

/** Fichas que usam cada id. { porId: { [id]: [{ ficha_id, nome, ativo }] }, error } */
export async function usosEmFichas(campo, ids) {
  if (!isSupabaseReady()) return { porId: {}, error: "Offline" };
  if (!["subficha_id", "insumo_id"].includes(campo)) return { porId: {}, error: "Campo inválido." };
  const lista = [...new Set((ids || []).filter(Boolean))];
  const porId = Object.fromEntries(lista.map((id) => [id, []]));
  if (!lista.length) return { porId, error: null };
  const { data: linhas, error } = await supabase.from("fichas_ingredientes").select(`ficha_id,${campo}`).in(campo, lista);
  if (error) return { porId, error: error.message };
  const fichaIds = [...new Set((linhas || []).map((l) => l.ficha_id).filter(Boolean))];
  let nomes = new Map();
  if (fichaIds.length) {
    const r = await supabase.from("fichas_tecnicas").select("id,nome_receita,ativo").in("id", fichaIds);
    if (r.error) return { porId, error: r.error.message };
    nomes = new Map((r.data || []).map((f) => [f.id, f]));
  }
  for (const l of linhas || []) {
    const f = nomes.get(l.ficha_id);
    if (!porId[l[campo]] || porId[l[campo]].some((x) => x.ficha_id === l.ficha_id)) continue;
    porId[l[campo]].push({ ficha_id: l.ficha_id, nome: f?.nome_receita || "Ficha", ativo: f?.ativo !== false });
  }
  for (const id of lista) porId[id].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { porId, error: null };
}

/** Tira o item de todas as fichas. Devolve quantas linhas saíram. */
export async function tirarDasFichas(campo, ids) {
  if (!isSupabaseReady()) return { error: "Offline" };
  if (!["subficha_id", "insumo_id"].includes(campo)) return { error: "Campo inválido." };
  const lista = (ids || []).filter(Boolean);
  if (!lista.length) return { error: null, quantidade: 0 };
  const { data, error } = await supabase.from("fichas_ingredientes").delete().in(campo, lista).select("ficha_id");
  return { error: error?.message || null, quantidade: (data || []).length };
}

/** Troca o item por outro do mesmo tipo em todas as fichas (mesma quantidade). */
export async function trocarNasFichas(campo, deId, paraId) {
  if (!isSupabaseReady()) return { error: "Offline" };
  if (!["subficha_id", "insumo_id"].includes(campo)) return { error: "Campo inválido." };
  if (!deId || !paraId || deId === paraId) return { error: "Escolha outro item para colocar no lugar." };
  const { data, error } = await supabase.from("fichas_ingredientes").update({ [campo]: paraId }).eq(campo, deId).select("ficha_id");
  return { error: error?.message || null, quantidade: (data || []).length };
}

// Histórico de preço de TODOS os ingredientes da unidade, só com o que a
// oscilação do custo do prato precisa (custo-prato-historico.mjs). Sem o
// limite de 400 do fetchHistoricoPrecos: o gráfico precisa do começo.
export async function fetchHistoricoPrecosParaCusto(unidadeId) {
  if (!isSupabaseReady() || !unidadeId || unidadeId === "todas") return { data: [] };
  const { data, error } = await supabase.from("insumos_precos_historico")
    .select("insumo_id, created_at, preco_normalizado_anterior, preco_normalizado_novo")
    .eq("unidade_id", unidadeId)
    .order("created_at", { ascending: true })
    .limit(10000);
  return { data: data || [], error: error?.message };
}
