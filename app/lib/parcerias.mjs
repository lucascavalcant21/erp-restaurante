// PARCERIAS (pedido do dono, 28/11/2026): "pessoas que vão trazer pessoas para o
// restaurante ou para um evento… nome, código, QR Code… a forma que a gente
// trabalha com ele: porcentagem, refeição no local, refeição mais comissão, ou
// R$ 20 por pessoa… quantas pessoas trouxe, agendamento (agendou 30, trouxe 20
// ou ninguém)… parcerias com empresas: a pousada com panfletos, o cliente ganha
// a sobremesa e eles não ganham nada… divididos entre pessoas, pousadas, hotéis,
// e a gente vai criando as categorias. Chame de parcerias, não de comissões."
//
// Funções puras (testes em parcerias.test.mjs). A conta do que o parceiro
// recebe é determinística: valor das vendas e pessoas são REAIS (lançados);
// o custo da refeição dada é o que o dono informa (INFORMADO).

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pos = (v) => Math.max(0, num(v));
const r2 = (v) => Math.round(num(v) * 100) / 100;
const dia = (d) => String(d || "").slice(0, 10);

export const MODALIDADES = [
  { id: "percentual", rotulo: "Porcentagem das vendas", ajuda: "Recebe uma % do que as pessoas que trouxe consumiram." },
  { id: "por_pessoa", rotulo: "Valor por pessoa", ajuda: "Recebe um valor fixo por pessoa que trouxe (ex.: R$ 20)." },
  { id: "refeicao", rotulo: "Refeição no local", ajuda: "Come no local; não recebe dinheiro." },
  { id: "refeicao_percentual", rotulo: "Refeição + porcentagem", ajuda: "Come no local e recebe uma % das vendas." },
  { id: "beneficio_cliente", rotulo: "Benefício para o cliente", ajuda: "O cliente ganha algo (ex.: sobremesa); o parceiro não recebe." },
  { id: "sem_contrapartida", rotulo: "Sem contrapartida", ajuda: "Divulgação sem pagamento." },
];
export const rotuloModalidade = (id) => MODALIDADES.find((m) => m.id === id)?.rotulo || "—";

export const TIPOS = [{ id: "pessoa", rotulo: "Pessoa" }, { id: "empresa", rotulo: "Empresa" }];
export const CATEGORIAS_PADRAO = ["Pessoas", "Guias e motoristas", "Pousadas", "Hotéis", "Agências de turismo", "Empresas", "Influenciadores"];
export const ONDE = [{ id: "todos", rotulo: "Todos os negócios" }, { id: "restaurante", rotulo: "Restaurante" }, { id: "eventos", rotulo: "Eventos" }, { id: "delivery", rotulo: "Delivery" }];

/** Código curto e legível a partir do nome (JOAO, JOAO2…), sem repetir os existentes. */
export function gerarCodigo(nome, existentes = []) {
  const base = String(nome || "PARCEIRO").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 10) || "PARCEIRO";
  const usados = new Set((existentes || []).map((c) => String(c || "").toUpperCase()));
  if (!usados.has(base)) return base;
  for (let n = 2; n < 1000; n++) if (!usados.has(`${base}${n}`)) return `${base}${n}`;
  return `${base}${Date.now() % 100000}`;
}

/** Erros do cadastro (objeto vazio = ok). */
export function validarParceria(p = {}) {
  const e = {};
  if (!String(p.nome || "").trim()) e.nome = "Informe o nome.";
  if (!TIPOS.some((t) => t.id === p.tipo)) e.tipo = "Escolha pessoa ou empresa.";
  if (!MODALIDADES.some((m) => m.id === p.modalidade)) e.modalidade = "Escolha como a parceria funciona.";
  if (["percentual", "refeicao_percentual"].includes(p.modalidade) && !(pos(p.percentual) > 0 && pos(p.percentual) < 100)) e.percentual = "Informe a porcentagem (entre 0 e 100).";
  if (p.modalidade === "por_pessoa" && !(pos(p.valor_por_pessoa) > 0)) e.valor_por_pessoa = "Informe o valor por pessoa.";
  if (!/^[A-Z0-9]{3,16}$/.test(String(p.codigo || ""))) e.codigo = "Código com 3 a 16 letras ou números.";
  return e;
}

/* O que o parceiro ganha numa visita/indicação. Refeição entra como custo para
 * a casa (valor_refeicao informado), não como dinheiro a pagar. */
export function ganhoDaIndicacao(parceria = {}, ind = {}) {
  const vendas = pos(ind.valor_vendas);
  const pessoas = pos(ind.pessoas);
  const pct = pos(parceria.percentual) / 100;
  let dinheiro = 0;
  if (parceria.modalidade === "percentual" || parceria.modalidade === "refeicao_percentual") dinheiro = vendas * pct;
  else if (parceria.modalidade === "por_pessoa") dinheiro = pessoas * pos(parceria.valor_por_pessoa);
  const refeicao = parceria.modalidade === "refeicao" || parceria.modalidade === "refeicao_percentual" ? pos(ind.valor_refeicao) : 0;
  return { dinheiro: r2(dinheiro), refeicao: r2(refeicao), custoTotal: r2(dinheiro + refeicao) };
}

