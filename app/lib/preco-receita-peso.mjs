// Precificar uma receita (base) pelo peso (dono, 01/12/2026: "quanto é 1 kg
// de vatapá? … 1,8 kg de arroz branco pronto"). Monta uma ficha de venda de
// mentira, só para a conta: 1 unidade que leva X da receita como subficha.
// Assim o custo, o CMV, a composição e o preço sugerido saem da MESMA conta
// dos pratos (resumoFinanceiroDaFicha), sem fórmula paralela.
// O preço fica guardado por kg (ou L, ou un) em params.precos_receita_peso.

export const PREFIXO_RECEITA_PESO = "receita-peso:";

/** Unidade em que a receita rende: kg, l ou un (g e ml viram kg e l). */
export function unidadeDaReceita(base) {
  const u = String(base?.rendimento_unidade || "").toLowerCase();
  if (u === "kg" || u === "g") return "kg";
  if (u === "l" || u === "ml" || u === "litro" || u === "litros") return "l";
  return "un";
}

/** Texto da quantidade: 1,8 kg → "1.800 g"; 0,5 l → "500 ml". */
export function textoPeso(qtd, unidade) {
  const q = Number(qtd) || 0;
  if (unidade === "kg") return `${Math.round(q * 1000).toLocaleString("pt-BR")} g`;
  if (unidade === "l") return `${Math.round(q * 1000).toLocaleString("pt-BR")} ml`;
  return `${q.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} un`;
}

export function fichaDaReceitaPorPeso(base, quantidade) {
  const q = Number(String(quantidade ?? "").replace(",", "."));
  if (!base || !(q > 0)) return null;
  const unidade = unidadeDaReceita(base);
  const nome = String(base.nome_receita || "").replace(/\s*\(base\)\s*$/i, "").trim();
  return {
    id: `${PREFIXO_RECEITA_PESO}${base.id}`,
    receitaPorPeso: true,
    base_id: base.id,
    nome_receita: `${nome} · ${textoPeso(q, unidade)}`,
    departamento: base.departamento,
    eh_base: false,
    tipo_base: null,
    status: "ativo",
    rendimento_porcoes: 1,
    rendimento_unidade: "un",
    fichas_ingredientes: [{ id: `rp-${base.id}`, subficha_id: base.id, quantidade: q, unidade: unidade === "un" ? "un" : unidade }],
  };
}

/** Preço salvo por kg/L/un × quantidade, ou null. */
export function precoDaQuantidade(params, baseId, quantidade) {
  const porUnidade = Number(params?.precos_receita_peso?.[baseId]);
  const q = Number(String(quantidade ?? "").replace(",", "."));
  return porUnidade > 0 && q > 0 ? Math.round(porUnidade * q * 100) / 100 : null;
}

/** Novo mapa de preços (por kg/L/un) a partir do preço de uma quantidade. */
export function comPrecoDaReceita(mapa, baseId, preco, quantidade) {
  const p = Number(String(preco ?? "").replace(",", "."));
  const q = Number(String(quantidade ?? "").replace(",", "."));
  const novo = { ...(mapa && typeof mapa === "object" ? mapa : {}) };
  if (p > 0 && q > 0) novo[baseId] = Math.round((p / q) * 10000) / 10000; else delete novo[baseId];
  return novo;
}
