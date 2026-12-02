"use client";
import { useRascunho } from "../../../lib/useRascunho";
import { fichaDoModo, modosDoSetor, sentinelaDoModo, tipoBaseDoForm } from "../../../lib/ficha-modos.mjs";
import ExcluirEmUso from "../../../components/cadastro/ExcluirEmUso";
import { nomeRepetido } from "../../../lib/nomes-unicos.mjs";
import { fmtPct } from "../../../lib/valor-percentual.mjs";
import IconeModulo from "../../../components/ui/IconeModulo";

function comprimirFotoParaIA(file, maxDim = 1000, qualidade = 0.70) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      const b64 = canvas.toDataURL("image/jpeg", qualidade).split(",")[1] || "";
      resolve(b64);
    };
    img.onerror = reject;
    img.src = url;
  });
}

import { useState, useEffect, useMemo, useRef, Suspense, Fragment } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useMinhaAssinatura } from "../../../lib/assinatura";
import { linkCheckout, podeCriarFicha, planoPorId } from "../../../lib/planos.mjs";
import { supabase as clienteSupabaseLimite } from "../../../lib/supabase";
import { useERP } from "../../../context/ERPContext";
import {
  atualizarCategoriaFicha, atualizarOrdemFicha, excluirFichasLote, fetchFichas, fetchInsumos,
  usosEmFichas, tirarDasFichas, trocarNasFichas,
  inativarFichasLote, registrarAuditoriaFichas, salvarFicha, salvarInsumo,
} from "../../../lib/operacao";
import { fetchEstoques, vincularItemEstoque } from "../../../lib/estoques-multiplos";
import { fetchProdutos, salvarProduto } from "../../../lib/vendas";
import { fetchEmbalagens, salvarEmbalagem } from "../../../lib/embalagens";
import { garantirFichaNoEstoquePreparo } from "../../../lib/estoques-multiplos";
import { fetchMontagens, inserirMontagem } from "../../../lib/montagem";
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, BarChart3, BookOpen, Calculator, Camera,
  CheckCircle2, CheckSquare2, ChevronLeft, ChevronRight, Copy, Download, Edit3,
  FileDown, FolderPlus, GripVertical, LayoutList, Loader2, Package, Plus, Printer, Save,
  Search, Sparkles, Trash2, UtensilsCrossed, Wine, X,
  Clock, Layers, Thermometer, MoreVertical, MoreHorizontal, PieChart,
} from "lucide-react";
import { fmtBRL } from "../../../components/ui";
import { logoSeldeestrelaSVG } from "../../../lib/marca";
import { baixarPdfDeHtml } from "../../../lib/pdf";
import { fetchHistoricoCustoFicha, registrarCustoFicha } from "../../../lib/ficha-custos";
import { fetchCategoriasFichas, salvarCategoriasFichas, fetchParams, PARAMS_PADRAO } from "../../../lib/parametros";
import CustoNoTempo from "../../../components/precificacao/CustoNoTempo";
import PizzaDoPrato from "./PizzaDoPrato";
import CardFicha from "./componentes/CardFicha";
import { resumoFinanceiroDaFicha, produtosComPrecoSalvo } from "../../../lib/ficha-financeiro.mjs";
import { METODOS_BAR, metodoBar, fetchComplementosDeFichas } from "../../../lib/ficha-tecnica";
import { hasPermission, permissionKey } from "../../../lib/permissions-catalog.mjs";
import { podeEditarFicha, podeImprimirFicha, dadosDaFicha, configDaFicha, estiloDoTipo } from "../../../lib/ficha-modelo.mjs";
import {
  estimarPaginasDocumento,
  ordenarFichasDocumento,
} from "../../../lib/fichas-lote-utils.mjs";
import {
  unidadeNormalizada,
} from "../../../lib/ingredientes-utils.mjs";
/* O calculo de custo mora na lib, com testes. Esta tela mantinha copias
 * proprias das mesmas contas — a tela de DETALHE da ficha ja importava daqui,
 * entao o mesmo prato tinha duas rotas de calculo dependendo de onde voce
 * estava olhando.
 *
 * Conferido antes de trocar: 800 fichas geradas (com subfichas encadeadas)
 * deram o MESMO custo nas duas implementacoes, ate o centavo. A unica
 * divergencia aparece com fator_correcao negativo — peso bruto menor que o
 * liquido, dado impossivel —, onde a copia da tela reduzia o custo e a lib
 * ignora a correcao. Se alguma ficha sua tiver esse valor, a lista e o detalhe
 * mostravam custos diferentes ate hoje; agora mostram o da lib.
 *
 * Os apelidos preservam os nomes usados nesta tela: sao 22 pontos de chamada,
 * e renomear todos e como se cria `ReferenceError` de identificador orfao. */
import { modosDeLancamento, modoInicial, pesosDoInsumo, tipoNoBar, ROTULO_NO_BAR, fichaSemReceita } from "../../../lib/ficha-calculos.mjs";
import {
  converterParaBaseDoInsumo as converterParaBase,
  custoUnitarioEfetivoInsumo as custoUnitEfetivo,
  custoDeProduzirFicha as custoTotalDaFicha,
  pesoTotalDaFicha,
  unidadePadraoDepartamento,
  rendimentoPadronizado,
  rendimentoPelosIngredientes,
  calculateFichaFinanceiro,
  porcoesParaCusto,
} from "../../../lib/ficha-calculos.mjs";
import { fatorCorrecaoDoItem, rendimentoDoInsumo } from "../../../lib/custo-rendimento.mjs";
// O editor trabalha em kg/L; a ficha grava na unidade do cadastro do insumo
// (g/ml × 1000). A mesma conversão do editor novo (ficha-salvar.js).
import { quantidadeParaGravar, embalagensComPrecoDoCadastro } from "../../../lib/ficha-modelo.mjs";
import CampoDecimal from "../../../components/CampoDecimal";
import { fetchComSessao } from "../../../lib/api-sessao.js";
import { casaBusca } from "../../../lib/busca.mjs";

// Botão "Fechar" + fechamento automático após imprimir — no celular a aba de
// impressão ficava presa e o usuário não conseguia voltar ao app.
function comFecharImpressao(html) {
  const extra = `
    <style>@media print{.__fechar-imp{display:none!important}}</style>
    <button class="__fechar-imp" onclick="window.close()" style="position:fixed;top:max(38px,calc(env(safe-area-inset-top,0px) + 12px));right:12px;z-index:2147483647;padding:12px 18px;font:700 15px sans-serif;background:#0f172a;color:#fff;border:0;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.35);cursor:pointer">✕ Fechar</button>
    <script>window.onafterprint=function(){setTimeout(function(){try{window.close()}catch(e){}},200)}<\/script>`;
  return html.includes("</body>") ? html.replace("</body>", extra + "</body>") : html + extra;
}

// Categorias oficiais da Cozinha na ordem exata solicitada pelo usuário
const CATEGORIAS_CARDAPIO = [
  "Prato principal 1 pessoa",
  "Prato principal 2 pessoas",
  "Entradas",
  "Sobremesas",
  "Acompanhamentos",
];

// Categorias oficiais do Bar na ordem exata solicitada pelo usuário (incluindo Chopp no barril, águas, refrigerantes e bombons)
const CATEGORIAS_BAR = [
  "Cervejas",
  "Destilados",
  "Vinhos",
  "Chopp",
  "Água",
  "Refrigerantes",
  "Bombons",
];

const CATEGORIAS_PREPARO_BAR = ["Xaropes", "Espumas", "Geleias", "Mixes e infusões", "Outros pré-preparos"];

// Método do drink. Batido e mexido não são estilo: mudam o resultado no copo —
// o shaker aera, gela e dilui mais; o mixing glass mantém o drink límpido e
// com corpo. Quem monta no balcão precisa disso escrito, não subentendido.
// METODOS_BAR e metodoBar vivem em lib/ficha-tecnica.js: a ficha técnica grava
// o mesmo `metodo_bar`, e duas listas separadas divergiriam nos ids.
const CATEGORIAS_PREPARO_COZINHA = [
  "Empanamentos e farinhas",
  "Salmouras e marinadas",
  "Molhos e caldos",
  "Arroz, feijão e grãos",
  "Massas e recheios",
  "Carnes e proteínas",
  "Guarnições e acompanhamentos",
  "Sobremesas e bases doces",
  "Outros preparos",
];
const CATEGORIAS_PRODUTO_PRONTO_BAR = ["Cervejas", "Destilados", "Vinhos", "Chopp", "Água", "Refrigerantes", "Bombons", "Outros produtos prontos"];

function obterTodasCategoriasFicha(deptUrl, fichas = []) {
  const base = deptUrl === "bar" ? CATEGORIAS_BAR : CATEGORIAS_CARDAPIO;
  let custom = [];
  try {
    const salvas = typeof window !== "undefined" ? localStorage.getItem(`custom_categorias_fichas_${deptUrl || "cozinha"}`) : null;
    custom = salvas ? JSON.parse(salvas) : [];
  } catch {}
  let excluidas = [];
  try {
    const exc = typeof window !== "undefined" ? localStorage.getItem(`excluidas_categorias_fichas_${deptUrl || "cozinha"}`) : null;
    excluidas = exc ? JSON.parse(exc) : [];
  } catch {}

  const vindosDasFichas = fichas.map(f => f.categoria).filter(Boolean);
  const todas = [...new Set([...base, ...custom, ...vindosDasFichas])].filter(c => !excluidas.includes(c));

  return todas.sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function salvarNovaCategoriaFicha(novaCat, deptUrl) {
  const cat = String(novaCat || "").trim();
  if (!cat) return;
  try {
    const key = `custom_categorias_fichas_${deptUrl || "cozinha"}`;
    const salvas = localStorage.getItem(key);
    const atuais = salvas ? JSON.parse(salvas) : [];
    if (!atuais.includes(cat)) {
      localStorage.setItem(key, JSON.stringify([...atuais, cat]));
    }
  } catch {}
}

function excluirCategoriaFicha(catExcluir, deptUrl) {
  const cat = String(catExcluir || "").trim();
  if (!cat) return;
  const dept = deptUrl || "cozinha";
  try {
    const keyCustom = `custom_categorias_fichas_${dept}`;
    const salvas = localStorage.getItem(keyCustom);
    const atuais = salvas ? JSON.parse(salvas) : [];
    localStorage.setItem(keyCustom, JSON.stringify(atuais.filter(c => c !== cat)));

    const keyExc = `excluidas_categorias_fichas_${dept}`;
    const excSalvas = localStorage.getItem(keyExc);
    const excAtuais = excSalvas ? JSON.parse(excSalvas) : [];
    if (!excAtuais.includes(cat)) {
      localStorage.setItem(keyExc, JSON.stringify([...excAtuais, cat]));
    }
  } catch {}
}

function categoriaPreparoBar(ficha) {
  if (CATEGORIAS_PREPARO_BAR.includes(ficha?.categoria)) return ficha.categoria;
  const texto = normalizarNome(`${ficha?.categoria || ""} ${ficha?.nome_receita || ""}`);
  if (texto.includes("xarope")) return "Xaropes";
  if (texto.includes("espuma")) return "Espumas";
  if (texto.includes("geleia")) return "Geleias";
  if (texto.includes("mix") || texto.includes("infus")) return "Mixes e infusões";
  return "Outros pré-preparos";
}

// Converte um File de imagem em base64 puro (sem o prefixo "data:...;base64,")
// Comprime a foto antes de enviar: celulares tiram fotos de 5-10MB, que estouram
// o limite de ~4,5MB da Vercel e faziam a IA "sempre dar erro". Reduz para no
// máximo 1800px (nitidez suficiente para ler cardápio/receita) em JPEG 85%.
function fileParaBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          let w = img.width, h = img.height;
          const MAX = 1800;
          if (w > h && w > MAX) { h = Math.round((h * MAX) / w); w = MAX; }
          else if (h > MAX) { w = Math.round((w * MAX) / h); h = MAX; }
          canvas.width = w; canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.85).split(",")[1] || "");
        } catch {
          resolve(String(ev.target.result).split(",")[1] || "");
        }
      };
      img.onerror = () => resolve(String(ev.target.result).split(",")[1] || "");
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Normaliza texto pra comparação de nomes (minúsculo, sem acento, sem espaço extra)
const REGEX_DIACRITICOS = new RegExp("[" + String.fromCharCode(0x0300) + "-" + String.fromCharCode(0x036f) + "]", "g");
function normalizarNome(s) {
  const semAcento = String(s || "").toLowerCase().normalize("NFD").replace(REGEX_DIACRITICOS, "");
  return semAcento.trim();
}

// Sub-unidades para lançamento em ficha. O custo do insumo é por unidade-base
// (R$/kg, R$/L). Em receita pensamos em g/ml, então convertemos: 1 base = `f` sub.
// Ex: kg → g (f=1000). Insumos em "un" não têm sub-unidade.
const SUB_UNIDADES = {
  kg: { sub: "g",  f: 1000 },
  l:  { sub: "ml", f: 1000 },
};
const getSub = (unidade) => SUB_UNIDADES[String(unidade || "").toLowerCase()] || null;

// Custo por unidade-de-rendimento de uma base (usado quando ela vira ingrediente)
function custoUnitBase(base, todasFichas) {
  return custoTotalDaFicha(base, todasFichas) / (base.rendimento_porcoes || 1);
}

// Rendimento em gramas ou ml (dono, 01/12/2026: "sempre por grama, nunca por quilo").
function textoRendimentoPadronizado(ficha) {
  const padrao = rendimentoPadronizado(ficha);
  if (!(padrao.totalBase > 0)) return `${padrao.valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${String(ficha?.rendimento_unidade || "un")}`;
  const unidade = padrao.unidade === "l" ? "ml" : "g";
  return `${(padrao.valor * 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${unidade}`;
}

// Info de peso de uma ficha: peso total produzido (g), custo por kg, peso por
// porção e QUANTAS porções renderam. Vale quando a ficha tem peso_porcao_g
// preenchido OU quando rende direto em peso/volume (kg/g/l/ml).
function infoPesoFicha(f, todasFichas) {
  const rendimento = Number(f.rendimento_porcoes) || 0;
  const pesoPorcao = Number(f.peso_porcao_g) || 0;
  const un = String(f.rendimento_unidade || "porcao").toLowerCase();
  const pesoTotalG = pesoTotalDaFicha(rendimento, un, pesoPorcao);
  if (!pesoTotalG || !rendimento) return null;
  const custoTotal = custoTotalDaFicha(f, todasFichas);
  // Nº de porções: direto do rendimento (porções/un) ou derivado do peso
  const porcoes = (un === "porcao" || un === "un")
    ? rendimento
    : (pesoPorcao > 0 ? pesoTotalG / pesoPorcao : null);
  return {
    pesoTotalG,
    custoKg: custoTotal / (pesoTotalG / 1000),
    custoPorcao: porcoes > 0 ? custoTotal / porcoes : null,
    pesoPorcaoG: pesoPorcao > 0 ? pesoPorcao : null,
    porcoes,
    liquido: un === "l" || un === "ml",
  };
}
const fmtG = (g) => g >= 1000
  ? `${(g / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`
  : `${(+g.toFixed(1)).toLocaleString("pt-BR")} g`;

// Detalhe por ingrediente: quanto de peso e custo cada um contribui na soma.
// pesoG = null quando o item não tem peso conhecido (fica fora do rendimento).
function detalheIngrediente(ing) {
  const u = String(ing.unidade || "").toLowerCase();
  const q = Number(ing.quantidade) || 0;
  const pm = Number(ing.peso_medio_g) || 0;
  let pesoG = null, liquido = false;
  if (u === "kg") pesoG = q * 1000;
  else if (u === "g") pesoG = q;
  else if (u === "l") { pesoG = q * 1000; liquido = true; }
  else if (u === "ml") { pesoG = q; liquido = true; }
  else if ((u === "un" || u === "unidade" || u === "porcao") && pm > 0) pesoG = q * pm;
  const custo = (Number(ing.custo_unitario) || 0) * q;
  // Preço por grama ≥ R$1 (= R$1000/kg): quase sempre é cadastro errado
  // (preço do pacote/maço salvo como preço da grama).
  const precoSuspeito = (u === "g" || u === "ml") && (Number(ing.custo_unitario) || 0) >= 1;
  return { pesoG, liquido, custo, precoSuspeito };
}

// Linhas de ingrediente de uma ficha (nome, quantidade, custo), usadas na
// ficha aberta e no pop-up da receita de uma base.
function linhasDaFicha(f, fichas) {
  return (f.fichas_ingredientes || []).map(fi => {
            const base = fi.subficha_id ? fichas.find(x => x.id === fi.subficha_id) : null;
            const nome = fi.insumos?.nome || base?.nome_receita || "Item";
            // Unidade da LINHA (500 ml), não a do cadastro (L): antes a linha
            // multiplicava 500 × R$ 2,00/L e mostrava R$ 1.000,00 num drink de
            // R$ 2,00 (dono, 24/11/2026). O custo da linha agora sai da mesma
            // conta da ficha (custoTotalDaFicha com só esta linha).
            const un = (fi.unidade || fi.insumos?.unidade_medida || base?.rendimento_unidade || "un").toUpperCase();
            // O custo unitário é por unidade-BASE (R$/L, R$/kg): ingrediente
            // cadastrado em ml mostrava "R$ 4,00/ml" (dono, 28/11/2026: "isso está
            // muito confuso").
            const unCad = String(fi.insumos?.unidade_medida || base?.rendimento_unidade || "un").toLowerCase();
            const unCusto = ({ ml: "L", l: "L", g: "kg", kg: "kg" })[unCad] || unCad.toUpperCase();
            const liquida = Number(fi.quantidade) || 0;
            const fc = fi.insumos ? fatorCorrecaoDoItem(fi.insumos, fi.fator_correcao) : (Number(fi.fator_correcao) || 0);
            const bruta = liquida * (1 + fc / 100);
            const custoUnit = fi.insumos ? custoUnitEfetivo(fi.insumos) : (base ? custoUnitBase(base, fichas) : 0);
            const custoTot = custoTotalDaFicha({ id: `__linha-${f.id}-${fi.id || nome}`, fichas_ingredientes: [fi] }, fichas);
            return { nome, un, unCusto, liquida, fc, bruta, custoUnit, custoTot, base: !!base, baseId: base?.id || null };
         });
}

const nfReceita = (n) => (+Number(n || 0).toFixed(3)).toLocaleString("pt-BR");
const qtdMiudaReceita = (n, un) => { const u = String(un || "").toLowerCase(); const [uu, fa] = u === "kg" ? ["g", 1000] : u === "l" ? ["ml", 1000] : [u, 1]; return `${nfReceita(Number(n || 0) * fa)} ${uu}`; };

/* Receita de uma base num pop-up (dono, 28/11/2026: "clicaria no arroz cozido
 * e ele abriu um pop-up para mim ver a receita dele… pra mim não ter que abrir
 * uma outra tela"). Base dentro de base também abre, por cima. */