const inicioDaSemana = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // segunda = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
};

/* Resumo de um parceiro: hoje, semana, mês e ano; a pagar; agendamentos
 * (previstos × quem veio). Agendamento sem conferência não conta como falta. */
export function resumoDoParceiro({ parceria = {}, indicacoes = [], agendamentos = [], hoje = "" } = {}) {
  const h = dia(hoje);
  const janelas = { hoje: h, semana: inicioDaSemana(h), mes: `${h.slice(0, 7)}-01`, ano: `${h.slice(0, 4)}-01-01` };
  const vazio = () => ({ visitas: 0, pessoas: 0, vendas: 0, ganho: 0, refeicoes: 0 });
  const periodos = Object.fromEntries(Object.keys(janelas).map((k) => [k, vazio()]));
  let aPagar = 0;
  let pagoTotal = 0;
  const historico = [];
  for (const ind of indicacoes || []) {
    const d = dia(ind.data);
    if (!d) continue;
    const g = ganhoDaIndicacao(parceria, ind);
    historico.push({ ...ind, data: d, ganho: g.dinheiro, refeicao: g.refeicao });
    if (g.dinheiro > 0) { if (ind.pago) pagoTotal += g.dinheiro; else aPagar += g.dinheiro; }
    for (const [k, de] of Object.entries(janelas)) {
      if (d < de || d > h) continue;
      const p = periodos[k];
      p.visitas++;
      p.pessoas += pos(ind.pessoas);
      p.vendas += pos(ind.valor_vendas);
      p.ganho += g.dinheiro;
      p.refeicoes += g.refeicao;
    }
  }
  for (const p of Object.values(periodos)) { p.vendas = r2(p.vendas); p.ganho = r2(p.ganho); p.refeicoes = r2(p.refeicoes); }
  const conferidos = (agendamentos || []).filter((a) => a.pessoas_vieram !== null && a.pessoas_vieram !== undefined && a.status !== "cancelado");
  const previstas = conferidos.reduce((s, a) => s + pos(a.pessoas_previstas), 0);
  const vieram = conferidos.reduce((s, a) => s + pos(a.pessoas_vieram), 0);
  const proximos = (agendamentos || []).filter((a) => dia(a.data) >= h && a.status !== "cancelado" && (a.pessoas_vieram === null || a.pessoas_vieram === undefined))
    .sort((a, b) => dia(a.data).localeCompare(dia(b.data)));
  return {
    periodos,
    aPagar: r2(aPagar),
    pago: r2(pagoTotal),
    historico: historico.sort((a, b) => b.data.localeCompare(a.data)),
    agendamentos: {
      conferidos: conferidos.length, previstas, vieram,
      comparecimentoPct: previstas > 0 ? Math.round((vieram / previstas) * 1000) / 10 : null,
      proximos,
    },
  };
}

/** Situação de um agendamento depois de conferido. */
export function situacaoDoAgendamento(a = {}) {
  if (a.status === "cancelado") return "cancelado";
  if (a.pessoas_vieram === null || a.pessoas_vieram === undefined || a.pessoas_vieram === "") return "agendado";
  const v = pos(a.pessoas_vieram);
  if (v === 0) return "nao_veio";
  return v >= pos(a.pessoas_previstas) ? "veio" : "veio_parcial";
}
export const ROTULO_SITUACAO = { agendado: "Agendado", veio: "Trouxe todos", veio_parcial: "Trouxe menos", nao_veio: "Ninguém veio", cancelado: "Cancelado" };

/** Ranking dos parceiros no período (mais vendas primeiro). */
export function rankingDeParceiros(lista = []) {
  return [...(lista || [])].sort((a, b) => (b.resumo?.periodos?.mes?.vendas || 0) - (a.resumo?.periodos?.mes?.vendas || 0));
}

/* ── PERFIL DO PARCEIRO (PARC-2, pedido do dono 28/11/2026) ─────────────────
 * "nome completo, a gente abrevia; idade, CPF, estado civil; trabalha por conta
 * própria (empresa e CNPJ) ou em qual empresa e função; tipo de automóvel;
 * qual horário fica melhor". Empresa tem uma pessoa responsável pela conta. */

