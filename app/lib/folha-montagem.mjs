// Ficha de montagem em folha A4 (dono, 01/12/2026): "texto somente; posicionar
// o título, aumentar, sublinhar, pôr um fundo como marca-texto; os itens; numa
// A4 caber duas montagens, usando as margens, com uma linha que divide; o
// funcionário tem que ver de longe. E a opção com imagem."
//
// Referência de cozinha profissional (cartões de montagem da praça): nome do
// prato grande no topo, os itens na ordem em que entram no prato, cada um com a
// quantidade antes do nome, letra grande e sem texto corrido; foto opcional ao
// lado. Meia A4 deitada (A5) por prato; duas por folha, com linha de corte.
//
// Fica em montagem.estrutura_ia.folha (sem migração). Só texto e formatação:
// nenhum custo aparece na folha.

import { porcoesParaCusto } from "./ficha-calculos.mjs";

export const MARCAS = Object.freeze([
  { id: "", rotulo: "Sem fundo", cor: "" },
  { id: "amarelo", rotulo: "Amarelo", cor: "#FFE95C" },
  { id: "verde", rotulo: "Verde", cor: "#A7F3C0" },
  { id: "rosa", rotulo: "Rosa", cor: "#FFC2D1" },
  { id: "azul", rotulo: "Azul", cor: "#B7DBFF" },
  { id: "laranja", rotulo: "Laranja", cor: "#FFD08A" },
]);
export const FONTES = Object.freeze([
  { id: "sans", rotulo: "Simples", css: "Arial, Helvetica, sans-serif" },
  { id: "forte", rotulo: "Forte", css: "'Arial Black', 'Helvetica Neue', Arial, sans-serif" },
  { id: "serif", rotulo: "Clássica", css: "Georgia, 'Times New Roman', serif" },
  { id: "mono", rotulo: "Máquina", css: "'Courier New', monospace" },
]);
export const TIPOS_BLOCO = Object.freeze([
  { id: "item", rotulo: "Item" },
  { id: "passo", rotulo: "Passo" },
  { id: "titulo", rotulo: "Subtítulo" },
  { id: "texto", rotulo: "Texto" },
]);

const n = (v) => { const x = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : 0; };
const limite = (v, a, b, padrao) => { const x = n(v); return x ? Math.min(b, Math.max(a, x)) : padrao; };
let seq = 0;
export const novoIdBloco = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

export function normalizarEstilo(e = {}, padraoTamanho = 22) {
  return {
    tamanho: limite(e.tamanho, 10, 96, padraoTamanho),
    negrito: e.negrito !== false,
    sublinhado: !!e.sublinhado,
    marca: MARCAS.some((m) => m.id === e.marca) ? e.marca : "",
    alinhar: ["esquerda", "centro", "direita"].includes(e.alinhar) ? e.alinhar : "esquerda",
  };
}

export function normalizarBloco(b = {}) {
  const tipo = TIPOS_BLOCO.some((t) => t.id === b.tipo) ? b.tipo : "item";
  const padrao = tipo === "titulo" ? 28 : tipo === "texto" ? 20 : 26; // letra grande: ler de longe
  return { id: b.id || novoIdBloco(), tipo, texto: String(b.texto ?? ""), ...normalizarEstilo(b, padrao), ...(tipo === "texto" ? { negrito: !!b.negrito } : {}) };
}

export function normalizarFolha(f = {}) {
  const t = f.titulo || {};
  return {
    titulo: { texto: String(t.texto ?? f.nome ?? ""), ...normalizarEstilo(t, 40), sublinhado: t.sublinhado ?? false, marca: MARCAS.some((m) => m.id === t.marca) ? t.marca : (t.marca === undefined ? "amarelo" : "") },
    subtitulo: String(f.subtitulo ?? ""),
    blocos: (Array.isArray(f.blocos) ? f.blocos : []).map(normalizarBloco),
    fonte: FONTES.some((x) => x.id === f.fonte) ? f.fonte : "sans",
    comImagem: !!f.comImagem,
    imagemLado: f.imagemLado === "esquerda" ? "esquerda" : "direita",
    numerarPassos: f.numerarPassos !== false,
  };
}

const qtdLegivel = (q, un) => {
  const u = String(un || "").toLowerCase().trim();
  const [v, uu] = u === "kg" ? [q * 1000, "g"] : u === "l" ? [q * 1000, "ml"] : [q, u || "un"];
  const r = uu === "g" || uu === "ml" ? Math.round(v) : +v.toFixed(2);
  return `${r.toLocaleString("pt-BR")} ${uu}`;
};

/**
 * Folha pronta a partir da ficha técnica: o nome no título, um item por
 * ingrediente (quantidade de 1 porção, em g/ml) e um passo por linha do
 * padrão de montagem ou do modo de preparo. Tudo editável depois.
 */
