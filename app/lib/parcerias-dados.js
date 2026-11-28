// Leitura e gravação das parcerias (tabelas da migração PARC-1). A unidade dos
// agendamentos e visitas vem do parceiro, no banco; aqui ela só filtra.
import { supabase, isSupabaseReady } from "./supabase";
import { fetchComSessao } from "./api-sessao.js";

const SEM_BANCO = "Sem conexão com o banco.";
const faltaTabela = (msg) => /parcerias|does not exist|schema cache/i.test(String(msg || "")) && /relation|table|schema cache/i.test(String(msg || ""));

export async function fetchParcerias(unidadeId) {
  if (!isSupabaseReady() || !unidadeId) return { parcerias: [], visitas: [], agendamentos: [], error: SEM_BANCO };
  const [p, v, a, g] = await Promise.all([
    supabase.from("parcerias").select("*").eq("unidade_id", unidadeId).order("nome"),
    supabase.from("parcerias_visitas").select("*").eq("unidade_id", unidadeId).eq("cancelada", false).order("data", { ascending: false }).limit(3000),
    supabase.from("parcerias_agendamentos").select("*").eq("unidade_id", unidadeId).order("data", { ascending: false }).limit(2000),
    supabase.from("parcerias_vagas").select("*").eq("unidade_id", unidadeId).gte("data", new Date(Date.now() - 7 * 864e5).toLocaleDateString("sv-SE")).order("data").limit(400),
  ]);
  const erro = p.error || v.error || a.error;
  return {
    parcerias: p.data || [], visitas: v.data || [], agendamentos: a.data || [], vagas: g.data || [],
    // PARC-2 (perfil, login e vagas) ainda não aplicada: a tela esconde esses campos.
    perfilPronto: !g.error,
    error: erro?.message || null,
    faltaTabela: !!erro && faltaTabela(erro.message),
  };
}

const limpo = (v) => (v === "" || v === undefined ? null : v);

export async function salvarParceria(unidadeId, form) {
  if (!isSupabaseReady()) return { error: SEM_BANCO };
  const dados = {
    unidade_id: unidadeId, tipo: form.tipo, categoria: String(form.categoria || "Pessoas").trim(), nome: String(form.nome || "").trim(),
    codigo: String(form.codigo || "").toUpperCase(), modalidade: form.modalidade,
    percentual: limpo(form.percentual) === null ? null : Number(form.percentual),
    valor_por_pessoa: limpo(form.valor_por_pessoa) === null ? null : Number(form.valor_por_pessoa),
    beneficio: limpo(form.beneficio), onde: form.onde || "todos", contato_nome: limpo(form.contato_nome), telefone: limpo(form.telefone),
    email: limpo(form.email), documento: limpo(form.documento), chave_pix: limpo(form.chave_pix), endereco: limpo(form.endereco),
    observacoes: limpo(form.observacoes), ativo: form.ativo !== false,
  };
  if (form._perfil) Object.assign(dados, {
    apelido: limpo(form.apelido), data_nascimento: limpo(form.data_nascimento), estado_civil: limpo(form.estado_civil), trabalho: limpo(form.trabalho),
    empresa_nome: limpo(form.empresa_nome), empresa_cnpj: limpo(form.empresa_cnpj), funcao: limpo(form.funcao), veiculo: limpo(form.veiculo),
    veiculo_lugares: limpo(form.veiculo_lugares) === null ? null : Math.round(Number(form.veiculo_lugares)),
    horarios: Array.isArray(form.horarios) ? form.horarios : [], responsavel_cpf: limpo(form.responsavel_cpf),
  });
  const q = form.id
    ? supabase.from("parcerias").update(dados).eq("id", form.id).select().single()
    : supabase.from("parcerias").insert([dados]).select().single();
  const { data, error } = await q;
  if (error && /parcerias_unidade_id_codigo_key|duplicate/i.test(error.message)) return { error: "Esse código já é de outro parceiro." };
  return { data, error: error?.message || null };
}

export async function registrarVisita(unidadeId, v) {
  if (!isSupabaseReady()) return { error: SEM_BANCO };
  const { data, error } = await supabase.from("parcerias_visitas").insert([{
    unidade_id: unidadeId, parceria_id: v.parceria_id, agendamento_id: v.agendamento_id || null, data: v.data, negocio: v.negocio || "restaurante",
    pessoas: Math.round(Number(v.pessoas) || 0), valor_vendas: Number(v.valor_vendas) || 0, valor_refeicao: Number(v.valor_refeicao) || 0,
    pago: !!v.pago, observacao: limpo(v.observacao),
  }]).select().single();
  return { data, error: error?.message || null };
}

export async function marcarVisitaPaga(id, pago) {
  if (!isSupabaseReady()) return { error: SEM_BANCO };
  const { data, error } = await supabase.from("parcerias_visitas").update({ pago, pago_em: pago ? new Date().toLocaleDateString("sv-SE") : null }).eq("id", id).select().single();
  return { data, error: error?.message || null };
}

export async function cancelarVisita(id) {
  if (!isSupabaseReady()) return { error: SEM_BANCO };
  const { error } = await supabase.from("parcerias_visitas").update({ cancelada: true }).eq("id", id);
  return { error: error?.message || null };
}

export async function agendar(unidadeId, a) {
  if (!isSupabaseReady()) return { error: SEM_BANCO };
  const { data, error } = await supabase.from("parcerias_agendamentos").insert([{
    unidade_id: unidadeId, parceria_id: a.parceria_id, data: a.data, pessoas_previstas: Math.round(Number(a.pessoas_previstas) || 0), observacao: limpo(a.observacao),
  }]).select().single();
  return { data, error: error?.message || null };
}

export async function conferirAgendamento(id, { pessoas_vieram = null, status = "agendado" } = {}) {
  if (!isSupabaseReady()) return { error: SEM_BANCO };
  const { data, error } = await supabase.from("parcerias_agendamentos")
    .update({ pessoas_vieram: pessoas_vieram === null || pessoas_vieram === "" ? null : Math.round(Number(pessoas_vieram)), status }).eq("id", id).select().single();
  return { data, error: error?.message || null };
}

/** Abre (ou muda) as vagas de um dia e refeição para os parceiros reservarem. */
export async function salvarVagas(unidadeId, { data, refeicao, vagas, observacao = null }) {
  if (!isSupabaseReady()) return { error: SEM_BANCO };
  const { data: linha, error } = await supabase.from("parcerias_vagas")
    .upsert([{ unidade_id: unidadeId, data, refeicao, vagas: Math.max(0, Math.round(Number(vagas) || 0)), observacao: limpo(observacao) }], { onConflict: "unidade_id,data,refeicao" })
    .select().single();
  return { data: linha, error: error?.message || null };
}

/** Pede ao servidor o login do parceiro (ou uma senha nova). A senha volta uma vez só. */
export async function gerarAcessoDoParceiro(parceriaId, login) {
  try {
    const r = await fetchComSessao("/api/parcerias/acesso", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parceria_id: parceriaId, login }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { login: j.login, senha: j.senha, nova: j.nova } : { error: j.error || "Não consegui gerar o acesso." };
  } catch {
    return { error: "Sem conexão com o servidor." };
  }
}