export const ESTADOS_CIVIS = [
  { id: "solteiro", rotulo: "Solteiro(a)" }, { id: "casado", rotulo: "Casado(a)" }, { id: "uniao_estavel", rotulo: "União estável" },
  { id: "divorciado", rotulo: "Divorciado(a)" }, { id: "viuvo", rotulo: "Viúvo(a)" },
];
export const TRABALHO = [
  { id: "conta_propria", rotulo: "Por conta própria" }, { id: "empregado", rotulo: "Trabalha em uma empresa" }, { id: "outro", rotulo: "Outro" },
];
export const VEICULOS = [
  { id: "nenhum", rotulo: "Não tem", lugares: null }, { id: "carro_4", rotulo: "Carro (4 pessoas)", lugares: 4 },
  { id: "carro_6", rotulo: "Carro (6 pessoas)", lugares: 6 }, { id: "carro_8", rotulo: "Carro (8 pessoas)", lugares: 8 },
  { id: "van", rotulo: "Van", lugares: 15 }, { id: "micro_onibus", rotulo: "Micro-ônibus", lugares: 25 },
  { id: "onibus", rotulo: "Ônibus", lugares: 45 }, { id: "outro", rotulo: "Outro", lugares: null },
];
export const HORARIOS = [{ id: "cafe", rotulo: "Café da manhã" }, { id: "almoco", rotulo: "Almoço" }, { id: "jantar", rotulo: "Jantar" }];
export const rotuloDe = (lista, id) => lista.find((x) => x.id === id)?.rotulo || "";

const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);
/** "João da Silva Souza" → "João Souza" (primeiro e último nome). */
export function abreviarNome(nome) {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length <= 2) return partes.join(" ");
  const ultimos = partes.slice(1).filter((p) => !PARTICULAS.has(p.toLowerCase()));
  return [partes[0], ultimos[ultimos.length - 1] || partes[partes.length - 1]].join(" ");
}

/** Idade completa na data `hoje` (AAAA-MM-DD); null sem data válida. */
export function idadeEm(nascimento, hoje) {
  const n = dia(nascimento), h = dia(hoje);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n) || !/^\d{4}-\d{2}-\d{2}$/.test(h) || n >= h) return null;
  let idade = Number(h.slice(0, 4)) - Number(n.slice(0, 4));
  if (h.slice(5) < n.slice(5)) idade--;
  return idade;
}

const digitos = (v) => String(v || "").replace(/\D/g, "");
/** Dígitos verificadores do CPF. */
export function cpfValido(v) {
  const d = digitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
/** Dígitos verificadores do CNPJ. */
export function cnpjValido(v) {
  const d = digitos(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (n) => { const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = pesos.reduce((a, p, i) => a + Number(d[i]) * p, 0); const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}
export const formatarCpf = (v) => { const d = digitos(v); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(v || ""); };
export const formatarCnpj = (v) => { const d = digitos(v); return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : String(v || ""); };

/** Erros do perfil (objeto vazio = ok). Campos vazios são permitidos; preenchidos precisam ser válidos. */
export function validarPerfil(p = {}, hoje = "") {
  const e = {};
  const doc = digitos(p.documento);
  if (doc) {
    if (p.tipo === "empresa" ? !cnpjValido(doc) : !cpfValido(doc)) e.documento = p.tipo === "empresa" ? "CNPJ inválido." : "CPF inválido.";
  }
  if (digitos(p.responsavel_cpf) && !cpfValido(p.responsavel_cpf)) e.responsavel_cpf = "CPF inválido.";
  if (digitos(p.empresa_cnpj) && !cnpjValido(p.empresa_cnpj)) e.empresa_cnpj = "CNPJ inválido.";
  if (p.data_nascimento) {
    const idade = idadeEm(p.data_nascimento, hoje);
    if (idade === null || idade > 120) e.data_nascimento = "Data de nascimento inválida.";
    else if (idade < 18) e.data_nascimento = "O parceiro precisa ter 18 anos ou mais.";
  }
  if (p.tipo === "empresa" && p.criar_login && !String(p.contato_nome || "").trim()) e.contato_nome = "Informe quem é o responsável pela conta.";
  if ((p.horarios || []).some((h) => !HORARIOS.some((x) => x.id === h))) e.horarios = "Horário desconhecido.";
  return e;
}

/** Login sugerido: letras e números, minúsculo, 3 a 30 caracteres, sem repetir. */
export function sugerirLogin(nome, existentes = []) {
  const base = String(abreviarNome(nome) || "parceiro").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24) || "parceiro";
  const b = base.length < 3 ? `${base}parc` : base;
  const usados = new Set((existentes || []).map((c) => String(c || "").toLowerCase()));
  if (!usados.has(b)) return b;
  for (let n = 2; n < 1000; n++) if (!usados.has(`${b}${n}`)) return `${b}${n}`;
  return `${b}${Date.now() % 100000}`;
}

/** Vagas do dia para o portal: o que sobra e a mensagem para o parceiro. */
export function situacaoDaVaga(v = {}) {
  const total = Math.max(0, Math.round(num(v.vagas)));
  const reservadas = Math.max(0, Math.round(num(v.reservadas)));
  const restantes = Math.max(0, total - reservadas);
  return { total, reservadas, restantes, esgotada: restantes === 0, texto: restantes === 0 ? "Não temos mais reservas" : `${restantes} ${restantes === 1 ? "vaga" : "vagas"}` };
}