function ReceitaDaBase({ base, fichas, podeVerCustos, onAbrirBase, onVoltar, onFechar, profundidade }) {
  const linhas = linhasDaFicha(base, fichas);
  const ordenadas = [...linhas.filter((l) => l.base), ...linhas.filter((l) => !l.base)];
  const custo = custoTotalDaFicha(base, fichas);
  const rend = rendimentoPadronizado(base);
  const labelUn = rend.unidade === "l" ? "L" : "kg";
  const passos = String(base.modo_preparo || base.padrao_montagem || "").split(/\n+/).map((x) => x.trim()).filter(Boolean);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Receita de ${base.nome_receita}`} style={estiloDoTipo(configDaFicha(base))}
        className="max-h-[88vh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-3xl bg-card px-4 pb-6 pt-3 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center gap-1">
          {profundidade > 0 && <button type="button" onClick={onVoltar} aria-label="Voltar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg hover:bg-slate-100"><ArrowLeft size={19} /></button>}
          <p className="min-w-0 flex-1 text-3xs font-bold uppercase tracking-[0.14em] text-[color:var(--tipo)]">Receita da base</p>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg hover:bg-slate-100"><X size={19} /></button>
        </div>
        <h3 className="font-serif text-2xl font-bold leading-tight text-fg">{base.nome_receita}</h3>
        <p className="mt-1 text-sm font-semibold text-fg-soft">
          Rende {rend.valor ? (labelUn === "L" ? qtdMiudaReceita(rend.valor, "l") : `${nfReceita(rend.valor)} ${labelUn}`) : "—"}
          {podeVerCustos && <> · custa {fmtBRL(custo)}{rend.valor > 0 ? ` · ${fmtBRL(custo / rend.valor)}/${labelUn}` : ""}</>}
        </p>
        <h4 className="mt-4 rounded-lg bg-[color:var(--tipo)] px-3 py-1.5 text-3xs font-black uppercase tracking-[0.14em] text-[color:var(--tipo-fg)]">Ingredientes</h4>
        {ordenadas.length === 0 ? <p className="px-2 py-3 text-sm font-semibold text-fg">Sem ingredientes cadastrados.</p> : (
          <ul className="mt-1">
            {ordenadas.map((l, i) => {
              const conteudo = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-fg">{l.nome}</span>
                    {l.base ? <span className="ml-2 rounded border border-[color:var(--ficha-preparo)] px-1.5 text-3xs font-bold uppercase tracking-wider text-[color:var(--ficha-preparo)]">base</span> : null}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-black text-fg">{qtdMiudaReceita(l.bruta, l.un)}</span>
                    {podeVerCustos && <span className="block text-xs font-bold tabular-nums text-fg-soft">{fmtBRL(l.custoTot)}</span>}
                  </span>
                  {l.base ? <ChevronRight size={16} className="shrink-0 text-fg-soft" /> : null}
                </>
              );
              return (
                <li key={`${l.nome}-${i}`} className="border-b border-line-soft even:bg-[color:var(--tipo-soft)]">
                  {l.baseId
                    ? <button type="button" onClick={() => onAbrirBase(l.baseId)} className="flex w-full items-center gap-2 px-2 py-2 text-left text-[15px]">{conteudo}</button>
                    : <div className="flex items-center gap-2 px-2 py-2 text-[15px]">{conteudo}</div>}
                </li>
              );
            })}
          </ul>
        )}
        <h4 className="mt-4 border-b-2 border-[color:var(--tipo)] pb-1 text-3xs font-black uppercase tracking-[0.14em] text-[color:var(--tipo)]">Modo de preparo</h4>
        {passos.length ? (
          <ol className="mt-2 space-y-2">
            {passos.map((p, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[color:var(--tipo-soft)] text-xs font-black text-fg">{i + 1}</span>
                <span className="pt-0.5 text-sm font-medium leading-relaxed text-fg">{p.replace(/^\d+[.)\-\s]+/, "")}</span>
              </li>
            ))}
          </ol>
        ) : <p className="mt-2 text-sm font-semibold text-fg-soft">Sem modo de preparo cadastrado.</p>}
      </div>
    </div>
  );
}

function FichasRunner() {
  const router = useRouter();
  const { abrirMenu } = useERP();
  const searchParams = useSearchParams();
  const deptUrl = searchParams.get("dept") || "cozinha"; // 'cozinha' ou 'bar'
  
  const { unidadeAtiva, unidadeInfo, sessao } = useERP();
  const [fichas, setFichas] = useState([]);
  const [montagens, setMontagens] = useState([]);
  const [produtos, setProdutos] = useState([]); // preços de venda (vêm do cardápio interno)
  const [insumosAtivos, setInsumosAtivos] = useState([]);
  const [embalagensCat, setEmbalagensCat] = useState([]); // catálogo de Embalagens (dept embalagens)
  const [embalagensEstoque, setEmbalagensEstoque] = useState([]);
  const [fichaEmbalagens, setFichaEmbalagens] = useState([]);
  const [novaEmbalagem, setNovaEmbalagem] = useState({ nome: "", custo: "" });
  const [salvandoEmbalagem, setSalvandoEmbalagem] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [categoriasConfig, setCategoriasConfig] = useState({});
  const [modalCategorias, setModalCategorias] = useState(false);
  const [novaCategoria, setNovaCategoria] = useState("");
  const [salvandoCategoria, setSalvandoCategoria] = useState(false);
  const [alterandoCategoriaId, setAlterandoCategoriaId] = useState("");
  const [modoFicha, setModoFicha] = useState("principais");
  const [tipoFiltro, setTipoFiltro] = useState("Pratos principais");
  const [mostrarIndicadores, setMostrarIndicadores] = useState(false);
  const [apenasAcimaMeta, setApenasAcimaMeta] = useState(false);
  // Ficha inativada continua no banco e volta quando o usuário quiser ver.
  const [filtroStatus, setFiltroStatus] = useState("ativas"); // ativas | inativas | todas

  // Permissão de ver custos. Falha para o lado aberto onde o controle de acesso
  // ainda não foi ligado (`gerenciado` falso), igual ao guarda de rota do
  // dashboard — senão ninguém veria custo nenhum nessas instalações.
  const podeVerCustos = !sessao?.gerenciado
    || hasPermission(sessao, permissionKey("fichas", "recipes", "view_costs"))
    || hasPermission(sessao, permissionKey(deptUrl === "bar" ? "bar" : "cozinha", "recipes", "view_costs"));
  const podeEditarFichas = podeEditarFicha(sessao, deptUrl);
  const podeImprimirFichas = podeImprimirFicha(sessao, deptUrl);
  const [categoriasRecolhidas, setCategoriasRecolhidas] = useState(false);
  const [acoesCardAberto, setAcoesCardAberto] = useState("");
  
  const [modalNovo, setModalNovo] = useState(false);
  const [modalEscolhaNovo, setModalEscolhaNovo] = useState(false);
  const [modalTitulosLote, setModalTitulosLote] = useState(false);
  const [titulosLote, setTitulosLote] = useState("");
  const [salvandoTitulosLote, setSalvandoTitulosLote] = useState(false);
  const [fichaView, setFichaView] = useState(null); // ficha aberta em modo visualização (igual à foto)
  const [basesAbertas, setBasesAbertas] = useState([]); // pilha de bases abertas em pop-up na ficha
  const abrirFicha = (f) => { setSimPesoView(""); setViewTab("ficha"); setMaisFicha(false); setFichaView(f); };
  // A ficha aberta fica no endereço (?ver=id): recarregar volta nela (dono, 24/11/2026).
  // Só mexe no endereço depois da primeira carga: antes, este efeito apagava o
  // ?ver= ao abrir a tela, e a carga não achava mais qual ficha reabrir.
  const urlDaFichaPronta = useRef(false);
  useEffect(() => {
    if (!urlDaFichaPronta.current) return;
    try {
      const url = new URL(window.location.href);
      if (fichaView?.id) url.searchParams.set("ver", fichaView.id); else url.searchParams.delete("ver");
      if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url.href);
    } catch { /* sem history: segue */ }
  }, [fichaView?.id]);
  const [simPesoView, setSimPesoView] = useState(""); // simulador de porções da tela de visualização
  const [viewTab, setViewTab] = useState("ficha"); // aba ativa na tela de visualização
  const [histCustos, setHistCustos] = useState([]); // histórico de custos da ficha aberta
  const [histStatus, setHistStatus] = useState("idle"); // idle | carregando | ok | sem_tabela
  const [registrandoCusto, setRegistrandoCusto] = useState(false);
  const [semeandoCustos, setSemeandoCustos] = useState(false);
  const [iaExplicacao, setIaExplicacao] = useState("");
  const [autoSoma, setAutoSoma] = useState(true);
  const [buscaIng, setBuscaIng] = useState("");
  const [salvandoFicha, setSalvandoFicha] = useState(false);

  const [selecionadas, setSelecionadas] = useState([]);
  const [dragId, setDragId] = useState(null); // arrastar para reordenar
  // Cards abertos na lista. Vários ao mesmo tempo, para comparar.
  const [cardsAbertos, setCardsAbertos] = useState(() => new Set());
  const alternarCard = (id) => setCardsAbertos(atual => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    return novo;
  });
  // Pizza do prato: vale para a grade inteira, nao por cartao. O gestor quer
  // comparar a fatia de lucro de um prato com a do outro lado a lado.
  const [verPizza, setVerPizza] = useState(false);
  // Custo fixo e CMO vem dos parametros do Ponto de Equilibrio; sem eles a
  // pizza mostra so o que a propria ficha sabe.
  const [paramsSis, setParamsSis] = useState(PARAMS_PADRAO);
  const [pagina, setPagina] = useState(1);
  // Imprimir pelo cartão (dono, 01/12/2026): só esta ou mais fichas, 2 por folha.
  const [imprimirDe, setImprimirDe] = useState(null); // { ficha, mais, ids, busca }
  // 24 por página, fixo (dono, 01/12/2026: "deixa obrigatório 24 por página").
  const porPagina = 24;
  const [modalImpressao, setModalImpressao] = useState(null);
  // Etapas, equipamentos, alergênicos e armazenamento das fichas que vão para a
  // impressão. Ficam fora da listagem porque só a impressão precisa deles.
  const [complementosImpressao, setComplementosImpressao] = useState({});
  const [configImpressao, setConfigImpressao] = useState(null);
  const [ordemPersonalizada, setOrdemPersonalizada] = useState([]);
  const [processandoLote, setProcessandoLote] = useState(false);
  const [mensagemLote, setMensagemLote] = useState("");
  const [erroLote, setErroLote] = useState("");

  // Estado do formulário da Ficha
  const [form, setForm] = useState({
    id: null,
    codigo: "",
    versao: "",
    responsavel: "",
    tempo_coccao: "",
    padrao_montagem: "",
    departamento: deptUrl,
    nome_receita: "",
    categoria: "",
    rendimento_porcoes: "1",
    modo_preparo: "",
    eh_base: false,
    produto_pronto: false,
    tipo_base: null,
    rendimento_unidade: deptUrl === "bar" ? "l" : "kg",
    peso_porcao_g: "",
    imagem: "", // Base64 da foto
    preco_venda: "",
    cmv_meta: 30
  });
  
  const fileInputRef = useRef(null);

  const processarEComprimirImagem = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const MAX_WIDTH = 600;
          let width = img.width;
          let height = img.height;
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          // Retorna apenas o base64 puro (sem o prefixo data:image/jpeg;base64,)
          const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
          resolve(dataUrl.split(",")[1]);
        };
        img.onerror = reject;
      };
      reader.onerror = reject;
    });
  };

  const handleMudarFotoForm = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64Comprimido = await processarEComprimirImagem(file);
      setForm({ ...form, imagem: base64Comprimido });
    } catch (err) {
      alert("Erro ao processar imagem.");
    }
  };

  // Calculadora de desmembramento (digita uma quantidade, vê custo/peso/unidades)
  const [calcQtd, setCalcQtd] = useState("");
  const [maisFicha, setMaisFicha] = useState(false); // menu "Mais" da ficha aberta
  const [calcUn, setCalcUn] = useState("g");
  // Rendimento manual digitado em g/ml (dono, 28/11/2026: "medido em kg não
  // consigo mudar para grama"). Só a tela muda: o banco guarda em kg/L.
  const [rendMiudo, setRendMiudo] = useState(false);

  // Ingredientes da ficha. Cada item tem `chave` (insumo_id OU subficha_id),
  // `tipo` ('insumo'|'base'), `custo_unitario` (por unidade-base) e `unidade`.
  const [ingFicha, setIngFicha] = useState([]);
  // Recarregou a página no meio da ficha? Volta nela (dono, 24/11/2026).
  const rascunhoFicha = useRascunho({
    chave: unidadeAtiva ? `ficha-tecnica:${unidadeAtiva}:${deptUrl}` : "",
    pronto: !!unidadeAtiva,
    ativo: modalNovo,
    unidadeId: unidadeAtiva,
    estado: { form, ingFicha, fichaEmbalagens, autoSoma, novaEmbalagem },
    aplicar: (d) => {
      if (!d?.form) return;
      setForm(d.form); setIngFicha(d.ingFicha || []); setFichaEmbalagens(d.fichaEmbalagens || []);
      setAutoSoma(d.autoSoma !== false); if (d.novaEmbalagem) setNovaEmbalagem(d.novaEmbalagem);
      setModalNovo(true);
    },
  });
  // Remoção de ingrediente: pergunta se quer substituir por outro cadastrado
  const [substituirAlvo, setSubstituirAlvo] = useState(null); // ingrediente sendo removido
  const [substitutoValor, setSubstitutoValor] = useState(""); // "insumo:<id>" | "base:<id>"

  // Simulação de rendimento: recalcula os ingredientes para outra quantidade
  const [modalSim, setModalSim] = useState(null); // ficha sendo simulada
  const [simAlvo, setSimAlvo] = useState("");      // rendimento desejado (mesma unidade)
  const abrirSimulacao = (f) => {
    const padrao = rendimentoPadronizado(f);
    const fichaPadronizada = { ...f, rendimento_porcoes: padrao.valor, rendimento_unidade: padrao.unidade };
    setModalSim(fichaPadronizada);
    setSimAlvo(String(padrao.valor || 1));
  };

  // Bases disponíveis (fichas marcadas como base), exceto a própria ficha em edição
  const basesDisponiveis = fichas.filter(f => f.eh_base && f.id !== form.id);

  // ─── Montar Ficha Técnica inteira com IA (texto/foto da receita) ───────────
  const [modalIAFicha, setModalIAFicha] = useState(false);
  const [iaFTexto, setIaFTexto] = useState("");
  const [iaFImagem, setIaFImagem] = useState(null); // { base64, mediaType, previewUrl, nomeArquivo }
  const [iaFLoading, setIaFLoading] = useState(false);
  const [iaFResultado, setIaFResultado] = useState(null); // { nome_receita, rendimento_porcoes, modo_preparo, itens: [...] }
  const fileInputFichaRef = useRef(null);

  const abrirModalIAFicha = () => {
    setIaFTexto("");
    setIaFImagem(null);
    setIaFResultado(null);
    setModalIAFicha(true);
  };

  const handleSelecionarImagemFicha = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64 = await fileParaBase64(file);
    setIaFImagem({ base64, mediaType: "image/jpeg", previewUrl: URL.createObjectURL(file), nomeArquivo: file.name });
  };

  // Tenta casar o nome extraído pela IA com um insumo já cadastrado no departamento
  const encontrarInsumoCorrespondente = (nome) => {
    const alvo = normalizarNome(nome);
    if (!alvo) return null;
    const exato = insumosAtivos.find(i => normalizarNome(i.nome) === alvo);
    if (exato) return exato;
    return insumosAtivos.find(i => {
      const n = normalizarNome(i.nome);
      return n.includes(alvo) || alvo.includes(n);
    }) || null;
  };

  const gerarFichaIA = async () => {
    if (!iaFTexto.trim() && !iaFImagem) return alert("Cole a receita em texto ou envie uma foto.");
    setIaFLoading(true);
    try {
      const res = await fetchComSessao("/api/ia-ficha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texto: iaFTexto,
          imagem_base64: iaFImagem?.base64 || null,
          imagem_media_type: iaFImagem?.mediaType || null,
          departamento: deptUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        alert(data.error || "Falha ao ler a receita.");
        return;
      }
      const itens = data.ingredientes.map(ing => {
        const match = encontrarInsumoCorrespondente(ing.nome);
        return {
          nomeOriginal: ing.nome,
          quantidade_lida: ing.quantidade_lida,
          unidade_lida: ing.unidade_lida,
          vinculoId: match ? match.id : "novo",
          novo: { marca: "", unidade_medida: ing.unidade_lida === "g" ? "kg" : ing.unidade_lida === "ml" ? "l" : ing.unidade_lida, custo_unitario: "" },
          cadastrando: false,
        };
      });
      setIaFResultado({
        nome_receita: data.nome_receita,
        rendimento_porcoes: data.rendimento_porcoes,
        modo_preparo: data.modo_preparo,
        itens,
      });
    } catch {
      alert("Não consegui falar com a IA. Verifique a conexão.");
    } finally {
      setIaFLoading(false);
    }
  };

  const atualizarItemIAFicha = (idx, campos) => {
    setIaFResultado(res => ({
      ...res,
      itens: res.itens.map((it, i) => i === idx ? { ...it, ...campos } : it),
    }));
  };

  const cadastrarInsumoIAFicha = async (idx) => {
    const item = iaFResultado.itens[idx];
    if (!item.novo.custo_unitario || Number(item.novo.custo_unitario) <= 0) {
      return alert("Digite o custo do novo ingrediente antes de cadastrar.");
    }
    atualizarItemIAFicha(idx, { cadastrando: true });
    const resp = await salvarInsumo({
      departamento: deptUrl,
      nome: item.nomeOriginal,
      marca: item.novo.marca.trim(),
      unidade_medida: item.novo.unidade_medida,
      custo_unitario: Number(item.novo.custo_unitario),
      unidade_id: unidadeAtiva,
    });
    if (resp.error || !resp.id) {
      atualizarItemIAFicha(idx, { cadastrando: false });
      return alert("Erro ao cadastrar ingrediente: " + (resp.error || "id não retornado"));
    }
    const novoInsumo = {
      id: resp.id, nome: item.nomeOriginal, marca: item.novo.marca,
      unidade_medida: item.novo.unidade_medida, custo_unitario: Number(item.novo.custo_unitario),
      departamento: deptUrl,
    };
    setInsumosAtivos(lista => [...lista, novoInsumo]);
    atualizarItemIAFicha(idx, { vinculoId: resp.id, cadastrando: false });
  };

  const usarFichaIA = () => {
    const pendente = iaFResultado.itens.find(it => it.vinculoId === "novo");
    if (pendente) return alert(`Cadastre ou vincule "${pendente.nomeOriginal}" antes de continuar.`);

    const novosIngFicha = iaFResultado.itens.map(it => {
      const insumo = insumosAtivos.find(i => i.id === it.vinculoId);
      const unBase = unidadeNormalizada(insumo.unidade_medida) || String(insumo.unidade_medida || "un").toLowerCase();
      const quantidade = converterParaBase(it.quantidade_lida, it.unidade_lida, unBase);
      return {
        chave: insumo.id, tipo: "insumo", insumo_id: insumo.id,
        nome: insumo.nome, unidade: unBase, unidade_insumo: insumo.unidade_medida || unBase,
        custo_unitario: custoUnitEfetivo(insumo), quantidade,
        peso_medio_g: insumo.peso_medio_g || null,
        modo: getSub(unBase) ? "sub" : "base",
      };
    });

    // Rendimento = peso total somado dos ingredientes (kg/g/l/ml), automático.
    // Usa peso médio do insumo p/ incluir itens em "un". Só cai para "porção"
    // se os ingredientes forem todos em unidades sem peso conhecido.
    const pesoIA = rendimentoPelosIngredientes(novosIngFicha, deptUrl);
    setForm({
      id: null, departamento: deptUrl,
      nome_receita: iaFResultado.nome_receita,
      categoria: "",
      rendimento_porcoes: pesoIA ? String(pesoIA.valor) : String(iaFResultado.rendimento_porcoes || 1),
      modo_preparo: iaFResultado.modo_preparo,
      eh_base: false,
      produto_pronto: false,
      tipo_base: null,
      rendimento_unidade: pesoIA ? pesoIA.unidade : unidadePadraoDepartamento(deptUrl),
      peso_porcao_g: "",
      preco_venda: "",
      cmv_meta: 30,
    });
    setAutoSoma(true);
    setIngFicha(novosIngFicha);
    setFichaEmbalagens([]);
    setNovaEmbalagem({ nome: "", custo: "" });
    setIaExplicacao("");
    setModalIAFicha(false);
    setModalNovo(true);
  };

  // Assistente de IA para o Modo de Preparo
  const [iaLoading, setIaLoading] = useState(false);

  const gerarPreparoIA = async () => {
    if (!iaExplicacao.trim()) return alert("Explique com suas palavras como o prato é feito.");
    setIaLoading(true);
    try {
      const res = await fetchComSessao("/api/ia-preparo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          explicacao: iaExplicacao,
          nome_receita: form.nome_receita,
          porcoes: form.rendimento_porcoes,
          ingredientes: ingFicha.map(i => ({ nome: i.nome, quantidade: i.quantidade, unidade: i.unidade })),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        alert(data.error || "Falha ao gerar o modo de preparo.");
        return;
      }
      setForm(f => ({ ...f, modo_preparo: data.modo_preparo }));
    } catch {
      alert("Não consegui falar com a IA. Verifique a conexão.");
    } finally {
      setIaLoading(false);
    }
  };

  // `silencioso`: recarrega sem trocar a lista por "Buscando receitas..." —
  // usado depois de salvar, para o card não piscar nem perder o que está aberto.
  const carregar = async ({ silencioso = false } = {}) => {
    if (!silencioso) setLoading(true);
    ultimaCarga.current = Date.now();
    const [resFichas, resInsumos, resProd, resMontagens, resEmbalagens, resEstoqueEmbalagens] = await Promise.all([
       fetchFichas(unidadeAtiva, deptUrl),
       fetchInsumos(unidadeAtiva, deptUrl, { excluirPrePreparos: true }),
       fetchProdutos(unidadeAtiva),
       fetchMontagens(unidadeAtiva, deptUrl),
       fetchInsumos(unidadeAtiva, "embalagens"),
       fetchEmbalagens(unidadeAtiva, deptUrl),
    ]);
    const produtosCarregados = resProd.data || [];
    // Preço da embalagem = o do cadastro de ingredientes ligado (dono, 28/11/2026).
    const embalagensCarregadas = embalagensComPrecoDoCadastro(resEstoqueEmbalagens.data || [], resEmbalagens.data || []);
    const fichasComEmbalagens = (resFichas.data || []).map(ficha => {
      const produto = produtosCarregados.find(item => item.ficha_id === ficha.id);
      const embalagensProduto = Array.isArray(produto?.embalagens) ? produto.embalagens : [];
      const custoPorPorcao = embalagensProduto.reduce((total, item) => {
        const embalagem = embalagensCarregadas.find(emb => String(emb.id) === String(item.embalagem_id));
        return total + (Number(embalagem?.preco_unitario) || 0) * (Number(item.qtd) || 0);
      }, 0);
      const rendimento = Math.max(1, Number(ficha.rendimento_porcoes) || 1);
      return { ...ficha, custo_embalagens_total: custoPorPorcao * rendimento };
    });
    setFichas(fichasComEmbalagens);
    // voltou de um recarregamento com uma ficha aberta (?ver=id)
    try {
      const ver = new URLSearchParams(window.location.search).get("ver");
      urlDaFichaPronta.current = true;
      if (ver && !silencioso) { const f = fichasComEmbalagens.find((x) => x.id === ver); if (f) abrirFicha(f); }
    } catch { urlDaFichaPronta.current = true; }
    setInsumosAtivos(resInsumos.data || []);
    setProdutos(produtosCarregados);
    setMontagens(resMontagens.data || []);
    setEmbalagensCat(resEmbalagens.data || []);
    setEmbalagensEstoque(embalagensCarregadas);
    setLoading(false);
  };

  useEffect(() => {
    if (unidadeAtiva) carregar();
  }, [unidadeAtiva, deptUrl]);

  // Voltou para a aba depois de mexer em ingrediente/preço em outra tela ou
  // aba: relê os dados (sem piscar), no máximo a cada 20 s.
  const ultimaCarga = useRef(0);
  useEffect(() => {
    if (!unidadeAtiva) return;
    const aoVoltar = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - ultimaCarga.current < 20000) return;
      carregar({ silencioso: true });
    };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
    };
  }, [unidadeAtiva, deptUrl]);

  // ?modo=bases abre direto na lista de bases (card "Bases" da Cozinha, 23/11/2026)
  const modoUrl = searchParams.get("modo");
  useEffect(() => {
    if (modoUrl === "bases") { setModoFicha("preparos"); setTipoFiltro("Bases"); return; }
    if (modoUrl === "porcoes" && deptUrl !== "bar") { setModoFicha("porcoes"); setTipoFiltro("Porções"); return; }
    setModoFicha("principais");
    setTipoFiltro("Pratos principais");
  }, [deptUrl, modoUrl]);

  useEffect(() => {
    if (!unidadeAtiva || unidadeAtiva === "todas") return;
    fetchCategoriasFichas(unidadeAtiva).then(({ data }) => setCategoriasConfig(data || {}));
    // Rateio do custo fixo e da mao de obra. Se nao vier nada, ficam os
    // padroes e a pizza avisa na propria legenda que faltam preencher.
    fetchParams(unidadeAtiva).then(({ data }) => setParamsSis({ ...PARAMS_PADRAO, ...(data || {}) }));
  }, [unidadeAtiva]);

  const configCategoriasDept = categoriasConfig?.[deptUrl] || {};
  const configCategoriasModo = configCategoriasDept?.[modoFicha]
    || (modoFicha === "principais" ? configCategoriasDept : {});
  const categoriasAdicionais = Array.isArray(configCategoriasModo.adicionais) ? configCategoriasModo.adicionais : [];
  const categoriasExcluidas = Array.isArray(configCategoriasModo.excluidas) ? configCategoriasModo.excluidas : [];
  const categoriasBaseDept = modoFicha === "preparos"
    ? (deptUrl === "bar" ? CATEGORIAS_PREPARO_BAR : CATEGORIAS_PREPARO_COZINHA)
    : (deptUrl === "bar" ? CATEGORIAS_BAR : CATEGORIAS_CARDAPIO);
  // Base de tudo que a tela conta e categoriza. Produto comprado pronto fica de
  // fora aqui, senão as categorias e os contadores mostrariam número maior do
  // que a lista logo abaixo — e "Cervejas (12)" com 3 drinks na tela confunde.
  const fichasDoModo = fichas.filter(ficha => fichaDoModo(ficha, modoFicha));
  const categoriasDisponiveis = [...new Set([
    ...categoriasBaseDept,
    ...categoriasAdicionais,
    ...fichasDoModo.map(ficha => ficha.categoria).filter(Boolean),
  ])].filter(categoria => !categoriasExcluidas.includes(categoria))
    .sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
  const configCategoriasPreparo = configCategoriasDept?.preparos || {};
  const categoriasPreparoDisponiveis = [...new Set([
    ...(deptUrl === "bar" ? CATEGORIAS_PREPARO_BAR : CATEGORIAS_PREPARO_COZINHA),
    ...(Array.isArray(configCategoriasPreparo.adicionais) ? configCategoriasPreparo.adicionais : []),
    ...fichas.filter(ficha => !!ficha.eh_base).map(ficha => ficha.categoria).filter(Boolean),
  ])].filter(categoria => !(configCategoriasPreparo.excluidas || []).includes(categoria))
    .sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
  const configCategoriasPrincipais = configCategoriasDept?.principais || configCategoriasDept || {};
  const categoriasPrincipaisDisponiveis = [...new Set([
    ...(deptUrl === "bar" ? CATEGORIAS_BAR : CATEGORIAS_CARDAPIO),
    ...(Array.isArray(configCategoriasPrincipais.adicionais) ? configCategoriasPrincipais.adicionais : []),
    ...fichas.filter(ficha => !ficha.eh_base).map(ficha => ficha.categoria).filter(Boolean),
  ])].filter(categoria => !(configCategoriasPrincipais.excluidas || []).includes(categoria))
    .sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));

  const persistirCategorias = async (proximoModo) => {
    const temContextos = !!(configCategoriasDept?.principais || configCategoriasDept?.preparos);
    const deptNormalizado = temContextos
      ? configCategoriasDept
      : {
          principais: {
            adicionais: Array.isArray(configCategoriasDept.adicionais) ? configCategoriasDept.adicionais : [],
            excluidas: Array.isArray(configCategoriasDept.excluidas) ? configCategoriasDept.excluidas : [],
          },
          preparos: { adicionais: [], excluidas: [] },
        };
    const proximoDept = { ...deptNormalizado, [modoFicha]: proximoModo };
    const proximo = { ...categoriasConfig, [deptUrl]: proximoDept };
    setSalvandoCategoria(true);
    const { error } = await salvarCategoriasFichas(unidadeAtiva, proximo);
    setSalvandoCategoria(false);
    if (error) return alert("Não foi possível salvar as categorias: " + error);
    setCategoriasConfig(proximo);
    return true;
  };

  const criarCategoria = async () => {
    const nome = novaCategoria.trim();
    if (!nome) return;
    if (categoriasDisponiveis.some(item => item.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))) {
      return alert("Essa categoria já existe.");
    }
    const ok = await persistirCategorias({
      adicionais: [...categoriasAdicionais, nome],
      excluidas: categoriasExcluidas.filter(item => item !== nome),
    });
    if (ok) setNovaCategoria("");
  };

  const excluirCategoria = async (nome) => {
    const quantidade = fichasDoModo.filter(ficha => ficha.categoria === nome).length;
    const aviso = quantidade
      ? `A categoria "${nome}" tem ${quantidade} ficha(s). Ela será removida da lista, mas as fichas não serão apagadas. Continuar?`
      : `Excluir a categoria "${nome}"?`;
    if (!confirm(aviso)) return;
    const ok = await persistirCategorias({
      adicionais: categoriasAdicionais.filter(item => item !== nome),
      excluidas: [...new Set([...categoriasExcluidas, nome])],
    });
    if (ok && tipoFiltro === nome) setTipoFiltro(sentinelaDoModo(modoFicha));
  };

  const organizarFichaNaCategoria = async (ficha, categoria) => {
    const categoriaAnterior = ficha.categoria || "";
    setAlterandoCategoriaId(ficha.id);
    setFichas(lista => lista.map(item => item.id === ficha.id ? { ...item, categoria: categoria || null } : item));
    const { error } = await atualizarCategoriaFicha(ficha.id, categoria);
    setAlterandoCategoriaId("");
    if (error) {
      setFichas(lista => lista.map(item => item.id === ficha.id ? { ...item, categoria: categoriaAnterior || null } : item));
      alert("Não foi possível mudar a categoria: " + error);
    }
  };

  // Rendimento automático: sempre que os ingredientes mudam (e não estiver no
  // modo manual), o rendimento passa a ser o PESO SOMADO dos ingredientes, na
  // unidade padrão do setor: cozinha em kg e bar em litros.
  useEffect(() => {
    if (form && autoSoma && ingFicha.length > 0) {
      const est = rendimentoPelosIngredientes(ingFicha, form.departamento || deptUrl);
      if (est && est.totalG > 0) {
         // Mantém o peso da porção: antes ele era zerado aqui a cada mudança de
         // ingrediente — inclusive ao abrir a ficha —, e nunca ficava gravado.
         setForm(f => ({ ...f, rendimento_porcoes: String(est.valor), rendimento_unidade: est.unidade }));
      }
    }
  }, [ingFicha, autoSoma, form.departamento, deptUrl]);

  // Divisão do receituário: Pratos (prontos p/ cardápio) × Bases (bases
  // usadas dentro de outros pratos: molhos, massas, caldos...)
  const ordenarFichas = (a, b) => {
    return String(a.nome_receita || "").localeCompare(String(b.nome_receita || ""), "pt-BR", { sensitivity: "base" });
  };
  // Produto pronto (cerveja, refrigerante) não tem receita: é compra, não
  // receituário. Fica fora do receituário inteiro — quem cuida dele é o
  // cardápio e o estoque, não a ficha técnica.
  const ehAcimaDaMeta = (f) => {
    if (f.eh_base) return false;
    const peso = infoPesoFicha(f, fichas);
    const custoTotal = custoTotalDaFicha(f, fichas);
    const unR = String(f.rendimento_unidade || "porcao").toLowerCase();
    const rend = Number(f.rendimento_porcoes) || 0;
    const porcoes = (unR === "porcao" || unR === "un") ? rend : (peso?.porcoes || 0);
    const custoPorcao = porcoes > 0 ? custoTotal / porcoes : custoTotal;
    const prod = produtos.find(x => x.ficha_id === f.id || String(x.nome_produto || "").toLowerCase() === String(f.nome_receita || "").toLowerCase());
    const preco = (prod && Number(prod.preco_venda) > 0) ? Number(prod.preco_venda) : (Number(f.preco_venda) > 0 ? Number(f.preco_venda) : 0);
    const meta = Number(f.cmv_meta) || 30;
    if (preco <= 0) return false;
    const cmv = (custoPorcao / preco) * 100;
    return cmv > meta;
  };

  // `status` só existe depois da migração da ficha técnica. Ficha sem status
  // gravado conta como ativa, senão a listagem esvaziaria de uma vez.
  const statusDaFicha = (f) => String(f.status || "ativa").toLowerCase();

  const passaFiltro = (f) => {
    if (!f.eh_base && f.tipo_base === "produto_pronto") return false;
    if (filtroStatus === "ativas" && statusDaFicha(f) === "inativa") return false;
    if (filtroStatus === "inativas" && statusDaFicha(f) !== "inativa") return false;
    if (apenasAcimaMeta && !ehAcimaDaMeta(f)) return false;
    if (tipoFiltro === "Pratos principais" || tipoFiltro === "Pratos") return fichaDoModo(f, "principais");
    if (tipoFiltro === "Bases") return fichaDoModo(f, "preparos");
    if (tipoFiltro === "Porções") return fichaDoModo(f, "porcoes");
    return fichaDoModo(f, modoFicha) && (f.categoria || "") === tipoFiltro; // categoria específica
  };
  const filtradas = fichas
    .filter(f => (normalizarNome(f.nome_receita).includes(normalizarNome(busca)) || casaBusca([f.nome_receita, f.codigo, f.categoria], busca)) && passaFiltro(f))
    .sort(ordenarFichas);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const fichasPagina = filtradas.slice((pagina - 1) * porPagina, pagina * porPagina);
  const fichasSelecionadas = selecionadas.map(id => fichas.find(f => f.id === id)).filter(Boolean);
  const usuarioAuditoria = {
    unidadeId: unidadeAtiva,
    usuarioId: sessao?.id || sessao?.user?.id || null,
    usuarioNome: sessao?.nome || sessao?.user_metadata?.nome || sessao?.email || "Usuário do sistema",
    origem: "Ação em lote — fichas técnicas",
  };

  useEffect(() => { setPagina(1); }, [busca, tipoFiltro, porPagina, filtroStatus]);
  useEffect(() => {
    if (pagina > totalPaginas) setPagina(totalPaginas);
  }, [pagina, totalPaginas]);

  // Arrastar para reordenar: reposiciona o item arrastado antes do alvo e grava a ordem
  const reordenar = async (arrastadoId, alvoId) => {
    if (!podeEditarFichas) return;
    if (!arrastadoId || arrastadoId === alvoId) return;
    const ids = filtradas.map(f => f.id);
    const from = ids.indexOf(arrastadoId), to = ids.indexOf(alvoId);
    if (from < 0 || to < 0) return;
    const nova = [...ids];
    nova.splice(from, 1);
    nova.splice(to, 0, arrastadoId);
    const ordemMap = {};
    nova.forEach((id, i) => { ordemMap[id] = i; });
    setFichas(prev => prev.map(f => ordemMap[f.id] !== undefined ? { ...f, ordem: ordemMap[f.id] } : f));
    setDragId(null);
    for (const id of nova) await atualizarOrdemFicha(id, ordemMap[id]);
  };

  const abrirNova = () => {
    if (!podeEditarFichas) return;
    setRendMiudo(true); // rendimento sempre em g/ml (dono, 01/12/2026: "sempre por grama, nunca por quilo")
    const criandoPreparo = modoFicha === "preparos";
    const categoriaInicial = criandoPreparo
      ? (deptUrl === "bar" ? CATEGORIAS_PREPARO_BAR[0] : CATEGORIAS_PREPARO_COZINHA[0])
      : "";
    setForm({ id: null, codigo: "", versao: "", responsavel: "", tempo_coccao: "", padrao_montagem: "", departamento: deptUrl, nome_receita: "", categoria: categoriaInicial, rendimento_porcoes: "1", modo_preparo: "", eh_base: criandoPreparo, produto_pronto: false, porcao: modoFicha === "porcoes", tipo_base: criandoPreparo ? "pre" : modoFicha === "porcoes" ? "porcao" : null, rendimento_unidade: unidadePadraoDepartamento(deptUrl), peso_porcao_g: "", imagem: "", tempo_preparo: "", validade_dias: "", observacoes: "", metodo_bar: "", preco_venda: "", cmv_meta: 30 });
    setIngFicha([]);
    setFichaEmbalagens([]);
    setNovaEmbalagem({ nome: "", custo: "" });
    setAutoSoma(true);
    setCalcQtd("");
    setIaExplicacao("");
    setModalNovo(true);
  };

  // Plano Grátis: até 5 fichas técnicas (decisão do dono, 14/11/2026). A 6ª
  // leva ao checkout. Conta no banco, por unidade; sem plano registrado, livre.
  const assinaturaPlano = useMinhaAssinatura(sessao);
  const dentroDoLimiteDeFichas = async () => {
    const plano = planoPorId(assinaturaPlano?.plano);
    if (!plano || plano.limites?.fichas == null) return true;
    const { count, error } = await clienteSupabaseLimite
      .from("fichas_tecnicas").select("id", { count: "exact", head: true }).eq("unidade_id", unidadeAtiva);
    if (error) return true; // sem contagem não se bloqueia o cadastro
    if (podeCriarFicha(plano.id, count || 0)) return true;
    router.push(linkCheckout("/dashboard/operacao/fichas"));
    return false;
  };

  const abrirOpcaoNovo = async () => {
    if (!(await dentroDoLimiteDeFichas())) return;
    if (modoFicha === "preparos" || modoFicha === "porcoes") return abrirNova();
    setModalEscolhaNovo(true);
  };

  const salvarTitulosEmLote = async () => {
    const existentes = new Set(fichas.map(ficha => normalizarNome(ficha.nome_receita)));
    const vistos = new Set();
    const titulos = String(titulosLote || "")
      .split(/\r?\n|;/)
      .map(titulo => titulo.trim())
      .filter(titulo => {
        const chave = normalizarNome(titulo);
        if (!chave || existentes.has(chave) || vistos.has(chave)) return false;
        vistos.add(chave);
        return true;
      });
    if (!titulos.length) return alert("Digite ao menos um título novo, usando uma linha para cada prato.");

    setSalvandoTitulosLote(true);
    const falhas = [];
    let criados = 0;
    for (const titulo of titulos) {
      const resultado = await salvarFicha({
        unidade_id: unidadeAtiva,
        departamento: deptUrl,
        nome_receita: titulo,
        categoria: null,
        rendimento_porcoes: 1,
        rendimento_unidade: unidadePadraoDepartamento(deptUrl),
        peso_porcao_g: null,
        modo_preparo: "",
        eh_base: false,
        tipo_base: null,
        cmv_meta: 30,
        imagem: null,
        tempo_preparo: null,
        validade_dias: null,
        observacoes: null,
        metodo_bar: null,
      }, []);
      if (resultado.error) falhas.push(`${titulo}: ${resultado.error}`);
      else criados++;
    }
    setSalvandoTitulosLote(false);
    if (criados > 0) {
      setModalTitulosLote(false);
      setTitulosLote("");
      setModoFicha("principais");
      setTipoFiltro("Pratos principais");
      setMensagemLote(`${criados} ${criados === 1 ? "título criado" : "títulos criados"}. Agora abra Editar em cada ficha para completar os dados.`);
      await carregar();
    }
    if (falhas.length) alert(`Alguns títulos não foram criados:\n\n${falhas.join("\n")}`);
  };

  const abrirEditar = (ficha) => {
    if (!podeEditarFichas) return;
    setRendMiudo(true); // rendimento sempre em g/ml (dono, 01/12/2026)
    setAutoSoma(false);
    const produtoFicha = produtos.find(x => x.ficha_id === ficha.id || String(x.nome_produto || "").toLowerCase() === String(ficha.nome_receita || "").toLowerCase());
    setForm({
       id: ficha.id,
       codigo: ficha.codigo || "",
       versao: ficha.versao || "",
       responsavel: ficha.responsavel || "",
       tempo_coccao: ficha.tempo_coccao != null ? String(ficha.tempo_coccao) : "",
       padrao_montagem: ficha.padrao_montagem || "",
       departamento: ficha.departamento,
       nome_receita: ficha.nome_receita,
       categoria: ficha.departamento === "bar" && ficha.eh_base ? categoriaPreparoBar(ficha) : (ficha.categoria || ""),
       // O editor trabalha em kg/L (e grava assim). Ficha antiga em g/ml abria
       // "150" com unidade g e o resumo dizia "Rende 0.15 g · 1 kg custa
       // R$ 60.000,00" (dono, 28/11/2026): converte ao abrir.
       ...(() => {
          const u = String(ficha.rendimento_unidade || "").toLowerCase();
          const v = ficha.rendimento_porcoes != null ? Number(ficha.rendimento_porcoes) : null;
          if ((u === "g" || u === "ml") && v != null) return { rendimento_porcoes: String(+(v / 1000).toFixed(6)), rendimento_unidade: u === "g" ? "kg" : "l" };
          return { rendimento_porcoes: v != null ? String(ficha.rendimento_porcoes) : "1", rendimento_unidade: ficha.rendimento_unidade || (ficha.departamento === "bar" ? "l" : "kg") };
       })(),
       modo_preparo: ficha.modo_preparo || "",
       eh_base: !!ficha.eh_base,
       tipo_base: ficha.tipo_base || "pre",
       produto_pronto: ficha.tipo_base === "produto_pronto",
       porcao: ficha.tipo_base === "porcao",
       peso_porcao_g: ficha.peso_porcao_g || "",
       imagem: ficha.imagem || "",
       tempo_preparo: ficha.tempo_preparo != null ? String(ficha.tempo_preparo) : "",
       validade_dias: ficha.validade_dias != null ? String(ficha.validade_dias) : "",
       observacoes: ficha.observacoes || "", 
       metodo_bar: ficha.metodo_bar || "",
       cmv_meta: ficha.cmv_meta != null ? Number(ficha.cmv_meta) : 30,
       preco_venda: (() => {
          return (produtoFicha && Number(produtoFicha.preco_venda) > 0) ? String(produtoFicha.preco_venda) : (ficha.preco_venda && Number(ficha.preco_venda) > 0 ? String(ficha.preco_venda) : "");
       })(),
       custo_embalagem: ficha.custo_embalagem != null ? String(ficha.custo_embalagem) : "",
       taxa_maquininha: ficha.taxa_maquininha != null ? String(ficha.taxa_maquininha) : (produtoFicha?.taxa_cartao != null ? String(produtoFicha.taxa_cartao) : ""),
       imposto_pct: ficha.imposto_pct != null ? String(ficha.imposto_pct) : (produtoFicha?.aliquota_imposto != null ? String(produtoFicha.aliquota_imposto) : "")
    });
    setCalcQtd("");
    // Reconstrói os ingredientes: cada um é um INSUMO ou uma BASE (sub-ficha).
    const mapIng = (ficha.fichas_ingredientes || []).map(fi => {
       if (fi.subficha_id) {
          const base = fichas.find(x => x.id === fi.subficha_id);
          return {
             chave: fi.subficha_id, tipo: "base", subficha_id: fi.subficha_id,
             nome: base?.nome_receita || "Base",
             unidade: base?.rendimento_unidade || "un",
             custo_unitario: base ? custoUnitBase(base, fichas) : 0,
             quantidade: fi.quantidade,
             fator: Number(fi.fator_correcao) || 0,
             modo: getSub(base?.rendimento_unidade) ? "sub" : "base",
          };
       }
       const unBase = unidadeNormalizada(fi.insumos.unidade_medida) || String(fi.insumos.unidade_medida || "un").toLowerCase();
       const custoNorm = custoUnitEfetivo(fi.insumos);
       const qtdBase = converterParaBase(fi.quantidade || 0, fi.insumos.unidade_medida, unBase);
       return {
          chave: fi.insumos.id, tipo: "insumo", insumo_id: fi.insumos.id,
          nome: fi.insumos.nome, unidade: unBase, unidade_insumo: fi.insumos.unidade_medida || unBase,
          custo_unitario: custoNorm, quantidade: qtdBase,
          // Perda vem do cadastro do ingrediente; cai no FC legado se não houver.
          // 15% de perda vira fator +17,65% (custo ÷ 0,85), não +15%.
          fator: fatorCorrecaoDoItem(fi.insumos, fi.fator_correcao),
          perda_pct: fi.insumos.empanado ? 0 : rendimentoDoInsumo(fi.insumos).perdaPct,
          empanado: !!fi.insumos.empanado,
          peso_medio_g: fi.insumos.peso_medio_g || null,
          peso_un_g: pesosDoInsumo(fi.insumos).unidadeG, porcao_g: pesosDoInsumo(fi.insumos).porcaoG,
          modo: modoInicial(qtdBase, modosDeLancamento({ unidade: unBase, unidadeG: pesosDoInsumo(fi.insumos).unidadeG, porcaoG: pesosDoInsumo(fi.insumos).porcaoG })),
       };
    });
    setIngFicha(mapIng);
    setFichaEmbalagens(Array.isArray(produtoFicha?.embalagens) ? produtoFicha.embalagens.map(item => ({ embalagem_id: item.embalagem_id, qtd: Number(item.qtd) || 1 })) : []);
    setNovaEmbalagem({ nome: "", custo: "" });
    setIaExplicacao("");
    setModalNovo(true);
  };

  // ── Histórico de custos da ficha aberta em visualização ──
  const custoAtualDaFicha = (ficha) => {
    const custoTotal = custoTotalDaFicha(ficha, fichas);
    const peso = infoPesoFicha(ficha, fichas);
    const unR = String(ficha.rendimento_unidade || "porcao").toLowerCase();
    const rend = Number(ficha.rendimento_porcoes) || 0;
    const porcoes = (unR === "porcao" || unR === "un") ? rend : (peso?.porcoes || 0);
    const custoPorcao = porcoes > 0 ? custoTotal / porcoes : custoTotal;
    return { custoTotal, custoPorcao };
  };
  const carregarHistoricoCusto = async (ficha) => {
    if (!ficha) return;
    setHistStatus("carregando");
    const { data, error } = await fetchHistoricoCustoFicha(unidadeAtiva, ficha.id);
    if (error === "sem_tabela") { setHistCustos([]); setHistStatus("sem_tabela"); return; }
    setHistCustos(data || []);
    setHistStatus("ok");
  };
  const registrarCustoAtual = async (ficha, origem = "manual") => {
    if (!ficha) return;
    setRegistrandoCusto(true);
    const { custoTotal, custoPorcao } = custoAtualDaFicha(ficha);
    const r = await registrarCustoFicha({
      unidadeId: unidadeAtiva, fichaId: ficha.id, custoTotal, custoPorcao, origem,
      usuarioNome: sessao?.nome || sessao?.user?.email || "",
    });
    setRegistrandoCusto(false);
    if (r.error === "sem_tabela") { setHistStatus("sem_tabela"); return; }
    await carregarHistoricoCusto(ficha);
  };
  useEffect(() => {
    if (fichaView) carregarHistoricoCusto(fichaView);
    else { setHistCustos([]); setHistStatus("idle"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaView]);
  // Semeia o custo atual de todas as fichas (primeiro ponto do histórico).
  const registrarCustoTodasFichas = async () => {
    const alvo = fichas.filter(f => !f.eh_base && f.tipo_base !== "produto_pronto");
    if (!alvo.length) return alert("Nenhuma ficha para registrar.");
    if (!confirm(`Registrar o custo atual de ${alvo.length} ficha(s) no histórico?`)) return;
    setSemeandoCustos(true);
    let ok = 0, pulados = 0, semTabela = false;
    for (const fc of alvo) {
      const { custoTotal, custoPorcao } = custoAtualDaFicha(fc);
      const r = await registrarCustoFicha({
        unidadeId: unidadeAtiva, fichaId: fc.id, custoTotal, custoPorcao,
        origem: "manual", usuarioNome: sessao?.nome || sessao?.user?.email || "",
      });
      if (r.error === "sem_tabela") { semTabela = true; break; }
      if (r.pulado) pulados++; else ok++;
    }
    setSemeandoCustos(false);
    if (semTabela) return alert("A tabela de histórico ainda não existe. Rode a migração db/migracao_ficha_custo_historico.sql no Supabase.");
    if (fichaView) await carregarHistoricoCusto(fichaView);
    alert(`Histórico atualizado.\n\n· ${ok} ponto(s) registrado(s)\n· ${pulados} sem mudança (já estavam no histórico)`);
  };

  // Custo considera o Fator de Correção (%) do item: bruta = líquida × (1 + fc)
  const calcularCustoTotal = (ingredientesLista) => {
    return ingredientesLista.reduce((acc, ing) => acc + (ing.custo_unitario * ing.quantidade * (1 + (Number(ing.fator) || 0) / 100)), 0);
  };

  const numeroPorcoesFormulario = () => {
    const rendimento = Number(String(form.rendimento_porcoes || "").replace(",", ".")) || 0;
    const unidade = String(form.rendimento_unidade || "porcao").toLowerCase();
    if (unidade === "porcao" || unidade === "un") return rendimento;
    const pesoPorcao = Number(form.peso_porcao_g) || 0;
    const pesoTotal = pesoTotalDaFicha(rendimento, unidade, pesoPorcao);
    return pesoPorcao > 0 && pesoTotal > 0 ? pesoTotal / pesoPorcao : rendimento;
  };

  const custoEmbalagensPorPorcao = () => fichaEmbalagens.reduce((total, item) => {
    const embalagem = embalagensEstoque.find(emb => String(emb.id) === String(item.embalagem_id));
    return total + (Number(embalagem?.preco_unitario) || 0) * (Number(item.qtd) || 0);
  }, 0);

  const custoTotalFormulario = (ingredientesLista = ingFicha) => {
    const porcoes = Math.max(1, numeroPorcoesFormulario());
    return calcularCustoTotal(ingredientesLista) + custoEmbalagensPorPorcao() * porcoes;
  };

  const alternarEmbalagemFicha = (embalagemId) => {
    setFichaEmbalagens(lista => lista.some(item => String(item.embalagem_id) === String(embalagemId))
      ? lista.filter(item => String(item.embalagem_id) !== String(embalagemId))
      : [...lista, { embalagem_id: embalagemId, qtd: 1 }]);
  };

  const alterarQuantidadeEmbalagem = (embalagemId, qtd) => {
    setFichaEmbalagens(lista => lista.map(item => String(item.embalagem_id) === String(embalagemId)
      ? { ...item, qtd: Math.max(0.01, Number(qtd) || 1) }
      : item));
  };

  // Escolhe do cadastro de Embalagens: "novo:<insumoId>" cria o vínculo com o
  // estoque (operacao_embalagens ligada ao insumo) e já põe na ficha.
  const escolherEmbalagem = async (valor) => {
    if (!String(valor).startsWith("novo:")) { alternarEmbalagemFicha(valor); return; }
    const ins = embalagensCat.find(i => String(i.id) === String(valor).slice(5));
    if (!ins) return;
    const preco = (Number(ins.custo_compra) || 0) / (Number(ins.tamanho_embalagem) > 0 ? Number(ins.tamanho_embalagem) : 1);
    setSalvandoEmbalagem(true);
    const resultado = await salvarEmbalagem(unidadeAtiva, {
      nome: ins.nome, categoria: ins.categoria || "Embalagens", departamento: deptUrl || "cozinha",
      quantidade_atual: 0, quantidade_minima: 0, preco_unitario: preco, insumo_id: ins.id,
    });
    setSalvandoEmbalagem(false);
    if (resultado.error || !resultado.data) return alert("Não deu para adicionar a embalagem: " + (resultado.error?.message || resultado.error || "tente de novo"));
    const criada = { ...resultado.data, preco_unitario: preco, preco_do_cadastro: preco > 0 };
    setEmbalagensEstoque(lista => [...lista, criada].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    setFichaEmbalagens(lista => [...lista, { embalagem_id: criada.id, qtd: 1 }]);
  };

  const cadastrarEmbalagemDaFicha = async () => {
    const nome = novaEmbalagem.nome.trim();
    const custo = Number(String(novaEmbalagem.custo || "").replace(",", "."));
    if (!nome) return alert("Informe o nome da embalagem.");
    if (!Number.isFinite(custo) || custo < 0) return alert("Informe um custo valido.");
    setSalvandoEmbalagem(true);
    const resultado = await salvarEmbalagem(unidadeAtiva, {
      nome, categoria: "Embalagens de fichas", departamento: deptUrl,
      quantidade_atual: 0, quantidade_minima: 0, preco_unitario: custo,
    });
    setSalvandoEmbalagem(false);
    if (resultado.error) return alert("Erro ao cadastrar embalagem: " + (resultado.error.message || resultado.error));
    const criada = resultado.data;
    setEmbalagensEstoque(lista => [...lista, criada].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    setFichaEmbalagens(lista => [...lista, { embalagem_id: criada.id, qtd: 1 }]);
    setNovaEmbalagem({ nome: "", custo: "" });
  };

  // Adiciona insumo ou base. `valor` = "insumo:<id>" ou "base:<id>"
  // Constrói um item de ingFicha a partir de "insumo:<id>" ou "base:<id>"
  const construirIng = (valor, quantidade = 0) => {
    const [tipo, id] = valor.split(":");
    if (tipo === "base") {
       const base = fichas.find(f => f.id === id);
       if (!base) return null;
       return {
          chave: base.id, tipo: "base", subficha_id: base.id,
          nome: base.nome_receita, unidade: base.rendimento_unidade || "un",
          custo_unitario: custoUnitBase(base, fichas), quantidade,
          modo: getSub(base.rendimento_unidade) ? "sub" : "base",
       };
    }
    const insumoDb = insumosAtivos.find(i => i.id === id) || embalagensCat.find(i => i.id === id);
    if (!insumoDb) return null;
    const unBase = unidadeNormalizada(insumoDb.unidade_medida) || String(insumoDb.unidade_medida || "un").toLowerCase();
    const custoNorm = custoUnitEfetivo(insumoDb);
    return {
       chave: insumoDb.id, tipo: "insumo", insumo_id: insumoDb.id,
       nome: insumoDb.nome, unidade: unBase, unidade_insumo: insumoDb.unidade_medida || unBase,
       custo_unitario: custoNorm, quantidade,
       peso_medio_g: insumoDb.peso_medio_g || null,
       // Lançar por unidade ou porção (pesos do cadastro do ingrediente).
       peso_un_g: pesosDoInsumo(insumoDb).unidadeG, porcao_g: pesosDoInsumo(insumoDb).porcaoG,
       // Perda vem do cadastro do ingrediente (regra em custo-rendimento.mjs).
       // Empanado: fator 0, o custo por kg final já tem perda e empanamento.
       fator: fatorCorrecaoDoItem(insumoDb, 0),
       perda_pct: insumoDb.empanado ? 0 : rendimentoDoInsumo(insumoDb).perdaPct,
       empanado: !!insumoDb.empanado,
       modo: getSub(unBase) ? "sub" : "base",
    };
  };

  // Digitar é mais rápido do que rolar uma lista com centenas de opções.
  const opcoesIngrediente = useMemo(() => [
    ...insumosAtivos.map(i => ({ valor: `insumo:${i.id}`, nome: i.nome, detalhe: i.unidade_medida, tipo: "Insumo" })),
    ...basesDisponiveis.map(b => ({ valor: `base:${b.id}`, nome: b.nome_receita, detalhe: b.rendimento_unidade, tipo: "Receita" })),
    ...embalagensCat.map(i => ({ valor: `insumo:${i.id}`, nome: i.nome, detalhe: i.unidade_medida, tipo: "Embalagem" })),
  ], [insumosAtivos, basesDisponiveis, embalagensCat]);

  const sugestoesIngrediente = useMemo(() => {
    const termo = normalizarNome(buscaIng);
    if (!termo) return [];
    return opcoesIngrediente.filter(o => normalizarNome(o.nome).includes(termo)).slice(0, 8);
  }, [buscaIng, opcoesIngrediente]);

  const addIngrediente = (valor) => {
    if (!valor) return;
    const [, id] = valor.split(":");
    if (ingFicha.find(i => i.chave === id)) return; // já existe
    const novo = construirIng(valor, 0);
    if (!novo) return;
    setAutoSoma(true);
    setIngFicha([...ingFicha, novo]);
    setBuscaIng("");
  };

  // Recebe a quantidade JÁ em unidade-base (a conversão acontece no onChange do input)
  const updateQtd = (chave, qtdBase) => {
    setAutoSoma(true);
    setIngFicha(lista => lista.map(i => i.chave === chave ? { ...i, quantidade: Number(qtdBase) || 0 } : i));
  };

  const toggleModo = (chave) => {
    setAutoSoma(true);
    setIngFicha(lista => lista.map(i => {
      if (i.chave !== chave) return i;
      // Ingrediente: kg → g → unidade → porção (as que existirem). Base: kg ⇄ g.
      if (i.tipo !== "insumo") return { ...i, modo: i.modo === 'sub' ? 'base' : 'sub' };
      const ids = modosDeLancamento({ unidade: i.unidade, unidadeG: i.peso_un_g, porcaoG: i.porcao_g }).map(m => m.id);
      return { ...i, modo: ids[(ids.indexOf(i.modo) + 1) % ids.length] };
    }));
  };

  // Fator de correção (%) do item — a bruta é calculada e o custo acompanha
  const updateFator = (chave, fator) => {
    setIngFicha(lista => lista.map(i => i.chave === chave ? { ...i, fator: Number(fator) || 0 } : i));
  };

  const removeIngrediente = (chave) => {
    setAutoSoma(true);
    setIngFicha(lista => lista.filter(i => i.chave !== chave));
  };

  // Confirma a substituição do ingrediente-alvo por outro cadastrado (mantém a qtd)
  const confirmarSubstituicao = () => {
    const alvo = substituirAlvo;
    if (!alvo || !substitutoValor) return;
    const [, novoId] = substitutoValor.split(":");
    if (novoId === alvo.chave) { fecharSubstituicao(); return; }
    const novo = construirIng(substitutoValor, alvo.quantidade || 0);
    if (!novo) return;
    setAutoSoma(true);
    setIngFicha(lista => {
      // Se o substituto já está na ficha, apenas remove o alvo (evita duplicar)
      if (lista.find(i => i.chave === novo.chave)) return lista.filter(i => i.chave !== alvo.chave);
      return lista.map(i => i.chave === alvo.chave ? novo : i);
    });
    fecharSubstituicao();
  };

  // Só remover (sem substituir)
  const soRemover = () => {
    if (substituirAlvo) removeIngrediente(substituirAlvo.chave);
    fecharSubstituicao();
  };

  const fecharSubstituicao = () => { setSubstituirAlvo(null); setSubstitutoValor(""); };

  // Escala os ingredientes de uma ficha por um fator (simulação de rendimento)
  const linhasSimuladas = (f, factor) => {
    const SUB = { kg: { s: "g", fa: 1000 }, l: { s: "ml", fa: 1000 } };
    const fmt = (qtd, un) => {
      const c = SUB[String(un || "").toLowerCase()];
      return c ? `${(+(qtd * c.fa)).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} ${c.s}`
        : `${(+qtd.toFixed(3)).toLocaleString("pt-BR")} ${String(un || "").toUpperCase()}`;
    };
    return (f.fichas_ingredientes || []).map(fi => {
      let nome = "", unidade = "", custoU = 0;
      if (fi.insumos) { nome = fi.insumos.nome; unidade = fi.insumos.unidade_medida; custoU = fi.insumos.custo_unitario || 0; }
      else if (fi.subficha_id) { const base = fichas.find(x => x.id === fi.subficha_id); nome = base ? base.nome_receita : "Base"; unidade = base?.rendimento_unidade || "un"; custoU = base ? custoUnitBase(base, fichas) : 0; }
      const qtd = (Number(fi.quantidade) || 0) * factor;
      return { nome, qtdFmt: fmt(qtd, unidade), custo: qtd * custoU };
    });
  };

  const imprimirSimulacao = (f, factor, alvoTxt) => {
    const win = window.open("", "_blank");
    if (!win) return alert("Habilite pop-ups para imprimir.");
    const linhas = linhasSimuladas(f, factor);
    const rows = linhas.map(l => `<tr><td>${l.nome}</td><td style="text-align:right;font-weight:bold">${l.qtdFmt}</td></tr>`).join("");
    win.document.write(comFecharImpressao(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Simulação — ${f.nome_receita}</title>
      <style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;padding:24px;max-width:620px;margin:0 auto}
      .tag{font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#64748b;font-weight:bold}
      h1{font-size:34px;margin:6px 0}.meta{font-size:20px;font-weight:bold;color:#0f172a;margin-bottom:16px}
      table{width:100%;border-collapse:collapse;font-size:22px}td{padding:12px 6px;border-bottom:2px solid #e2e8f0;font-weight:600}
      @media print{@page{margin:14mm}}</style></head><body>
      <div class="tag">Simulação de Rendimento</div><h1>${f.nome_receita}</h1>
      <div class="meta">Para produzir: ${alvoTxt}</div>
      <table><tbody>${rows || '<tr><td>Sem ingredientes.</td></tr>'}</tbody></table>
      </body></html>`));
    win.document.close();
    setTimeout(() => win.print(), 400);
  };

  const handleSalvar = async (criarOutra = false) => {
    if (!podeEditarFichas) return;
    if (salvandoFicha) return;
    if(!form.nome_receita.trim()) return alert("Digite o nome da receita");
    {
      // Sem dois pratos, drinks ou bases com o mesmo nome no setor (dono, 24/11/2026)
      const original = form.id ? fichas.find((f) => f.id === form.id)?.nome_receita : null;
      const mesmoSetor = fichas.filter((f) => f.ativo !== false && (f.departamento || "cozinha") === (form.departamento || "cozinha"));
      const igual = nomeRepetido(form.nome_receita, mesmoSetor, { idAtual: form.id || null, nomeOriginal: original, campo: "nome_receita" });
      if (igual) return alert(`Já existe "${igual.nome_receita}". Use outro nome ou edite a ficha que já existe.`);
    }
    // Só o nome já salva (dono, 30/11/2026): sem ingrediente, a receita fica
    // pendente e o rendimento vale 1 até ela entrar.
    const soONome = !ingFicha.some(i => i.quantidade > 0) && !form.produto_pronto;
    if(!form.rendimento_porcoes && !soONome) return alert("Digite o rendimento");
    const unidadeRendimento = unidadePadraoDepartamento(form.departamento);
    const precoVendaNum = Number(String(form.preco_venda ?? "").replace(",", ".")) || 0;

    // Filtra ingredientes que estão com qtd = 0
    const ingValidos = ingFicha.filter(i => i.quantidade > 0);
    // quantidade no editor = kg/L; no banco = unidade do cadastro do insumo (g → ×1000)
    const unidadeDoInsumo = i => i.unidade_insumo || insumosAtivos.find(x => x.id === i.insumo_id)?.unidade_medida || i.unidade;
    const qtdParaGravar = i => (i.tipo === "insumo" ? quantidadeParaGravar(i.quantidade, unidadeDoInsumo(i)) : i.quantidade);
    if(soONome && !window.confirm(`Salvar "${form.nome_receita}" só com o nome? A receita fica pendente e você põe quando quiser.`)) return;

    setSalvandoFicha(true);
    try {
      const erro = await salvarFicha(
         {
            id: form.id,
            unidade_id: unidadeAtiva,
            codigo: form.codigo || null,
            versao: form.versao || "1.0",
            responsavel: form.responsavel || null,
            tempo_coccao: form.tempo_coccao ? Number(form.tempo_coccao) : null,
            padrao_montagem: form.padrao_montagem || null,
            departamento: form.departamento,
            nome_receita: form.nome_receita,
            categoria: form.categoria || null,
            rendimento_porcoes: Number(form.rendimento_porcoes) || 1,
            modo_preparo: form.eh_base ? form.modo_preparo : "",
            eh_base: !!form.eh_base,
            tipo_base: tipoBaseDoForm(form),
            cmv_meta: form.cmv_meta != null && form.cmv_meta !== "" ? Number(form.cmv_meta) : 30,
            preco_venda: precoVendaNum,
            rendimento_unidade: unidadeRendimento,
            peso_porcao_g: form.peso_porcao_g ? Number(form.peso_porcao_g) : null,
            imagem: form.imagem || null,
            tempo_preparo: form.tempo_preparo ? Number(form.tempo_preparo) : null,
            validade_dias: form.validade_dias ? Number(form.validade_dias) : null,
            observacoes: form.observacoes || null,
            // Coluna nova: salvarFicha remove sozinha se a migração ainda não rodou.
            metodo_bar: (form.departamento === "bar" && !form.eh_base && form.metodo_bar) ? form.metodo_bar : null,
            custo_embalagem: form.custo_embalagem != null && form.custo_embalagem !== "" ? Number(String(form.custo_embalagem).replace(",", ".")) : null,
            taxa_maquininha: form.taxa_maquininha != null && form.taxa_maquininha !== "" ? Number(String(form.taxa_maquininha).replace(",", ".")) : null,
            imposto_pct: form.imposto_pct != null && form.imposto_pct !== "" ? Number(String(form.imposto_pct).replace(",", ".")) : null
         },
         ingValidos.map(i => ({
            insumo_id: i.tipo === "insumo" ? i.insumo_id : null,
            subficha_id: i.tipo === "base" ? i.subficha_id : null,
            quantidade: qtdParaGravar(i),
            fator_correcao: Number(i.fator) || 0
         }))
      );

      if(erro?.error) return alert("Erro ao salvar: " + erro.error);

      const fichaIdSalva = form.id || erro?.id;

      // PREÇO DE VENDA sincroniza com o produto do cardápio interno.
      //
      // Tem de acontecer ANTES de recarregar a lista. O card mostra o preço do
      // produto do Cardápio; antes esta gravação vinha DEPOIS do carregar(), a
      // lista era relida com o preço antigo e o novo só aparecia com F5.
      if (!form.eh_base && fichaIdSalva) {
        try {
          const nome = form.nome_receita.trim();
          const { data: prodsAtu } = await fetchProdutos(unidadeAtiva, form.departamento);
          const prodExistente = (prodsAtu || []).find(p =>
            p.ficha_id === fichaIdSalva || (p.nome_produto || "").toLowerCase() === nome.toLowerCase()
          );
          let resultadoCardapio;
          if (prodExistente) {
            resultadoCardapio = await salvarProduto({
               id: prodExistente.id, 
               ficha_id: fichaIdSalva, 
               preco_venda: precoVendaNum, 
               embalagens: fichaEmbalagens,
               taxa_cartao: form.taxa_maquininha != null && form.taxa_maquininha !== "" ? Number(String(form.taxa_maquininha).replace(",", ".")) : null,
               aliquota_imposto: form.imposto_pct != null && form.imposto_pct !== "" ? Number(String(form.imposto_pct).replace(",", ".")) : null
            });
          } else {
            const ehBarDept = form.departamento === "bar";
            resultadoCardapio = await salvarProduto({
              unidade_id: unidadeAtiva,
              ficha_id: fichaIdSalva,
              nome_produto: nome,
              preco_venda: precoVendaNum,
              embalagens: fichaEmbalagens,
              taxa_cartao: form.taxa_maquininha != null && form.taxa_maquininha !== "" ? Number(String(form.taxa_maquininha).replace(",", ".")) : null,
              aliquota_imposto: form.imposto_pct != null && form.imposto_pct !== "" ? Number(String(form.imposto_pct).replace(",", ".")) : null,
              categoria: ehBarDept ? (form.produto_pronto ? (form.categoria || "Outros produtos prontos") : "Drinks") : "Pratos Principais",
              departamento: form.departamento,
              observacoes: "Criado automaticamente pela Ficha Técnica.",
            }, unidadeAtiva);
          }
          // O preço que a tela mostra é o do Cardápio: se ele não gravou, a
          // pessoa precisa saber — senão parece que o salvar "não pegou".
          if (resultadoCardapio?.error) {
            alert(`A ficha foi salva, mas o preço de venda não chegou ao Cardápio: ${resultadoCardapio.error}`);
          } else {
            // Gravou: o card já mostra o preço novo, antes mesmo da releitura.
            setProdutos(lista => produtosComPrecoSalvo(lista, {
              produtoId: prodExistente?.id || resultadoCardapio?.id || null,
              fichaId: fichaIdSalva, nome, preco: precoVendaNum,
            }));
          }
        } catch { /* sincronização de preço não bloqueia o salvar */ }
      }

      if (form.eh_base && fichaIdSalva) {
        const custoUnitarioPreparo = calcularCustoTotal(ingValidos) / Math.max(1, Number(form.rendimento_porcoes) || 1);
        const estoquePreparo = await garantirFichaNoEstoquePreparo({
          unidadeId: unidadeAtiva,
          ficha: { ...form, id: fichaIdSalva },
          departamento: form.departamento,
          custoUnitario: custoUnitarioPreparo,
        });
        if (estoquePreparo.error) alert(`A ficha foi salva, mas não entrou no estoque de preparos: ${estoquePreparo.error}`);
      }

      if (!criarOutra) setModalNovo(false);
      rascunhoFicha.descartar();
      if (fichaIdSalva) {
        setForm(f => ({ ...f, id: fichaIdSalva }));
        setFichas(fichasAntigas => {
          const existe = fichasAntigas.some(f => f.id === fichaIdSalva);
          const novaFichaObjeto = {
            id: fichaIdSalva,
            unidade_id: unidadeAtiva,
            codigo: form.codigo || null,
            versao: form.versao || "1.0",
            responsavel: form.responsavel || null,
            tempo_coccao: form.tempo_coccao ? Number(form.tempo_coccao) : null,
            padrao_montagem: form.padrao_montagem || null,
            departamento: form.departamento,
            nome_receita: form.nome_receita,
            categoria: form.categoria || null,
            rendimento_porcoes: Number(form.rendimento_porcoes),
            modo_preparo: form.eh_base ? form.modo_preparo : "",
            eh_base: !!form.eh_base,
            tipo_base: tipoBaseDoForm(form),
            cmv_meta: form.cmv_meta != null && form.cmv_meta !== "" ? Number(form.cmv_meta) : 30,
            preco_venda: precoVendaNum,
            rendimento_unidade: unidadeRendimento,
            peso_porcao_g: form.peso_porcao_g ? Number(form.peso_porcao_g) : null,
            imagem: form.imagem || null,
            metodo_bar: (form.departamento === "bar" && !form.eh_base && form.metodo_bar) ? form.metodo_bar : null,
            custo_embalagem: form.custo_embalagem != null && form.custo_embalagem !== "" ? Number(String(form.custo_embalagem).replace(",", ".")) : null,
            taxa_maquininha: form.taxa_maquininha != null && form.taxa_maquininha !== "" ? Number(String(form.taxa_maquininha).replace(",", ".")) : null,
            imposto_pct: form.imposto_pct != null && form.imposto_pct !== "" ? Number(String(form.imposto_pct).replace(",", ".")) : null,
            fichas_ingredientes: ingValidos.map(i => ({
               ficha_id: fichaIdSalva,
               insumo_id: i.insumo_id || null,
               subficha_id: i.subficha_id || null,
               quantidade: qtdParaGravar(i),
               insumos: i.insumo_id ? insumosAtivos.find(x => x.id === i.insumo_id) : null
            })),
          };
          return existe ? fichasAntigas.map(f => f.id === fichaIdSalva ? { ...f, ...novaFichaObjeto } : f) : [novaFichaObjeto, ...fichasAntigas];
        });
      }
      // Relê fichas, ingredientes e produtos do banco (sem piscar a lista):
      // é o que garante que o card mostra o que ficou gravado.
      await carregar({ silencioso: true });

      // As embalagens usadas na receita entram no estoque de Embalagens do setor.
      if (fichaIdSalva) {
        try {
          const dept = (form.departamento || deptUrl || "cozinha").toLowerCase();
          const { data: estoques } = await fetchEstoques(unidadeAtiva);
          const acharEstoque = (slug) => (estoques || []).find(e => String(e.slug || "").toLowerCase() === slug);

          const estoqueEmb = acharEstoque(dept === "bar" ? "embalagens-bar" : "embalagens-cozinha");
          if (estoqueEmb) {
            const idsEmbalagem = new Set(embalagensCat.map(e => e.id));
            for (const item of ingValidos) {
              if (item.tipo !== "insumo" || !idsEmbalagem.has(item.insumo_id)) continue;
              await vincularItemEstoque({
                unidadeId: unidadeAtiva, estoqueId: estoqueEmb.id,
                insumoId: item.insumo_id, custoUnitario: item.custo_unitario,
              });
            }
          }
        } catch { /* integração com estoque é acessória: nunca derruba o salvar */ }
      }

      // Registra um retrato do custo no histórico (não bloqueia o salvar).
      if (fichaIdSalva && !form.produto_pronto) {
        const custoTotalS = custoTotalFormulario(ingValidos);
        const unRs = String(form.rendimento_unidade || "porcao").toLowerCase();
        const rendS = Number(form.rendimento_porcoes) || 0;
        const pesoPorcaoS = Number(form.peso_porcao_g) || 0;
        const pesoTotalS = pesoTotalDaFicha(rendS, unRs, pesoPorcaoS);
        const porcS = (unRs === "porcao" || unRs === "un") ? rendS : (pesoPorcaoS > 0 && pesoTotalS > 0 ? pesoTotalS / pesoPorcaoS : rendS);
        const custoPorcaoS = porcS > 0 ? custoTotalS / porcS : custoTotalS;
        registrarCustoFicha({
          unidadeId: unidadeAtiva, fichaId: fichaIdSalva, custoTotal: custoTotalS, custoPorcao: custoPorcaoS,
          origem: "edicao_ficha", usuarioNome: sessao?.nome || sessao?.user?.email || "",
        }).catch(() => {});
      }

    } catch (errGlobal) {
      console.error("[handleSalvar] Erro ao salvar ficha:", errGlobal);
    } finally {
      setSalvandoFicha(false);
    }

    // "Salvar e criar outra": limpa o formulário e continua no modal
    if (criarOutra) {
      setForm({ id: null, departamento: form.departamento, nome_receita: "", categoria: "", rendimento_porcoes: "1", modo_preparo: "", eh_base: false, produto_pronto: false, tipo_base: null, rendimento_unidade: unidadePadraoDepartamento(form.departamento), peso_porcao_g: "", imagem: "", tempo_preparo: "", validade_dias: "", observacoes: "", metodo_bar: "", preco_venda: "", cmv_meta: 30 });
      setIngFicha([]);
      setFichaEmbalagens([]);
      setNovaEmbalagem({ nome: "", custo: "" });
      setAutoSoma(true);
      setIaExplicacao("");
    }
  };

  const toggleSelecionarTodas = () => {
    if (selecionadas.length === filtradas.length && filtradas.length > 0) {
      setSelecionadas([]);
    } else {
      setSelecionadas(filtradas.map(f => f.id));
    }
  };

  const toggleSelecionar = (id) => {
    setSelecionadas(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const selecionarPaginaLote = () => {
    setSelecionadas(prev => [...new Set([...prev, ...fichasPagina.map(f => f.id)])]);
  };

  const selecionarResultadoLote = () => {
    setSelecionadas(prev => [...new Set([...prev, ...filtradas.map(f => f.id)])]);
  };

  const limparSelecaoLote = () => setSelecionadas([]);

  // Base usada em outras fichas: pergunta antes (tirar de todas ou trocar) (dono, 24/11/2026)
  const [emUso, setEmUso] = useState(null);
  const excluirImediatamente = async (lista = fichasSelecionadas, jaConferido = false) => {
    if (!podeEditarFichas) return;
    if (!lista.length) return;
    if (!jaConferido) {
      const ids = lista.map((f) => f.id);
      const { porId, error } = await usosEmFichas("subficha_id", ids);
      if (!error) {
        // uso dentro do próprio lote não conta (as duas saem juntas)
        const usos = Object.fromEntries(Object.entries(porId).map(([id, us]) => [id, us.filter((u) => !ids.includes(u.ficha_id))]));
        if (Object.values(usos).some((us) => us.length)) { setEmUso({ lista, usos }); return; }
      }
    }
    setProcessandoLote(true);
    setMensagemLote("");
    setErroLote("");
    let resposta = await excluirFichasLote(lista, usuarioAuditoria);
    let arquivada = false;
    // Se houver histórico ou outra receita ligada, preserva os registros e
    // arquiva a ficha. Para o usuário ela desaparece da lista no mesmo clique.
    if (resposta.error) {
      resposta = await inativarFichasLote(lista, usuarioAuditoria);
      arquivada = !resposta.error;
    }
    setProcessandoLote(false);
    if (resposta.error) return setErroLote(`Não foi possível excluir: ${resposta.error}`);
    setSelecionadas(prev => prev.filter(id => !lista.some(f => f.id === id)));
    setAcoesCardAberto("");
    setMensagemLote(arquivada
      ? `${lista.length} ficha(s) removida(s) da lista; o histórico vinculado foi preservado.`
      : `${lista.length} ficha(s) excluída(s) definitivamente.`);
    await carregar();
    window.setTimeout(() => setMensagemLote(""), 3500);
  };

  // Excluir ficha ou base de qualquer lugar (lista, ficha aberta, celular),
  // sempre com confirmação (dono, 25/11/2026). Base usada em outras fichas
  // ainda passa pela pergunta "tirar de todas ou trocar" (emUso).
  const pedirExclusao = async (lista = fichasSelecionadas) => {
    if (!podeEditarFichas || !lista.length) return false;
    const nome = lista.length === 1 ? `"${lista[0].nome_receita}"` : `${lista.length} fichas`;
    const tipo = lista.length === 1 ? (lista[0].eh_base ? "a base" : "a ficha") : "";
    if (!confirm(`Excluir ${tipo ? `${tipo} ` : ""}${nome}?\n\nSe ela estiver em outras fichas, o sistema pergunta se tira de todas ou troca por outra. Se tiver histórico, ela some da lista e o histórico fica guardado.`)) return false;
    await excluirImediatamente(lista);
    return true;
  };

  const duplicarFichasSelecionadas = async () => {
    if (!fichasSelecionadas.length || !confirm(`Duplicar ${fichasSelecionadas.length} ficha(s) selecionada(s)?`)) return;
    setProcessandoLote(true);
    const nomes = new Set(fichas.map(f => String(f.nome_receita || "").toLocaleLowerCase("pt-BR")));
    const criadas = [];
    for (const origem of fichasSelecionadas) {
      let indice = 1;
      let nome = `${origem.nome_receita} (cópia)`;
      while (nomes.has(nome.toLocaleLowerCase("pt-BR"))) {
        indice += 1;
        nome = `${origem.nome_receita} (cópia ${indice})`;
      }
      nomes.add(nome.toLocaleLowerCase("pt-BR"));
      const { id, created_at, updated_at, fichas_ingredientes, ativo, ...campos } = origem;
      const ingredientes = (fichas_ingredientes || []).map(item => ({
        insumo_id: item.insumo_id || item.insumos?.id || null,
        subficha_id: item.subficha_id || null,
        quantidade: item.quantidade,
        fator_correcao: item.fator_correcao || 0,
      }));
      const resultado = await salvarFicha({ ...campos, nome_receita: nome, ativo: true }, ingredientes);
      if (!resultado.error) criadas.push({ id: resultado.id, nome_receita: nome });
    }
    await registrarAuditoriaFichas({
      ...usuarioAuditoria,
      acao: "duplicacao",
      fichas: criadas,
      detalhes: { originais: fichasSelecionadas.map(f => f.id) },
    });
    setProcessandoLote(false);
    setSelecionadas([]);
    setMensagemLote(`${criadas.length} cópia(s) criada(s) sem alterar as fichas originais.`);
    await carregar();
    window.setTimeout(() => setMensagemLote(""), 3500);
  };

  const abrirPreviaImpressao = (modo, lista = fichasSelecionadas) => {
    if (!lista.length) return;
    // Busca em lote; a prévia abre na hora e o conteúdo novo entra quando chega.
    setComplementosImpressao({});
    fetchComplementosDeFichas(lista.map(f => f.id))
      .then(r => setComplementosImpressao(r.data || {}))
      .catch(() => setComplementosImpressao({}));
    const livroAutomatico = modo === "livro" || lista.length >= 6;
    const modelo = modo === "livro" ? "livro" : "operacional";
    setOrdemPersonalizada(lista.map(f => f.id));
    setConfigImpressao({
      ordem: "selecao", formato: "a4-retrato", modelo,
      foto: true, ingredientes: true,
      custos: false, preco: false, cmv: false, margem: false,
      preparo: true, montagem: false, observacoes: false,
      responsaveis: false, atualizacao: false,
      codigo: true, equipamentos: true, armazenamento: true, alergenicos: true,
      capa: livroAutomatico, indice: livroAutomatico, livro: livroAutomatico,
    });
    setModalImpressao({ modo, lista });
  };

  const moverFichaNaPrevia = (id, direcao) => {
    setOrdemPersonalizada(atual => {
      const proxima = [...atual];
      const indice = proxima.indexOf(id);
      const destino = indice + direcao;
      if (indice < 0 || destino < 0 || destino >= proxima.length) return atual;
      [proxima[indice], proxima[destino]] = [proxima[destino], proxima[indice]];
      return proxima;
    });
    setConfigImpressao(atual => ({ ...atual, ordem: "personalizada" }));
  };

  const listaOrdenadaPrevia = () => ordenarFichasDocumento(
    modalImpressao?.lista || [],
    configImpressao?.ordem,
    ordemPersonalizada,
  );

  const gerarDocumentoConfigurado = async (acao) => {
    try {
      const lista = listaOrdenadaPrevia();
      if (!lista.length) return alert("Nenhuma ficha técnica selecionada.");
      const html = montarHtmlFichas(lista, configImpressao);
      if (acao === "pdf") {
        baixarPdfDeHtml(html, configImpressao?.livro ? "livro-de-fichas" : "fichas-tecnicas");
      } else {
        const win = window.open("", "_blank");
        if (!win) return alert("O navegador bloqueou a janela pop-up. Habilite os pop-ups para visualizar ou imprimir.");
        win.document.write(comFecharImpressao(html));
        win.document.close();
        setTimeout(() => win.print(), 800);
      }
      await registrarAuditoriaFichas({
        ...usuarioAuditoria,
        acao: configImpressao?.livro ? "livro" : acao === "pdf" ? "pdf" : "impressao",
        fichas: lista,
        detalhes: configImpressao,
      });
    } catch (err) {
      console.error("Erro ao gerar documento:", err);
      alert("Ocorreu um erro ao gerar o documento: " + (err?.message || err));
    }
  };

  const salvarModeloImpressao = () => {
    try {
      localStorage.setItem("hefisto_modelo_impressao_fichas", JSON.stringify(configImpressao));
      alert("Modelo de impressão salvo com sucesso!");
    } catch {
      alert("Não foi possível salvar o modelo de impressão.");
    }
  };

  const imprimirLivroSelecionadas = () => {
    if (selecionadas.length === 0) return;
    const fichasParaImprimir = fichas.filter(f => selecionadas.includes(f.id));
    imprimirFichas(fichasParaImprimir);
  };

  const imprimirFicha = (f) => {
    imprimirFichas([f]);
  };

  const imprimirFichas = (listaDeFichas, opcoes = {}) => {
    const html = montarHtmlFichas(listaDeFichas, opcoes);
    const win = window.open('', '_blank');
    if(!win) return alert("Habilite pop-ups para imprimir a ficha.");
    win.document.write(comFecharImpressao(html));
    win.document.close();
    setTimeout(() => win.print(), 800);
  };

  // PDF de verdade (download direto) — a ficha avulsa ou o Livro completo.
  const baixarPdfFichas = async (listaDeFichas, nomeArquivo) => {
    if (!listaDeFichas || !listaDeFichas.length) return alert("Nenhuma ficha técnica selecionada.");
    let win = null;
    try { win = window.open("", "_blank", "width=900,height=1000"); } catch { win = null; }
    if (win) {
      win.document.write("<!DOCTYPE html><html><head><title>Gerando PDF...</title></head><body style='font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;color:#64748b;background:#f8fafc'><h3>Gerando PDF, aguarde um instante...</h3></body></html>");
    }

    try {
      let complementos = complementosImpressao;
      try {
        const res = await fetchComplementosDeFichas(listaDeFichas.map(f => f.id));
        if (res?.data) {
          complementos = res.data;
          setComplementosImpressao(res.data);
        }
      } catch (e) {
        console.error("Erro ao carregar complementos:", e);
      }
      const nome = nomeArquivo || (listaDeFichas.length === 1
        ? (listaDeFichas[0].nome_receita || "ficha-tecnica")
        : "livro-de-receitas");
      baixarPdfDeHtml(montarHtmlFichas(listaDeFichas, { complementos }), nome, { windowRef: win });
    } catch (err) {
      if (win) win.close();
      alert("Ocorreu um erro ao gerar o PDF: " + (err?.message || err));
    }
  };

  const montarHtmlFichas = (listaDeFichas, opcoes = {}) => {
    const SUB = { kg: { s: 'g', fa: 1000 }, l: { s: 'ml', fa: 1000 } };
    const fmtQtd = (qtd, un) => {
       const c = SUB[String(un || '').toLowerCase()];
       return c ? `${(+(qtd * c.fa)).toLocaleString('pt-BR')} ${c.s}` : `${qtd} ${String(un || '').toUpperCase()}`;
    };
    
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const fmtDataBR = (d) => { if (!d) return '—'; const dt = new Date(d); return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('pt-BR'); };
    const incluir = (campo, padrao = true) => opcoes[campo] === undefined ? padrao : !!opcoes[campo];
    const paginaPaisagem = opcoes.formato === "a4-paisagem";

    let conteudoHTML = `
       <!DOCTYPE html><html><head><meta charset="utf-8"/><title>Livro de Receitas</title>
       <style>
          *{margin:0;padding:0;box-sizing:border-box}
          body{font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,Arial,sans-serif;color:#1e293b;background:#ffffff;padding:10mm;max-width:840px;margin:0 auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}
          
          .ficha{page-break-inside:avoid;margin-bottom:24px;background:#ffffff;border:1.5px solid #5b2418;border-radius:0;overflow:hidden}
          .quebra{page-break-after:always}
          
          /* TOP HEADER */
          .header-top{display:grid;grid-template-columns:220px 1fr 240px;gap:12px;padding:12px 14px;align-items:center;background:#ffffff;border-bottom:1px solid #d3d3d3}
          .header-brand{display:flex;flex-direction:column;justify-content:center}
          .brand-logo-text{font-family:'Playfair Display','Georgia',serif;font-size:24px;font-weight:900;color:#5b2418;line-height:1}
          .brand-sub-text{font-size:9px;font-weight:800;letter-spacing:3px;color:#5b2418;text-transform:uppercase;margin-top:2px}
          
          .header-title-box{display:flex;flex-direction:column;justify-content:center;border-left:1px solid #d3d3d3;padding-left:14px}
          .header-main-title{font-size:18px;font-weight:900;letter-spacing:1px;color:#0f172a;text-transform:uppercase}
          .header-sub-title{font-size:10px;font-weight:800;letter-spacing:3px;color:#64748b;text-transform:uppercase;margin-top:1px}
          
          .meta-table{width:100%;border-collapse:collapse;font-size:10.5px;border:1px solid #cbd5e1}
          .meta-table td{padding:4px 7px;border:1px solid #cbd5e1;color:#334155}
          .meta-table td.lbl{font-weight:800;color:#475569;background:#f8fafc;width:40%;text-transform:uppercase;font-size:9.5px;letter-spacing:0.5px}
          .meta-table td.val{font-weight:700;color:#0f172a}
          
          /* DISH NAME BANNER */
          .banner-nome{padding:10px 14px;color:#ffffff;font-weight:900;text-transform:uppercase;letter-spacing:1px}
          .banner-nome h1{font-size:20px;font-weight:900;margin:0;letter-spacing:1.5px}
          
          .banner-cozinha-prato{background-color:#5b2418}
          .banner-cozinha-base{background-color:#78350f}
          .banner-bar-prato{background-color:#0f172a}
          .banner-bar-base{background-color:#581c87}
          
          /* FOTO + DADOS GERAIS */
          .grid-foto-info{display:grid;grid-template-columns:220px 1fr;gap:14px;padding:12px 14px}
          .foto-box{width:100%;height:180px;object-fit:cover;border:1px solid #cbd5e1;background:#f1f5f9}
          .foto-vazia-box{width:100%;height:180px;border:1px dashed #cbd5e1;background:#f8fafc;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:11px;font-weight:800;text-transform:uppercase}
          
          .tbl-geral{width:100%;border-collapse:collapse;font-size:11px;border:1px solid #cbd5e1}
          .tbl-geral td{padding:5.5px 8px;border:1px solid #cbd5e1}
          .tbl-geral td.lbl{font-weight:800;color:#475569;background:#f8fafc;width:40%;text-transform:uppercase;font-size:9.5px;letter-spacing:0.5px}
          .tbl-geral td.val{font-weight:700;color:#0f172a}
          
          /* SECTION BLOCKS & BANNERS */
          .sec-block{margin:0 14px 12px}
          .sec-banner{padding:6px 10px;color:#ffffff;font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:1.5px}
          
          .tbl-dados{width:100%;border-collapse:collapse;font-size:11px;border:1px solid #cbd5e1}
          .tbl-dados th{background:#f8fafc;padding:6px 8px;border:1px solid #cbd5e1;font-size:9.5px;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:#475569;text-align:left}
          .tbl-dados td{padding:6px 8px;border:1px solid #cbd5e1;color:#1e293b}
          .tbl-dados td.lbl{font-weight:800;color:#475569;background:#f8fafc;font-size:9.5px;text-transform:uppercase;letter-spacing:0.5px}
          .tbl-dados td.val{font-weight:600;color:#0f172a}
          
          /* 2-COLUMN GRIDS */
          .grid-2col{display:grid;grid-template-columns:1fr 1fr;gap:14px;padding:0 14px 12px}
          .grid-2col .sec-block{margin:0}
          
          .box-text-content{border:1px solid #cbd5e1;padding:8px 10px;font-size:11px;line-height:1.45;color:#334155;background:#ffffff}
          
          /* FOOTER DELICADO */
          .footer-delicado{display:flex;align-items:center;justify-content:center;gap:14px;padding:12px 14px;margin-top:8px}
          .footer-line-left,.footer-line-right{flex:1;height:1px;background:#cbd5e1}
          .footer-text{font-size:9px;font-weight:900;letter-spacing:3px;text-transform:uppercase;color:#64748b}
          
          @media print{
            @page{size:A4 ${paginaPaisagem ? "landscape" : "portrait"};margin:8mm}
            body{padding:0}
            .ficha{box-shadow:none;border-color:#5b2418}
          }
          .capa{height:88vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;page-break-after:always}
          .capa h1{font-size:44px;margin-bottom:14px;color:#0f172a;font-weight:900}
          .capa p{font-size:16px;color:#64748b;font-weight:600}
          
          .pagina-livro{page-break-after:always;display:flex;flex-direction:column;height:252mm;overflow:hidden;margin-bottom:0}
          .pagina-livro:last-child{page-break-after:auto}
          .conteudo-pg{flex:1;min-height:0}
          .rodape-livro{margin-top:auto;padding:8px 0 0;border-top:1px solid #cbd5e1;display:flex;justify-content:space-between;font-size:10px;color:#64748b;font-weight:800;text-transform:uppercase;letter-spacing:1px}
          
          .indice{page-break-after:always;min-height:252mm;display:flex;flex-direction:column;padding:10px 0}
          .indice h1{font-size:24px;text-transform:uppercase;letter-spacing:3px;margin-bottom:16px;border-bottom:3px solid #0f172a;padding-bottom:8px;font-weight:900}
          .ind-sec{font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:2px;color:#0f172a;margin:14px 0 6px;padding-bottom:2px;border-bottom:1px solid #e2e8f0}
          .ind-item{display:flex;align-items:baseline;gap:6px;font-size:12.5px;font-weight:600;padding:3px 0;color:#334155}
          .ind-item .pontos{flex:1;border-bottom:2px dotted #cbd5e1}
          .ind-item .pg{font-weight:900;color:#0f172a}
       </style></head><body>
    `;

    const ORDEM_SECOES = ['Empanamentos', 'Salmouras e Marinadas', 'Molhos', 'Xaropes', 'Espumas', 'Geleias', 'Mixes e Infusões', 'Receitas', 'Preparos', 'Sobremesas', 'Sucos'];
    const secaoDe = (f) => {
      const nome = String(f.nome_receita || '').toLowerCase();
      const cat = String(f.categoria || '').toLowerCase();
      if (cat.includes('empan') || nome.includes('empan')) return 'Empanamentos';
      if (cat.includes('salmoura') || cat.includes('marinad') || nome.includes('salmoura') || nome.includes('marinad')) return 'Salmouras e Marinadas';
      if (nome.includes('xarope') || cat.includes('xarope')) return 'Xaropes';
      if (nome.includes('espuma') || cat.includes('espuma')) return 'Espumas';
      if (nome.includes('geleia') || nome.includes('geléia') || cat.includes('geleia')) return 'Geleias';
      if (cat.includes('mix') || cat.includes('infus') || nome.includes('infusão') || nome.includes('infusao')) return 'Mixes e Infusões';
      if (nome.includes('molho') || cat.includes('molho')) return 'Molhos';
      if (f.eh_base) return 'Receitas';
      if (cat === 'sobremesas') return 'Sobremesas';
      if (cat === 'sucos') return 'Sucos';
      return 'Preparos';
    };
    const ehLivro = !opcoes.duasPorFolha && (!!opcoes.livro || listaDeFichas.length >= 6);
    const lista = [...listaDeFichas];

    const dados = lista.map((f) => {
      const rendimentoSetor = rendimentoPadronizado(f);
      const rendimentoSetorTexto = textoRendimentoPadronizado(f);

      const rowsIngredientes = (f.fichas_ingredientes || []).map(fi => {
         let nome = '', unidade = '', obs = '—';
         if (fi.insumos) {
            nome = fi.insumos.nome;
            unidade = fi.insumos.unidade_medida || '';
            if (fi.insumos.marca) obs = fi.insumos.marca;
         } else if (fi.subficha_id) {
            const base = fichas.find(x => x.id === fi.subficha_id);
            nome = base ? base.nome_receita : 'Base excluída';
            unidade = base?.rendimento_unidade || 'un';
            obs = 'Base / Base';
         }
         return `<tr>
            <td style="font-weight:700">${esc(nome)}</td>
            <td>${esc(String(unidade || '').toLowerCase())}</td>
            <td style="font-weight:700">${fmtQtd(fi.quantidade, unidade)}</td>
            <td style="color:#64748b">${esc(obs)}</td>
         </tr>`;
      }).join('');

      const extra = (opcoes?.complementos && opcoes.complementos[f.id]) || (typeof complementosImpressao !== "undefined" && complementosImpressao && complementosImpressao[f.id]) || {};
      const etapasNovas = extra.etapas || [];

      let passosRows = '';
      if (etapasNovas.length > 0) {
        passosRows = etapasNovas.map((e, i) => `
          <tr>
            <td style="width:30px;text-align:center;font-weight:900;background:#f8fafc">${i + 1}</td>
            <td style="width:160px;font-weight:800;color:#0f172a">${esc(e.titulo || `Etapa ${i + 1}`)}</td>
            <td style="color:#334155">${esc(e.instrucao || "")}${e.tempo_min ? ` <i style="color:#64748b;font-size:11px">(${e.tempo_min} min)</i>` : ''}</td>
          </tr>
        `).join('');
      } else {
        const passos = String(f.modo_preparo || '')
           .split(/\r?\n+/).map(s => s.trim().replace(/^\d+[.)-]\s*/, '')).filter(Boolean);
        passosRows = passos.length
           ? passos.map((s, i) => {
               let tit = `Etapa ${i + 1}`;
               let txt = s;
               if (s.includes(":")) {
                 const pts = s.split(":");
                 tit = pts[0].trim();
                 txt = pts.slice(1).join(":").trim();
               } else if (s.includes(" - ")) {
                 const pts = s.split(" - ");
                 tit = pts[0].trim();
                 txt = pts.slice(1).join(" - ").trim();
               }
               return `<tr>
                 <td style="width:30px;text-align:center;font-weight:900;background:#f8fafc">${i + 1}</td>
                 <td style="width:160px;font-weight:800;color:#0f172a">${esc(tit)}</td>
                 <td style="color:#334155">${esc(txt)}</td>
               </tr>`;
             }).join('')
           : `<tr><td colspan="3" style="color:#94a3b8;padding:10px">Não informado.</td></tr>`;
      }

      const montagemPassosExtra = (extra.montagem && extra.montagem.length > 0)
        ? extra.montagem
        : (f.montagem_passos || []);

      let montagemRows = '';
      if (montagemPassosExtra.length > 0) {
        montagemRows = montagemPassosExtra.map((m, i) => `
          <tr>
            <td style="width:30px;text-align:center;font-weight:900;background:#f8fafc">${i + 1}</td>
            <td style="color:#0f172a;font-weight:700" colspan="2">${esc(m.descricao || m)}</td>
          </tr>
        `).join('');
      } else {
        montagemRows = passosRows;
      }

      const arm = extra.armazenamento;
      const validadesArm = arm ? [
        arm.validade_refrigerado_dias ? `Refrigerado: ${esc(String(arm.validade_refrigerado_dias))} dias` : "",
        arm.validade_congelado_dias ? `Congelado: ${esc(String(arm.validade_congelado_dias))} dias` : "",
        arm.validade_apos_aberto_dias ? `Após aberto: ${esc(String(arm.validade_apos_aberto_dias))} dias` : "",
        arm.validade_apos_preparo_horas ? `Após preparo: ${esc(String(arm.validade_apos_preparo_horas))} h` : "",
      ].filter(Boolean) : [];

      const blocoArmazenamentoLinhas = `
         <tr><td class="lbl" style="width:45%">Forma & Recipiente</td><td class="val">${esc([arm?.forma, arm?.recipiente].filter(Boolean).join(" · ") || '—')}</td></tr>
         <tr><td class="lbl">Local & Validade</td><td class="val">${esc(arm?.local_armazenamento || "")}${validadesArm.length ? (arm?.local_armazenamento ? " · " : "") + validadesArm.join(" · ") : (arm?.local_armazenamento ? "" : "—")}</td></tr>
         <tr><td class="lbl">Observações</td><td class="val">${esc(arm?.observacoes || '—')}</td></tr>
      `;

      const dept = String(f.departamento || '').toLowerCase();
      const isBar = dept === 'bar';
      const ehBase = !!f.eh_base;
      const deptLabel = isBar ? 'Bar' : 'Cozinha';

      let bannerClass = 'banner-cozinha-prato';
      if (isBar) {
        bannerClass = ehBase ? 'banner-bar-base' : 'banner-bar-prato';
      } else {
        bannerClass = ehBase ? 'banner-cozinha-base' : 'banner-cozinha-prato';
      }

      const equipamentosList = (extra.equipamentos || []).map(x => x.nome).filter(Boolean);
      const blocoEquipamentos = `
         <div class="sec-block">
            <div class="sec-banner ${bannerClass}">EQUIPAMENTOS E UTENSÍLIOS</div>
            <div class="box-text-content">
               ${equipamentosList.length ? esc(equipamentosList.join(", ")) : '—'}
            </div>
         </div>
      `;

      const alergsList = (extra.alergenicos || []).map(x => x.alergenico).filter(Boolean);
      const blocoAlergenicos = `
         <div class="sec-block" style="margin-top:10px">
            <div class="sec-banner ${bannerClass}">ALERGÊNICOS</div>
            <div class="box-text-content">
               ${alergsList.length ? `<b>Contém:</b> ${esc(alergsList.join(", ").toLowerCase())}.` : '<b>Contém:</b> Não declarado.'}
               ${f.alergenicos_pode_conter ? `<br/><b>Pode conter:</b> ${esc(f.alergenicos_pode_conter)}` : ''}
            </div>
         </div>
      `;

      const custoFicha = custoTotalDaFicha(f, fichas);
      const infoPeso = infoPesoFicha(f, fichas);
      const porcoesFicha = (() => {
        const un = String(f.rendimento_unidade || "").toLowerCase();
        const rend = Number(f.rendimento_porcoes) || 0;
        return (un === "porcao" || un === "un") ? rend : (infoPeso?.porcoes || 0);
      })();
      const custoPorcaoFicha = porcoesFicha > 0 ? custoFicha / porcoesFicha : custoFicha;
      const precoFicha = Number(f.preco_venda) || 0;
      const cmvFicha = precoFicha > 0 ? (custoPorcaoFicha / precoFicha) * 100 : null;

      const blocoCustosTabela = podeVerCustos ? `
         <div class="sec-block">
            <div class="sec-banner ${bannerClass}">CUSTO DA RECEITA (POR UNIDADE)</div>
            <table class="tbl-dados">
               <tr><td class="lbl" style="width:60%">Custo dos ingredientes</td><td class="val">${fmtBRL(custoPorcaoFicha)}</td></tr>
               <tr><td class="lbl">Custo de embalagem</td><td class="val">R$ 0,00</td></tr>
               <tr><td class="lbl" style="font-weight:800;color:#0f172a">Custo total</td><td class="val" style="font-weight:900;color:#0f172a">${fmtBRL(custoPorcaoFicha)}</td></tr>
               ${precoFicha > 0 ? `<tr><td class="lbl" style="font-weight:800;color:#0f172a">Preço de venda sugerido</td><td class="val" style="font-weight:900;color:#0f172a">${fmtBRL(precoFicha)}</td></tr>` : ''}
               ${cmvFicha !== null ? `<tr><td class="lbl" style="font-weight:800;color:#0f172a">CMV</td><td class="val" style="font-weight:900;color:#0f172a">${cmvFicha.toFixed(1).replace(".", ",")}%</td></tr>` : ''}
            </table>
         </div>
      ` : '';

      const foto = incluir("foto") && f.imagem
         ? `<img src="data:image/jpeg;base64,${f.imagem}" class="foto-box" />`
         : "";

      const codigoVal = f.codigo || `FT-${String(f.id || '').slice(0, 4).toUpperCase()}`;
      const versaoVal = f.versao || '1.0';
      const respVal = f.responsavel || deptLabel;
      const dataVal = fmtDataBR(f.updated_at || f.created_at);
      const pesoFinalTexto = f.peso_porcao_g ? `${f.peso_porcao_g} g` : '—';

      const corpo = `
         <!-- TOP HEADER -->
         <div class="header-top">
            <div class="header-brand">
               <div class="brand-logo-text">Seldeestrela</div>
               <div class="brand-sub-text">RESTAURANTE AMAZÔNICO</div>
            </div>
            <div class="header-title-box">
               <div class="header-main-title">FICHA TÉCNICA</div>
               <div class="header-sub-title">LIVRO DE RECEITAS</div>
            </div>
            <div class="header-meta">
               <table class="meta-table">
                  <tr><td class="lbl">CÓDIGO</td><td class="val">${esc(codigoVal)}</td></tr>
                  <tr><td class="lbl">VERSÃO</td><td class="val">${esc(versaoVal)}</td></tr>
                  <tr><td class="lbl">DATA</td><td class="val">${esc(dataVal)}</td></tr>
                  <tr><td class="lbl">RESPONSÁVEL</td><td class="val">${esc(respVal)}</td></tr>
               </table>
            </div>
         </div>

         <!-- BANNER COM NOME DO PRATO -->
         <div class="banner-nome ${bannerClass}">
            <h1>${esc(f.nome_receita)}</h1>
         </div>

         <!-- FOTO + INFORMAÇÕES GERAIS -->
         <div class="grid-foto-info">
            <div>
               ${foto}
            </div>
            <div>
               <table class="tbl-geral">
                  <tr><td class="lbl">CATEGORIA</td><td class="val">${esc(f.categoria || (isBar ? 'Bar' : 'Cozinha'))}</td></tr>
                  <tr><td class="lbl">RENDIMENTO</td><td class="val">${rendimentoSetor.valor > 0 ? rendimentoSetorTexto : '—'}</td></tr>
                  <tr><td class="lbl">TEMPO DE PREPARO</td><td class="val">${f.tempo_preparo != null && f.tempo_preparo !== '' ? esc(String(f.tempo_preparo)) + ' minutos' : '—'}</td></tr>
                  <tr><td class="lbl">TEMPO DE COCÇÃO</td><td class="val">${f.tempo_coccao != null && f.tempo_coccao !== '' ? esc(String(f.tempo_coccao)) + ' minutos' : '—'}</td></tr>
                  ${f.guarnicao ? `<tr><td class="lbl">GUARNIÇÃO</td><td class="val" style="font-weight:800;color:#0f172a">${esc(f.guarnicao)}</td></tr>` : ''}
                  <tr><td class="lbl">PESO FINAL (aprox.)</td><td class="val">${esc(pesoFinalTexto)}</td></tr>
                  <tr><td class="lbl">SETOR</td><td class="val">${esc(deptLabel)}</td></tr>
               </table>
            </div>
         </div>

         <!-- BANNER E TABELA DE INGREDIENTES -->
         ${incluir("ingredientes") ? `
         <div class="sec-block">
            <div class="sec-banner ${bannerClass}">INGREDIENTES</div>
            <table class="tbl-dados">
               <thead>
                  <tr>
                     <th style="width:35%">INGREDIENTE</th>
                     <th style="width:15%">UNIDADE</th>
                     <th style="width:20%">QUANTIDADE</th>
                     <th style="width:30%">OBSERVAÇÃO</th>
                  </tr>
               </thead>
               <tbody>
                  ${rowsIngredientes || '<tr><td colspan="4" style="text-align:center">Sem ingredientes cadastrados.</td></tr>'}
               </tbody>
            </table>
         </div>` : ""}

         <!-- BANNER MONTAGEM DO PRATO OU MODO DE PREPARO -->
         ${incluir("preparo") ? `
         <div class="sec-block">
            <div class="sec-banner ${bannerClass}">${ehBase ? "MODO DE PREPARO" : (isBar ? "MONTAGEM NO COPO" : "MONTAGEM DO PRATO")}</div>
            <table class="tbl-dados">
               <tbody>
                  ${ehBase ? passosRows : montagemRows}
               </tbody>
            </table>
         </div>` : ""}

         ${!ehBase && f.guarnicao ? `
         <div class="sec-block" style="margin-top:10px">
            <div class="sec-banner ${bannerClass}">GUARNIÇÃO / ACOMPANHAMENTO</div>
            <div class="box-text-content" style="font-weight:800;color:#0f172a">
               ${esc(f.guarnicao)}
            </div>
         </div>` : ""}

         <!-- 2 COLUNAS: ARMAZENAMENTO vs EQUIPAMENTOS & ALERGÊNICOS -->
         <div class="grid-2col">
            <div>
               <div class="sec-block">
                  <div class="sec-banner ${bannerClass}">ARMAZENAMENTO E VALIDADE</div>
                  <table class="tbl-dados">
                     ${blocoArmazenamentoLinhas}
                  </table>
               </div>
            </div>
            <div>
               ${blocoEquipamentos}
               ${blocoAlergenicos}
            </div>
         </div>

         <!-- 2 COLUNAS: CUSTO DA RECEITA vs INFORMAÇÕES ADICIONAIS -->
         <div class="grid-2col">
            <div>
               ${blocoCustosTabela}
            </div>
            <div>
               <div class="sec-block">
                  <div class="sec-banner ${bannerClass}">INFORMAÇÕES ADICIONAIS</div>
                  <table class="tbl-dados">
                     <tr><td class="lbl" style="width:45%">Padrão de montagem</td><td class="val">${esc(f.padrao_montagem || 'Conforme foto')}</td></tr>
                     <tr><td class="lbl">Observações</td><td class="val">${esc(f.observacoes || '—')}</td></tr>
                  </table>
               </div>
            </div>
         </div>

         <!-- FOOTER DELICADO SEM BARRA ESCURA -->
         <div class="footer-delicado">
            <div class="footer-line-left"></div>
            <div class="footer-text">RESTAURANTE AMAZÔNICO</div>
            <div class="footer-line-right"></div>
         </div>
      `;

      const score = (f.imagem ? 80 : 38) + 34 + (f.fichas_ingredientes || []).length * 7 + 10 + (passosRows ? 30 : 0);
      return { f, corpo, score, secao: ehLivro ? secaoDe(f) : '' };
    });

    if (ehLivro) {
      // Distribui: duas receitas PEQUENAS da mesma seção dividem a página;
      // as demais ganham página inteira (e o script comprime se estourar).
      const paginasLivro = [];
      // Empacota até 4 receitas curtas da mesma seção por página (cards de
      // preparo rápido); as maiores ficam sozinhas e o script comprime.
      let i = 0;
      while (i < dados.length) {
        const pg = [dados[i]];
        let soma = dados[i].score;
        let j = i + 1;
        while (j < dados.length && pg.length < 4 && dados[j].secao === dados[i].secao && (soma + dados[j].score + 14 * pg.length) <= 226) {
          soma += dados[j].score;
          pg.push(dados[j]);
          j++;
        }
        paginasLivro.push(pg);
        i = j;
      }
      const paginasIniciais = (incluir("capa", true) ? 1 : 0) + (incluir("indice", true) ? 1 : 0);
      const paginaPorFicha = {};
      paginasLivro.forEach((pg, pi) => pg.forEach(x => { paginaPorFicha[x.f.id] = pi + paginasIniciais + 1; }));

      if (incluir("capa", true)) conteudoHTML += `
         <div class="capa">
           <div style="margin-bottom:26px">${logoSeldeestrelaSVG(70)}</div>
           <h1>Livro de Receitas</h1>
           <p>${lista.length} receitas catalogadas</p>
           <p style="margin-top:8px;font-size:15px">${esc(unidadeInfo?.nome || "")}</p>
           <p style="margin-top:8px;font-size:14px;color:#94a3b8">${new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</p>
         </div>
       `;
      let indiceHTML = '';
      ORDEM_SECOES.forEach((sec) => {
        const doGrupo = dados.filter(x => x.secao === sec);
        if (!doGrupo.length) return;
        indiceHTML += `<div class="ind-sec">${sec}</div>` + doGrupo.map(x =>
          `<div class="ind-item"><span>${esc(x.f.nome_receita)}</span><span class="pontos"></span><span class="pg">${paginaPorFicha[x.f.id]}</span></div>`
        ).join('');
      });
      if (incluir("indice", true)) conteudoHTML += `
         <div class="indice">
           <h1>Índice</h1>
           ${indiceHTML}
           <div class="rodape-livro"><span>${esc(unidadeInfo?.nome || '')}</span><span>Página ${incluir("capa", true) ? 2 : 1}</span></div>
         </div>
       `;
      paginasLivro.forEach((pg, pi) => {
        conteudoHTML += `
         <div class="pagina-livro">
            <div class="conteudo-pg">${pg.map(x => `<div class="ficha${pg.length >= 2 ? ' ficha-metade' : ''}">${x.corpo}</div>`).join('')}</div>
            <div class="rodape-livro"><span>${esc(pg[0].secao)} · ${esc(unidadeInfo?.nome || '')}</span><span>Página ${pi + paginasIniciais + 1}</span></div>
         </div>`;
      });
      // Receita/página maior que a folha? Comprime até caber — nunca vaza.
      conteudoHTML += `<script>addEventListener('load',function(){document.querySelectorAll('.pagina-livro').forEach(function(pg){var c=pg.querySelector('.conteudo-pg');if(!c)return;if(c.scrollHeight>c.clientHeight+4){c.style.zoom=Math.max(0.5,c.clientHeight/c.scrollHeight);}});});<\/script>`;
    } else if (opcoes.duasPorFolha) {
      // Duas fichas por folha A4 (dono, 01/12/2026: "quer somente essa ou adicionar
      // mais fichas? Então daria 2 por página"). Cada metade encolhe para caber.
      const pares = [];
      for (let k = 0; k < dados.length; k += 2) pares.push(dados.slice(k, k + 2));
      conteudoHTML += `<style>.folha2{height:262mm;display:flex;flex-direction:column;justify-content:space-between}.meia{height:128mm;overflow:hidden}.meia .ficha{margin:0}.corte{border-top:1.5px dashed #999;height:0}</style>`;
      conteudoHTML += pares.map((par, pi) => `<div class="folha2${pi < pares.length - 1 ? " quebra" : ""}">${par.map(x => `<div class="meia"><div class="meia-corpo"><div class="ficha">${x.corpo}</div></div></div>`).join('<div class="corte"></div>')}</div>`).join('');
      conteudoHTML += `<script>addEventListener('load',function(){document.querySelectorAll('.meia').forEach(function(m){var c=m.querySelector('.meia-corpo');if(c&&c.scrollHeight>m.clientHeight+2){c.style.zoom=Math.max(0.4,m.clientHeight/c.scrollHeight);}});});<\/script>`;
    } else {
      // Ficha(s) avulsa(s): logo da marca no topo de cada folha impressa.
      conteudoHTML += dados.map((x, indice) => `<div class="ficha${dados.length > 1 && indice < dados.length - 1 ? " quebra" : ""}"><div style="display:flex;justify-content:center;margin-bottom:10px">${logoSeldeestrelaSVG(40)}</div>${x.corpo}</div>`).join('');
    }

    conteudoHTML += `</body></html>`;
    return conteudoHTML;
  };

  // ── PLANILHA DE CUSTOS: custo, venda, CMV por receita + CMV médio ──────────
  const imprimirPlanilhaCustos = () => {
    const win = window.open('', '_blank');
    if (!win) return alert('Habilite pop-ups para imprimir.');
    const esc2 = (v) => String(v == null ? '' : v).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const getOrdemCategoria = (cat) => {
      const c = String(cat || "").toLowerCase();
      if (c.includes("entrada")) return 1;
      if (c.includes("prato") || c.includes("massa") || c.includes("carne") || c.includes("principal")) return 2;
      if (c.includes("sobremesa") || c.includes("doce") || c.includes("açaí") || c.includes("acai")) return 3;
      if (c.includes("adiciona") || c.includes("adicional") || c.includes("extra") || c.includes("acompanha") || c.includes("bebida") || c.includes("suco")) return 4;
      return 5;
    };

    const linhas = fichas.filter(f => !f.eh_base).map(f => {
      const custoTotal = custoTotalDaFicha(f, fichas);
      const peso = infoPesoFicha(f, fichas);
      const unR = String(f.rendimento_unidade || 'porcao').toLowerCase();
      const porcoes = (unR === 'porcao' || unR === 'un') ? (Number(f.rendimento_porcoes) || 1) : (peso?.porcoes || 0);
      const custoPorcao = porcoes > 0 ? custoTotal / porcoes : custoTotal;
      const prod = produtos.find(x => x.ficha_id === f.id || String(x.nome_produto || '').toLowerCase() === String(f.nome_receita || '').toLowerCase());
      const preco = (prod && Number(prod.preco_venda) > 0) ? Number(prod.preco_venda) : (Number(f.preco_venda) > 0 ? Number(f.preco_venda) : 0);
      const cmv = preco > 0 ? (custoPorcao / preco) * 100 : null;
      return { nome: f.nome_receita, cat: f.categoria || (f.departamento === 'bar' ? 'Bar' : 'Cozinha'), custoTotal, custoPorcao, preco, cmv };
    }).sort((a, b) => {
      const oA = getOrdemCategoria(a.cat);
      const oB = getOrdemCategoria(b.cat);
      if (oA !== oB) return oA - oB;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });

    const comCmv = linhas.filter(l => l.cmv !== null);
    const cmvMedio = comCmv.length ? comCmv.reduce((s, l) => s + l.cmv, 0) / comCmv.length : null;

    const comPreco = linhas.filter(l => l.preco > 0);
    const ticketMedio = comPreco.length ? comPreco.reduce((s, l) => s + l.preco, 0) / comPreco.length : null;

    const rows = linhas.map(l => `<tr><td>${esc2(l.nome)}</td><td>${esc2(l.cat)}</td><td class="r">${brl(l.custoTotal)}</td><td class="r">${l.preco > 0 ? brl(l.preco) : '—'}</td><td class="r ${l.cmv === null ? '' : l.cmv > 35 ? 'ruim' : 'bom'}">${l.cmv !== null ? l.cmv.toFixed(1) + '%' : '—'}</td></tr>`).join('');
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Planilha de Custos e CMV</title><style>
      *{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;color:#0f172a;padding:12mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      h1{font-size:20px;text-transform:uppercase;letter-spacing:2px;border-bottom:3px solid #0f172a;padding-bottom:6px;margin-bottom:4px}
      .sub{font-size:11px;color:#64748b;font-weight:bold;margin-bottom:12px}
      .kpi-container{display:flex;gap:14px;margin-bottom:16px;margin-top:10px}
      .kpi-card{flex:1;border:2px solid #e2e8f0;background:#f8fafc;border-radius:12px;padding:12px 16px;text-align:center}
      .kpi-cmv{border-color:#fecaca;background:#fef2f2}
      .kpi-ticket{border-color:#bbf7d0;background:#f0fdf4}
      .kpi-label{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#64748b;display:block}
      .kpi-value{font-size:26px;font-weight:900;line-height:1.2;margin-top:2px;display:block}
      .kpi-sub{font-size:10px;font-weight:700;color:#64748b;margin-top:2px;display:block}
      .kpi-bom{color:#047857}
      .kpi-alerta{color:#dc2626}
      .text-emerald{color:#047857}
      table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}
      th{font-size:9px;text-transform:uppercase;letter-spacing:1px;color:#475569;border-bottom:2px solid #cbd5e1}
      td.r,th.r{text-align:right}tbody tr:nth-child(even){background:#f5f7fa}
      td.bom{color:#047857;font-weight:900}td.ruim{color:#dc2626;font-weight:900}
      tfoot td{border-top:2px solid #0f172a;font-weight:900;font-size:13px;padding-top:8px}
      @media print{@page{margin:10mm}}
    </style></head><body>
      <div style="display:flex;justify-content:center;margin-bottom:10px">${logoSeldeestrelaSVG(42)}</div>
      <h1>Planilha de Custos e CMV</h1>
      <div class="sub">${esc2(unidadeInfo?.nome || '')} · ${new Date().toLocaleDateString('pt-BR')} · ${linhas.length} receita(s)</div>
      
      <div class="kpi-container">
        <div class="kpi-card kpi-cmv">
          <span class="kpi-label">CMV Médio da Carta</span>
          <span class="kpi-value ${cmvMedio !== null && cmvMedio > 35 ? 'kpi-alerta' : 'kpi-bom'}">${cmvMedio !== null ? cmvMedio.toFixed(1) + '%' : '—'}</span>
          <span class="kpi-sub">${comCmv.length} receita(s) precificada(s)</span>
        </div>
        <div class="kpi-card kpi-ticket">
          <span class="kpi-label">Ticket Médio (Preço de Venda)</span>
          <span class="kpi-value text-emerald">${ticketMedio !== null ? brl(ticketMedio) : '—'}</span>
          <span class="kpi-sub">${comPreco.length} item(ns) precificado(s)</span>
        </div>
      </div>

      <table><thead><tr><th>Receita</th><th>Categoria</th><th class="r">Custo Total</th><th class="r">Preço de Venda</th><th class="r">CMV</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td colspan="4">CMV médio da carta (${comCmv.length} precificada(s))</td><td class="r">${cmvMedio !== null ? cmvMedio.toFixed(1) + '%' : '—'}</td></tr></tfoot></table>
    </body></html>`);
    win.document.close();
    setTimeout(() => win.print(), 400);
  };

  // ── IMPORTAR CARDÁPIO (foto): IA extrai pratos/sobremesas/sucos com preço ──
  const inputCardapioRef = useRef(null);
  const [importandoCardapio, setImportandoCardapio] = useState(false);
  const importarCardapioFoto = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setImportandoCardapio(true);
    try {
      // Lê cada foto do cardápio (várias páginas de uma vez) e junta os itens,
      // sem repetir o mesmo prato que aparece em duas fotos.
      const itensTotais = [];
      const vistos = new Set();
      let falhas = 0;
      for (const file of files) {
        try {
          const base64 = await fileParaBase64(file);
          const res = await fetchComSessao("/api/ia-cardapio", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imagem_base64: base64, media_type: "image/jpeg" }),
          });
          const data = await res.json();
          if (!res.ok || data.error) { falhas++; continue; }
          for (const i of (data.itens || [])) {
            const chave = i.nome.toLowerCase().trim();
            if (!vistos.has(chave)) { vistos.add(chave); itensTotais.push(i); }
          }
        } catch { falhas++; }
      }
      if (!itensTotais.length) { alert(falhas ? "Não consegui ler nenhuma das fotos. Tente fotos mais nítidas." : "Nenhum item lido no cardápio."); return; }
      const jaExiste = new Set(fichas.map(f => String(f.nome_receita || "").toLowerCase()));
      const novos = itensTotais.filter(i => !jaExiste.has(i.nome.toLowerCase()));
      if (!novos.length) { alert("Todos os itens das fotos já estão cadastrados."); return; }
      const avisoFalhas = falhas ? `\n(${falhas} foto(s) não puderam ser lidas.)` : "";
      const resumo = novos.map(i => `• ${i.nome} (${i.categoria}) — R$ ${i.preco.toFixed(2)}`).join("\n");
      if (!confirm(`A IA leu ${novos.length} item(ns) novos em ${files.length} foto(s):\n\n${resumo}${avisoFalhas}\n\nCriar as fichas já com o preço de venda? (depois é só abrir cada uma e pôr os ingredientes)`)) return;
      let ok = 0;
      for (const item of novos) {
        const catFicha = item.categoria === "Sobremesa" ? "Sobremesas" : item.categoria === "Suco" ? "Sucos" : "";
        const r = await salvarFicha({
          unidade_id: unidadeAtiva,
          departamento: item.categoria === "Drink" ? "bar" : (deptUrl || "cozinha"),
          nome_receita: item.nome,
          categoria: catFicha || null,
          rendimento_porcoes: 1,
          rendimento_unidade: item.categoria === "Drink" ? "l" : "kg",
          modo_preparo: "",
          eh_base: false,
        }, []);
        if (r?.id) {
          await salvarProduto({
            unidade_id: unidadeAtiva,
            nome_produto: item.nome,
            categoria: item.categoria === "Drink" ? "Drinks" : (catFicha || "Pratos Principais"),
            departamento: item.categoria === "Drink" ? "bar" : (deptUrl || "cozinha"),
            tempo_preparo_base: 15,
            preco_venda: item.preco,
            ficha_id: r.id,
            composicao: [{ ficha_id: r.id, qtd: 1 }],
          });
          ok++;
        }
      }
      alert(`${ok} ficha(s) criadas com preço de venda a partir de ${files.length} foto(s)! Abra cada uma e adicione os ingredientes.`);
      carregar();
    } catch { alert("Não consegui falar com a IA."); } finally { setImportandoCardapio(false); }
  };

  // ── MANUAL estilo pôster (coquetelaria/cozinha): nome + foto + medidas ─────
  // Gera um cartaz em 2 colunas com todas as fichas do departamento, no estilo
  // "Manual de Coquetelaria": fundo creme, nome em destaque e ingredientes
  // com as quantidades — para imprimir e colar na parede do bar/cozinha.
  const fmtQtdManual = (q, un) => {
    const u = String(un || "").toLowerCase();
    const n = Number(q) || 0;
    if (u === "kg") return n < 1 ? `${Math.round(n * 1000)}g` : `${(+n.toFixed(2)).toLocaleString("pt-BR")}kg`;
    if (u === "l") return n < 1 ? `${Math.round(n * 1000)}ml` : `${(+n.toFixed(2)).toLocaleString("pt-BR")}L`;
    if (u === "g" || u === "ml") return `${(+n.toFixed(1)).toLocaleString("pt-BR")}${u}`;
    return `${(+n.toFixed(2)).toLocaleString("pt-BR")}un`;
  };

  const imprimirManual = () => {
    const lista = [...filtradas].sort((a, b) => a.nome_receita.localeCompare(b.nome_receita, "pt-BR"));
    if (!lista.length) return alert("Nenhuma ficha para montar o manual.");
    const ehBar = deptUrl === "bar";
    const titulo = ehBar ? "MANUAL DE COQUETELARIA" : "MANUAL DA COZINHA";

    const itens = lista.map(f => {
      const ings = (f.fichas_ingredientes || []).map(fi => {
        if (fi.insumos) return { nome: fi.insumos.nome, qtd: fmtQtdManual(fi.quantidade, fi.insumos.unidade_medida) };
        if (fi.subficha_id) {
          const base = fichas.find(x => x.id === fi.subficha_id);
          return base ? { nome: base.nome_receita, qtd: fmtQtdManual(fi.quantidade, base.rendimento_unidade || "un") } : null;
        }
        return null;
      }).filter(Boolean);
      const foto = f.imagem
        ? `<img src="data:image/jpeg;base64,${f.imagem}" alt=""/>`
        : `<span>${(f.nome_receita || "?")[0].toUpperCase()}</span>`;
      const rendimentoSetor = rendimentoPadronizado(f);
      return `
      <div class="item">
        <div class="foto">${foto}</div>
        <div class="info">
          <h3>${f.nome_receita}${rendimentoSetor.valor > 0 ? `<span class="peso"> · ${textoRendimentoPadronizado(f)}</span>` : ""}</h3>
          <ul>${ings.map(i => `<li><b>${i.qtd}</b> ${i.nome}</li>`).join("") || "<li>Sem ingredientes cadastrados</li>"}</ul>
        </div>
      </div>`;
    }).join("");

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${titulo} - ${unidadeAtiva}</title>
      <style>
        *{margin:0;padding:0;box-sizing:border-box}
        html,body{background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;padding:12mm 10mm}
        .cabeca{border-bottom:3px solid #0f172a;padding-bottom:8px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-end}
        .cabeca h1{font-size:20px;letter-spacing:2px;font-weight:800;text-transform:uppercase}
        .cabeca p{font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#64748b;font-weight:bold}
        .grade{column-count:2;column-gap:9mm}
        .item{display:flex;gap:10px;align-items:flex-start;break-inside:avoid;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid #e2e8f0}
        .foto{width:50px;height:50px;border-radius:6px;overflow:hidden;flex-shrink:0;background:#f1f5f9;color:#334155;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:800;border:1px solid #cbd5e1}
        .foto img{width:100%;height:100%;object-fit:cover}
        .info{min-width:0}
        .info h3{font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:.4px;margin-bottom:4px;color:#0f172a}
        .info h3 .peso{font-weight:700;color:#64748b;text-transform:none;letter-spacing:0}
        .info ul{list-style:none}
        .info li{font-size:10.5px;color:#334155;line-height:1.55}
        .info li b{color:#059669}
        .rodape{text-align:center;font-size:9px;letter-spacing:1px;text-transform:uppercase;color:#94a3b8;margin-top:12px;border-top:1px solid #cbd5e1;padding-top:8px}
        @media print{@page{margin:10mm}}
      </style></head><body>
      <div class="cabeca">
        <div style="display:flex;justify-content:center;margin-bottom:8px">${logoSeldeestrelaSVG(40)}</div>
        <h1>${titulo}</h1>
        <p>${unidadeInfo?.nome || ""} · receituário ${ehBar ? "do bar" : "da cozinha"}</p>
      </div>
      <div class="grade">${itens}</div>
      <div class="rodape">${lista.length} receitas · uso interno · ${new Date().toLocaleDateString("pt-BR")}</div>
      </body></html>`;

    let win2 = null;
    try { win2 = window.open("", "_blank", "width=860,height=1000"); } catch { win2 = null; }
    if (!win2) {
      try {
        const iframe = document.createElement("iframe");
        iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
        document.body.appendChild(iframe);
        iframe.srcdoc = html;
        iframe.onload = () => {
          setTimeout(() => {
            try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { alert("Não consegui abrir a impressão: " + e.message); }
            setTimeout(() => iframe.remove(), 60000);
          }, 400);
        };
        return;
      } catch (e) {
        return alert("O navegador bloqueou a impressão. Habilite os popups.\n\nDetalhe: " + e.message);
      }
    }
    win2.document.write(comFecharImpressao(html));
    win2.document.close();
    setTimeout(() => win2.print(), 500);
  };

  return (
    <div className=" min-h-screen bg-hf-elevated pb-24 text-slate-800 lg:bg-transparent">
      
      <header className="border-b border-hf-border bg-hf-bg">
        <div className="mx-auto max-w-[1480px] px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-center gap-4">
              <button onClick={abrirMenu} className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-hf-text-2 shadow-none hover:bg-hf-elevated hover:text-hf-text" title="Voltar ao menu" aria-label="Voltar">
                <ArrowLeft size={18} />
              </button>
              <IconeModulo item={{ icone: deptUrl === "bar" ? "Martini" : "BookOpen" }} />
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-[22px] font-semibold tracking-tight text-hf-text sm:text-[26px]">Fichas técnicas</h1>
                {/* Sem troca Cozinha/Bar aqui: cada módulo mostra só o seu (dono, 24/11/2026). */}
                {emUso && (
                  <ExcluirEmUso
                    itens={emUso.lista.map((f) => ({ id: f.id, nome: f.nome_receita }))}
                    usos={emUso.usos}
                    rotulo="base"
                    opcoesTroca={fichas.filter((f) => f.eh_base && f.ativo !== false && f.departamento === emUso.lista[0]?.departamento)
                      .map((f) => ({ id: f.id, nome: f.nome_receita, detalhe: f.rendimento_unidade || "" }))}
                    onFechar={() => setEmUso(null)}
                    onExcluir={async () => {
                      const r = await tirarDasFichas("subficha_id", emUso.lista.map((f) => f.id));
                      if (r.error) return r;
                      const lista = emUso.lista; setEmUso(null);
                      await excluirImediatamente(lista, true);
                      setMensagemLote(`Tirada de ${Object.values(emUso.usos).flat().length} ficha(s) e excluída.`);
                      return null;
                    }}
                    onTrocar={async (paraId) => {
                      const r = await trocarNasFichas("subficha_id", emUso.lista[0].id, paraId);
                      if (r.error) return r;
                      const lista = emUso.lista; setEmUso(null);
                      await excluirImediatamente(lista, true);
                      const nova = fichas.find((f) => f.id === paraId)?.nome_receita || "a outra base";
                      setMensagemLote(`Trocada por ${nova} em ${r.quantidade} linha(s) de ficha e excluída.`);
                      return null;
                    }}
                  />
                )}
              </div>
            </div>
            <div className="erp-busca-fixa flex flex-row gap-2 sm:gap-3">
              <label className="flex min-w-0 items-center gap-2 rounded-2xl border-2 border-slate-300 bg-card px-3.5 shadow-sm transition-all focus-within:border-emerald-600 focus-within:ring-4 focus-within:ring-emerald-500/20 sm:w-[430px]">
                <Search size={19} className="shrink-0 text-fg-soft" />
                <input value={busca} onChange={e => setBusca(e.target.value)} placeholder={modoFicha === "preparos" ? "Buscar receita por nome..." : modoFicha === "porcoes" ? "Buscar porção por nome..." : deptUrl === "bar" ? "Buscar drink ou produto..." : "Buscar prato por nome..."} className="h-11 min-w-0 flex-1 bg-transparent text-sm font-bold text-fg outline-none placeholder:font-medium placeholder:text-subtle" />
                {busca && <button onClick={() => setBusca("")} className="text-subtle hover:text-fg-soft" title="Limpar busca"><X size={16} /></button>}
              </label>
              {podeEditarFichas && <button onClick={abrirOpcaoNovo} className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-sm font-black text-accent-fg shadow-lg shadow-emerald-600/20 hover:bg-accent sm:px-5"><Plus size={18} /> {modoFicha === "preparos" ? "Criar receita" : modoFicha === "porcoes" ? "Criar porção" : deptUrl === "bar" ? "Criar drink" : "Criar prato"}</button>}
            </div>
          </div>
          {/* Celular: só a busca e o Criar (dono, 27/11/2026). As ferramentas
              (IA, livro, PDF, custos, pizza, importar) ficam no computador. */}
          <div className="mt-3 hidden flex-wrap gap-2 lg:flex">
            {podeEditarFichas && <button onClick={abrirModalIAFicha} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-hf-border bg-hf-surface px-3 text-xs font-bold text-hf-text"><Sparkles size={14} /> Criar com IA</button>}
            <button type="button" onClick={() => setMostrarIndicadores(valor => !valor)} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-hf-border bg-hf-surface px-3 text-xs font-bold text-hf-text"><BarChart3 size={14} /> {mostrarIndicadores ? "Ocultar indicadores" : "Indicadores"}</button>
            {podeImprimirFichas && <button onClick={() => { if (!fichas.length) return alert("Nenhuma ficha para o livro."); abrirPreviaImpressao("livro", fichas); }} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-fg-soft hover:bg-card"><Printer size={14} /> Livro de receitas</button>}
            {podeImprimirFichas && <button onClick={() => { if (!fichas.length) return alert("Nenhuma ficha para baixar."); baixarPdfFichas(selecionadas.length ? fichas.filter(f => selecionadas.includes(f.id)) : fichas); }} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-fg-soft hover:bg-card"><Download size={14} /> Baixar PDF</button>}
            {podeVerCustos && <button onClick={imprimirPlanilhaCustos} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-fg-soft hover:bg-card"><Calculator size={14} /> Custos e CMV</button>}
            {podeVerCustos && (
              <button onClick={() => setVerPizza(v => !v)} title="Mostra em cada ficha para onde vai cada real da venda"
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${verPizza ? "bg-accent text-accent-fg" : "border border-line bg-card text-fg-soft hover:bg-card"}`}>
                <PieChart size={14} /> {verPizza ? "Ver números" : "Pizza do lucro"}
              </button>
            )}
            {podeEditarFichas && <button onClick={registrarCustoTodasFichas} disabled={semeandoCustos} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-fg-soft hover:bg-card disabled:opacity-50">{semeandoCustos ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}{semeandoCustos ? "Registrando..." : "Registrar custos"}</button>}
            <input ref={inputCardapioRef} type="file" accept="image/*" multiple onChange={importarCardapioFoto} className="hidden" />
            {podeEditarFichas && <button onClick={() => inputCardapioRef.current?.click()} disabled={importandoCardapio} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-bold text-fg-soft hover:bg-card disabled:opacity-50">{importandoCardapio ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />} Importar cardápio</button>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1480px] px-4 py-4 sm:px-5">
         {/* Kanban de indicadores: CMV médio, margem, custo, ticket */}
         {mostrarIndicadores && (() => {
            const base = fichas.filter(f => fichaDoModo(f, modoFicha));
            if (!base.length) return null;
            if (modoFicha === "preparos") {
              const comCusto = base.filter(f => custoTotalDaFicha(f, fichas) > 0).length;
              const semModo = base.filter(f => !String(f.modo_preparo || "").trim()).length;
              const tempos = base.map(f => Number(f.tempo_preparo) || 0).filter(Boolean);
              const tempoMedio = tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length) : 0;
              const cardsPreparo = [
                { rot: "Preparos", val: base.length, sub: deptUrl === "bar" ? "bases do bar" : "bases da cozinha" },
                { rot: "Receitas", val: base.length, sub: "usadas em montagens" },
                { rot: "Com custo", val: comCusto, sub: `${base.length - comCusto} sem custo` },
                { rot: "Tempo médio", val: tempoMedio ? `${tempoMedio} min` : "—", sub: `${tempos.length} informados` },
                { rot: "Sem instruções", val: semModo, sub: "modo de preparo", alerta: semModo > 0 },
              ];
              return (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-4">
                  {cardsPreparo.map(c => (
                    <div key={c.rot} className={`rounded-2xl border shadow-sm px-3 py-2.5 ${c.alerta ? "bg-amber-50 border-amber-200" : "bg-card border-amber-100"}`}>
                      <p className="text-3xs font-bold uppercase tracking-wider text-subtle leading-tight">{c.rot}</p>
                      <p className={`text-lg font-black mt-0.5 ${c.alerta ? "text-amber-700" : "text-orange-700"}`}>{c.val}</p>
                      <p className="text-3xs font-bold text-subtle truncate">{c.sub}</p>
                    </div>
                  ))}
                </div>
              );
            }
            if (!podeVerCustos) return null; // indicadores são todos financeiros
            let somaCmv = 0, nCmv = 0, somaCusto = 0, nCusto = 0, somaPreco = 0, nPreco = 0, somaMargem = 0, semPreco = 0, acimaMeta = 0;
            base.forEach(f => {
               const peso = infoPesoFicha(f, fichas);
               const custoTotal = custoTotalDaFicha(f, fichas);
               const unR = String(f.rendimento_unidade || "porcao").toLowerCase();
               const rend = Number(f.rendimento_porcoes) || 0;
               const porcoes = (unR === "porcao" || unR === "un") ? rend : (peso?.porcoes || 0);
               const custoPorcao = porcoes > 0 ? custoTotal / porcoes : custoTotal;
               if (custoPorcao > 0) { somaCusto += custoPorcao; nCusto++; }
               const prod = produtos.find(x => x.ficha_id === f.id || String(x.nome_produto || "").toLowerCase() === String(f.nome_receita || "").toLowerCase());
               const preco = (prod && Number(prod.preco_venda) > 0) ? Number(prod.preco_venda) : (Number(f.preco_venda) > 0 ? Number(f.preco_venda) : 0);
               const meta = Number(f.cmv_meta) || 30;
               if (preco > 0) {
                  const cmv = (custoPorcao / preco) * 100;
                  somaCmv += cmv; nCmv++; somaPreco += preco; nPreco++; somaMargem += (100 - cmv);
                  if (cmv > meta) acimaMeta++;
               } else semPreco++;
            });
            const cmvMedio = nCmv ? somaCmv / nCmv : null;
            const cards = [
               { key: "fichas", rot: "Fichas", val: base.length, sub: "pratos/receitas" },
               { key: "cmv", rot: "CMV médio", val: cmvMedio != null ? cmvMedio.toFixed(1) + "%" : "—", sub: `${nCmv} precificadas`, alerta: cmvMedio != null && cmvMedio > 35 },
               { key: "margem", rot: "Margem média", val: nCmv ? (somaMargem / nCmv).toFixed(1) + "%" : "—", sub: "bruta" },
               { key: "custo", rot: "Custo médio/porção", val: nCusto ? fmtBRL(somaCusto / nCusto) : "—", sub: "por porção" },
               { key: "ticket", rot: "Ticket médio", val: nPreco ? fmtBRL(somaPreco / nPreco) : "—", sub: "preço de venda" },
               { key: "acima_meta", rot: "Acima da meta", val: acimaMeta, sub: apenasAcimaMeta ? "Filtrado (clique p/ limpar)" : (semPreco ? `${semPreco} sem preço · clique p/ ver` : "clique para filtrar"), alerta: acimaMeta > 0, clicavel: true },
            ];
            return (
               <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-4">
                  {cards.map(c => {
                     const isAcima = c.key === "acima_meta";
                     const ativo = isAcima && apenasAcimaMeta;
                     return (
                        <div
                           key={c.rot}
                           onClick={() => { if (isAcima) setApenasAcimaMeta(v => !v); }}
                           title={isAcima ? (apenasAcimaMeta ? "Clique para mostrar todas as fichas" : "Clique para ver somente fichas acima da meta") : ""}
                           className={`rounded-2xl border shadow-sm px-3 py-2.5 transition-all ${
                              isAcima ? "cursor-pointer hover:scale-[1.02] hover:shadow-md active:scale-95" : ""
                           } ${
                              ativo
                                 ? "bg-red-600 text-white border-red-700 ring-4 ring-red-500/20"
                                 : c.alerta
                                 ? "bg-red-50 border-red-200 hover:border-red-300"
                                 : "bg-card border-line"
                           }`}
                        >
                           <p className={`text-3xs font-bold uppercase tracking-wider leading-tight flex items-center justify-between ${ativo ? "text-red-100" : "text-subtle"}`}>
                              <span>{c.rot}</span>
                              {isAcima && <span className={`text-3xs font-bold ${ativo ? "text-white" : "text-red-500"}`}>{ativo ? "✓ FILTRADO" : "🔍 FILTRAR"}</span>}
                           </p>
                           <p className={`text-lg font-black mt-0.5 ${ativo ? "text-white" : c.alerta ? "text-red-600" : "text-accent"}`}>{c.val}</p>
                           <p className={`text-3xs font-bold truncate ${ativo ? "text-red-100" : "text-subtle"}`}>{c.sub}</p>
                        </div>
                     );
                  })}
               </div>
            );
         })()}

         {apenasAcimaMeta && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border-2 border-red-200 bg-red-50/90 p-3.5 shadow-sm">
               <div className="flex items-center gap-3 min-w-0">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-600 text-white font-black shadow-sm">
                     ⚠️
                  </div>
                  <div className="min-w-0">
                     <p className="text-xs font-bold uppercase tracking-wider text-red-900">Filtrando: Fichas Técnicas Acima da Meta</p>
                     <p className="text-xs font-bold text-red-700 mt-0.5 truncate">{filtradas.length} receita(s) com CMV calculado maior que a meta definida.</p>
                  </div>
               </div>
               <button
                  onClick={() => setApenasAcimaMeta(false)}
                  className="shrink-0 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-3.5 py-2.5 shadow-sm transition-colors cursor-pointer"
               >
                  Ver todas ✕
               </button>
            </div>
         )}
         {/* Bases / Pratos e Ativas numa linha só (dono, 24/11/2026: "como as marmitas") */}
         <div className="mb-3 flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 lg:flex-wrap">
           {/* Receitas, Pratos/Drinks e Porções (dono, 01/12/2026) */}
           {modosDoSetor(deptUrl).map(m => ({ id: m.sentinela, modo: m.id, titulo: m.titulo, quantidade: fichas.filter(f => fichaDoModo(f, m.id)).length })).map(item => (
             <button type="button" key={item.id} aria-pressed={modoFicha === item.modo}
               onClick={() => { setModoFicha(item.modo); setTipoFiltro(item.id); setCategoriasRecolhidas(false); }}
               className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-bold ${modoFicha === item.modo ? "bg-hf-menu text-white" : "border border-hf-border bg-hf-surface text-hf-text-2"}`}>
               {item.titulo} <span className="opacity-70">({item.quantidade})</span>
             </button>
           ))}
           <select value={tipoFiltro} onChange={e => setTipoFiltro(e.target.value)} aria-label="Categoria"
             className="min-h-[44px] min-w-0 flex-1 rounded-full border border-hf-border bg-hf-surface px-3 text-sm font-semibold text-hf-text lg:hidden">
             <option value={sentinelaDoModo(modoFicha)}>Categoria: todas</option>
             {categoriasDisponiveis.map(cat => <option key={cat} value={cat}>{cat}</option>)}
           </select>
           <select value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)} aria-label="Mostrar fichas"
             className="ml-auto hidden min-h-[44px] rounded-full border border-hf-border bg-hf-surface px-3 text-sm font-semibold text-hf-text lg:block">
             <option value="ativas">Ativas</option>
             <option value="inativas">Inativas</option>
             <option value="todas">Todas</option>
           </select>
         </div>

         {/* Categorias em pílulas só no computador; no celular é a caixa acima */}
         <div className="mb-3 hidden flex-wrap items-center gap-2 lg:flex">
           {[[sentinelaDoModo(modoFicha), modoFicha === "preparos" || modoFicha === "porcoes" ? "Todas" : "Todos", fichas.filter(f => fichaDoModo(f, modoFicha)).length]].concat(categoriasDisponiveis.map(cat => [cat, cat, fichasDoModo.filter(f => (f.categoria || "") === cat).length])).map(([t, label, n]) => (
             <button key={t} type="button" onClick={() => setTipoFiltro(t)} aria-pressed={tipoFiltro === t}
               className={`min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold ${tipoFiltro === t ? "bg-hf-menu text-white" : "border border-hf-border bg-hf-surface text-hf-text-2"}`}>
               {label} <span className="opacity-60">({n})</span>
             </button>
           ))}
           {podeEditarFichas && (
             <button type="button" onClick={() => setModalCategorias(true)} aria-label="Categorias: criar ou organizar"
               className="flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-dashed border-hf-border px-3 text-sm font-bold text-hf-accent"><Plus size={15} /> Nova</button>
           )}
         </div>
         <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
             <p className="px-1 text-xs font-bold text-hf-muted">{filtradas.length} {filtradas.length === 1 ? "ficha encontrada" : "fichas encontradas"}</p>
             <div className={`flex-wrap items-center gap-2 ${selecionadas.length ? "flex" : "hidden lg:flex"}`}>
                <button onClick={selecionarPaginaLote} disabled={!fichasPagina.length} className="text-xs font-bold text-slate-900 hover:text-accent px-3 py-2 rounded-lg bg-transparent border border-line disabled:opacity-50">
                  <CheckSquare2 size={15} className="inline mr-1.5" /> Selecionar página
                </button>
                <button onClick={selecionarResultadoLote} disabled={!filtradas.length} className="text-xs font-bold text-slate-900 hover:text-accent px-3 py-2 rounded-lg bg-transparent border border-line disabled:opacity-50">
                  Selecionar resultado ({filtradas.length})
                </button>
                {selecionadas.length > 0 && <button onClick={limparSelecaoLote} className="text-xs font-bold text-fg hover:text-rose-600 px-3 py-2">Limpar seleção</button>}
             </div>
         </div>

         {selecionadas.length > 0 && (
           <div className="sticky top-2 z-30 mb-4 rounded-2xl border border-emerald-200 bg-card p-3 shadow-lg shadow-emerald-900/10">
             <div className="flex flex-col xl:flex-row xl:items-center gap-3">
               <div className="flex items-center justify-between gap-3 xl:min-w-48">
                 <div>
                   <p className="text-sm font-black text-slate-800">{selecionadas.length} {selecionadas.length === 1 ? "ficha selecionada" : "fichas selecionadas"}</p>
                   <p className="text-3xs font-bold text-subtle uppercase tracking-wider">A seleção continua ao trocar de página</p>
                 </div>
                 <button onClick={limparSelecaoLote} title="Fechar ações e limpar seleção" className="xl:hidden p-2 rounded-lg bg-card text-fg"><X size={16}/></button>
               </div>
               <div className="flex flex-wrap gap-2 xl:flex-1 xl:justify-end">
                 {podeImprimirFichas && <button onClick={() => abrirPreviaImpressao("imprimir")} className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-fg hover:opacity-90"><Printer size={15}/> Imprimir</button>}
                 {podeImprimirFichas && <button onClick={() => abrirPreviaImpressao("livro")} className="flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-2 text-xs font-bold text-fg-soft hover:bg-transparent"><BookOpen size={15}/> Gerar livro</button>}
                 {podeImprimirFichas && <button onClick={() => { const lista = fichas.filter(f => selecionadas.includes(f.id)); if (lista.length) baixarPdfFichas(lista); }} className="flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-2 text-xs font-bold text-fg-soft hover:bg-transparent"><FileDown size={15}/> Exportar PDF</button>}
                 {podeEditarFichas && <button onClick={duplicarFichasSelecionadas} disabled={processandoLote} className="flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-2 text-xs font-bold text-fg-soft hover:bg-transparent disabled:opacity-50"><Copy size={15}/> Duplicar</button>}
                  {podeEditarFichas && <button onClick={() => pedirExclusao()} disabled={processandoLote} className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"><Trash2 size={15}/> {processandoLote ? "Excluindo..." : "Excluir"}</button>}
                 <button onClick={limparSelecaoLote} title="Fechar ações e limpar seleção" className="hidden xl:flex p-2 rounded-lg bg-card text-fg hover:text-slate-800"><X size={16}/></button>
               </div>
             </div>
           </div>
         )}

         {mensagemLote && (
           <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-accent-soft px-4 py-3 text-sm font-bold text-accent-strong">
             <span className="flex items-center gap-2"><CheckCircle2 size={18}/>{mensagemLote}</span>
             <button onClick={() => setMensagemLote("")}><X size={16}/></button>
           </div>
         )}
         {erroLote && (
           <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
             <span className="flex items-center gap-2"><AlertTriangle size={18}/>{erroLote}</span>
             <button onClick={() => setErroLote("")}><X size={16}/></button>
           </div>
         )}

         {loading ? (
            <p className="font-bold text-fg">Buscando receitas...</p>
         ) : filtradas.length === 0 ? (
            <div className="text-center p-10 bg-card border border-line rounded-3xl">
               <LayoutList size={40} className="mx-auto text-fg mb-4"/>
               <h3 className="text-xl font-black text-fg-soft">Nenhuma ficha encontrada</h3>
               <p className="text-fg mt-2 font-medium">Cadastre suas receitas para calcular automaticamente o custo do prato.</p>
            </div>
         ) : (
            <>
            {/* Celular e tablet: cards fechados com foto, como as marmitas (dono, 24/11/2026). Toque abre a ficha. */}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:hidden">
              {fichasPagina.map(f => {
                const resumo = resumoFinanceiroDaFicha(f, { fichas, produtos, params: paramsSis });
                const img = f.imagem ? (f.imagem.startsWith("data:") || f.imagem.startsWith("http") ? f.imagem : `data:image/jpeg;base64,${f.imagem}`) : null;
                const ehPrep = !!f.eh_base;
                const cmvAlto = !ehPrep && resumo.preco > 0 && resumo.cmvPct > (Number(f.cmv_meta) || 30);
                const marcada = selecionadas.includes(f.id);
                return (
                  <li key={f.id} className="relative">
                    <button type="button" onClick={() => abrirFicha(f)} aria-label={`Abrir ficha ${f.nome_receita}`}
                      className={`flex h-full w-full flex-col overflow-hidden rounded-2xl border border-hf-border bg-hf-surface text-left text-hf-text shadow-sm transition active:scale-[0.98] ${marcada ? "ring-4 ring-hf-accent" : ""}`}>
                      {/* Sem foto: só nome, custo e rendimento (dono, 28/11/2026). */}
                      {img && (
                        <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden bg-hf-elevated">
                          <img src={img} alt="" className="h-full w-full object-cover" />
                        </span>
                      )}
                      <span className={`flex flex-1 flex-col gap-1 p-3 ${!img && podeEditarFichas ? "pb-14" : ""}`}>
                        <span className="line-clamp-3 text-[15px] font-bold leading-snug text-hf-text">{String(f.nome_receita || "").trim()}</span>
                        {tipoNoBar(f) && <span className="w-fit rounded-full bg-hf-elevated px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-hf-text-2">{ROTULO_NO_BAR[tipoNoBar(f)]}</span>}
                        {resumo.semReceita ? (
                          <span className="mt-auto w-fit rounded-full border border-dashed border-hf-warning px-2 py-0.5 text-[11px] font-bold text-hf-warning">Receita pendente</span>
                        ) : podeVerCustos ? (
                          <>
                            <span className="mt-auto text-[11px] text-hf-muted">{ehPrep ? `Custo por ${String(f.rendimento_unidade || "un").toLowerCase()}` : "Custo"}</span>
                            <span className="text-lg font-black tabular-nums leading-none">{fmtBRL(ehPrep ? resumo.custoPorcaoReceita : resumo.cmvValor)}</span>
                            {/* Venda e CMV ficam na Precificação (dono, 28/11/2026) */}
                          </>
                        ) : <span className="mt-auto text-[11px] text-hf-muted">{ehPrep ? "Receita" : tipoNoBar(f) ? ROTULO_NO_BAR[tipoNoBar(f)] : f.tipo_base === "porcao" ? "Porção" : "Prato"}</span>}
                        {!resumo.semReceita && Number(f.rendimento_porcoes) > 0 && <span className="text-[11px] text-hf-text-2">Rende {textoRendimentoPadronizado(f)}</span>}
                        {/* Valor de 1 kg (dono, 28/11/2026) */}
                        {podeVerCustos && (() => { const p = infoPesoFicha(f, fichas); return p && Number.isFinite(p.custoKg) && p.custoKg > 0
                          ? <span className="text-[12px] font-bold tabular-nums text-hf-text">{fmtBRL(p.custoKg)} <span className="font-medium text-hf-text-2">por {(() => { const u = String(f.rendimento_unidade || "").toLowerCase(); return u === "l" || u === "ml" ? "litro" : u === "kg" || u === "g" ? "kg" : p.liquido ? "litro" : "kg"; })()}</span></span> : null; })()}
                        {statusDaFicha(f) === "inativa" && <span className="text-[11px] text-hf-muted">Inativa</span>}
                      </span>
                    </button>
                    {podeEditarFichas && (
                      // Sem foto, os botões ficam embaixo e o nome usa a largura toda (dono, 28/11/2026).
                      <span className={`absolute flex gap-1.5 ${img ? "right-2 top-2 flex-col" : "bottom-2 right-2 flex-row"}`}>
                        <button type="button" onClick={() => setImprimirDe({ ficha: f, mais: false, ids: [f.id], busca: "" })} aria-label={`Imprimir ${f.nome_receita}`}
                          className="grid h-10 w-10 place-items-center rounded-full bg-hf-elevated text-hf-text shadow-sm"><Printer size={16} /></button>
                        <button type="button" onClick={() => abrirEditar(f)} aria-label={`Editar ${f.nome_receita}`}
                          className="grid h-10 w-10 place-items-center rounded-full bg-hf-elevated text-hf-text shadow-sm"><Edit3 size={16} /></button>
                        <button type="button" onClick={() => pedirExclusao([f])} aria-label={`Excluir ${f.nome_receita}`}
                          className="grid h-10 w-10 place-items-center rounded-full bg-hf-elevated text-red-600 shadow-sm"><Trash2 size={16} /></button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="hidden flex-col gap-3 lg:flex">
               {fichasPagina.map(f => {
                  // Todos os números do card (fechado e aberto) saem daqui:
                  // resumoFinanceiroDaFicha, a mesma conta da pizza do prato.
                  const resumo = resumoFinanceiroDaFicha(f, { fichas, produtos, params: paramsSis });
                  return (
                     <CardFicha
                       key={f.id}
                       ficha={f}
                       resumo={resumo}
                       rendimentoTexto={textoRendimentoPadronizado(f)}
                       podeVerCustos={podeVerCustos}
                       selecionada={selecionadas.includes(f.id)}
                       onSelecionar={() => toggleSelecionar(f.id)}
                       aberto={cardsAbertos.has(f.id)}
                       onAlternar={() => alternarCard(f.id)}
                       imagemSrc={f.imagem ? (f.imagem.startsWith('data:') ? f.imagem : `data:image/jpeg;base64,${f.imagem}`) : null}
                       arrastando={dragId === f.id}
                       onDragOver={e => { if (dragId) e.preventDefault(); }}
                       onDrop={() => reordenar(dragId, f.id)}
                       acoes={(
                         <>
                           <button
                             onClick={() => (podeEditarFichas ? abrirEditar(f) : abrirFicha(f))}
                             className="h-9 px-4 rounded-xl bg-emerald-50 text-emerald-700 font-bold text-sm hover:bg-emerald-100 transition-colors flex items-center"
                           >
                             {podeEditarFichas ? "Editar" : "Ver ficha"}
                           </button>
                           <button
                             onClick={() => setAcoesCardAberto(atual => atual === f.id ? "" : f.id)}
                             title="Mais opções"
                             className="h-9 w-9 rounded-xl border border-line bg-transparent text-slate-900 hover:text-fg flex items-center justify-center hover:bg-white"
                           >
                             <MoreVertical size={16} />
                           </button>
                           
                           {acoesCardAberto === f.id && (
                             <div className="absolute right-0 top-11 z-[60] w-48 bg-card border border-line rounded-2xl shadow-xl p-1.5 flex flex-col gap-1">
                               <button onClick={() => { setAcoesCardAberto(""); abrirFicha(f); }} className="w-full px-3 py-2.5 rounded-xl hover:bg-white text-fg font-bold text-xs text-left flex items-center gap-2"><BookOpen size={14}/> Ver Ficha</button>
                               <button onClick={() => router.push(`/dashboard/operacao/fichas/${f.id}?dept=${f.departamento || deptUrl || "cozinha"}`)} className="w-full px-3 py-2.5 rounded-xl hover:bg-white text-fg font-bold text-xs text-left flex items-center gap-2"><LayoutList size={14}/> Engenharia</button>
                               {!f.eh_base && <button onClick={() => router.push(`/dashboard/operacao/montagem?dept=${f.departamento || deptUrl}&q=${encodeURIComponent(f.nome_receita)}`)} className="w-full px-3 py-2.5 rounded-xl hover:bg-white text-fg font-bold text-xs text-left flex items-center gap-2"><CheckSquare2 size={14}/> Montagem</button>}
                               <button onClick={() => abrirSimulacao(f)} className="w-full px-3 py-2.5 rounded-xl hover:bg-white text-fg font-bold text-xs text-left flex items-center gap-2"><Calculator size={14}/> Simular Custos</button>
                               {podeImprimirFichas && <button onClick={() => abrirPreviaImpressao("imprimir", [f])} className="w-full px-3 py-2.5 rounded-xl hover:bg-white text-fg font-bold text-xs text-left flex items-center gap-2"><Printer size={14}/> Imprimir Ficha</button>}
                               {podeImprimirFichas && <button onClick={() => { setAcoesCardAberto(""); baixarPdfFichas([f]); }} className="w-full px-3 py-2.5 rounded-xl hover:bg-white text-fg font-bold text-xs text-left flex items-center gap-2"><FileDown size={14}/> Baixar PDF</button>}
                               {podeEditarFichas && <div className="h-px w-full bg-line-soft my-0.5"></div>}
                               {podeEditarFichas && <button onClick={() => pedirExclusao([f])} className="w-full px-3 py-2.5 rounded-xl hover:bg-red-50 text-red-600 font-bold text-xs text-left flex items-center gap-2"><Trash2 size={14}/> Excluir Receita</button>}
                             </div>
                           )}
                         </>
                       )}
                     />
                  );
               })}
            </div>
            </>
         )}
         {!loading && filtradas.length > 0 && (
           <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3 shadow-sm">
             <p className="text-xs font-bold text-fg">
               Mostrando {(pagina - 1) * porPagina + 1} a {Math.min(pagina * porPagina, filtradas.length)} de {filtradas.length} fichas
             </p>
             <div className="flex flex-wrap items-center justify-center gap-2">
               <button onClick={() => setPagina(p => Math.max(1, p - 1))} disabled={pagina <= 1} title="Página anterior" className="rounded-xl border border-line p-2 text-slate-900 disabled:opacity-30"><ChevronLeft size={17}/></button>
               <span className="min-w-24 text-center text-xs font-bold text-fg-soft">Página {pagina} de {totalPaginas}</span>
               <button onClick={() => setPagina(p => Math.min(totalPaginas, p + 1))} disabled={pagina >= totalPaginas} title="Próxima página" className="rounded-xl border border-line p-2 text-slate-900 disabled:opacity-30"><ChevronRight size={17}/></button>
             </div>
           </div>
         )}
      </main>

      {imprimirDe && (() => {
        const t = normalizarNome(imprimirDe.busca || "");
        const outras = fichas.filter(x => x.id !== imprimirDe.ficha.id && statusDaFicha(x) !== "inativa" && (!t || normalizarNome(x.nome_receita).includes(t)))
          .sort((a, b) => String(a.nome_receita).localeCompare(String(b.nome_receita), "pt-BR")).slice(0, 80);
        const escolhidas = imprimirDe.ids.map(id => fichas.find(x => x.id === id)).filter(Boolean);
        const alternar = (id) => setImprimirDe(v => ({ ...v, ids: v.ids.includes(id) ? v.ids.filter(x => x !== id) : [...v.ids, id] }));
        return (
          <div role="dialog" aria-modal="true" aria-label="Imprimir ficha" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setImprimirDe(null)}>
            <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-3xl bg-hf-surface p-5 sm:rounded-3xl" onClick={e => e.stopPropagation()}>
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-medium text-hf-muted">Imprimir ficha</p>
                  <h3 className="text-[18px] font-semibold text-hf-text">{imprimirDe.ficha.nome_receita}</h3>
                </div>
                <button type="button" onClick={() => setImprimirDe(null)} aria-label="Fechar" className="grid h-11 w-11 place-items-center rounded-full text-hf-muted"><X size={20} /></button>
              </div>
              {!imprimirDe.mais ? (
                <div className="grid gap-2">
                  <button type="button" onClick={() => { imprimirFichas([imprimirDe.ficha]); setImprimirDe(null); }}
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-hf-menu px-4 text-[16px] font-semibold text-white"><Printer size={18} /> Só esta ficha</button>
                  <button type="button" onClick={() => setImprimirDe(v => ({ ...v, mais: true }))}
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-hf-border px-4 text-[16px] font-semibold text-hf-text"><Plus size={18} /> Adicionar mais fichas (2 por folha)</button>
                </div>
              ) : (
                <>
                  <label className="mb-2 flex h-11 items-center gap-2 rounded-full border border-hf-border px-4">
                    <Search size={16} className="text-hf-muted" />
                    <input value={imprimirDe.busca} onChange={e => setImprimirDe(v => ({ ...v, busca: e.target.value }))} placeholder="Procurar ficha" aria-label="Procurar ficha" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
                  </label>
                  <ul className="min-h-0 flex-1 divide-y divide-hf-border overflow-y-auto rounded-2xl border border-hf-border">
                    {outras.map(x => (
                      <li key={x.id}>
                        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 px-4 py-2">
                          <input type="checkbox" checked={imprimirDe.ids.includes(x.id)} onChange={() => alternar(x.id)} className="h-5 w-5" />
                          <span className="min-w-0 flex-1 truncate text-[15px] text-hf-text">{x.nome_receita}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <button type="button" disabled={escolhidas.length < 1} onClick={() => { imprimirFichas(escolhidas, { duasPorFolha: escolhidas.length > 1 }); setImprimirDe(null); }}
                    className="mt-3 flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-hf-menu px-4 text-[16px] font-semibold text-white disabled:opacity-50">
                    <Printer size={18} /> Imprimir {escolhidas.length} {escolhidas.length === 1 ? "ficha" : `fichas · ${Math.ceil(escolhidas.length / 2)} folha${Math.ceil(escolhidas.length / 2) > 1 ? "s" : ""}`}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* PRÉVIA E CONFIGURAÇÃO DA IMPRESSÃO / PDF */}
      {modalImpressao && configImpressao && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-2 sm:p-4 backdrop-blur-sm">
          <div className="flex max-h-[calc(100dvh-1rem)] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-card shadow-2xl sm:max-h-[94vh]">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
              <div>
                <p className="text-3xs font-bold uppercase tracking-[0.18em] text-accent">Prévia do documento</p>
                <h2 className="text-xl font-black text-fg sm:text-2xl">{modalImpressao.lista.length} {modalImpressao.lista.length === 1 ? "ficha técnica" : "fichas técnicas"}</h2>
              </div>
              <button onClick={() => setModalImpressao(null)} className="rounded-full bg-card p-3 text-fg hover:bg-slate-200"><X size={20}/></button>
            </div>

            <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div className="space-y-5 border-b border-line bg-transparent p-4 sm:p-6 lg:border-b-0 lg:border-r">
                <div className="grid grid-cols-1 gap-3">
                  <label className="text-xs font-bold text-slate-900">Modelo
                    <select value={configImpressao.modelo} onChange={e => {
                      const modelo = e.target.value;
                      setConfigImpressao(atual => ({
                        ...atual, modelo,
                        livro: modelo === "livro",
                        capa: modelo === "livro",
                        indice: modelo === "livro",
                        custos: false,
                        preco: false,
                        cmv: false,
                        margem: false,
                        montagem: false,
                        observacoes: false,
                        responsaveis: false,
                        atualizacao: false,
                      }));
                    }} className="mt-1 w-full rounded-xl border border-line bg-card p-3 text-sm outline-none">
                      <option value="operacional">Operacional</option>
                      <option value="resumido">Resumo rápido</option>
                      <option value="livro">Livro completo</option>
                    </select>
                  </label>
                </div>

                {/* O resto fica guardado (dono, 28/11/2026: "isso é muito extenso"). */}
                <details className="rounded-xl border border-line bg-card">
                  <summary className="flex min-h-[48px] cursor-pointer items-center px-3 text-sm font-bold text-fg-soft">Mais opções: ordem, formato e conteúdo</summary>
                  <div className="space-y-4 border-t border-line p-3">
                    <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-bold text-slate-900">Ordem
                    <select value={configImpressao.ordem} onChange={e => setConfigImpressao(atual => ({...atual, ordem: e.target.value}))} className="mt-1 w-full rounded-xl border border-line bg-card p-3 text-sm outline-none">
                      <option value="selecao">Ordem da seleção</option>
                      <option value="nome">Nome A–Z</option>
                      <option value="categoria">Categoria</option>
                      <option value="tipo">Tipo</option>
                      <option value="personalizada">Personalizada</option>
                    </select>
                  </label>
                  <label className="text-xs font-bold text-slate-900">Formato
                    <select value={configImpressao.formato} onChange={e => setConfigImpressao(atual => ({...atual, formato: e.target.value}))} className="mt-1 w-full rounded-xl border border-line bg-card p-3 text-sm outline-none">
                      <option value="a4-retrato">A4 retrato</option>
                      <option value="a4-paisagem">A4 paisagem</option>
                    </select>
                  </label>
                    </div>
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-fg">Conteúdo incluído</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      ["foto", "Foto"], ["ingredientes", "Ingredientes"], ["preparo", "Preparo"],
                      ["codigo", "Código e versão"], ["equipamentos", "Equipamentos"],
                      ["armazenamento", "Armazenamento"], ["alergenicos", "Alergênicos"],
                      ["observacoes", "Observações"], ["responsaveis", "Responsável"],
                      ["atualizacao", "Datas"],
                      // Financeiro: só para quem pode ver custo.
                      ...(podeVerCustos ? [["custos", "Custo"], ["preco", "Preço"],
                                           ["cmv", "CMV"], ["margem", "Margem"]] : []),
                      ["capa", "Capa"], ["indice", "Índice"],
                    ].map(([campo, label]) => (
                      <label key={campo} className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-card px-3 py-2 text-xs font-bold text-fg-soft">
                        <input type="checkbox" checked={!!configImpressao[campo]} onChange={e => setConfigImpressao(atual => ({...atual, [campo]: e.target.checked, ...(campo === "capa" || campo === "indice" ? { livro: e.target.checked || atual.livro } : {})}))} className="h-4 w-4 accent-emerald-700"/>
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
                    <button onClick={salvarModeloImpressao} className="flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-black text-fg-soft"><Save size={17}/> Salvar como padrão</button>
                  </div>
                </details>


                {configImpressao.ordem === "personalizada" && modalImpressao.lista.length > 1 && (
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-fg">Arraste a ordem com as setas</p>
                    <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-line bg-card p-2">
                      {listaOrdenadaPrevia().map((ficha, indice, lista) => (
                        <div key={ficha.id} className="flex items-center gap-2 rounded-lg bg-transparent px-3 py-2">
                          <span className="w-6 text-xs font-bold text-subtle">{indice + 1}</span>
                          <span className="flex-1 truncate text-xs font-bold text-fg-soft">{ficha.nome_receita}</span>
                          <button onClick={() => moverFichaNaPrevia(ficha.id, -1)} disabled={indice === 0} className="p-1 text-fg disabled:opacity-20"><ArrowUp size={15}/></button>
                          <button onClick={() => moverFichaNaPrevia(ficha.id, 1)} disabled={indice === lista.length - 1} className="p-1 text-fg disabled:opacity-20"><ArrowDown size={15}/></button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden bg-card p-4 sm:p-6 lg:block">
                <div className={`mx-auto min-h-[420px] max-w-2xl rounded-lg border border-slate-300 bg-card p-5 shadow-xl ${configImpressao.formato === "a4-paisagem" ? "aspect-[1.414/1]" : "aspect-[1/1.414]"}`}>
                  <div className="flex items-start justify-between gap-3 border-b-2 border-emerald-700 pb-3">
                    <div>
                      <p className="text-3xs font-bold uppercase tracking-[0.2em] text-accent">{configImpressao.livro ? "Livro de fichas técnicas" : "Fichas técnicas"}</p>
                      <h3 className="mt-1 text-xl font-black text-fg">{unidadeInfo?.nome || "Seldeestrela"}</h3>
                    </div>
                    <BookOpen size={30} className="text-accent"/>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-transparent p-3"><p className="text-3xs font-bold uppercase text-subtle">Fichas</p><p className="text-2xl font-black text-slate-800">{modalImpressao.lista.length}</p></div>
                    <div className="rounded-xl bg-transparent p-3"><p className="text-3xs font-bold uppercase text-subtle">Estimativa</p><p className="text-2xl font-black text-slate-800">{estimarPaginasDocumento(modalImpressao.lista.length, configImpressao)} pág.</p></div>
                  </div>
                  <p className="mt-5 text-3xs font-bold uppercase tracking-wider text-subtle">Ordem do documento</p>
                  <div className="mt-2 space-y-2">
                    {listaOrdenadaPrevia().slice(0, 6).map((ficha, indice) => (
                      <div key={ficha.id} className="flex items-center gap-3 rounded-lg border border-line-soft px-3 py-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-3xs font-bold text-accent-strong">{indice + 1}</span>
                        <span className="truncate text-xs font-bold text-fg-soft">{ficha.nome_receita}</span>
                      </div>
                    ))}
                    {modalImpressao.lista.length > 6 && <p className="text-center text-xs font-bold text-subtle">+ {modalImpressao.lista.length - 6} fichas no documento</p>}
                  </div>
                  <p className="mt-5 text-3xs font-bold text-subtle">Modelo {configImpressao.modelo} · {configImpressao.formato === "a4-paisagem" ? "Paisagem" : "Retrato"} · {configImpressao.capa ? "Com capa" : "Sem capa"} · {configImpressao.indice ? "Com índice" : "Sem índice"}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-line bg-card p-4 sm:flex sm:justify-end sm:px-6">
              <button onClick={() => gerarDocumentoConfigurado("pdf")} className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-accent-soft px-4 py-2.5 text-sm font-black text-accent-strong"><Download size={17}/> Gerar PDF</button>
              <button onClick={() => gerarDocumentoConfigurado("imprimir")} className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-black text-accent-fg hover:opacity-90"><Printer size={17}/> Imprimir</button>
            </div>
          </div>
        </div>
      )}

      {modalCategorias && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4" onClick={() => setModalCategorias(false)}>
          <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-card p-5 sm:p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className={`text-xs font-bold uppercase tracking-widest ${modoFicha === "preparos" ? "text-amber-700" : "text-accent"}`}>{modoFicha === "preparos" ? "Ambiente de preparos" : "Ambiente de pratos e montagens"}</p>
                <h3 className="mt-1 text-2xl font-black text-fg">Gerenciar categorias de {modoFicha === "preparos" ? "preparos" : deptUrl === "bar" ? "drinks e produtos" : "pratos"}</h3>
                <p className="mt-1 text-sm font-semibold leading-relaxed text-fg">As categorias ficam disponíveis para toda a equipe desta unidade.</p>
              </div>
              <button type="button" onClick={() => setModalCategorias(false)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-card text-fg hover:bg-slate-200"><X size={20} /></button>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={novaCategoria}
                onChange={e => setNovaCategoria(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") criarCategoria(); }}
                placeholder={modoFicha === "preparos" ? "Ex.: Molhos da casa" : deptUrl === "bar" ? "Ex.: Coquetéis autorais" : "Ex.: Pratos executivos"}
                className="min-h-12 flex-1 rounded-xl border border-slate-300 px-4 text-base font-bold text-slate-800 outline-none focus:border-emerald-500"
              />
              <button type="button" disabled={salvandoCategoria || !novaCategoria.trim()} onClick={criarCategoria} className="min-h-12 rounded-xl bg-accent px-5 text-sm font-black text-accent-fg hover:bg-accent disabled:opacity-50">
                {salvandoCategoria ? "Salvando..." : "Criar categoria"}
              </button>
            </div>

            <div className="mt-5 space-y-2">
              {categoriasDisponiveis.map(cat => {
                const quantidade = fichasDoModo.filter(f => f.categoria === cat).length;
                return (
                  <div key={cat} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-transparent px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-black text-slate-800">{cat}</p>
                      <p className="text-xs font-semibold text-fg">{quantidade} {quantidade === 1 ? "ficha nesta categoria" : "fichas nesta categoria"}</p>
                    </div>
                    <button type="button" onClick={() => excluirCategoria(cat)} title={`Excluir categoria ${cat}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-rose-200 bg-card text-rose-600 hover:bg-rose-50"><Trash2 size={17} /></button>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 border-t border-line pt-5">
              <h4 className="text-base font-black text-fg">Organizar {modoFicha === "preparos" ? "receitas" : deptUrl === "bar" ? "drinks" : "pratos"}</h4>
              <p className="mt-1 text-xs font-semibold text-fg">Escolha diretamente em qual categoria cada item deve aparecer.</p>
              <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
                {[...fichasDoModo].sort(ordenarFichas).map(ficha => (
                  <div key={ficha.id} className="grid gap-2 rounded-xl border border-line bg-card p-3 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-center">
                    <p className="truncate text-sm font-black text-slate-800" title={ficha.nome_receita}>{ficha.nome_receita}</p>
                    <select
                      value={ficha.categoria || ""}
                      disabled={alterandoCategoriaId === ficha.id}
                      onChange={e => organizarFichaNaCategoria(ficha, e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-slate-300 bg-card px-3 text-sm font-bold text-fg-soft outline-none focus:border-emerald-500 disabled:opacity-60"
                    >
                      <option value="">Sem categoria</option>
                      {categoriasDisponiveis.map(categoria => <option key={categoria} value={categoria}>{categoria}</option>)}
                    </select>
                  </div>
                ))}
                {fichasDoModo.length === 0 && <p className="rounded-xl bg-transparent p-4 text-center text-sm font-semibold text-fg">Nenhuma ficha cadastrada neste grupo.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TELA DE VISUALIZAÇÃO DA FICHA (igual à referência) */}
      {fichaView && (() => {
         const f = fichaView;
         const peso = infoPesoFicha(f, fichas);
         const custoTotal = custoTotalDaFicha(f, fichas);
         const unR = String(f.rendimento_unidade || "porcao").toLowerCase();
         const rendimentoOriginal = Number(f.rendimento_porcoes) || 0;
         const porcoes = (unR === "porcao" || unR === "un") ? rendimentoOriginal : (peso?.porcoes || 0);
         const custoPorcao = porcoes > 0 ? custoTotal / porcoes : custoTotal;
         const padraoSetor = rendimentoPadronizado(f);
         const rend = padraoSetor.valor;
         const labelUn = padraoSetor.unidade === "l" ? "L" : "kg";
         const custoKg = rend > 0 ? custoTotal / rend : null;
         const prod = produtos.find(x => x.ficha_id === f.id || String(x.nome_produto || "").toLowerCase() === String(f.nome_receita || "").toLowerCase());
         const preco = Number(prod?.preco_venda) || 0;
         const meta = Number(f.cmv_meta) || 30;
         const cmv = preco > 0 ? (custoPorcao / preco) * 100 : null;
         const margem = cmv !== null ? 100 - cmv : null;
         const markup = preco > 0 && custoPorcao > 0 ? preco / custoPorcao : null;
         const precoSugerido = meta > 0 ? custoPorcao / (meta / 100) : 0;
         const pesoPorcaoG = Number(f.peso_porcao_g) || 0;
         const simN = Number(String(simPesoView).replace(",", ".")) || 0;
         const simPorcoes = pesoPorcaoG > 0 ? Math.floor(simN / pesoPorcaoG) : 0;
         const simSobra = pesoPorcaoG > 0 ? simN - simPorcoes * pesoPorcaoG : 0;
         const linhas = linhasDaFicha(f, fichas);
         const nf = (n) => (+Number(n || 0).toFixed(3)).toLocaleString("pt-BR");
         // Quantidade da receita em g e ml, nunca em kg ou L (dono, 27/11/2026:
         // "tudo que estiver em kg aparecer em g"). O preço continua por kg/L.
         const emMiudo = (un) => { const u = String(un || "").toLowerCase(); return u === "kg" ? ["g", 1000] : u === "l" ? ["ml", 1000] : [u, 1]; };
         const qtdMiuda = (n, un) => { const [u, f] = emMiudo(un); return `${nf(Number(n || 0) * f)} ${u}`; };
         const setorTxt = f.departamento === "bar" ? "Bar" : "Cozinha";
         // Bar: rendimento sempre em ml (dono, 28/11/2026: "0,162 L" → "162 ml").
         const rendTxt = labelUn === "L" ? qtdMiuda(rend, "l") : `${nf(rend)} ${labelUn}`;
         const fechar = () => { setBasesAbertas([]); setFichaView(null); };
         return (
            <div className="fixed inset-0 z-[55] bg-slate-900/50 backdrop-blur-sm flex items-start justify-center p-0 sm:p-4 overflow-y-auto overscroll-contain">
               <div className="erp-ficha erp-ficha-ver bg-slate-50 w-full max-w-6xl min-h-full sm:min-h-0 sm:rounded-[28px] shadow-2xl flex flex-col animate-in fade-in zoom-in-95 sm:my-8 overflow-hidden">
                  {/* CABEÇALHO enxuto (dono, 28/11/2026: "muito informação"): voltar,
                      nome, tipo · setor; Editar e um "Mais" com o resto. */}
                  <div className="bg-card border-b border-line-soft px-4 sm:px-6 py-3">
                     <div className="flex items-center gap-2">
                        <button onClick={fechar} aria-label="Voltar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-900 hover:bg-slate-100"><ArrowLeft size={19} /></button>
                        <div className="min-w-0 flex-1">
                           <h2 className="truncate text-lg font-black text-fg sm:text-xl">{f.nome_receita}</h2>
                           <p className="text-2xs font-bold text-fg">
                              {tipoNoBar(f) ? `${ROTULO_NO_BAR[tipoNoBar(f)]}${f.categoria ? ` · ${f.categoria}` : ""}` : (f.categoria || (f.eh_base ? "Receita" : f.tipo_base === "porcao" ? "Porção" : "Prato"))} · {setorTxt}
                              {statusDaFicha(f) === "inativa" && <span className="ml-1.5 rounded-full bg-slate-200 px-2 py-0.5 text-3xs font-bold uppercase">Inativa</span>}
                           </p>
                        </div>
                        {podeEditarFichas && <button onClick={() => { fechar(); abrirEditar(f); }} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3 text-sm font-black text-accent-fg shadow-sm"><Edit3 size={16} /> Editar</button>}
                        <button onClick={() => setMaisFicha((v) => !v)} aria-expanded={maisFicha} aria-label="Mais ações" className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${maisFicha ? "border-hf-menu bg-hf-menu text-white" : "border-line bg-card text-slate-900"}`}><MoreHorizontal size={18} /></button>
                     </div>
                     {maisFicha && (
                        <div className="mt-2 grid grid-cols-2 gap-1.5">
                           {!f.eh_base && podeImprimirFichas && <button onClick={() => { setMaisFicha(false); abrirPreviaImpressao("imprimir", [f]); }} className="flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-900"><Printer size={16} /> Imprimir</button>}
                           {!f.eh_base && podeImprimirFichas && <button onClick={() => { setMaisFicha(false); abrirPreviaImpressao("pdf", [f]); }} className="flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-900"><Download size={16} /> PDF</button>}
                           {!f.eh_base && <button onClick={() => { setMaisFicha(false); abrirSimulacao(f); }} className="flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-900"><Calculator size={16} /> Simular rendimento</button>}
                           {podeEditarFichas && <button onClick={async () => { setMaisFicha(false); if (await pedirExclusao([f])) fechar(); }} className="flex min-h-[44px] items-center gap-2 rounded-xl bg-red-50 px-3 text-sm font-bold text-red-600"><Trash2 size={16} /> Excluir</button>}
                        </div>
                     )}
                  </div>

                  {/* ABAS */}
                  <div className="bg-card border-b border-line-soft px-4 sm:px-6 flex gap-1 overflow-x-auto">
                     {/* Base: modo de preparo; prato da cozinha: sem montagem; drink do bar:
                         montagem do drink (dono, 28/11/2026). */}
                     {[["ficha", "Ficha técnica"],
                       ...(f.eh_base ? [["preparo", "Modo de preparo"]] : tipoNoBar(f) === "drink" ? [["preparo", "Montagem do drink"]] : []),
                       ["custos", "Histórico de custos"]].map(([id, rot]) => (
                        <button key={id} onClick={() => setViewTab(id)}
                           className={`shrink-0 px-3 py-3 text-sm font-black border-b-2 transition-colors ${viewTab === id ? "border-emerald-600 text-accent" : "border-transparent text-subtle hover:text-slate-900"}`}>
                           {rot}
                        </button>
                     ))}
                  </div>

                  {/* CORPO: conteúdo + sidebar */}
                  <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4 sm:gap-5 items-start">
                     {/* COLUNA PRINCIPAL */}
                     <div className="flex flex-col gap-4 sm:gap-5">
                        {viewTab === "ficha" && (<>
                        {/* "Informações gerais" saiu (dono, 28/11/2026): o que importa foi para
                            o rodapé dos ingredientes e para o quadro Informações. */}
                        {/* Ficha no visual do documento (dono, 28/11/2026: "deixe a ficha
                            técnica nesse visual" e "juntar os dois"): ingredientes e
                            composição do custo numa tabela só; custos no fim. */}
                        {(() => {
                           const ordenadas = [...linhas.filter(l => l.base), ...linhas.filter(l => !l.base)];
                           let alerg = null;
                           try { alerg = dadosDaFicha(f, { todasFichas: fichas }).alergenicos || null; } catch { alerg = null; }
                           const ident = [
                              ["Categoria", tipoNoBar(f) ? ROTULO_NO_BAR[tipoNoBar(f)] : (f.categoria || (f.eh_base ? "Receita" : f.tipo_base === "porcao" ? "Porção" : "Prato"))],
                              [tipoNoBar(f) === "produto" ? "Quantidade" : "Rendimento", rend ? rendTxt : "—"],
                              ...(pesoPorcaoG > 0 ? [["Porção", `${nf(pesoPorcaoG)} g`]] : []),
                              ["Setor", setorTxt],
                           ];
                           const TituloDoc = ({ texto, faixa = false }) => faixa
                              ? <h3 className="rounded-lg bg-[color:var(--tipo)] px-3 py-2 text-xs font-black uppercase tracking-[0.14em] text-[color:var(--tipo-fg)]">{texto}</h3>
                              : <h3 className="border-b-2 border-[color:var(--tipo)] pb-1 text-xs font-black uppercase tracking-[0.14em] text-[color:var(--tipo)]">{texto}</h3>;
                           return (
                              <article style={estiloDoTipo(configDaFicha(f))} className="order-1 rounded-2xl border border-line bg-card p-4 sm:p-6">
                                 <h2 className="font-serif text-2xl font-bold leading-tight text-fg sm:text-3xl">{f.nome_receita}</h2>
                                 <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                                    {ident.map(([r, v]) => (
                                       <div key={r}><dt className="text-3xs font-bold uppercase tracking-wider text-fg">{r}</dt><dd className="text-sm font-black text-fg">{v}</dd></div>
                                    ))}
                                 </dl>

                                 {!f.produto_pronto && (
                                    <section className="mt-5">
                                       <TituloDoc texto="Ingredientes" faixa />
                                       {ordenadas.length === 0 ? <p className="px-2 py-3 text-sm font-semibold text-fg">Sem ingredientes cadastrados.</p> : (
                                          <table className="mt-2 w-full text-[15px]">
                                             <thead>
                                                <tr className="border-b border-line text-left text-3xs font-bold uppercase tracking-wider text-fg">
                                                   <th className="px-2 pb-1.5 font-bold">Ingrediente</th>
                                                   <th className="px-2 pb-1.5 text-right font-bold">{podeVerCustos ? "Quantidade · custo" : "Quantidade"}</th>
                                                </tr>
                                             </thead>
                                             <tbody>
                                                {ordenadas.map((l, i) => {
                                                   const pct = custoTotal > 0 ? (l.custoTot / custoTotal) * 100 : 0;
                                                   return (
                                                      <tr key={`${l.nome}-${i}`} onClick={l.baseId ? () => setBasesAbertas([l.baseId]) : undefined}
                                                         className={`border-b border-line-soft even:bg-[color:var(--tipo-soft)] ${l.baseId ? "cursor-pointer active:bg-[color:var(--tipo-soft)]" : ""}`}>
                                                         <td className="px-2 py-2 align-top">
                                                            {/* Base: toque abre a receita dela num pop-up. */}
                                                            <span className={`font-semibold text-fg ${l.baseId ? "underline decoration-dotted underline-offset-4" : ""}`}>{l.nome}</span>
                                                            {l.base ? <span className="ml-2 inline-flex items-center gap-0.5 rounded border border-[color:var(--ficha-preparo)] px-1.5 text-3xs font-bold uppercase tracking-wider text-[color:var(--ficha-preparo)]">base · ver receita <ChevronRight size={11} /></span> : null}
                                                            {podeVerCustos && (
                                                               <span className="mt-1 block">
                                                                  <span className="block text-xs font-semibold text-fg-soft">{fmtBRL(l.custoUnit)}/{l.unCusto === "L" ? "L" : String(l.unCusto || "").toLowerCase()}{l.fc ? ` · FC ${nf(l.fc)}%` : ""}</span>
                                                                  <span className="mt-1 block h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-line-soft"><span className="block h-full rounded-full bg-[color:var(--tipo)]" style={{ width: `${Math.min(100, pct)}%` }} /></span>
                                                               </span>
                                                            )}
                                                         </td>
                                                         <td className="whitespace-nowrap px-2 py-2 text-right align-top">
                                                            <span className="block font-black text-fg">{qtdMiuda(l.bruta, l.un)}</span>
                                                            {podeVerCustos && <span className="block text-sm font-bold tabular-nums text-fg">{fmtBRL(l.custoTot)}</span>}
                                                            {podeVerCustos && <span className="block text-xs font-semibold tabular-nums text-fg-soft">{pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>}
                                                         </td>
                                                      </tr>
                                                   );
                                                })}
                                             </tbody>
                                          </table>
                                       )}
                                    </section>
                                 )}

                                 <div className="mt-5 grid gap-5 sm:grid-cols-2">
                                    {alerg && (
                                       <section>
                                          <TituloDoc texto="Alergênicos" />
                                          <p className="mt-2 px-2 text-sm font-semibold text-fg">
                                             {alerg.contem?.length ? <><b>Contém:</b> {alerg.contem.join(", ")}.</> : "Não contém alergênicos cadastrados."}
                                             {alerg.podeConter ? <><br /><b>Pode conter:</b> {alerg.podeConter}.</> : null}
                                          </p>
                                       </section>
                                    )}
                                    {podeVerCustos && (
                                       <section>
                                          <TituloDoc texto="Custos" />
                                          <dl className="mt-2 divide-y divide-line-soft">
                                             {(() => {
                                                // Perda no preparo encarece o quilo pronto (dono, 28/11/2026:
                                                // "se isso ocorre logo o custo dele é maior… tem que aparecer
                                                // na ficha"). Soma só o que é peso/volume.
                                                const fatorUn = { KG: 1, G: 0.001, L: 1, ML: 0.001 };
                                                const somaKg = linhas.reduce((t, l) => t + (fatorUn[l.un] ? l.liquida * fatorUn[l.un] : 0), 0);
                                                const perdaKg = somaKg > 0 && rend > 0 && !tipoNoBar(f) ? somaKg - rend : 0;
                                                const temPerda = perdaKg > somaKg * 0.005;
                                                // Só o nome: sem custo inventado (dono, 30/11/2026).
                                                if (fichaSemReceita(f)) return [["Receita pendente", "DADOS INSUFICIENTES", true]];
                                                const linhasCusto = [["Custo total da receita", fmtBRL(custoTotal), true],
                                                   ...(custoKg !== null ? [[`1 ${labelUn} pronto custa`, fmtBRL(custoKg), true]] : []),
                                                   [tipoNoBar(f) === "produto" ? "Quantidade" : "Rende", rendTxt, false],
                                                   ...(temPerda ? [
                                                      ["Ingredientes somam", `${nf(somaKg)} ${labelUn}`, false],
                                                      ["Perda no preparo", `${qtdMiuda(perdaKg, labelUn)} (${((perdaKg / somaKg) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`, false],
                                                      [`Sem a perda, 1 ${labelUn} custaria`, fmtBRL(custoTotal / somaKg), false],
                                                   ] : [])];
                                                return linhasCusto;
                                             })().map(([r, v, forte]) => (
                                                <div key={r} className={`grid grid-cols-[55%_1fr] gap-3 px-2 py-2 text-sm ${forte ? "font-black" : ""}`}>
                                                   <dt className={forte ? "text-fg" : "font-semibold text-fg"}>{r}</dt>
                                                   <dd className="text-right font-bold tabular-nums text-fg">{v}</dd>
                                                </div>
                                             ))}
                                          </dl>
                                       </section>
                                    )}
                                 </div>
                              </article>
                           );
                        })()}
                        </>)}

                        {/* ABA: MODO DE PREPARO / MONTAGEM E GUARNIÇÃO */}
                        {viewTab === "preparo" && (
                           <div className="bg-card rounded-2xl border border-line shadow-sm p-4 sm:p-5">
                              <p className="text-2xs font-bold uppercase tracking-widest text-accent mb-3">
                                 {f.eh_base ? "Modo de preparo" : "Montagem do drink"}
                              </p>
                              {f.guarnicao ? (
                                 <div className="mb-4 p-3 rounded-xl bg-transparent border border-line">
                                    <p className="text-3xs font-bold uppercase tracking-wider text-fg">Guarnição / Acompanhamento</p>
                                    <p className="text-sm font-bold text-slate-800 mt-0.5">{f.guarnicao}</p>
                                 </div>
                              ) : null}
                              {(() => {
                                 const passos = String(f.modo_preparo || f.padrao_montagem || "").split(/\n+/).map(s => s.trim()).filter(Boolean);
                                 if (!passos.length) return <p className="text-sm text-subtle font-medium">Nenhum passo de {f.eh_base ? "modo de preparo" : "montagem"} cadastrado. Use <b>Editar ficha</b> para adicionar.</p>;
                                 return (
                                    <ol className="space-y-2.5">
                                       {passos.map((p, i) => (
                                          <li key={i} className="flex gap-3">
                                             <span className="w-7 h-7 shrink-0 rounded-full bg-emerald-100 text-emerald-700 font-black text-sm flex items-center justify-center">{i + 1}</span>
                                             <span className="text-sm text-fg-soft font-medium leading-relaxed pt-0.5">{p.replace(/^\d+[.)\-\s]+/, "")}</span>
                                          </li>
                                       ))}
                                    </ol>
                                 );
                              })()}
                           </div>
                        )}

                        {/* ABA: HISTÓRICO DE CUSTOS */}
                        {viewTab === "custos" && (
                           <div className="space-y-4 sm:space-y-5">
                              {/* Oscilação do custo do prato, reconstruída do histórico de preço
                                  dos ingredientes (dono, 28/11/2026). */}
                              {!f.eh_base && podeVerCustos && (
                                <div className="bg-card rounded-2xl border border-line shadow-sm p-4 sm:p-5">
                                  <p className="mb-2 text-2xs font-bold uppercase tracking-widest text-accent">Custo por porção mês a mês</p>
                                  <CustoNoTempo ficha={f} fichas={fichas} produtos={produtos} params={paramsSis} unidadeId={unidadeAtiva} />
                                </div>
                              )}
                              {/* Linha do tempo */}
                              <div className="bg-card rounded-2xl border border-line shadow-sm p-4 sm:p-5">
                                 <div className="flex items-center justify-between gap-2 mb-3">
                                    <p className="text-2xs font-bold uppercase tracking-widest text-accent">Histórico de custos</p>
                                    <button onClick={() => registrarCustoAtual(f, "manual")} disabled={registrandoCusto || histStatus === "sem_tabela"}
                                       className="inline-flex items-center gap-1.5 rounded-xl bg-accent hover:bg-accent disabled:opacity-50 text-accent-fg font-bold text-xs px-3 py-2">
                                       <Plus size={14} /> {registrandoCusto ? "Registrando..." : "Registrar custo atual"}
                                    </button>
                                 </div>
                                 {histStatus === "sem_tabela" ? (
                                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 font-medium leading-relaxed">
                                       Para guardar a variação de custo ao longo do tempo, rode a migração <b>db/migracao_ficha_custo_historico.sql</b> no SQL Editor do Supabase. Depois disso, cada alteração de custo fica registrada aqui automaticamente.
                                    </div>
                                 ) : histStatus === "carregando" ? (
                                    <p className="text-sm text-subtle font-medium">Carregando histórico...</p>
                                 ) : histCustos.length === 0 ? (
                                    <p className="text-sm text-subtle font-medium">Nenhum custo registrado ainda. Toque em <b>Registrar custo atual</b> para criar o primeiro ponto — ou salve a ficha após mudar ingredientes.</p>
                                 ) : (
                                    <div className="space-y-2">
                                       {histCustos.map((h, i) => {
                                          const dif = h.diferenca == null ? null : Number(h.diferenca);
                                          const pct = h.diferenca_pct == null ? null : Number(h.diferenca_pct);
                                          const subiu = dif != null && dif > 0.005;
                                          const desceu = dif != null && dif < -0.005;
                                          const origemTxt = h.origem === "edicao_ficha" ? "edição" : h.origem === "variacao_preco" ? "variação de preço" : "manual";
                                          return (
                                             <div key={h.id || i} className="flex items-center justify-between gap-3 rounded-xl border border-line-soft bg-transparent px-3 py-2.5">
                                                <div className="min-w-0">
                                                   <p className="text-sm font-black text-slate-800">{fmtBRL(Number(h.custo_total) || 0)}<span className="text-2xs font-bold text-subtle ml-1.5">total{h.custo_porcao != null ? ` · ${fmtBRL(Number(h.custo_porcao))}/porção` : ""}</span></p>
                                                   <p className="text-3xs font-bold text-subtle">{new Date(h.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} · {origemTxt}{h.usuario_nome ? ` · ${h.usuario_nome}` : ""}</p>
                                                </div>
                                                {dif == null ? (
                                                   <span className="text-3xs font-bold uppercase tracking-wider text-subtle shrink-0">1º registro</span>
                                                ) : (
                                                   <span className={`text-xs font-bold shrink-0 ${subiu ? "text-red-600" : desceu ? "text-accent" : "text-subtle"}`}>
                                                      {subiu ? "▲" : desceu ? "▼" : "="} {fmtBRL(Math.abs(dif))}{pct != null ? ` (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)` : ""}
                                                   </span>
                                                )}
                                             </div>
                                          );
                                       })}
                                    </div>
                                 )}
                              </div>

                           </div>
                        )}
                     </div>

                     {/* SIDEBAR */}
                     <div className="space-y-4 lg:sticky lg:top-0">
                        {/* INFORMAÇÕES — um quadro só (dono, 28/11/2026: "tirar informações
                            gerais e melhorar o informações adicionais para uma tela só"). */}
                        {/* O quadro "Informações" (categoria, setor, rende, porção, tempo e
                            validade) saiu (dono, 28/11/2026: "Tire isso"). Ficam só a foto, a
                            observação e a conta de porções, quando existem. */}
                        {viewTab === "ficha" && (f.imagem || f.observacoes || pesoPorcaoG > 0) && (
                        <div className="bg-card rounded-2xl border border-line shadow-sm p-4 sm:p-5">
                           {f.imagem ? (
                             <div onClick={() => { if (podeEditarFichas) { fechar(); abrirEditar(f); } }} className="mb-3 h-40 w-full cursor-pointer overflow-hidden rounded-xl border border-line">
                               <img src={`data:image/jpeg;base64,${f.imagem}`} alt={f.nome_receita} className="h-full w-full object-cover" />
                             </div>
                           ) : null}
                           {f.observacoes && <p className="text-[13px] font-medium leading-relaxed text-fg">{f.observacoes}</p>}
                           {pesoPorcaoG > 0 && (
                              <div className={f.observacoes || f.imagem ? "mt-3 border-t border-line-soft pt-3" : ""}>
                                 <p className="text-2xs font-bold text-fg-soft">Quantas porções dá?</p>
                                 <div className="mt-1 flex items-center gap-2">
                                    <div className="flex flex-1 items-center overflow-hidden rounded-xl border border-line">
                                       <input type="text" inputMode="decimal" value={simPesoView} onChange={e => setSimPesoView(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="Peso disponível" className="min-w-0 flex-1 bg-transparent px-3 py-2.5 font-black text-slate-800 outline-none" />
                                       <span className="px-3 text-xs font-bold text-subtle">g</span>
                                    </div>
                                    <div className="text-right">
                                       <p className="text-lg font-black leading-none text-accent">{simN > 0 ? `${simPorcoes} porç.` : "—"}</p>
                                       <p className="mt-0.5 text-3xs font-bold text-subtle">{simN > 0 ? `sobra ${nf(simSobra)} g` : `de ${nf(pesoPorcaoG)} g`}</p>
                                    </div>
                                 </div>
                              </div>
                           )}
                        </div>
                        )}
                     </div>
                  </div>
               </div>
            </div>
         );
      })()}

      {fichaView && basesAbertas.length > 0 && (() => {
         const b = fichas.find((x) => x.id === basesAbertas[basesAbertas.length - 1]);
         if (!b) return null;
         return (
            <ReceitaDaBase key={b.id} base={b} fichas={fichas} podeVerCustos={podeVerCustos} profundidade={basesAbertas.length - 1}
               onAbrirBase={(id) => setBasesAbertas((p) => [...p, id])}
               onVoltar={() => setBasesAbertas((p) => p.slice(0, -1))}
               onFechar={() => setBasesAbertas([])} />
         );
      })()}

      {modalEscolhaNovo && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setModalEscolhaNovo(false)}>
          <div className="w-full max-w-lg rounded-t-3xl bg-card p-4 shadow-2xl sm:rounded-3xl sm:p-6" onClick={evento => evento.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-3xs font-bold uppercase tracking-[.16em] text-orange-600">Nova ficha técnica</p>
                <h2 className="mt-1 text-xl font-black text-fg">Como deseja começar?</h2>
                <p className="mt-1 text-sm font-semibold text-fg">Você pode completar uma ficha agora ou cadastrar vários títulos para preencher depois.</p>
              </div>
              <button onClick={() => setModalEscolhaNovo(false)} aria-label="Fechar" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-card text-fg"><X size={17}/></button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button onClick={() => { setModalEscolhaNovo(false); abrirNova(); }} className="flex min-h-[74px] items-center gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-3 text-left text-orange-950 hover:border-orange-400">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-600 text-white"><Edit3 size={19}/></span>
                <span><strong className="block text-sm font-black">Criar uma ficha</strong><small className="mt-0.5 block font-semibold text-orange-700">Preencher a ficha completa agora</small></span>
              </button>
              <button onClick={() => { setModalEscolhaNovo(false); setTitulosLote(""); setModalTitulosLote(true); }} className="flex min-h-[74px] items-center gap-3 rounded-2xl border border-line bg-transparent p-3 text-left text-fg hover:border-orange-300">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-800 text-white"><LayoutList size={19}/></span>
                <span><strong className="block text-sm font-black">Adicionar vários títulos</strong><small className="mt-0.5 block font-semibold text-fg">Completar cada ficha depois</small></span>
              </button>
            </div>
          </div>
        </div>
      )}

      {modalTitulosLote && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => !salvandoTitulosLote && setModalTitulosLote(false)}>
          <div className="flex max-h-[100dvh] w-full max-w-xl flex-col rounded-t-3xl bg-card shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl" onClick={evento => evento.stopPropagation()}>
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line-soft p-4 sm:p-5">
              <div>
                <p className="text-3xs font-bold uppercase tracking-[.16em] text-orange-600">Cadastro rápido</p>
                <h2 className="mt-1 text-xl font-black text-fg">Adicionar títulos de {deptUrl === "bar" ? "drinks" : "pratos"}</h2>
                <p className="mt-1 text-sm font-semibold text-fg">Digite um {deptUrl === "bar" ? "drink" : "prato"} por linha. Eles serão salvos para você completar depois.</p>
              </div>
              <button disabled={salvandoTitulosLote} onClick={() => setModalTitulosLote(false)} aria-label="Fechar" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-card text-fg disabled:opacity-40"><X size={17}/></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <label className="text-xs font-bold uppercase tracking-wider text-fg">Títulos</label>
              <textarea autoFocus value={titulosLote} onChange={evento => setTitulosLote(evento.target.value)} placeholder={deptUrl === "bar" ? "Ex.:\nCaipirinha de limão\nGin tônica\nMoscow mule" : "Ex.:\nAçaí de 300 ml\nAçaí de 500 ml\nBatata frita com cheddar"} className="mt-2 min-h-[220px] w-full resize-y rounded-2xl border-2 border-line bg-transparent p-4 text-base font-semibold leading-8 text-slate-800 outline-none focus:border-orange-500"/>
              <p className="mt-2 text-xs font-semibold text-subtle">Títulos repetidos ou que já existem serão ignorados.</p>
            </div>
            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line-soft bg-transparent p-3 sm:p-4" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
              <button disabled={salvandoTitulosLote} onClick={() => setModalTitulosLote(false)} className="min-h-10 rounded-xl px-4 text-sm font-black text-fg hover:bg-slate-200 disabled:opacity-40">Cancelar</button>
              <button disabled={salvandoTitulosLote || !titulosLote.trim()} onClick={salvarTitulosEmLote} className="flex min-h-11 items-center gap-2 rounded-xl bg-orange-600 px-5 text-sm font-black text-white shadow-lg shadow-orange-600/20 hover:bg-orange-700 disabled:opacity-50">
                {salvandoTitulosLote ? <Loader2 size={17} className="animate-spin"/> : <Plus size={17}/>} {salvandoTitulosLote ? "Criando..." : "Criar títulos"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CRIAÇÃO DA FICHA TÉCNICA */}
      {modalNovo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-2 sm:p-4">
             <div className="erp-ficha erp-editor-ficha bg-card rounded-3xl sm:rounded-[32px] w-full max-w-4xl max-h-[calc(100dvh-1rem)] sm:max-h-[94vh] overflow-hidden shadow-2xl animate-in zoom-in-95 flex flex-col">
               <style>{`
                 .erp-editor-ficha label { font-size: 13px !important; line-height: 1.4; }
                 .erp-editor-ficha input, .erp-editor-ficha select, .erp-editor-ficha textarea { font-size: 16px !important; line-height: 1.5; }
                 .erp-editor-ficha input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), .erp-editor-ficha select { min-height: 48px; }
                 .erp-editor-ficha textarea { line-height: 1.65; }
                 .erp-editor-ficha [class*="text-3xs"], .erp-editor-ficha [class*="text-3xs"] { font-size: 12px !important; }
                 .erp-editor-ficha [class*="text-2xs"] { font-size: 13px !important; }
               `}</style>
               
               {/* HEADER DO MODAL */}
               <div className="flex justify-between items-center gap-3 p-4 sm:px-6 sm:py-5 border-b border-line-soft bg-card">
                  <div className="min-w-0">
                     <p className={`text-3xs font-bold uppercase tracking-[.18em] ${form.eh_base ? "text-amber-700" : "text-accent"}`}>{form.eh_base ? "Receita" : form.produto_pronto ? "Produto pronto" : form.porcao ? "Porção" : deptUrl === "bar" ? (form.so_produto || ingFicha.length === 1 ? "Produto" : "Drink") : "Prato"}</p>
                     <h2 className="font-black text-2xl sm:text-3xl text-slate-800">{form.id ? "Editar ficha técnica" : "Nova ficha técnica"}</h2>
                     <p className="text-sm font-bold text-fg mt-1">{ingFicha.length} ingrediente(s) · custo atual <span className="text-success font-black">{fmtBRL(custoTotalFormulario(ingFicha))}</span></p>
                  </div>
                  <button onClick={() => { if (form.nome_receita?.trim() || ingFicha.length) { if (!confirm("Fechar sem salvar? O que você montou nesta ficha será descartado.")) return; } rascunhoFicha.descartar(); setModalNovo(false); }} aria-label="Fechar a ficha" className="w-12 h-12 shrink-0 bg-card rounded-full flex items-center justify-center text-fg hover:bg-slate-200"><X size={21}/></button>
               </div>

               {/* A barra de passos (1. Dados … 4.) saiu (dono, 28/11/2026: "Tirar isso"). */}

               {/* BODY DO MODAL COM SCROLL */}
               <div className="flex-1 overflow-y-auto p-4 sm:p-7 bg-slate-50 custom-scrollbar">
                  
                   {/* COLUNA ESQUERDA: Dados Básicos e Foto */}
                  <div id="ficha-dados" className="space-y-4 scroll-mt-24">
                     <div className="flex gap-4">
                        <div className="w-24 h-24 shrink-0 relative">
                           <div onClick={() => fileInputRef.current?.click()} className="w-full h-full rounded-2xl border-2 border-dashed border-slate-300 bg-transparent flex items-center justify-center cursor-pointer hover:bg-card hover:border-emerald-400 overflow-hidden relative group transition-colors">
                              {form.imagem ? (
                                 <>
                                    <img src={`data:image/jpeg;base64,${form.imagem}`} className="w-full h-full object-cover" alt="Foto do Prato" />
                                    <div className="absolute inset-0 bg-black/50 hidden group-hover:flex items-center justify-center text-white"><Camera size={24}/></div>
                                 </>
                              ) : (
                                 <div className="text-center">
                                    <Camera size={24} className="mx-auto text-subtle mb-1"/>
                                    <span className="text-3xs font-bold text-fg uppercase tracking-widest">Foto</span>
                                 </div>
                              )}
                              <input type="file" ref={fileInputRef} onChange={handleMudarFotoForm} accept="image/*" className="hidden" />
                           </div>
                           {form.imagem && (
                              <button type="button" onClick={() => setForm({ ...form, imagem: "" })} title="Remover foto"
                                 className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-md hover:bg-rose-600">
                                 <X size={14} />
                              </button>
                           )}
                        </div>
                        <div className="flex-1">
                           <label className="text-xs font-bold text-fg uppercase tracking-widest">{form.produto_pronto || form.so_produto ? "Nome do produto" : form.eh_base ? "Nome da receita" : form.porcao ? "Nome da porção" : deptUrl === "bar" ? "Nome do drink" : "Nome do prato"}</label>
                           <input type="text" placeholder={form.produto_pronto || form.so_produto ? "Ex: Água com gás 500 ml" : deptUrl === "bar" ? "Ex: Caipirinha de Morango" : "Ex: Arroz branco"} value={form.nome_receita} onChange={e=>setForm({...form, nome_receita: e.target.value})} className="w-full p-4 mt-1 bg-card border border-line rounded-xl font-bold text-slate-800 outline-none focus:border-emerald-500 shadow-sm"/>
                           {form.imagem && <button type="button" onClick={() => setForm({ ...form, imagem: "" })} className="text-2xs font-bold text-rose-500 hover:text-rose-600 mt-1.5">Remover foto</button>}
                        </div>
                     </div>
                     {/* Escolha principal, no mesmo padrão rápido do estoque */}
                     {!form.id ? <div>
                       <p className="mb-2 text-xs font-bold uppercase tracking-widest text-fg">O que você vai cadastrar?</p>
                       <div className="grid grid-cols-3 gap-3">
                         <button type="button" onClick={() => setForm({ ...form, so_produto: false, eh_base: true, produto_pronto: false, porcao: false, tipo_base: "pre", categoria: categoriasPreparoDisponiveis.includes(form.categoria) ? form.categoria : categoriasPreparoDisponiveis[0] || "" })}
                           className={`min-h-[76px] rounded-2xl border-2 p-3 text-left transition-all sm:min-h-[94px] sm:p-4 ${form.eh_base ? "border-amber-600 bg-amber-50 text-amber-900 shadow-lg shadow-amber-600/10" : "border-line bg-card text-fg hover:border-amber-300"}`}>
                           <BookOpen size={24} className={form.eh_base ? "text-amber-700" : "text-subtle"} />
                           <strong className="mt-2 block text-base">Receita</strong><span className="block text-xs font-semibold">usada em outras fichas</span>
                         </button>
                         <button type="button" onClick={() => setForm({ ...form, so_produto: false, eh_base: false, produto_pronto: false, porcao: false, tipo_base: null, categoria: categoriasPrincipaisDisponiveis.includes(form.categoria) ? form.categoria : "", modo_preparo: "" })}
                           className={`min-h-[76px] rounded-2xl border-2 p-3 text-left transition-all sm:min-h-[94px] sm:p-4 ${!form.eh_base && !form.produto_pronto && !form.so_produto && !form.porcao ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-lg shadow-emerald-600/10" : "border-line bg-card text-fg hover:border-emerald-300"}`}>
                           <UtensilsCrossed size={24} className={!form.eh_base && !form.produto_pronto && !form.so_produto && !form.porcao ? "text-emerald-700" : "text-subtle"} />
                           <strong className="mt-2 block text-base">{deptUrl === "bar" ? "Drink" : "Prato"}</strong><span className="block text-xs font-semibold">{deptUrl === "bar" ? "receita com 2 ou mais itens" : "item final do cardápio"}</span>
                         </button>
                         {/* Porção (dono, 01/12/2026): vendida como o prato; não existe no bar. */}
                         {deptUrl !== "bar" && (
                           <button type="button" onClick={() => setForm({ ...form, so_produto: false, eh_base: false, produto_pronto: false, porcao: true, tipo_base: "porcao", modo_preparo: "" })}
                             className={`min-h-[76px] rounded-2xl border-2 p-3 text-left transition-all sm:min-h-[94px] sm:p-4 ${form.porcao && !form.eh_base ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-lg shadow-emerald-600/10" : "border-line bg-card text-fg hover:border-emerald-300"}`}>
                             <Layers size={24} className={form.porcao && !form.eh_base ? "text-emerald-700" : "text-subtle"} />
                             <strong className="mt-2 block text-base">Porção</strong><span className="block text-xs font-semibold">para dividir na mesa</span>
                           </button>
                         )}
                         {/* Bar: só o produto, 1 item (dono, 28/11/2026). */}
                         {deptUrl === "bar" && (
                           <button type="button" onClick={() => { setForm({ ...form, so_produto: true, eh_base: false, produto_pronto: false, tipo_base: null, categoria: categoriasPrincipaisDisponiveis.includes(form.categoria) ? form.categoria : "", modo_preparo: "" }); if (ingFicha.length > 1) setIngFicha(ingFicha.slice(0, 1)); }}
                             className={`min-h-[76px] rounded-2xl border-2 p-3 text-left transition-all sm:min-h-[94px] sm:p-4 ${form.so_produto ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-lg shadow-emerald-600/10" : "border-line bg-card text-fg hover:border-emerald-300"}`}>
                             <Package size={24} className={form.so_produto ? "text-emerald-700" : "text-subtle"} />
                             <strong className="mt-2 block text-base">Produto</strong><span className="block text-xs font-semibold">só o produto, 1 item</span>
                           </button>
                         )}
                       </div>
                       {/* O botão "É um produto pronto" saiu daqui: garrafa, lata e
                           cerveja não são receituário e não aparecem mais na ficha
                           técnica. Criar por aqui só geraria registro invisível.
                           Esses itens se cadastram no Cardápio e no Estoque. */}
                     </div> : (
                       /* Ao editar, o cartão grande saiu (28/11: "Tirar isso"); o tipo volta como
                          pílulas para trocar (dono, 01/12/2026: "eu que vou selecionar, também posso alterar"). */
                       <div>
                         <p className="mb-2 text-xs font-bold uppercase tracking-widest text-fg">Tipo</p>
                         <div className="flex flex-wrap gap-2">
                           {[
                             ["receita", "Receita", form.eh_base, { eh_base: true, produto_pronto: false, so_produto: false, porcao: false, tipo_base: "pre", categoria: categoriasPreparoDisponiveis.includes(form.categoria) ? form.categoria : categoriasPreparoDisponiveis[0] || "" }],
                             ["prato", deptUrl === "bar" ? "Drink" : "Prato", !form.eh_base && !form.porcao && !form.produto_pronto && !form.so_produto, { eh_base: false, produto_pronto: false, so_produto: false, porcao: false, tipo_base: null, categoria: categoriasPrincipaisDisponiveis.includes(form.categoria) ? form.categoria : "" }],
                             ...(deptUrl === "bar" ? [] : [["porcao", "Porção", !form.eh_base && !!form.porcao, { eh_base: false, produto_pronto: false, so_produto: false, porcao: true, tipo_base: "porcao", categoria: categoriasPrincipaisDisponiveis.includes(form.categoria) ? form.categoria : "" }]]),
                           ].map(([id, rot, ativo, mudar]) => (
                             <button key={id} type="button" aria-pressed={ativo}
                               onClick={() => { if (!ativo && (id === "receita" || form.eh_base) && !window.confirm(id === "receita" ? "Virar receita? Ela passa a poder entrar em outras fichas e ganha lugar no estoque das bases." : "Deixar de ser receita? Ela sai da lista de receitas e do estoque das bases (o que tiver pronto dela deixa de contar lá). As fichas que já usam esta receita continuam com ela.")) return; setForm({ ...form, ...mudar }); }}
                               className={`min-h-[44px] rounded-full px-5 text-sm font-bold ${ativo ? "bg-hf-menu text-white" : "border border-hf-border bg-hf-surface text-hf-text-2"}`}>
                               {rot}
                             </button>
                           ))}
                         </div>
                       </div>
                     )}
                      {form.produto_pronto && (
                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                           <label className="text-xs font-bold text-emerald-800 uppercase tracking-widest">Tipo de produto pronto</label>
                           <select value={form.categoria || ""} onChange={e => setForm({ ...form, categoria: e.target.value })} className="w-full p-4 mt-2 bg-card border border-emerald-200 rounded-xl font-bold text-fg-soft outline-none focus:border-emerald-500 shadow-sm">
                              {CATEGORIAS_PRODUTO_PRONTO_BAR.map(c => <option key={c} value={c}>{c}</option>)}
                           </select>
                           <p className="mt-2 text-2xs font-medium text-accent">Produto vendido como vem do fornecedor. Não exige ingredientes, receita ou guia de montagem.</p>
                        </div>
                      )}
                      {form.eh_base && (
                         <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                            <div className="flex items-center justify-between gap-3">
                              <label className="text-xs font-bold text-emerald-800 uppercase tracking-widest">Categoria deste preparo</label>
                              <button type="button" onClick={() => { setModoFicha("preparos"); setModalCategorias(true); }} className="text-xs font-bold text-accent hover:underline">+ Gerenciar</button>
                            </div>
                            <select value={form.categoria || ""} onChange={e => setForm({ ...form, categoria: e.target.value })} className="w-full p-4 mt-2 bg-card border border-emerald-200 rounded-xl font-bold text-fg-soft outline-none focus:border-emerald-500 shadow-sm">
                               <option value="">Sem categoria</option>
                               {form.categoria && !categoriasPreparoDisponiveis.includes(form.categoria) && <option value={form.categoria}>{form.categoria}</option>}
                               {categoriasPreparoDisponiveis.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                            <p className="mt-2 text-2xs font-medium text-amber-700">{deptUrl === "bar" ? "Este preparo poderá ser usado em vários drinks." : "Este preparo poderá ser reutilizado na montagem de vários pratos."}</p>
                         </div>
                      )}
                     {/* Categoria do cardápio (pratos e drinks finais, não bases) */}
                     {!form.eh_base && !form.produto_pronto && (
                        <div>
                           <div className="flex items-center justify-between">
                             <label className="text-xs font-bold text-fg uppercase tracking-widest">{deptUrl === "bar" ? (form.so_produto ? "Categoria do produto" : "Categoria do drink") : "Categoria no cardápio"}</label>
                             <button
                               type="button"
                               onClick={() => { setModoFicha("principais"); setModalCategorias(true); }}
                               className="text-sm font-black text-success hover:underline"
                             >
                               + Gerenciar categorias
                             </button>
                           </div>
                           <select value={form.categoria || ""} onChange={e => setForm({ ...form, categoria: e.target.value })} className="w-full p-4 mt-1 bg-card border border-line rounded-xl font-bold text-fg-soft outline-none focus:border-emerald-500 shadow-sm">
                              <option value="">Sem categoria</option>
                              {form.categoria && !categoriasPrincipaisDisponiveis.includes(form.categoria) && <option value={form.categoria}>{form.categoria}</option>}
                              {categoriasPrincipaisDisponiveis.map(c => <option key={c} value={c}>{c}</option>)}
                           </select>
                        </div>
                     )}
                     {/* INGREDIENTES — logo abaixo do nome: é deles que saem rendimento, CMV e preço */}
                     {form.produto_pronto ? (
                     <div id="ficha-ingredientes" className="bg-gradient-to-br from-emerald-50 to-white p-6 rounded-2xl border border-emerald-200 shadow-sm flex flex-col items-center justify-center min-h-[320px] text-center scroll-mt-24">
                        <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-4"><Package size={28} /></div>
                        <h3 className="text-xl font-black text-slate-800">Produto pronto para venda</h3>
                        <p className="mt-2 max-w-sm text-sm font-medium leading-relaxed text-fg">Cadastre a categoria e o preço. O item entrará no cardápio do Bar sem exigir ingredientes ou montagem.</p>
                        <div className="mt-5 grid w-full max-w-sm grid-cols-2 gap-2 text-left">
                           <div className="rounded-xl border border-emerald-100 bg-card p-3"><span className="block text-3xs font-bold uppercase tracking-widest text-subtle">Quantidade</span><span className="font-black text-slate-800">1 unidade</span></div>
                           <div className="rounded-xl border border-emerald-100 bg-card p-3"><span className="block text-3xs font-bold uppercase tracking-widest text-subtle">Composição</span><span className="font-black text-slate-800">Não se aplica</span></div>
                        </div>
                     </div>
                     ) : (
                     <div id="ficha-ingredientes" className="bg-card p-5 rounded-2xl border-2 border-emerald-200 shadow-sm flex flex-col scroll-mt-24">
                        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                           <div>
                              <label className="block text-xs font-bold uppercase tracking-widest text-accent">Ingredientes / composição</label>
                              <p className="mt-1 text-xs font-semibold text-fg">Comece por aqui: rendimento, CMV e preço saem desta lista.</p>
                           </div>
                           <span className="shrink-0 rounded-xl bg-emerald-50 px-3 py-2 text-right">
                              <span className="block text-3xs font-bold uppercase tracking-widest text-accent">{ingFicha.length} item(ns)</span>
                              <span className="block text-sm font-black text-emerald-800">{fmtBRL(custoTotalFormulario(ingFicha))}</span>
                           </span>
                        </div>
                     
                        {form.so_produto && ingFicha.length >= 1 && (
                           <p className="mb-4 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">Produto tem 1 item. Para mais itens, escolha Drink.</p>
                        )}
                        {/* ADD INGREDIENTE — busca por digitação: a lista tem centenas de itens */}
                        <div className={`relative mb-4 ${form.so_produto && ingFicha.length >= 1 ? "hidden" : ""}`}>
                           <div className="flex items-center gap-2 rounded-xl border border-line bg-transparent px-3">
                              <Search size={17} className="shrink-0 text-subtle" />
                              <input value={buscaIng} onChange={e => setBuscaIng(e.target.value)}
                                 placeholder="Digite para achar insumo, base ou embalagem"
                                 className="h-12 w-full bg-transparent font-bold text-fg-soft outline-none" />
                              {buscaIng && <button type="button" onClick={() => setBuscaIng("")} className="shrink-0 text-subtle hover:text-slate-900"><X size={16} /></button>}
                           </div>
                           {buscaIng.trim() && (
                              <div className="mt-2 overflow-hidden rounded-xl border border-line bg-card shadow-sm">
                                 {sugestoesIngrediente.length === 0 ? (
                                    <p className="p-3 text-sm font-bold text-subtle">Nada encontrado com esse nome.</p>
                                 ) : sugestoesIngrediente.map(o => (
                                    <button key={o.valor + o.nome} type="button" onClick={() => addIngrediente(o.valor)}
                                       className="flex w-full items-center gap-2 border-b border-slate-50 px-3 py-2.5 text-left last:border-0 hover:bg-emerald-50">
                                       <span className="min-w-0 flex-1 truncate text-sm font-black text-slate-800">{o.nome}</span>
                                       <span className="shrink-0 text-3xs font-bold uppercase tracking-wider text-subtle">{o.tipo}{o.detalhe ? ` · ${o.detalhe}` : ""}</span>
                                    </button>
                                 ))}
                              </div>
                           )}
                        </div>

                        {/* Cabeçalho estilo tabela (como na ficha de referência) */}
                        {ingFicha.length > 0 && (
                           <div className="flex items-center gap-3 px-3 pb-2 mb-1 border-b border-line">
                              <span className="flex-1 text-3xs font-bold uppercase tracking-wider text-subtle">Ingrediente</span>
                              <span className="w-20 text-center text-3xs font-bold uppercase tracking-wider text-subtle">Qtd.</span>
                              <span className="w-9 text-center text-3xs font-bold uppercase tracking-wider text-subtle">Un.</span>
                              <span className="w-8" />
                           </div>
                        )}

                        {/* LISTA DE INGREDIENTES */}
                        <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
                           {ingFicha.length === 0 && (
                              <div className="text-center p-6 text-fg font-medium text-sm">
                                 Selecione ingredientes acima para montar a ficha técnica e calcular o custo.
                              </div>
                           )}
                           {ingFicha.map(ing => {
                              const sub = getSub(ing.unidade);
                              // Ingrediente: kg, g, unidade ou porção (pedido do dono, 30/10/2026).
                              const modos = ing.tipo === "insumo" ? modosDeLancamento({ unidade: ing.unidade, unidadeG: ing.peso_un_g, porcaoG: ing.porcao_g }) : null;
                              const modoAt = modos ? (modos.find(m => m.id === ing.modo) || modos[0]) : null;
                              const emSub = modos ? modoAt.id !== "base" : (sub && ing.modo === "sub");
                              const fator = modos ? modoAt.fator : (emSub ? sub.f : 1);
                              const unidadeLabel = modos ? modoAt.rotulo : (emSub ? sub.sub : ing.unidade);
                              const alterna = modos ? modos.length > 1 : !!sub;
                              // valor exibido = quantidade-base convertida pra unidade de digitação
                              const valorExibido = ing.quantidade ? +(ing.quantidade * fator).toFixed(4) : "";
                              const onChangeQtd = (e) => {
                                 const v = Number(e.target.value) || 0;
                                 updateQtd(ing.chave, v / fator); // sempre grava em unidade-base
                              };
                              return (
                              <div key={ing.chave} className="p-3 bg-transparent border border-line-soft rounded-xl flex items-center gap-3 group">
                                 <div className="flex-1 min-w-0">
                                    <p className="font-bold text-slate-800 text-sm truncate flex items-center gap-1.5">
                                       {ing.nome}
                                       {ing.tipo === "base" && <span className="text-3xs font-bold uppercase tracking-widest bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">Receita</span>}
                                    </p>
                                    <p className="text-3xs font-bold text-success uppercase tracking-widest mt-0.5">Custo: {fmtBRL(ing.custo_unitario * ing.quantidade * (1 + (Number(ing.fator) || 0) / 100))} <span className="text-subtle normal-case">· {fmtBRL(ing.custo_unitario * (1 + (Number(ing.fator) || 0) / 100))}/{String(ing.unidade).toUpperCase()}{Number(ing.fator) > 0 ? ` efetivo (compra ${fmtBRL(ing.custo_unitario)})` : ""}</span></p>
                                    {/* Perda vem do cadastro do ingrediente. Custo efetivo = compra ÷ rendimento; a qtd bruta = líquida × (1 + fator). */}
                                    {ing.tipo !== "base" && Number(ing.fator) > 0 && (
                                       <div className="flex items-center gap-1.5 mt-1">
                                          <span className="text-3xs font-bold uppercase tracking-wider text-subtle">{Number(ing.perda_pct) > 0 ? "Perda do ingrediente" : "Fator de correção"}</span>
                                          <span className="text-3xs font-bold text-accent">{Number(ing.perda_pct) > 0 ? `${Number(ing.perda_pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% · rende ${(100 - Number(ing.perda_pct)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : `+${Number(ing.fator).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</span>
                                          {ing.quantidade > 0 && (
                                             <span className="text-3xs font-bold text-subtle">· bruta {(+(ing.quantidade * (emSub ? fator : 1) * (1 + Number(ing.fator) / 100)).toFixed(2)).toLocaleString("pt-BR")} {unidadeLabel}</span>
                                          )}
                                       </div>
                                    )}
                                    {modoAt && modoAt.id === "g" && ing.quantidade > 0 && (
                                       <p className="text-3xs font-bold text-subtle mt-0.5">{modoAt.detalhe} · {(+(ing.quantidade * fator).toFixed(1)).toLocaleString("pt-BR")} g = {(+ing.quantidade.toFixed(3)).toLocaleString("pt-BR")} un</p>
                                    )}
                                    {modoAt && ["un", "porcao"].includes(modoAt.id) && ing.quantidade > 0 && (
                                       <p className="text-3xs font-bold text-subtle mt-0.5">{modoAt.detalhe} · {(+(ing.quantidade * fator).toFixed(2)).toLocaleString("pt-BR")} {modoAt.rotulo === "un" ? "un" : "porção(ões)"} = {(+(ing.quantidade * (ing.unidade === "kg" || ing.unidade === "l" ? 1000 : 1)).toFixed(1)).toLocaleString("pt-BR")} {ing.unidade === "l" || ing.unidade === "ml" ? "ml" : "g"}</p>
                                    )}
                                    {/* Equivalência em peso: 5 un de bolinho de 35g = 175 g (0,175 kg) */}
                                    {(() => {
                                       if (ing.tipo !== "base" || String(ing.unidade).toLowerCase() !== "un" || !ing.quantidade) return null;
                                       const baseFicha = fichas.find(x => x.id === ing.subficha_id);
                                       const pg = Number(baseFicha?.peso_porcao_g) || 0;
                                       if (!pg) return null;
                                       const g = ing.quantidade * pg;
                                       return (
                                          <p className="text-3xs font-bold text-subtle mt-0.5">
                                             = {(+g.toFixed(1)).toLocaleString("pt-BR")} g ({(g / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg)
                                          </p>
                                       );
                                    })()}
                                 </div>
                                 <div className="flex items-center gap-2">
                                    <input
                                       type="number"
                                       step={modoAt && ["un", "porcao"].includes(modoAt.id) ? "0.5" : emSub ? "1" : "0.001"}
                                       min="0"
                                       placeholder="0"
                                       value={valorExibido}
                                       onChange={onChangeQtd}
                                       className="w-20 p-2 text-center bg-card border border-line rounded-lg font-black text-fg-soft outline-none focus:border-emerald-500"
                                    />
                                    {alterna ? (
                                       <button
                                          type="button"
                                          onClick={() => toggleModo(ing.chave)}
                                          title="Alternar unidade de lançamento"
                                          className="text-3xs font-bold text-accent-strong bg-accent-soft hover:bg-emerald-100 border border-emerald-200 rounded-md px-1.5 py-1 uppercase min-w-9 transition-colors"
                                       >
                                          {unidadeLabel}
                                       </button>
                                    ) : (
                                       <span className="text-3xs font-bold text-fg uppercase w-9 text-center">{unidadeLabel}</span>
                                    )}
                                 </div>
                                 <button onClick={() => { setSubstitutoValor(""); setSubstituirAlvo(ing); }} title="Remover ou substituir" className="p-2 text-fg hover:text-rose-600 transition-colors bg-card rounded-lg border border-line">
                                    <Trash2 size={14}/>
                                 </button>
                              </div>
                              );
                           })}
                        </div>

                     </div>
                     )}

                     {/* RENDIMENTO — cozinha em kg; bar em litros */}
                     <div id="ficha-rendimento" className="bg-card border border-line rounded-2xl p-4 shadow-sm scroll-mt-24">
                        <div className="flex items-center justify-between mb-3">
                           <p className="text-xs font-bold text-fg uppercase tracking-widest">Rendimento da receita</p>
                           {autoSoma
                              ? <button type="button" onClick={() => setAutoSoma(false)} className="text-3xs font-bold text-subtle hover:text-slate-900 underline">ajustar manualmente</button>
                              : <button type="button" onClick={() => setAutoSoma(true)} className="text-3xs font-bold text-success hover:text-accent underline">← voltar ao automático</button>}
                        </div>
                        {autoSoma ? (
                           (() => {
                               const est = rendimentoPelosIngredientes(ingFicha, form.departamento || deptUrl);
                               const custoTotal = calcularCustoTotal(ingFicha);
                               const unidadeSetor = unidadePadraoDepartamento(form.departamento || deptUrl);
                               const unidadeLabelSetor = unidadeSetor === "l" ? "L" : "kg";
                               if (!est) return <p className="text-sm text-subtle font-medium py-2">Adicione ingredientes — o rendimento e o custo de 1 {unidadeLabelSetor} aparecem aqui sozinhos.</p>;
                               const custoKg = custoTotal / (est.totalG / 1000);
                               const unLabel = ({ kg: "kg", g: "g", l: "L", ml: "ml" })[est.unidade];
                              return (
                                 <>
                                    <div className="grid grid-cols-2 gap-3">
                                       <div className="bg-transparent border border-line rounded-xl p-3 text-center">
                                          <p className="text-3xs font-bold text-subtle uppercase tracking-widest">Rende</p>
                                          <p className="text-2xl font-black text-slate-800 mt-1">{est.valor.toLocaleString("pt-BR")} <span className="text-base">{unLabel}</span></p>
                                          <p className="text-3xs font-medium text-subtle">somado dos ingredientes</p>
                                       </div>
                                       <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
                                          <p className="text-3xs font-bold text-success uppercase tracking-widest">1 {unidadeLabelSetor} custa</p>
                                          <p className="text-2xl font-black text-accent mt-1">{fmtBRL(custoKg)}</p>
                                          <p className="text-3xs font-medium text-emerald-600/70">custo total {fmtBRL(custoTotal)}</p>
                                       </div>
                                    </div>

                                    {/* Conferência: a conta aberta, item por item */}
                                    {(() => {
                                       const detalhes = ingFicha.map(ing => ({ ing, d: detalheIngrediente(ing) }));
                                       const foraDaSoma = detalhes.filter(x => x.d.pesoG === null);
                                       const suspeitos = detalhes.filter(x => x.d.precoSuspeito);
                                       return (
                                          <>
                                          {suspeitos.length > 0 && (
                                             <div className="mt-3 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                                                <p className="text-2xs font-bold text-red-600 leading-relaxed">
                                                   Preço suspeito inflando o custo: {suspeitos.map(x => `${x.ing.nome} está ${fmtBRL(x.ing.custo_unitario)} por ${String(x.ing.unidade).toLowerCase()} (= ${fmtBRL((Number(x.ing.custo_unitario) || 0) * 1000)}/kg)`).join("; ")}. Se esse é o preço do maço/pacote, corrija no cadastro de Ingredientes.
                                                </p>
                                             </div>
                                          )}
                                          <details className="mt-3 bg-transparent border border-line rounded-xl px-3.5 py-2.5">
                                             <summary className="text-2xs font-bold text-fg cursor-pointer select-none">Ver a conta (ingrediente por ingrediente)</summary>
                                             <div className="mt-2 space-y-1">
                                                {detalhes.map(({ ing, d }) => (
                                                   <div key={ing.chave} className="flex justify-between items-baseline text-2xs font-medium gap-2">
                                                      <span className="text-slate-900 truncate">
                                                         {ing.nome}
                                                         {d.precoSuspeito && <span className="ml-1 text-amber-600 font-bold">(confira o preço!)</span>}
                                                      </span>
                                                      <span className="shrink-0 text-fg">
                                                         {d.pesoG !== null ? fmtG(d.pesoG) : <span className="text-amber-600 font-bold">fora do peso</span>}
                                                         <span className="text-subtle"> · </span>
                                                         <span className="font-bold text-fg-soft">{fmtBRL(d.custo)}</span>
                                                      </span>
                                                   </div>
                                                ))}
                                                <div className="flex justify-between items-baseline text-2xs font-bold pt-1.5 mt-1 border-t border-line">
                                                   <span className="text-fg-soft">
                                                      TOTAL
                                                      {est.solidosG > 0 && est.liquidosMl > 0 && (
                                                         <span className="font-medium text-subtle"> (sólidos {fmtG(est.solidosG)} + líquidos {fmtG(est.liquidosMl).replace(" kg", " L").replace(" g", " ml")})</span>
                                                      )}
                                                   </span>
                                                   <span className="text-slate-800 shrink-0">{fmtG(est.totalG)} · {fmtBRL(custoTotal)}</span>
                                                </div>
                                                {foraDaSoma.length > 0 && (
                                                   <p className="text-3xs font-bold text-amber-600 pt-1">
                                                      Fora da soma de peso (o custo conta, o peso não): {foraDaSoma.map(x => x.ing.nome).join(", ")}. Cadastre o peso médio desses insumos para entrarem.
                                                   </p>
                                                )}
                                             </div>
                                          </details>
                                          </>
                                       );
                                    })()}
                                    <div className="mt-3 pt-3 border-t border-line-soft flex items-center gap-2 flex-wrap">
                                       <span className="text-2xs font-bold text-fg">Quanto custa se eu usar</span>
                                       <input type="number" step="0.01" min="0" placeholder="0" value={calcQtd} onChange={e=>setCalcQtd(e.target.value)} className="w-20 p-2 text-center bg-transparent border border-line rounded-lg font-black text-slate-800 outline-none focus:border-emerald-500"/>
                                       <select value={unidadeSetor === "l" ? (["l","ml"].includes(calcUn) ? calcUn : "ml") : (["g","kg"].includes(calcUn) ? calcUn : "g")} onChange={e=>setCalcUn(e.target.value)} className="p-2 bg-transparent border border-line rounded-lg font-bold text-slate-900 text-sm outline-none focus:border-emerald-500">
                                          {unidadeSetor === "l" ? <><option value="ml">ml</option><option value="l">L</option></> : <><option value="g">g</option><option value="kg">kg</option></>}
                                       </select>
                                       {(() => {
                                          const q = Number(calcQtd) || 0;
                                          let base = 0;
                                          if (calcUn === "g" || calcUn === "ml") base = q;
                                          else if (calcUn === "kg" || calcUn === "l") base = q * 1000;
                                          if (base <= 0) return null;
                                          return <span className="text-sm font-bold text-slate-900">? → <span className="font-black text-success">{fmtBRL(custoKg * (base / 1000))}</span></span>;
                                       })()}
                                    </div>
                                 </>
                              );
                           })()
                        ) : (
                        <>
                        <div className="grid grid-cols-2 gap-3">
                           <div>
                              <label className="text-3xs font-bold text-subtle uppercase tracking-widest">Rendimento</label>
                              <input type="number" step="0.01" placeholder={rendMiudo ? "Ex: 2500" : "Ex: 2,5"}
                                 value={rendMiudo ? (form.rendimento_porcoes === "" || form.rendimento_porcoes == null ? "" : String(+(Number(form.rendimento_porcoes) * 1000).toFixed(3))) : form.rendimento_porcoes}
                                 onChange={e=>{
                                 const v = e.target.value;
                                 setForm({...form, rendimento_porcoes: rendMiudo && v !== "" ? String(+(Number(v) / 1000).toFixed(6)) : v});
                                 setAutoSoma(false);
                              }} className="w-full p-3 mt-1 bg-transparent border border-line rounded-xl font-black text-slate-800 outline-none focus:border-emerald-500 text-center"/>
                           </div>
                           <div>
                              <label className="text-3xs font-bold text-subtle uppercase tracking-widest">Medido em</label>
                              {/* Digita em g/ml se quiser; o banco guarda em kg/L, a unidade
                                  em que as outras fichas usam esta base. */}
                              <select value={rendMiudo ? "miudo" : "padrao"} onChange={e => setRendMiudo(e.target.value === "miudo")} className="w-full p-3 mt-1 bg-card border border-line rounded-xl font-black text-fg-soft outline-none">
                                 {unidadePadraoDepartamento(form.departamento || deptUrl) === "l"
                                   ? <><option value="padrao">L</option><option value="miudo">ml</option></>
                                   : <><option value="padrao">kg</option><option value="miudo">g</option></>}
                              </select>
                           </div>
                        </div>
                        {(() => {
                           // Rendimento muito maior que o peso dos ingredientes: quase
                           // sempre foi digitado em gramas no campo de kg.
                           const est = rendimentoPelosIngredientes(ingFicha, form.departamento || deptUrl);
                           const r = Number(form.rendimento_porcoes) || 0;
                           const somaKg = est ? est.totalG / 1000 : 0;
                           if (!(somaKg > 0) || !(r > 0)) return null;
                           if (r <= somaKg * 50) {
                              // Perda ou ganho do preparo (dono, 28/11/2026: "se digitei menor que a
                              // somatória, foi perda ou ganho: quanto, em %, gramas e reais").
                              const difKg = r - somaKg;
                              if (Math.abs(difKg) < 0.0005) return null;
                              const pctDif = (difKg / somaKg) * 100;
                              const custoTot = calcularCustoTotal(ingFicha);
                              const reais = custoTot * (Math.abs(difKg) / somaKg);
                              const unM = unidadePadraoDepartamento(form.departamento || deptUrl) === "l" ? ["ml", "L"] : ["g", "kg"];
                              const qtd = Math.abs(difKg) < 1 ? `${Math.round(Math.abs(difKg) * 1000).toLocaleString("pt-BR")} ${unM[0]}` : `${Math.abs(difKg).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${unM[1]}`;
                              const perda = difKg < 0;
                              return (
                                 <div className={`mt-3 rounded-xl border px-3.5 py-2.5 text-sm font-bold ${perda ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
                                    {perda ? "Perda" : "Ganho"} no preparo: {qtd} ({perda ? "" : "+"}{pctDif.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)
                                    {perda ? ` · ${fmtBRL(reais)} de ingredientes que somem` : " · água ou absorção no preparo"}
                                    {/* A perda encarece o quilo pronto (dono, 28/11/2026: "se isso
                                        ocorre logo o custo dele é maior"). */}
                                    {custoTot > 0 && <span className="mt-1 block">1 {unM[1]} pronto custa {fmtBRL(custoTot / r)}{perda ? `, não ${fmtBRL(custoTot / somaKg)}` : ` (ingredientes: ${fmtBRL(custoTot / somaKg)})`}.</span>}
                                    <span className="block text-xs font-semibold opacity-80">Ingredientes somam {somaKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {unM[1]}; você informou {r.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {unM[1]}.</span>
                                 </div>
                              );
                           }
                           const corrigido = +(r / 1000).toFixed(3);
                           const un = unidadePadraoDepartamento(form.departamento || deptUrl) === "l" ? "L" : "kg";
                           return (
                              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-bold text-amber-900">
                                 Rende {r.toLocaleString("pt-BR")} {un}, mas os ingredientes somam {somaKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {un}. Foi digitado em {un === "L" ? "ml" : "gramas"}?
                                 <button type="button" onClick={() => setForm(f => ({ ...f, rendimento_porcoes: String(corrigido) }))} className="ml-1.5 underline">Usar {corrigido.toLocaleString("pt-BR")} {un}</button>
                              </div>
                           );
                        })()}

                        {/* Resumo em UMA linha do que isso significa */}
                        {(() => {
                           const rendimento = Number(form.rendimento_porcoes) || 0;
                           const pesoPorcao = Number(form.peso_porcao_g) || 0;
                           const unR = String(form.rendimento_unidade || "porcao").toLowerCase();
                           const est = rendimentoPelosIngredientes(ingFicha, form.departamento || deptUrl);
                           const pesoTotalG = pesoTotalDaFicha(rendimento, unR, pesoPorcao) || (est ? est.totalG : 0);
                           const custoTotal = calcularCustoTotal(ingFicha);
                           const porcoesRendidas = (unR === "porcao" || unR === "un")
                              ? rendimento
                              : (pesoPorcao > 0 && pesoTotalG > 0 ? pesoTotalG / pesoPorcao : null);
                           const custoKg = pesoTotalG > 0 ? custoTotal / (pesoTotalG / 1000) : null;
                           const custoPorc = porcoesRendidas > 0 ? custoTotal / porcoesRendidas : null;

                           if (!pesoTotalG && !porcoesRendidas) {
                              // Sem dados suficientes: só a sugestão pelos ingredientes, se houver
                              return est ? (
                                 <p className="text-2xs font-bold text-fg mt-3">
                                    Os ingredientes somam <span className="text-slate-800">{est.valor.toLocaleString("pt-BR")} {({ kg: "kg", g: "g", l: "L", ml: "ml" })[est.unidade]}</span>.
                                    <button type="button" onClick={() => setForm(f => ({ ...f, rendimento_porcoes: String(est.valor), rendimento_unidade: est.unidade }))} className="ml-1.5 text-success underline hover:text-accent">Usar como rendimento</button>
                                 </p>
                              ) : null;
                           }
                           return (
                              <div className="mt-3 bg-emerald-50 border border-emerald-100 rounded-xl px-3.5 py-2.5">
                                 <p className="text-sm font-bold text-fg-soft leading-relaxed">
                                    {unR === "porcao" ? (
                                       <>
                                          Rende <span className="font-black text-fg">{rendimento} {rendimento >= 2 ? "porções" : "porção"}</span>
                                          {pesoPorcao > 0 && <> de <span className="font-black text-fg">{pesoPorcao}g</span> (Total: {fmtG(pesoTotalG)})</>}
                                       </>
                                    ) : (
                                       <>
                                          Rende <span className="font-black text-fg">{(unR === "kg" || unR === "l") && rendimento < 1 ? `${(+(rendimento * 1000).toFixed(1)).toLocaleString("pt-BR")} ${unR === "l" ? "ml" : "g"}` : `${(+rendimento.toFixed(3)).toLocaleString("pt-BR")} ${unR === "l" ? "L" : unR}`}</span>
                                          {porcoesRendidas !== null && pesoPorcao > 0 && <> = <span className="font-black text-fg">{(+porcoesRendidas.toFixed(1)).toLocaleString("pt-BR")} porções de {pesoPorcao}g</span></>}
                                       </>
                                    )}
                                    {custoPorc !== null && <> · porção custa <span className="font-black text-accent">{fmtBRL(custoPorc)}</span></>}
                                    {custoKg !== null && <> · 1 {unidadePadraoDepartamento(form.departamento || deptUrl) === "l" ? "L" : "kg"} custa <span className="font-black text-accent">{fmtBRL(custoKg)}</span></>}
                                 </p>
                                 {est && Math.abs(est.totalG - pesoTotalG) / Math.max(est.totalG, pesoTotalG) > 0.05 && (
                                    <p className="text-3xs font-medium text-subtle mt-1">
                                       Ingredientes somam {fmtG(est.totalG)} (diferença = água/perdas do preparo).
                                       <button type="button" onClick={() => setForm(f => ({ ...f, rendimento_porcoes: String(est.valor), rendimento_unidade: est.unidade }))} className="ml-1 text-success underline hover:text-accent">Usar esse valor</button>
                                    </p>
                                 )}
                              </div>
                           );
                        })()}

                        {/* Calculadora: quanto custa a quantidade que vou usar */}
                        {(() => {
                           const rendimento = Number(form.rendimento_porcoes) || 0;
                           const pesoPorcao = Number(form.peso_porcao_g) || 0;
                           const unR = String(form.rendimento_unidade || "porcao").toLowerCase();
                           const pesoTotalG = pesoTotalDaFicha(rendimento, unR, pesoPorcao);
                           if (!pesoTotalG) return null;
                           const custoKg = calcularCustoTotal(ingFicha) / (pesoTotalG / 1000);

                           const q = Number(calcQtd) || 0;
                           let gramas = 0;
                           if (calcUn === "g") gramas = q;
                           else if (calcUn === "kg") gramas = q * 1000;
                           else gramas = pesoPorcao > 0 ? q * pesoPorcao : 0;
                           const custoCalc = custoKg * (gramas / 1000);
                           const unidadesCalc = pesoPorcao > 0 ? gramas / pesoPorcao : null;

                           return (
                              <div className="mt-3 pt-3 border-t border-line-soft flex items-center gap-2 flex-wrap">
                                 <span className="text-2xs font-bold text-fg">Quanto custa se eu usar</span>
                                 <input type="number" step="0.01" min="0" placeholder="0" value={calcQtd} onChange={e=>setCalcQtd(e.target.value)} className="w-20 p-2 text-center bg-transparent border border-line rounded-lg font-black text-slate-800 outline-none focus:border-emerald-500"/>
                                 <select value={calcUn} onChange={e=>setCalcUn(e.target.value)} className="p-2 bg-transparent border border-line rounded-lg font-bold text-slate-900 text-sm outline-none focus:border-emerald-500">
                                    <option value="g">g</option>
                                    <option value="kg">kg</option>
                                    {pesoPorcao > 0 && <option value="un">porções</option>}
                                 </select>
                                 {gramas > 0 && (
                                    <span className="text-sm font-bold text-slate-900">
                                       ? → <span className="font-black text-success">{fmtBRL(custoCalc)}</span>
                                       <span className="text-subtle font-medium text-xs"> ({fmtG(gramas)}{unidadesCalc !== null ? ` · ${(+unidadesCalc.toFixed(1)).toLocaleString("pt-BR")} porções` : ""})</span>
                                    </span>
                                 )}
                              </div>
                           );
                        })()}
                        </>
                        )}
                     </div>

                     {/* COMPOSIÇÃO DA PORÇÃO: quantas gramas de cada ingrediente vão em 1 porção */}
                     {(() => {
                        const rendimento = Number(form.rendimento_porcoes) || 0;
                        if (!rendimento) return null;
                        const pesoPorcaoFinal = Number(form.peso_porcao_g) || 0;

                        // Nº de porções: direto (porções/un) ou derivado do peso total
                        const unR = String(form.rendimento_unidade || "porcao").toLowerCase();
                        const pesoTotalG = pesoTotalDaFicha(rendimento, unR, pesoPorcaoFinal);
                        const nPorcoes = (unR === "porcao" || unR === "un")
                           ? rendimento
                           : (pesoPorcaoFinal > 0 && pesoTotalG > 0 ? pesoTotalG / pesoPorcaoFinal : 0);
                        if (!nPorcoes) return null;

                        // Converte cada ingrediente pesável para gramas por porção
                        const composicao = ingFicha.map(ing => {
                           const u = String(ing.unidade).toLowerCase();
                           let g = null;
                           if ((u === "kg" || u === "l") && ing.quantidade > 0) {
                              g = (ing.quantidade * 1000) / nPorcoes;
                           } else if (ing.tipo === "base" && u === "un" && ing.quantidade > 0) {
                              const b = fichas.find(x => x.id === ing.subficha_id);
                              const pg = Number(b?.peso_porcao_g) || 0;
                              if (pg) g = (ing.quantidade * pg) / nPorcoes;
                           }
                           return g ? { nome: ing.nome, g } : null;
                        }).filter(Boolean);

                        if (composicao.length < 2) return null;
                        const totalInNatura = composicao.reduce((a, c) => a + c.g, 0);
                        // % sobre o peso final da porção (se informado) ou sobre o total in natura
                        const baseRef = pesoPorcaoFinal > 0 ? pesoPorcaoFinal : totalInNatura;
                        const difPreparo = pesoPorcaoFinal > 0 ? ((pesoPorcaoFinal - totalInNatura) / totalInNatura) * 100 : null;

                        return (
                           <div className="bg-card border border-line rounded-2xl p-4 shadow-sm">
                              <p className="text-3xs font-bold uppercase tracking-widest text-fg mb-3">Composição da porção{pesoPorcaoFinal > 0 ? ` (${pesoPorcaoFinal}g final)` : ''}</p>
                              <div className="space-y-2">
                                 {composicao.map((c, i) => {
                                    const pct = (c.g / baseRef) * 100;
                                    return (
                                       <div key={i}>
                                          <div className="flex justify-between text-xs font-bold text-fg-soft mb-0.5">
                                             <span className="truncate">{c.nome}</span>
                                             <span className="shrink-0 ml-2">{(+c.g.toFixed(1)).toLocaleString("pt-BR")} g · {pct.toFixed(0)}%</span>
                                          </div>
                                          <div className="h-1.5 rounded-full bg-card overflow-hidden">
                                             <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(pct, 100)}%` }} />
                                          </div>
                                       </div>
                                    );
                                 })}
                              </div>
                              <div className="flex justify-between items-center mt-3 pt-3 border-t border-line-soft text-3xs font-bold text-fg">
                                 <span>Total in natura: {(+totalInNatura.toFixed(1)).toLocaleString("pt-BR")} g / porção</span>
                                 {difPreparo !== null && Math.abs(difPreparo) >= 1 && (
                                    <span className={difPreparo < 0 ? "text-red-500" : "text-emerald-600"}>
                                       {difPreparo < 0 ? `Perda no preparo: ${Math.abs(difPreparo).toFixed(0)}%` : `Ganho no preparo: +${difPreparo.toFixed(0)}%`}
                                    </span>
                                 )}
                              </div>
                           </div>
                        );
                     })()}

                     {/* CMV E PRECIFICAÇÃO — o preço de venda vive AQUI (Produtos e Preços saiu do menu) */}
                     {/* Embalagens como os ingredientes: escolhe do cadastro, mostra só as
                         escolhidas (dono, 28/11/2026: "isso vem do cadastro de embalagens, que é
                         igual ao cadastro de ingredientes"). Nova embalagem se cadastra em
                         Ingredientes, setor Embalagens. */}
                     {!form.eh_base && <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
                        <div className="flex items-center justify-between gap-3">
                           <p className="text-xs font-bold uppercase tracking-widest text-fg">Embalagens</p>
                           <span className="shrink-0 text-sm font-black text-slate-800">{fmtBRL(custoEmbalagensPorPorcao())} por porção</span>
                        </div>
                        {fichaEmbalagens.length > 0 && (
                           <ul className="mt-2 divide-y divide-[color:var(--line-soft)]">
                              {fichaEmbalagens.map(item => {
                                 const emb = embalagensEstoque.find(e => String(e.id) === String(item.embalagem_id));
                                 return (
                                    <li key={item.embalagem_id} className="flex items-center gap-2 py-2">
                                       <span className="min-w-0 flex-1"><b className="block truncate text-sm text-slate-800">{emb?.nome || "Embalagem"}</b><small className="font-bold text-fg">{fmtBRL(emb?.preco_unitario || 0)} cada</small></span>
                                       <input type="number" min="0.01" step="0.01" value={item.qtd} onChange={e => alterarQuantidadeEmbalagem(item.embalagem_id, e.target.value)} aria-label="Quantidade por venda" className="h-11 w-16 rounded-lg border border-line bg-transparent text-center font-black outline-none" />
                                       <button type="button" onClick={() => alternarEmbalagemFicha(item.embalagem_id)} aria-label="Tirar embalagem" className="grid h-11 w-11 place-items-center rounded-lg border border-line text-red-600"><Trash2 size={16}/></button>
                                    </li>
                                 );
                              })}
                           </ul>
                        )}
                        {(() => {
                           // Do cadastro de Embalagens (insumos do setor embalagens) e as
                           // antigas já ligadas. Escolher uma do cadastro que ainda não foi
                           // usada cria o vínculo (operacao_embalagens), que dá baixa no estoque.
                           const usadas = new Set(fichaEmbalagens.map(i => String(i.embalagem_id)));
                           const ligadas = new Set(embalagensEstoque.map(e => String(e.insumo_id || "")));
                           const existentes = embalagensEstoque.filter(e => !usadas.has(String(e.id)));
                           const doCadastro = embalagensCat.filter(i => !ligadas.has(String(i.id)));
                           if (!existentes.length && !doCadastro.length) {
                              return <p className="mt-2 text-xs font-bold text-fg">{embalagensEstoque.length ? "Todas as embalagens já estão na ficha." : "Nenhuma embalagem cadastrada."} <a href="/dashboard/operacao/ingredientes?dept=embalagens" className="underline">Cadastro de embalagens</a></p>;
                           }
                           return (
                              <select value="" disabled={salvandoEmbalagem} onChange={e => { if (e.target.value) escolherEmbalagem(e.target.value); }} className="mt-2 h-12 w-full rounded-xl border border-line bg-transparent px-3 text-sm font-bold text-fg-soft outline-none">
                                 <option value="">{salvandoEmbalagem ? "Adicionando…" : "+ Adicionar embalagem"}</option>
                                 {[...existentes.map(e => ({ v: String(e.id), nome: e.nome, preco: e.preco_unitario })),
                                   ...doCadastro.map(i => ({ v: `novo:${i.id}`, nome: i.nome, preco: (Number(i.custo_compra) || 0) / (Number(i.tamanho_embalagem) > 0 ? Number(i.tamanho_embalagem) : 1) }))]
                                   .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
                                   .map(o => <option key={o.v} value={o.v}>{o.nome} · {fmtBRL(o.preco)}</option>)}
                              </select>
                           );
                        })()}
                        <a href="/dashboard/operacao/ingredientes?dept=embalagens" className="mt-2 inline-block text-xs font-bold text-fg underline">Cadastro de embalagens</a>
                     </div>}

                     {(() => {
                        const custoTotalForm = custoTotalFormulario(ingFicha);
                        // Porções: a regra única (porcoesParaCusto) — a mesma do card.
                        const { porcoes: rendForm } = porcoesParaCusto({ ...form, rendimento_porcoes: String(form.rendimento_porcoes).replace(",", ".") });
                        const embForm = Number(String(form.custo_embalagem || "").replace(",", ".")) || 0;
                        const precoForm = Number(String(form.preco_venda || "").replace(",", ".")) || 0;
                        const taxaMaqForm = form.taxa_maquininha !== "" && form.taxa_maquininha != null
                          ? Number(String(form.taxa_maquininha).replace(",", "."))
                          : Number(paramsSis?.taxaMaquininha ?? paramsSis?.taxa_maquininha ?? 2.5);
                        const impostoForm = form.imposto_pct !== "" && form.imposto_pct != null
                          ? Number(String(form.imposto_pct).replace(",", "."))
                          : Number(paramsSis?.impostoPct ?? paramsSis?.imposto_pct ?? 4.0);

                        const finModal = calculateFichaFinanceiro({
                          custoTotalIngredientes: custoTotalForm / rendForm,
                          rendimentoPorcoes: 1,
                          custoEmbalagemPorPorcao: embForm,
                          precoVenda: precoForm,
                          taxaMaquininhaPct: form.eh_base ? 0 : taxaMaqForm,
                          impostoPct: form.eh_base ? 0 : impostoForm,
                        });

                        const meta = Number(form.cmv_meta) || 30;
                        const sugerido = meta > 0 ? finModal.custoProdutoPorPorcao / (meta / 100) : 0;
                        const markup = finModal.precoVenda > 0 && finModal.custoProdutoPorPorcao > 0
                          ? finModal.precoVenda / finModal.custoProdutoPorPorcao
                          : null;

                        return (
                           <div id="ficha-custos" className="bg-card border-2 border-emerald-200 rounded-2xl p-4 shadow-sm scroll-mt-24">
                              {/* Só o peso da porção (dono, 28/11/2026: "Tirar isso"; o resto
                                  — preço, CMV e custo — fica na Precificação). */}
                              <p className="mb-2 text-xs font-black uppercase tracking-widest text-emerald-800">Porção</p>

                              {/* Entradas Editáveis da Ficha */}
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                 <div>
                                    <label className="text-3xs font-bold text-fg uppercase tracking-widest">Peso da porção (g)</label>
                                    <input type="text" inputMode="decimal" placeholder="Receita inteira" value={form.peso_porcao_g ?? ""}
                                      onChange={e => setForm({ ...form, peso_porcao_g: e.target.value.replace(/[^0-9.,]/g, "").replace(",", ".") })}
                                      className="w-full p-2.5 mt-1 bg-transparent border border-line rounded-xl font-bold text-sm outline-none focus:border-emerald-500" />
                                    <span className="mt-1 block text-3xs font-medium text-fg">
                                      {/* Frase direta (dono, 28/11/2026: "não entendi"). */}
                                      {Number(form.peso_porcao_g) > 0
                                        ? `Rende ${rendForm.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${rendForm === 1 ? "porção" : "porções"} de ${Number(form.peso_porcao_g).toLocaleString("pt-BR")} g.`
                                        : rendForm === 1 ? "Sem peso: a receita inteira conta como 1 porção."
                                        : `Sem peso: conta ${rendForm.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} porções (o rendimento da receita). Confira o rendimento.`}
                                    </span>
                                 </div>
                                 {/* Campo antigo: a embalagem vem da lista de Embalagens. Só aparece
                                     na ficha que ainda tem valor nele, para poder zerar. */}
                                 {Number(String(form.custo_embalagem || "").replace(",", ".")) > 0 && <div>
                                    <label className="text-3xs font-bold text-fg uppercase tracking-widest">Embalagem antiga (R$ / porção)</label>
                                    <CampoDecimal placeholder="0,00" value={form.custo_embalagem} onChange={e => setForm({ ...form, custo_embalagem: e.target.value.replace(/[^0-9.,]/g, "") })} className="w-full p-2.5 mt-1 bg-transparent border border-line rounded-xl font-bold text-sm outline-none focus:border-emerald-500" />
                                    <span className="mt-1 block text-3xs font-medium text-fg">Use a lista de Embalagens acima e deixe este em 0,00.</span>
                                 </div>}

                              </div>

                           </div>
                        );
                     })()}

                     {form.eh_base && <div id="ficha-preparo" className="scroll-mt-24 rounded-2xl border border-line bg-card p-4 shadow-sm">
                        <label className="text-xs font-bold text-fg uppercase tracking-widest">Modo de Preparo</label>

                        {/* Assistente de IA: você explica solto, a IA estrutura em etapas */}
                        <div className="mt-1 mb-2 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                           <div className="flex items-center gap-2 mb-2">
                              <Sparkles size={15} className="text-success" />
                              <span className="text-2xs font-bold uppercase tracking-widest text-accent">Explique com suas palavras — a IA organiza</span>
                           </div>
                           <textarea
                              placeholder="Ex: refogo a cebola no azeite numa panela, junto o camarão, deixo uns 5 min, jogo o leite de coco e o tucupi e cozinho até engrossar..."
                              value={iaExplicacao}
                              onChange={e => setIaExplicacao(e.target.value)}
                              className="w-full h-20 p-3 bg-card border border-emerald-200 rounded-lg text-sm font-medium text-fg-soft outline-none focus:border-emerald-500 resize-none"
                           ></textarea>
                           <button
                              type="button"
                              onClick={gerarPreparoIA}
                              disabled={iaLoading}
                              className="mt-2 w-full py-2.5 bg-accent hover:bg-accent disabled:opacity-50 text-accent-fg font-bold text-sm rounded-lg flex items-center justify-center gap-2 transition-all active:scale-95"
                           >
                              {iaLoading
                                 ? <><Loader2 size={16} className="animate-spin" /> Estruturando etapas...</>
                                 : <><Sparkles size={16} /> Gerar modo de preparo</>}
                           </button>
                           <p className="text-3xs text-emerald-700/70 font-medium mt-1.5 leading-tight">A IA deduz panela, se vai ao fogo, o tempo de cada etapa e o tempo total. Você pode editar o texto depois.</p>
                        </div>

                        <textarea placeholder="Passo a passo da execução..." value={form.modo_preparo} onChange={e=>setForm({...form, modo_preparo: e.target.value})} className="w-full h-52 p-4 mt-1 bg-card border border-line rounded-xl font-medium text-fg-soft outline-none focus:border-emerald-500 shadow-sm resize-y"></textarea>
                     </div>}

                     {/* Só drink pronto tem método: xarope e infusão não se batem nem se mexem. */}
                     {form.departamento === "bar" && !form.eh_base && (
                        <div>
                           <label className="text-xs font-bold text-fg uppercase tracking-widest">Método de preparo</label>
                           <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                              {METODOS_BAR.map(metodo => {
                                 const ativo = form.metodo_bar === metodo.id;
                                 return (
                                    <button key={metodo.id} type="button"
                                       onClick={() => setForm({ ...form, metodo_bar: ativo ? "" : metodo.id })}
                                       className={`rounded-xl border-2 p-3 text-left transition ${ativo ? "border-emerald-500 bg-emerald-50" : "border-line bg-card hover:border-emerald-300"}`}>
                                       <span className={`block text-sm font-black ${ativo ? "text-accent" : "text-fg-soft"}`}>{metodo.nome}</span>
                                       <span className="mt-0.5 block text-2xs font-semibold text-fg">{metodo.ajuda}</span>
                                    </button>
                                 );
                              })}
                           </div>
                        </div>
                     )}

                  </div>


               </div>

               {/* FOOTER DO MODAL */}
               <div className="p-3 sm:p-4 border-t border-line-soft bg-card flex flex-col sm:flex-row gap-3">
                  <button
                     type="button"
                     onMouseDown={e => e.preventDefault()}
                     onClick={() => handleSalvar(false)}
                     disabled={salvandoFicha}
                     className="flex-1 py-5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-black text-lg rounded-2xl transition-all shadow-xl shadow-slate-900/20 active:scale-95 flex items-center justify-center gap-2"
                  >
                     {salvandoFicha ? (
                        <><Loader2 size={20} className="animate-spin" /> Salvando alterações...</>
                     ) : (
                        <><Save size={20}/> {form.id ? "Salvar alterações" : form.produto_pronto ? "Salvar produto pronto" : `Salvar ficha (${fmtBRL(custoTotalFormulario(ingFicha))})`}</>
                     )}
                  </button>
                  {!form.id && (
                     <button
                        type="button"
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => handleSalvar(true)}
                        disabled={salvandoFicha}
                        className="sm:w-56 py-5 bg-card border-2 border-slate-300 hover:border-slate-900 disabled:opacity-50 text-slate-800 font-black text-base rounded-2xl transition-all active:scale-95 flex items-center justify-center gap-2"
                     >
                        <Plus size={18}/> Salvar e criar outra
                     </button>
                  )}
               </div>
            </div>
         </div>
      )}

      {/* SIMULAÇÃO DE RENDIMENTO — recalcula os ingredientes para outra quantidade */}
      {modalSim && (() => {
         const unLabel = { porcao: "porções", kg: "kg", g: "g", l: "L", ml: "ml", un: "un" }[String(modalSim.rendimento_unidade || "porcao").toLowerCase()] || modalSim.rendimento_unidade;
         const original = Number(modalSim.rendimento_porcoes) || 1;
         const alvo = Number(String(simAlvo).replace(",", ".")) || 0;
         const factor = original > 0 ? alvo / original : 0;
         const linhas = linhasSimuladas(modalSim, factor);
         const custoOrig = custoTotalDaFicha(modalSim, fichas);
         const custoSim = custoOrig * factor;
         const alvoTxt = `${(+alvo.toFixed(3)).toLocaleString("pt-BR")} ${unLabel}`;
         return (
         <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4" onClick={() => setModalSim(null)}>
            <div className="bg-card rounded-[28px] w-full max-w-lg max-h-[88vh] p-6 shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}>
               <div className="flex items-start justify-between mb-1">
                  <h2 className="text-xl font-black text-slate-800 flex items-center gap-2"><Calculator size={20} className="text-success" /> Simular rendimento</h2>
                  <button onClick={() => setModalSim(null)} className="w-9 h-9 bg-card rounded-full flex items-center justify-center text-fg hover:bg-slate-200"><X size={17} /></button>
               </div>
               <p className="text-sm font-bold text-fg-soft">{modalSim.nome_receita}</p>
               <p className="text-xs font-medium text-fg mb-4">Receita original rende <b>{(+original).toLocaleString("pt-BR")} {unLabel}</b>. Escolha o quanto quer produzir e os ingredientes se ajustam.</p>

               <div className="flex items-center gap-3 mb-4">
                  <div className="flex-1">
                     <label className="text-3xs font-bold text-subtle uppercase tracking-widest block mb-1">Quero produzir</label>
                     <div className="flex bg-transparent border border-line rounded-xl overflow-hidden focus-within:border-emerald-500">
                        <input type="text" inputMode="decimal" value={simAlvo} onChange={e => setSimAlvo(e.target.value.replace(/[^0-9.,]/g, ""))} className="w-full p-3 text-center bg-transparent font-black text-lg text-fg-soft outline-none" />
                        <div className="flex items-center justify-center px-3 bg-card border-l border-line text-sm font-bold text-fg shrink-0">{unLabel}</div>
                     </div>
                  </div>
                  <div className="text-center">
                     <p className="text-3xs font-bold text-subtle uppercase tracking-widest">Fator</p>
                     <p className="text-lg font-black text-success">{factor > 0 ? `${(+factor.toFixed(3)).toLocaleString("pt-BR")}×` : "—"}</p>
                  </div>
               </div>

               <div className="flex-1 overflow-y-auto -mx-1 px-1">
                  <div className="rounded-xl border border-line overflow-hidden">
                     <div className="bg-transparent px-4 py-2 grid grid-cols-[1fr_auto] text-3xs font-bold uppercase tracking-widest text-subtle border-b border-line">
                        <span>Ingrediente</span><span>Quantidade</span>
                     </div>
                     {linhas.length === 0 ? (
                        <p className="p-4 text-sm text-subtle font-medium">Esta ficha não tem ingredientes cadastrados.</p>
                     ) : linhas.map((l, i) => (
                        <div key={i} className="px-4 py-2.5 grid grid-cols-[1fr_auto] items-center border-b border-slate-50 last:border-0">
                           <span className="font-bold text-fg-soft text-sm truncate">{l.nome}</span>
                           <span className="font-black text-slate-800 text-sm">{l.qtdFmt}</span>
                        </div>
                     ))}
                  </div>
               </div>

               <div className="flex items-center justify-between mt-4 mb-3 px-1">
                  <span className="text-xs font-bold text-fg uppercase tracking-widest">Custo desta produção</span>
                  <span className="text-xl font-black text-success">{fmtBRL(custoSim)}</span>
               </div>
               <div className="flex gap-3">
                  <button onClick={() => setModalSim(null)} className="flex-1 py-3 rounded-xl font-bold bg-card text-fg-soft hover:bg-slate-200">Fechar</button>
                  <button onClick={() => imprimirSimulacao(modalSim, factor, alvoTxt)} disabled={!(factor > 0)} className="flex-1 py-3 rounded-xl font-black bg-accent text-accent-fg hover:bg-accent disabled:opacity-40 flex items-center justify-center gap-2"><Printer size={16} /> Imprimir</button>
               </div>
            </div>
         </div>
         );
      })()}

      {/* REMOVER / SUBSTITUIR INGREDIENTE DA FICHA */}
      {substituirAlvo && (
         <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4" onClick={fecharSubstituicao}>
            <div className="bg-card rounded-3xl w-full max-w-md p-6 shadow-2xl animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
               <div className="flex items-start justify-between mb-1">
                  <h3 className="text-xl font-black text-slate-800">Remover “{substituirAlvo.nome}”</h3>
                  <button onClick={fecharSubstituicao} className="text-subtle hover:text-slate-900 p-1"><X size={20}/></button>
               </div>
               <p className="text-sm font-medium text-fg mb-4">Quer substituir por outro ingrediente cadastrado ou só remover?</p>

               <label className="text-3xs font-bold uppercase tracking-widest text-subtle">Substituir por (opcional)</label>
               <select value={substitutoValor} onChange={e => setSubstitutoValor(e.target.value)} className="w-full mt-1 mb-4 p-3 bg-transparent border border-line rounded-xl font-bold text-slate-900 outline-none focus:border-emerald-500 text-sm">
                  <option value="">Escolher um ingrediente...</option>
                  <optgroup label="Insumos">
                     {insumosAtivos.filter(i => i.id !== substituirAlvo.chave).map(i => <option key={i.id} value={`insumo:${i.id}`}>{i.nome} ({i.unidade_medida})</option>)}
                  </optgroup>
                  {basesDisponiveis.filter(b => b.id !== substituirAlvo.chave).length > 0 && (
                     <optgroup label="Receitas">
                        {basesDisponiveis.filter(b => b.id !== substituirAlvo.chave).map(b => <option key={b.id} value={`base:${b.id}`}>{b.nome_receita} ({b.rendimento_unidade})</option>)}
                     </optgroup>
                  )}
               </select>

               <div className="flex gap-3">
                  <button onClick={soRemover} className="flex-1 py-3 rounded-xl font-bold bg-card text-fg-soft hover:bg-slate-200 transition-colors">Não, só remover</button>
                  <button onClick={confirmarSubstituicao} disabled={!substitutoValor} className="flex-1 py-3 rounded-xl font-black bg-accent text-accent-fg hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed transition-colors">Substituir</button>
               </div>
            </div>
         </div>
      )}

      {/* MONTAR FICHA COM IA (texto/foto da receita) */}
      {modalIAFicha && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto">
             <div className="bg-card rounded-3xl sm:rounded-[32px] w-full max-w-3xl my-2 sm:my-8 shadow-2xl animate-in zoom-in-95 flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[90vh]">
               <div className="flex justify-between items-center gap-3 p-4 sm:p-8 pb-4 sm:pb-6 border-b border-line-soft shrink-0">
                  <div className="flex items-center gap-3">
                     <div className="w-11 h-11 rounded-2xl bg-accent-soft text-accent-strong flex items-center justify-center"><Sparkles size={22}/></div>
                     <div>
                         <h2 className="font-black text-xl sm:text-2xl text-slate-800">Montar Ficha Técnica com IA</h2>
                        <p className="text-xs font-bold text-fg mt-0.5">Cole a receita ou envie uma foto — a IA monta nome, ingredientes e modo de preparo</p>
                     </div>
                  </div>
                  <button onClick={() => setModalIAFicha(false)} className="w-10 h-10 bg-card rounded-full flex items-center justify-center text-fg hover:bg-slate-200"><X size={20}/></button>
               </div>

               <div className="p-4 sm:p-8 overflow-y-auto custom-scrollbar space-y-5">
                  {!iaFResultado ? (
                     <>
                        <div>
                           <label className="text-xs font-bold text-fg uppercase tracking-widest">Colar a receita (opcional se enviar foto)</label>
                           <textarea
                              placeholder={"Ex:\nTacacá: refogo camarão seco no azeite, junto tucupi e goma, cozinho 15 min mexendo, sirvo com jambu e pimenta..."}
                              value={iaFTexto}
                              onChange={e => setIaFTexto(e.target.value)}
                              className="w-full h-32 p-4 mt-1 bg-transparent border border-line rounded-xl font-medium text-fg-soft outline-none focus:border-emerald-500 resize-none"
                           ></textarea>
                        </div>

                        <div>
                           <label className="text-xs font-bold text-fg uppercase tracking-widest">Ou enviar foto (caderno de receitas, print, etc)</label>
                           <input ref={fileInputFichaRef} type="file" accept="image/*" onChange={handleSelecionarImagemFicha} className="hidden" />
                           {iaFImagem ? (
                              <div className="mt-1 flex items-center gap-3 bg-transparent border border-line rounded-xl p-3">
                                 <img src={iaFImagem.previewUrl} alt="preview" className="w-16 h-16 object-cover rounded-lg border border-line" />
                                 <div className="flex-1 min-w-0">
                                    <p className="font-bold text-sm text-fg-soft truncate">{iaFImagem.nomeArquivo}</p>
                                    <button onClick={() => setIaFImagem(null)} className="text-xs font-bold text-red-500 hover:text-red-600 mt-1">Remover foto</button>
                                 </div>
                              </div>
                           ) : (
                              <button type="button" onClick={() => fileInputFichaRef.current?.click()} className="w-full mt-1 p-6 bg-transparent border-2 border-dashed border-line rounded-xl flex flex-col items-center gap-2 text-subtle hover:text-success hover:border-emerald-300 transition-colors">
                                 <Camera size={24} />
                                 <span className="font-bold text-sm">Tirar foto ou escolher da galeria</span>
                              </button>
                           )}
                        </div>

                        <button
                           onClick={gerarFichaIA}
                           disabled={iaFLoading}
                           className="w-full py-4 bg-accent hover:bg-accent disabled:opacity-50 text-accent-fg font-black rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-95"
                        >
                           {iaFLoading ? <><Loader2 size={18} className="animate-spin"/> Montando ficha técnica...</> : <><Sparkles size={18}/> Montar ficha técnica</>}
                        </button>
                     </>
                  ) : (
                     <>
                        <div className="bg-transparent border border-line rounded-xl p-4">
                           <label className="text-3xs font-bold text-fg uppercase tracking-widest">Nome do prato (vai pro cardápio)</label>
                           <input type="text" value={iaFResultado.nome_receita} onChange={e=>setIaFResultado({...iaFResultado, nome_receita: e.target.value})} className="w-full p-3 mt-1 bg-card border border-line rounded-lg font-black text-slate-800 outline-none focus:border-emerald-500" />
                           {(() => {
                               const pesoIA = rendimentoPelosIngredientes(
                                  iaFResultado.itens.map(it => {
                                     const ins = insumosAtivos.find(i => i.id === it.vinculoId);
                                     return { unidade: it.unidade_lida, quantidade: it.quantidade_lida, peso_medio_g: ins?.peso_medio_g || null };
                                  }),
                                  deptUrl,
                               );
                              if (pesoIA) return (
                                 <>
                                    <label className="text-3xs font-bold text-fg uppercase tracking-widest mt-3 block">Rendimento (peso total)</label>
                                    <div className="mt-1 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                                       <span className="font-black text-accent text-lg">{pesoIA.valor.toLocaleString("pt-BR")} {pesoIA.unidade}</span>
                                       <span className="block text-3xs font-bold text-emerald-600/80 mt-0.5">Somado automaticamente dos ingredientes. Você pode ajustar na ficha (perdas do cozimento).</span>
                                    </div>
                                 </>
                              );
                              return (
                                 <>
                                    <label className="text-3xs font-bold text-fg uppercase tracking-widest mt-3 block">Rendimento (porções)</label>
                                    <input type="number" value={iaFResultado.rendimento_porcoes} onChange={e=>setIaFResultado({...iaFResultado, rendimento_porcoes: e.target.value})} className="w-24 p-3 mt-1 bg-card border border-line rounded-lg font-bold text-slate-800 outline-none focus:border-emerald-500" />
                                    <span className="block text-3xs font-medium text-subtle mt-1">Ingredientes em unidades (sem peso) — informe as porções manualmente.</span>
                                 </>
                              );
                           })()}
                        </div>

                        <div>
                           <p className="text-xs font-bold text-fg uppercase tracking-widest mb-2">Ingredientes identificados</p>
                           <div className="space-y-2">
                              {iaFResultado.itens.map((it, idx) => {
                                 const vinculado = it.vinculoId !== "novo";
                                 return (
                                    <div key={idx} className={`p-3 rounded-xl border ${vinculado ? 'bg-emerald-50/40 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                                       <div className="flex items-center gap-2 flex-wrap">
                                          {vinculado ? <CheckCircle2 size={16} className="text-success shrink-0"/> : <AlertTriangle size={16} className="text-amber-600 shrink-0"/>}
                                          <span className="font-bold text-slate-800 text-sm">{it.nomeOriginal}</span>
                                          <span className="text-xs font-bold text-subtle">({it.quantidade_lida}{it.unidade_lida})</span>
                                          <select
                                             value={it.vinculoId}
                                             onChange={e => atualizarItemIAFicha(idx, { vinculoId: e.target.value })}
                                             className="ml-auto p-2 bg-card border border-line rounded-lg font-bold text-xs outline-none focus:border-emerald-500"
                                          >
                                             <option value="novo">-- Cadastrar novo --</option>
                                             {insumosAtivos.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
                                          </select>
                                       </div>

                                       {!vinculado && (
                                          <div className="mt-2 flex flex-wrap items-center gap-2 pl-6">
                                             <input type="text" placeholder="Marca (opcional)" value={it.novo.marca} onChange={e=>atualizarItemIAFicha(idx, { novo: { ...it.novo, marca: e.target.value } })} className="w-32 p-2 bg-card border border-line rounded-lg text-xs outline-none focus:border-emerald-500" />
                                             <select value={it.novo.unidade_medida} onChange={e=>atualizarItemIAFicha(idx, { novo: { ...it.novo, unidade_medida: e.target.value } })} className="w-20 p-2 bg-card border border-line rounded-lg font-bold text-xs outline-none focus:border-emerald-500">
                                                <option value="kg">KG</option>
                                                <option value="l">L</option>
                                                <option value="un">UN</option>
                                                <option value="g">G</option>
                                                <option value="ml">ML</option>
                                             </select>
                                             <input type="number" step="0.01" placeholder="Custo/base" value={it.novo.custo_unitario} onChange={e=>atualizarItemIAFicha(idx, { novo: { ...it.novo, custo_unitario: e.target.value } })} className="w-24 p-2 bg-accent-soft border border-emerald-200 rounded-lg font-bold text-accent-strong text-xs outline-none focus:border-emerald-500" />
                                             <button onClick={() => cadastrarInsumoIAFicha(idx)} disabled={it.cadastrando} className="px-3 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-bold text-xs rounded-lg flex items-center gap-1.5">
                                                {it.cadastrando ? <Loader2 size={12} className="animate-spin"/> : null} Cadastrar e usar
                                             </button>
                                          </div>
                                       )}
                                    </div>
                                 );
                              })}
                           </div>
                        </div>

                        <div>
                           <label className="text-xs font-bold text-fg uppercase tracking-widest">Modo de preparo (editável)</label>
                           <textarea value={iaFResultado.modo_preparo} onChange={e=>setIaFResultado({...iaFResultado, modo_preparo: e.target.value})} className="w-full h-32 p-4 mt-1 bg-transparent border border-line rounded-xl font-medium text-fg-soft text-sm outline-none focus:border-emerald-500 resize-none"></textarea>
                        </div>

                        <button onClick={() => setIaFResultado(null)} className="text-xs font-bold text-fg hover:text-fg-soft">← Voltar e enviar outra receita/foto</button>
                     </>
                  )}
               </div>

               {iaFResultado && (
                  <div className="p-4 sm:p-8 sm:pt-4 border-t border-line-soft bg-transparent rounded-b-[32px] shrink-0">
                     <button onClick={usarFichaIA} className="w-full py-5 bg-accent hover:bg-accent text-accent-fg font-black text-lg rounded-2xl transition-all shadow-xl shadow-emerald-600/20 active:scale-95 flex items-center justify-center gap-2">
                        <Save size={20}/> Usar esta ficha
                     </button>
                  </div>
               )}
            </div>
         </div>
      )}

    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="p-10 text-center font-bold text-fg">Carregando módulo...</div>}>
       <FichasRunner />
    </Suspense>
  );
}
