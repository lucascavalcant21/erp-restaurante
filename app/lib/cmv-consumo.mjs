// CMV PELO CONSUMO (dono, 01/12/2026): "através do sistema de compras, que é o
// que deu entrada no estoque, e a retirada pelo funcionário, já cria meu CMV
// real, começando por hoje, dia 1, e se atualiza semanalmente e mensalmente."
//
//   CMV pelo consumo R$ = soma das RETIRADAS do estoque (usei, perdi, venceu,
//   quebrou), cada uma pelo custo médio do momento (valor gravado no
//   movimento pelo estoque_movimentar). Não usa inventário.
//
// É o complemento do CMV por inventário (cmv-real.mjs): mostra o consumo
// registrado; o inventário confirma o que não foi registrado. Regras:
// - Só desde INICIO_CMV_CONSUMO. Antes disso a retirada não era o caminho.
// - Estoque das bases (pre-preparos-*) fica de fora: a base é feita com
//   ingredientes já retirados; contar a baixa dela seria contar duas vezes.
// - Transferência não é consumo. Ajuste autorizado aparece à parte.
// - Retirada sem custo NUNCA vira zero: entra em "sem custo" e o total do
//   período fica marcado como parcial (DADOS INSUFICIENTES naquela parte).
// Módulo puro (testado em cmv-consumo.test.mjs).

export const INICIO_CMV_CONSUMO = "2026-12-01";
const CONSUMO = new Set(["consumo", "producao"]);
const PERDA = new Set(["perda", "vencimento", "quebra"]);
const COMPRA = new Set(["compra", "recebimento"]);

const r2 = (n) => Math.round(Number(n) * 100) / 100;
const FUSO = "America/Sao_Paulo";
export const diaSP = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const utc = (d) => { const [a, m, x] = d.split("-").map(Number); return Date.UTC(a, m - 1, x); };
const somar = (d, n) => new Date(utc(d) + n * 86400000).toISOString().slice(0, 10);
export const segundaDe = (d) => somar(d, -((new Date(utc(d)).getUTCDay() + 6) % 7));
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ddmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

const BASE = { g: ["massa", 1], kg: ["massa", 1000], ml: ["vol", 1], l: ["vol", 1000], lt: ["vol", 1000], un: ["un", 1] };
/**
 * Retirada sem custo médio (produto que ainda não entrou por compra oficial):
 * ESTIMATIVA pelo preço do cadastro (custo_unitario por unidade do cadastro),
 * convertida para a unidade do movimento. Unidades que não conversam → null.
 */
export function estimarPeloCadastro(mov, insumo) {
  const custo = Number(insumo?.custo_unitario);
  const q = Number(mov?.quantidade);
  if (!(custo > 0) || !(q > 0)) return null;
  const um = BASE[String(mov.unidade_medida || insumo.unidade_medida || "").toLowerCase()];
  const ui = BASE[String(insumo.unidade_medida || "").toLowerCase()];
  if (!um || !ui || um[0] !== ui[0]) return null;
  return r2(q * custo * (um[1] / ui[1]));
}

/** Períodos (semanas segunda–domingo ou meses) do início até hoje, o mais novo primeiro. */
export function periodos(tipo, hoje, inicio = INICIO_CMV_CONSUMO) {
  const out = [];
  if (tipo === "mes") {
    let [a, m] = inicio.split("-").map(Number);
    const [ah, mh] = hoje.split("-").map(Number);
    while (a < ah || (a === ah && m <= mh)) {
      const de = `${a}-${String(m).padStart(2, "0")}-01`;
      const prox = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
      out.push({ id: de.slice(0, 7), rotulo: `${MESES[m - 1]} de ${a}`, de: de < inicio ? inicio : de, ateExcl: prox, emAndamento: hoje < somar(prox, -1) });
      m += 1; if (m > 12) { m = 1; a += 1; }
    }
  } else {
    for (let s = segundaDe(inicio); s <= hoje; s = somar(s, 7)) {
      const de = s < inicio ? inicio : s;
      out.push({ id: s, rotulo: `${ddmm(de)} a ${ddmm(somar(s, 6))}`, de, ateExcl: somar(s, 7), emAndamento: hoje < somar(s, 6) });
    }
  }
  return out.reverse();
}

/**
 * Apura um período. movimentos: linhas de estoque_movimentacoes_multi;
 * slugPorEstoque: Map(estoque_id → slug); nomePorInsumo: Map(id → nome).
 */
export function apurarConsumo(periodo, movimentos = [], { slugPorEstoque = new Map(), nomePorInsumo = new Map(), insumoPorId = new Map() } = {}) {
  const r = { ...periodo, consumo: 0, estimado: 0, perdas: 0, ajustes: 0, compras: 0, semCusto: [], retiradas: 0, porProduto: new Map() };
  for (const m of movimentos || []) {
    if (!m?.data_movimento) continue;
    const dia = diaSP(m.data_movimento);
    if (dia < periodo.de || dia >= periodo.ateExcl) continue;
    if (String(slugPorEstoque.get(m.estoque_id) || "").startsWith("pre-preparos")) continue;
    let valor = m.valor_total == null ? null : Number(m.valor_total);
    const motivo = String(m.motivo || "");
    if (m.tipo === "entrada") {
      if (COMPRA.has(motivo) && valor != null) r.compras += valor;
      continue;
    }
    if (m.tipo !== "saida") continue;
    const ehPerda = PERDA.has(motivo);
    const ehAjuste = motivo === "ajuste_autorizado";
    if (!CONSUMO.has(motivo) && !ehPerda && !ehAjuste) continue; // transferência e outros: não é consumo
    r.retiradas += 1;
    const nome = nomePorInsumo.get(m.insumo_id) || insumoPorId.get(m.insumo_id)?.nome || "Produto";
    if (valor == null) {
      valor = estimarPeloCadastro(m, insumoPorId.get(m.insumo_id));
      if (valor == null) { r.semCusto.push(nome); continue; }
      if (!ehAjuste) r.estimado += valor;
    }
    if (ehAjuste) { r.ajustes += valor; continue; }
    if (ehPerda) r.perdas += valor;
    r.consumo += valor;
    const p = r.porProduto.get(m.insumo_id) || { nome, valor: 0, perdas: 0 };
    p.valor += valor; if (ehPerda) p.perdas += valor;
    r.porProduto.set(m.insumo_id, p);
  }
  const semCusto = [...new Set(r.semCusto)];
  return {
    ...r, consumo: r2(r.consumo), estimado: r2(r.estimado), perdas: r2(r.perdas), ajustes: r2(r.ajustes), compras: r2(r.compras),
    semCusto, parcial: semCusto.length > 0,
    porProduto: [...r.porProduto.values()].map((p) => ({ ...p, valor: r2(p.valor), perdas: r2(p.perdas) })).sort((a, b) => b.valor - a.valor),
  };
}

/** CMV % só com faturamento do período inteiro; senão null com o motivo. */
export function cmvPct(consumo, faturamento) {
  if (faturamento?.valor == null || !(faturamento.valor > 0)) return { valor: null, motivo: faturamento?.motivo || "Sem faturamento do período." };
  return { valor: r2((consumo / faturamento.valor) * 100), motivo: null };
}