export function folhaDaFicha(ficha = {}, fichas = []) {
  const porId = new Map((fichas || []).map((f) => [f.id, f]));
  const porcoes = Number(porcoesParaCusto(ficha)?.porcoes) || 1;
  const itens = (ficha.fichas_ingredientes || []).map((fi) => {
    const base = fi.subficha_id ? porId.get(fi.subficha_id) : null;
    const nome = String(base?.nome_receita || fi.insumos?.nome || fi.nome || "Item").replace(/\s*\(base\)\s*$/i, "").trim();
    const q = n(fi.quantidade) / porcoes;
    const un = fi.unidade || base?.rendimento_unidade || fi.insumos?.unidade_medida || "";
    return { tipo: "item", texto: q > 0 ? `${qtdLegivel(q, un)} · ${nome}` : nome };
  });
  const passos = String(ficha.padrao_montagem || ficha.modo_preparo || "")
    .split(/\n+/).map((x) => x.replace(/^\s*(?:passo\s*)?\d+\s*[.)\-–:]\s*/i, "").trim()).filter(Boolean)
    .map((texto) => ({ tipo: "passo", texto }));
  return normalizarFolha({
    titulo: { texto: ficha.nome_receita || "" },
    blocos: [
      ...(itens.length ? [{ tipo: "titulo", texto: "Itens", tamanho: 24 }] : []), ...itens,
      ...(passos.length ? [{ tipo: "titulo", texto: "Montagem", tamanho: 24 }] : []), ...passos,
    ],
  });
}

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const corMarca = (id) => MARCAS.find((m) => m.id === id)?.cor || "";
const alinhar = (a) => (a === "centro" ? "center" : a === "direita" ? "right" : "left");

function estiloTexto(e) {
  const marca = corMarca(e.marca);
  return `font-size:${e.tamanho}pt;font-weight:${e.negrito ? 800 : 400};${e.sublinhado ? "text-decoration:underline;text-decoration-thickness:0.08em;text-underline-offset:0.12em;" : ""}${marca ? `background:${marca};padding:0 0.18em;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : ""}`;
}

/** HTML de uma ficha (meia folha); usado na prévia e na impressão. */
export function htmlDaFicha(folha, foto = "") {
  const f = normalizarFolha(folha);
  const fonte = FONTES.find((x) => x.id === f.fonte)?.css || FONTES[0].css;
  let passo = 0;
  const linhas = f.blocos.filter((b) => b.texto.trim()).map((b) => {
    const pre = b.tipo === "item" ? `<span class="fm-bala">■</span>` : b.tipo === "passo" && f.numerarPassos ? `<span class="fm-num">${++passo}</span>` : "";
    return `<div class="fm-linha fm-${b.tipo}" style="text-align:${alinhar(b.alinhar)}">${pre}<span style="${estiloTexto(b)}">${esc(b.texto)}</span></div>`;
  }).join("");
  const img = f.comImagem && foto ? `<div class="fm-foto"><img src="${esc(foto)}" alt=""></div>` : "";
  return `<section class="fm-ficha${img ? " fm-com-foto" : ""}${f.imagemLado === "esquerda" ? " fm-foto-esq" : ""}" style="font-family:${fonte}">
  <header class="fm-cab" style="text-align:${alinhar(f.titulo.alinhar)}"><span style="${estiloTexto(f.titulo)}">${esc(f.titulo.texto)}</span>${f.subtitulo ? `<div class="fm-sub">${esc(f.subtitulo)}</div>` : ""}</header>
  <div class="fm-corpo"><div class="fm-itens">${linhas}</div>${img}</div>
</section>`;
}

export const CSS_FOLHA = `
.fm-ficha{box-sizing:border-box;height:100%;display:flex;flex-direction:column;color:#000;overflow:hidden}
.fm-cab{padding-bottom:2.5mm;margin-bottom:3mm;border-bottom:1.2mm solid #000;line-height:1.15}
.fm-sub{font-size:13pt;font-weight:600;margin-top:1mm}
.fm-corpo{flex:1;display:flex;gap:6mm;min-height:0}
.fm-foto-esq .fm-corpo{flex-direction:row-reverse}
.fm-itens{flex:1;min-width:0;display:flex;flex-direction:column;gap:1.6mm}
.fm-linha{line-height:1.2}
.fm-titulo{margin-top:2.5mm}
.fm-bala{display:inline-block;font-size:0.6em;margin-right:2.5mm;vertical-align:0.35em}
.fm-num{display:inline-grid;place-items:center;min-width:1.6em;height:1.6em;border-radius:50%;background:#000;color:#fff;font-weight:800;margin-right:2.5mm;font-size:16pt}
.fm-foto{width:42%;flex-shrink:0;display:flex;align-items:flex-start}
.fm-foto img{width:100%;max-height:100%;object-fit:cover;border-radius:3mm;border:0.5mm solid #000}
`;

/** Folha A4 inteira para imprimir: uma ficha ou duas, com linha de corte. */
export function htmlDaFolhaA4(fichas = [], { titulo = "Fichas de montagem" } = {}) {
  const lista = (fichas || []).filter(Boolean).slice(0, 2);
  const metade = lista.length > 1;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
@page{size:A4 portrait;margin:8mm}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;padding:0;background:#fff}
.fm-pagina{box-sizing:border-box;width:194mm;height:281mm;display:flex;flex-direction:column}
.fm-metade{box-sizing:border-box;flex:1;min-height:0;padding:2mm 1mm}
.fm-corte{border-top:0.6mm dashed #000;margin:2mm 0;position:relative;height:0}
.fm-corte span{position:absolute;left:0;top:-3.4mm;background:#fff;padding-right:2mm;font:10pt Arial}
${CSS_FOLHA}
@media screen{body{background:#e5e7eb}.fm-pagina{background:#fff;margin:10mm auto;padding:0;box-shadow:0 2px 12px rgba(0,0,0,.2)}}
</style></head><body><div class="fm-pagina">
${lista.map((x, i) => `${i ? `<div class="fm-corte"><span>✂</span></div>` : ""}<div class="fm-metade">${htmlDaFicha(x.folha, x.foto)}</div>`).join("")}
${metade ? "" : ""}
</div><script>window.onload=function(){setTimeout(function(){window.print()},350)}</script></body></html>`;
}
