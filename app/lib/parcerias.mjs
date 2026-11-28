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
