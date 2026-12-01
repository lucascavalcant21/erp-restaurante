// ESTOQUE DAS BASES (pedido do dono, 23/11/2026): quanto tem pronto de cada
// base (arroz branco, vatapá, molhos…), com entrada quando produz e retirada
// quando usa, perde ou vence.
//
// O banco já guarda: cada base da Cozinha e do Bar tem um item espelho no
// estoque "pre-preparos-cozinha" / "pre-preparos-bar" (trigger
// sincronizar_pre_preparo_ficha). A movimentação vai pelo motor do ERP
// (estoque_movimentar), nunca por conta própria aqui.

export const SLUGS_BASES = Object.freeze(["pre-preparos-cozinha", "pre-preparos-bar"]);

export const MOTIVOS_BASE = Object.freeze({
  entrada: [{ codigo: "producao", rotulo: "Produzi" }, { codigo: "devolucao", rotulo: "Voltou (sobrou)" }],
  saida: [{ codigo: "consumo", rotulo: "Usei" }, { codigo: "perda", rotulo: "Perdi" }, { codigo: "vencimento", rotulo: "Venceu" }],
});

const semAcento = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fmt = (v, dec = 3) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: dec });

/** Unidade do saldo → opções para digitar (kg aceita g; L aceita ml). */
export function unidadesDeDigitar(unidade) {
  const u = semAcento(unidade).trim();
  if (u === "kg") return [{ id: "kg", fator: 1 }, { id: "g", fator: 0.001 }];
  if (u === "g") return [{ id: "g", fator: 1 }, { id: "kg", fator: 1000 }];
  if (u === "l" || u === "lt") return [{ id: "L", fator: 1 }, { id: "ml", fator: 0.001 }];
  if (u === "ml") return [{ id: "ml", fator: 1 }, { id: "L", fator: 1000 }];
  return [{ id: u || "un", fator: 1 }];
}

