// LISTA DE COMPRAS SALVA + "O QUE COMPRAR" (dono, 01/12/2026).
//
// 1) Compras: escolhe os produtos por setor (cozinha, bar, delivery, evento),
//    põe a quantidade na unidade de compra (X caixas de leite, 3 kg de limão)
//    e salva. A lista fica no histórico (tabela listas_compras).
// 2) O que comprar: a lista do dia, em letra grande. Quem compra vai marcando
//    "comprei" com a quantidade e o valor pago; o preço do produto atualiza na
//    hora (fichas e precificação junto) e mostra a variação.
// 3) Finalizar: vira a compra oficial (compras_confirmar): estoque, custo
//    médio e conta a pagar, tudo numa transação no banco.
//
// Módulo puro (testado em lista-compras-salva.test.mjs).

import { camposDaEscolha, precoNormalizadoDoCadastro, unidadeDoCadastro } from "./cotacoes.mjs";

export const SETORES = Object.freeze([
  { id: "cozinha", rotulo: "Cozinha", negocio: "restaurante" },
  { id: "bar", rotulo: "Bar", negocio: "restaurante" },
  { id: "delivery", rotulo: "Delivery", negocio: "marmitaria" },
  { id: "evento", rotulo: "Eventos", negocio: "eventos" },
]);
export const rotuloSetor = (id) => SETORES.find((s) => s.id === id)?.rotulo || id;

const DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const semAcento = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** "2026-12-01" → { dia: "Terça-feira", data: "01/12/2026" }. */
export function dataDaLista(iso) {
  const [a, m, d] = String(iso || "").split("-").map(Number);
  if (!a || !m || !d) return { dia: "", data: "" };
  const dt = new Date(Date.UTC(a, m - 1, d));
  return { dia: DIAS[dt.getUTCDay()], data: `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a}` };
}

/**
 * Unidade da qual o setor compra: cozinha e bar no restaurante (a unidade
 * ativa, se for do restaurante), delivery na marmitaria, evento em eventos.
 */
export function unidadeDoSetor(setor, unidades = [], unidadeAtiva = "") {
  const s = SETORES.find((x) => x.id === setor);
  if (!s) return "";
  const ids = (unidades || []).map((u) => u?.id).filter(Boolean);
  if (s.negocio !== "restaurante") return ids.includes(s.negocio) ? s.negocio : "";
  const separadas = ["marmitaria", "eventos", "consultorio"];
  if (unidadeAtiva && !separadas.includes(unidadeAtiva)) return unidadeAtiva;
  return ids.find((id) => !separadas.includes(id)) || "";
}

/** Produtos que o setor compra: o do setor primeiro; embalagem, limpeza e outros também entram. */
export function produtosDoSetor(insumos = [], setor = "cozinha") {
  const vivos = (insumos || []).filter((i) => i && !i.arquivado_em && !i.unido_a);
  if (setor !== "cozinha" && setor !== "bar") return vivos;
  const outro = setor === "cozinha" ? "bar" : "cozinha";
  return vivos.filter((i) => {
    const deps = Array.isArray(i.departamentos) && i.departamentos.length ? i.departamentos.map(semAcento) : [semAcento(i.departamento || "cozinha")];
    return deps.includes(setor) || !deps.includes(outro);
  });
}

/**
 * Como se compra o produto. Peso (kg/g) e volume solto (L/ml com embalagem
 * de até 1 L) em kg ou L; o resto em embalagens do cadastro (caixa de 1 L,
 * garrafa de 600 ml, unidade). `conteudo` = quanto da unidade do cadastro
 * vem em 1 unidade de compra (3 kg de limão num cadastro em g = 3 × 1000).
 */
