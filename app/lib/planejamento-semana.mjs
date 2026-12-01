// Planejamento da semana (dono, 01/12/2026): "uma tela onde a gente coloca:
// essa semana a gente tem isso, isso. E eles (Nico e Jhon) vão nos avisando
// conforme falta uma semana, 5 dias, 3 dias, chegando o dia. Pode ser um
// evento, uma reunião, um assunto para conversar com alguém. Um gestor de
// tarefas da semana."
//
// Módulo puro: `hoje` entra de fora (data YYYY-MM-DD no fuso da casa).
// Guardado em config_sistema.params.planejamento_semanal (sem migração).

export const TIPOS = Object.freeze([
  { id: "tarefa", rotulo: "Tarefa" },
  { id: "evento", rotulo: "Evento" },
  { id: "reuniao", rotulo: "Reunião" },
  { id: "conversa", rotulo: "Conversa" },
]);
export const MARCOS_PADRAO = Object.freeze([7, 5, 3, 1, 0]);
export const DIAS_CURTOS = Object.freeze(["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]);

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const utc = (iso) => { const [a, m, d] = String(iso).split("-").map(Number); return Date.UTC(a, m - 1, d); };
export const diasEntre = (de, ate) => Math.round((utc(ate) - utc(de)) / 86400000);
export const somarDias = (iso, n) => new Date(utc(iso) + n * 86400000).toISOString().slice(0, 10);
export const diaDaSemana = (iso) => new Date(utc(iso)).getUTCDay();
/** Segunda-feira da semana da data. */
export const inicioDaSemana = (iso) => somarDias(iso, -((diaDaSemana(iso) + 6) % 7));

let seq = 0;
export const novoIdCompromisso = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;

export function normalizarCompromisso(c = {}) {
  const marcos = (Array.isArray(c.avisar) ? c.avisar : MARCOS_PADRAO).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 60);
  return {
    id: c.id || novoIdCompromisso(),
    titulo: String(c.titulo || "").trim().slice(0, 160),
    tipo: TIPOS.some((t) => t.id === c.tipo) ? c.tipo : "tarefa",
    data: DATA.test(String(c.data || "")) ? c.data : "",
    hora: /^\d{2}:\d{2}$/.test(String(c.hora || "")) ? c.hora : "",
    pessoa: String(c.pessoa || "").trim().slice(0, 120),
    notas: String(c.notas || "").slice(0, 2000),
    avisar: [...new Set(marcos)].sort((a, b) => b - a),
    feito: !!c.feito,
    feito_em: c.feito_em || null,
  };
}

/** Compromissos de uma semana (segunda a domingo), por dia. */
export function semana(lista = [], segunda) {
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(segunda, i));
  const porDia = Object.fromEntries(dias.map((d) => [d, []]));
  for (const c of (lista || []).map(normalizarCompromisso)) if (porDia[c.data]) porDia[c.data].push(c);
  for (const d of dias) porDia[d].sort((a, b) => Number(a.feito) - Number(b.feito) || (a.hora || "99").localeCompare(b.hora || "99"));
  return dias.map((data) => ({ data, diaSemana: diaDaSemana(data), itens: porDia[data] }));
}

const quando = (n) => (n === 0 ? "é hoje" : n === 1 ? "é amanhã" : n === 7 ? "falta 1 semana" : `faltam ${n} dias`);

/**
 * O que avisar hoje: cada compromisso não feito avisa nos marcos escolhidos
 * (7, 5, 3, 1 dia e no dia) e, se passou e não foi feito, como atrasado.
 * Também avisa se está dentro da janela do primeiro marco (ex.: criado faltando
 * 4 dias, avisa já), para nada ficar sem lembrete.
 */
export function avisosDeHoje(lista = [], hoje) {
  const out = [];
  for (const c of (lista || []).map(normalizarCompromisso)) {
    if (c.feito || !c.data || !c.titulo) continue;
    const n = diasEntre(hoje, c.data);
    const com = c.pessoa ? ` com ${c.pessoa}` : "";
    const hora = c.hora ? ` às ${c.hora}` : "";
    const rot = TIPOS.find((t) => t.id === c.tipo)?.rotulo || "Tarefa";
    if (n < 0) { out.push({ id: c.id, nivel: "atrasado", dias: n, texto: `${rot}${com}: "${c.titulo}" passou há ${-n === 1 ? "1 dia" : `${-n} dias`} e não foi marcado como feito.` }); continue; }
    const maior = c.avisar.length ? Math.max(...c.avisar) : 0;
    if (c.avisar.includes(n) || (n <= maior && n > 0 && n <= 3)) {
      out.push({ id: c.id, nivel: n === 0 ? "hoje" : n <= 3 ? "perto" : "aviso", dias: n, texto: `${rot}${com}${hora}: "${c.titulo}" — ${quando(n)}.` });
    }
  }
  const ordem = { atrasado: 0, hoje: 1, perto: 2, aviso: 3 };
  return out.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || a.dias - b.dias);
}

/** Limpa o que já foi feito há mais de 60 dias (a lista não cresce sem fim). */
export function limparAntigos(lista = [], hoje) {
  return (lista || []).map(normalizarCompromisso).filter((c) => !(c.feito && c.data && diasEntre(c.data, hoje) > 60));
}