/** "1,8" ou "1.8" → 1.8; inválido → null. */
export function lerQuantidade(txt) {
  const s = String(txt ?? "").trim();
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Quantidade digitada na unidade escolhida → unidade do saldo (3 casas). */
export function paraUnidadeDoSaldo(qtd, fator) {
  return Math.round(qtd * fator * 1000) / 1000;
}

export function textoSaldo(qtd, unidade) {
  const q = Number(qtd) || 0;
  const u = semAcento(unidade).trim();
  if (q === 0) return `0 ${u === "l" ? "L" : u || "un"}`;
  if (u === "kg") return Math.abs(q) < 1 ? `${fmt(q * 1000, 0)} g` : `${fmt(q)} kg`;
  if (u === "l" || u === "lt") return Math.abs(q) < 1 ? `${fmt(q * 1000, 0)} ml` : `${fmt(q)} L`;
  if (u === "g" && Math.abs(q) >= 1000) return `${fmt(q / 1000)} kg`;
  if (u === "ml" && Math.abs(q) >= 1000) return `${fmt(q / 1000)} L`;
  return `${fmt(q)} ${u || "un"}`;
}

/**
 * Linhas do banco (estoque_itens + insumos + estoque) → lista da tela.
 * Mostra as bases atuais (com ficha) e qualquer item com saldo (para nenhum
 * saldo ficar escondido). Com saldo primeiro, depois por nome.
 */
export function montarEstoqueBases(linhas = [], estoques = []) {
  const setor = new Map(estoques.map((e) => [e.id, e.slug === "pre-preparos-bar" ? "bar" : "cozinha"]));
  return linhas
    .filter((l) => setor.has(l.estoque_id) && (l.ficha_tecnica_id || Number(l.quantidade_atual) !== 0))
    .map((l) => ({
      id: l.id, estoqueId: l.estoque_id, insumoId: l.insumo_id, fichaId: l.ficha_tecnica_id || null,
      nome: String(l.insumos?.nome || "Base sem nome").trim(), unidade: l.insumos?.unidade_medida || "un",
      saldo: Number(l.quantidade_atual) || 0, setor: setor.get(l.estoque_id), local: l.local_interno || "",
      negativo: Number(l.quantidade_atual) < 0,
    }))
    .sort((a, b) => (b.saldo !== 0) - (a.saldo !== 0) || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function filtrarBases(lista, { setor = "todos", busca = "" } = {}) {
  const q = semAcento(busca).trim();
  return lista.filter((b) => (setor === "todos" || b.setor === setor) && (!q || semAcento(b.nome).includes(q)));
}

const FATOR = { kg: ["massa", 1000], g: ["massa", 1], l: ["volume", 1000], lt: ["volume", 1000], ml: ["volume", 1] };
/**
 * Quantidade produzida (na unidade do rendimento da ficha) → unidade do saldo
 * da base. 2,64 kg produzidos numa base guardada em g = 2640. Unidades que não
 * conversam (kg × L, un × kg) devolvem null: não se inventa conversão.
 */
export function producaoNoSaldo(qtd, unProducao, unSaldo) {
  const n = Number(qtd);
  if (!Number.isFinite(n) || n <= 0) return null;
  const a = semAcento(unProducao).trim(), b = semAcento(unSaldo).trim();
  if (a === b || (!a && !b)) return Math.round(n * 1000) / 1000;
  const fa = FATOR[a], fb = FATOR[b];
  if (!fa || !fb || fa[0] !== fb[0]) return null;
  return Math.round((n * fa[1]) / fb[1] * 1000) / 1000;
}

/** "Arraia (base)" → "Arraia": na lista do que está pronto o "(base)" é ruído. */
export const nomeSemBase = (nome) => String(nome || "").replace(/\s*\(base\)\s*/gi, " ").replace(/\s+-\s+Freezer \d+$/i, "").trim();

const FUSO = "America/Sao_Paulo";
const diaSP = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const horaSP = (iso) => new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const ACAO = { consumo: "Usou", perda: "Perdeu", vencimento: "Venceu", devolucao: "Voltou", producao: "Produziu" };

/**
 * Histórico de produção (dono, 01/12/2026: "conforme eu vou produzindo eu vou
 * clicando e dando baixa… crie nosso histórico de produção"). Junta o que foi
 * produzido (producao_diaria) com as baixas e devoluções das bases (movimentos
 * do estoque das bases). A entrada "producao" do estoque não entra de novo:
 * ela é a mesma produção já contada. Dias do mais novo para o mais velho.
 */
export function historicoDeProducao(producoes = [], movimentos = [], nomeDoInsumo = new Map()) {
  const ev = [];
  for (const p of producoes || []) {
    if (!p?.created_at) continue;
    ev.push({
      id: `p-${p.id}`, quando: p.created_at, acao: "Produziu", entrada: true,
      nome: nomeSemBase(p.fichas_tecnicas?.nome_receita || "Base"),
      qtd: textoSaldo(p.quantidade_produzida, p.fichas_tecnicas?.rendimento_unidade || p.unidade_medida || "un"),
      quem: p.colaboradores?.nome || "",
    });
  }
  for (const m of movimentos || []) {
    if (!m?.data_movimento || (m.tipo === "entrada" && m.motivo === "producao")) continue;
    if (!ACAO[m.motivo]) continue;
    ev.push({
      id: `m-${m.id}`, quando: m.data_movimento, acao: ACAO[m.motivo], entrada: m.tipo === "entrada",
      nome: nomeSemBase(nomeDoInsumo.get(m.insumo_id) || "Base"),
      qtd: textoSaldo(m.quantidade, m.unidade_medida),
      quem: m.responsavel_nome || m.usuario_nome || "",
    });
  }
  ev.sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
  const dias = new Map();
  for (const e of ev) {
    const d = diaSP(e.quando);
    if (!dias.has(d)) dias.set(d, []);
    dias.get(d).push({ ...e, hora: horaSP(e.quando) });
  }
  return [...dias.entries()].map(([dia, itens]) => ({ dia, itens, produziu: itens.filter((i) => i.acao === "Produziu").length, baixas: itens.filter((i) => !i.entrada).length }));
}