export function comoComprar(insumo) {
  const u = unidadeDoCadastro(insumo?.unidade_medida);
  const tam = num(insumo?.tamanho_embalagem) > 0 ? num(insumo.tamanho_embalagem) : 1;
  const comercial = String(insumo?.unidade_comercial || "").trim();
  if (u === "kg") return { modo: "peso", rotulo: "kg", conteudo: 1, passo: 0.5 };
  if (u === "g") return { modo: "peso", rotulo: "kg", conteudo: 1000, passo: 0.5 };
  const litrosNaEmb = u === "l" ? tam : u === "ml" ? tam / 1000 : null;
  if (litrosNaEmb != null && !comercial && litrosNaEmb <= 1 && Math.abs(tam - 1) < 1e-9) {
    return { modo: "volume", rotulo: "L", conteudo: u === "l" ? 1 : 1000, passo: 1 };
  }
  const tamTxt = u === "un" ? "" : ` de ${tam.toLocaleString("pt-BR")} ${u === "l" ? "L" : u}`;
  const nomeEmb = comercial && semAcento(comercial) !== "un" ? comercial : u === "un" ? "un" : "embalagem";
  return { modo: "embalagem", rotulo: `${nomeEmb}${tamTxt}`, conteudo: tam, passo: 1 };
}

/** Item novo da lista (fotografia do nome e da unidade de compra). */
export function itemDaLista(insumo, qtd) {
  const c = comoComprar(insumo);
  return {
    insumo_id: insumo.id, nome: String(insumo.nome || "").trim(), unidade: unidadeDoCadastro(insumo.unidade_medida),
    rotulo: c.rotulo, conteudo: c.conteudo, qtd: r3(Math.max(0, num(qtd) || 0)),
    comprado: false, qtd_comprada: null, valor_pago: null, comprado_em: null, comprado_por: null,
    preco_antes: null, variacao_pct: null,
  };
}

/** Limpa a lista antes de salvar: sem quantidade zero nem item repetido. */
export function itensParaSalvar(itens = []) {
  const vistos = new Set();
  return (itens || []).filter((i) => i?.insumo_id && num(i.qtd) > 0 && !vistos.has(i.insumo_id) && vistos.add(i.insumo_id))
    .slice(0, 400);
}

/** Copia uma lista antiga para hoje: mesmas quantidades, nada comprado. */
export function repetirLista(itens = []) {
  return itensParaSalvar(itens).map((i) => ({ ...i, comprado: false, qtd_comprada: null, valor_pago: null, comprado_em: null, comprado_por: null, preco_antes: null, variacao_pct: null }));
}

const SEM_PLURAL = new Set(["kg", "g", "l", "ml", "un"]);
function plural(palavra) {
  if (SEM_PLURAL.has(palavra.toLowerCase())) return palavra;
  if (/m$/.test(palavra)) return palavra.replace(/m$/, "ns");
  if (/[aeiou]$/i.test(palavra)) return `${palavra}s`;
  if (/[rsz]$/i.test(palavra)) return `${palavra}es`;
  return palavra;
}
/** "3 kg", "12 caixas de 1 L", "1 garrafa de 600 ml". */
export function qtdTxt(qtd, rotulo) {
  const n = Number(qtd || 0);
  const r = String(rotulo || "");
  const [primeira, ...resto] = r.split(" ");
  const rot = n > 1 && primeira ? [plural(primeira), ...resto].join(" ") : r;
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${rot}`.trim();
}

/**
 * "Comprei": valida e devolve o item marcado e o que muda no cadastro do
 * produto (preço da unidade de compra). Sem quantidade ou valor, não marca.
 */
export function marcarComprado(item, insumo, { qtd, valor, quem = "", agora = new Date().toISOString() } = {}) {
  const q = num(qtd); const v = num(valor);
  if (!(q > 0)) return { erro: "Diga quanto comprou." };
  if (!(v > 0)) return { erro: "Diga quanto pagou." };
  const precoUnidadeCompra = v / q;
  const escolha = insumo ? camposDaEscolha(insumo, {
    tamanho_embalagem: item.conteudo, unidade_embalagem: item.unidade || unidadeDoCadastro(insumo.unidade_medida),
    preco: precoUnidadeCompra,
  }) : null;
  const antes = insumo ? precoNormalizadoDoCadastro(insumo) : null;
  const campos = escolha ? Object.fromEntries(Object.entries(escolha.campos).filter(([k, x]) => x != null && !["fornecedor_atual_id", "fornecedor"].includes(k))) : null;
  return {
    item: {
      ...item, comprado: true, qtd_comprada: r3(q), valor_pago: r2(v), comprado_em: agora, comprado_por: String(quem || "").slice(0, 80),
      preco_antes: antes != null ? r2(antes * (item.conteudo || 1) * fatorParaCadastro(item.unidade)) : null,
      variacao_pct: escolha?.variacaoPct ?? null,
    },
    atualizarCadastro: escolha?.mudou ? campos : null,
  };
}

// preço normalizado é por kg, L ou un; o conteúdo está na unidade do cadastro
function fatorParaCadastro(u) {
  return u === "g" || u === "ml" ? 1 / 1000 : 1;
}

/** Desfaz o "comprei" (antes de finalizar). O preço do cadastro fica como está. */
export const desmarcar = (item) => ({ ...item, comprado: false, qtd_comprada: null, valor_pago: null, comprado_em: null, comprado_por: null, variacao_pct: null, preco_antes: null });

export function resumoDaLista(itens = []) {
  const lista = itens || [];
  const comprados = lista.filter((i) => i.comprado);
  return {
    total: lista.length, comprados: comprados.length, faltam: lista.length - comprados.length,
    gasto: r2(comprados.reduce((s, i) => s + (Number(i.valor_pago) || 0), 0)),
  };
}

/**
 * Itens comprados → itens do rascunho da compra oficial (salvarRascunho):
 * embalagens × conteúdo na unidade do cadastro; pedido = quantidade da lista.
 */
export function itensDaCompraOficial(itens = [], insumoPorId = new Map(), estoqueDoInsumo = () => null) {
  const faltando = [];
  const linhas = [];
  for (const i of (itens || []).filter((x) => x.comprado)) {
    const insumo = insumoPorId.get(i.insumo_id);
    if (!insumo) { faltando.push(i.nome); continue; }
    linhas.push({
      insumo, estoque_id: estoqueDoInsumo(insumo) || null,
      embalagens: i.qtd_comprada, conteudo: i.conteudo, valor_total: i.valor_pago,
      quantidade_pedida: i.qtd > 0 ? i.qtd : null,
    });
  }
  return { linhas, faltando };
}

/**
 * Histórico: quanto se comprou de cada produto em dois períodos de N dias
 * (o atual e o anterior), em unidade de compra, para ver o que aumentou.
 * Usa o comprado quando houve compra; senão, o que foi pedido na lista.
 */
export function comprasPorProduto(listas = [], hoje, dias = 30) {
  const [a, m, d] = String(hoje).split("-").map(Number);
  const base = Date.UTC(a, m - 1, d);
  const diasAtras = (iso) => { const [x, y, z] = String(iso).split("-").map(Number); return Math.round((base - Date.UTC(x, y - 1, z)) / 86400000); };
  const mapa = new Map();
  for (const l of listas || []) {
    const n = diasAtras(l.data);
    if (n < 0 || n >= dias * 2) continue;
    const periodo = n < dias ? "atual" : "anterior";
    for (const i of l.itens || []) {
      const q = Number(i.comprado ? i.qtd_comprada : i.qtd) || 0;
      if (!(q > 0)) continue;
      const k = `${i.insumo_id}|${i.rotulo}`;
      const p = mapa.get(k) || { insumo_id: i.insumo_id, nome: i.nome, rotulo: i.rotulo, atual: 0, anterior: 0, gasto: 0, vezes: 0 };
      p[periodo] = r3(p[periodo] + q);
      if (periodo === "atual") { p.vezes += 1; p.gasto = r2(p.gasto + (Number(i.valor_pago) || 0)); }
      mapa.set(k, p);
    }
  }
  return [...mapa.values()].filter((p) => p.atual > 0)
    .map((p) => ({ ...p, variacao_pct: p.anterior > 0 ? r2(((p.atual - p.anterior) / p.anterior) * 100) : null }))
    .sort((x, y) => y.vezes - x.vezes || y.atual - x.atual || x.nome.localeCompare(y.nome, "pt-BR"));
}
