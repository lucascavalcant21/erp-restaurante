"use client";

// PRECIFICAÇÃO do restaurante e do bar, separada da ficha técnica, como no
// Delivery (pedido do dono, 27/11/2026: "separe a ficha técnica do
// restaurante da precificação como no delivery").
//
// A ficha guarda receita e custo. Aqui ficam o preço de venda, as taxas da
// casa (maquininha, imposto) e a meta de lucro (decisão DP-FIN-1). As contas
// NÃO são novas: vêm de resumoFinanceiroDaFicha (ficha-financeiro.mjs), as
// mesmas da lista de fichas e da Pizza do Lucro.

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { BarChart3, Check, ChevronDown, Loader2, PieChart, Search } from "lucide-react";
import ComposicaoDoPreco from "../../../components/precificacao/ComposicaoDoPreco";
import CustoNoTempo from "../../../components/precificacao/CustoNoTempo";
import { fetchColaboradores, fetchRecibosPrestacaoUnidade } from "../../../lib/rh";
import { pesosDaEquipeNoMes } from "../../../lib/custo-do-dia.mjs";
import CabecalhoTela from "../../../components/ui/CabecalhoTela";
import { useERP } from "../../../context/ERPContext";
import { fetchFichas, fetchInsumos } from "../../../lib/operacao";
import { produtosDeRevenda, fichaDeRevenda, revendaPorPadrao } from "../../../lib/revenda-bar.mjs";
import { fetchProdutos } from "../../../lib/vendas";
import { fetchParams, salvarParams, PARAMS_PADRAO } from "../../../lib/parametros";
import { resumoFinanceiroDaFicha, produtosComPrecoSalvo } from "../../../lib/ficha-financeiro.mjs";
import { podeEditarFicha, podeVerCustosFicha } from "../../../lib/ficha-modelo.mjs";
import { fmtReais } from "../../../lib/valor-percentual.mjs";
import { salvarPrecoDaFicha } from "../../../lib/preco-da-ficha";
import { casaBusca } from "../../../lib/busca.mjs";
import { tipoNoBar, ROTULO_NO_BAR } from "../../../lib/ficha-calculos.mjs";
import { supabase, isSupabaseReady } from "../../../lib/supabase";
import { ehPorcao } from "../../../lib/ficha-modos.mjs";
import { comBalcaoDinheiro, normalizarCanal } from "../../../lib/marmitaria/nucleo.mjs";
import { fichaDaReceitaPorPeso, precoDaQuantidade, comPrecoDaReceita, textoPeso, unidadeDaReceita } from "../../../lib/preco-receita-peso.mjs";
import { centavos, compararCanais, precoParaMesmaSobra, regrasDoCanalDelivery, regrasDoSalao, textoReais } from "../../../lib/financeiro/motor/index.mjs";

const pct = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const num = (t) => { const n = Number(String(t ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };

function Precificacao() {
  const sp = useSearchParams();
  const dept = sp.get("dept") === "bar" ? "bar" : "cozinha";
  const { unidadeAtiva, sessao } = useERP();
  const podeVer = podeVerCustosFicha(sessao, dept);
  const podeEditar = podeEditarFicha(sessao, dept);
  const [fichas, setFichas] = useState([]);
  const [produtos, setProdutos] = useState([]);
  // Bar: produtos vendidos como vêm (cerveja, refri, água), sem ficha.
  const [insumosBar, setInsumosBar] = useState([]);
  const [addRevenda, setAddRevenda] = useState("");
  const [params, setParams] = useState(PARAMS_PADRAO);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  // Separado por tipo (dono, 01/12/2026): pratos, porções, drinks e receitas.
  const CATEGORIAS = dept === "bar" ? [["drinks", "Drinks"], ["produtos", "Produtos"], ["receitas", "Receitas"]] : [["pratos", "Pratos"], ["porcoes", "Porções"], ["receitas", "Receitas"]];
  const [categoria, setCategoria] = useState(CATEGORIAS[0][0]);
  const [taxasAbertas, setTaxasAbertas] = useState(false);
  // Equipe para abrir o CMO pessoa por pessoa na composição (dono, 28/11/2026).
  const [equipe, setEquipe] = useState({ colaboradores: [], recibos: [] });
  useEffect(() => {
    if (!podeVer || !unidadeAtiva || unidadeAtiva === "todas") return;
    let vivo = true;
    Promise.all([fetchColaboradores(unidadeAtiva), fetchRecibosPrestacaoUnidade(unidadeAtiva)])
      .then(([c, r]) => { if (vivo) setEquipe({ colaboradores: c.data || [], recibos: r.data || [] }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [podeVer, unidadeAtiva]);
  const pesosEquipe = useMemo(() => pesosDaEquipeNoMes({ ...equipe, encargosPct: params.encargos_folha_pct }), [equipe, params.encargos_folha_pct]);
  // Apps configurados no Delivery (comparação de canais, fase 4 da expansão):
  // a config desta unidade, ou a de outra unidade da empresa, rotulada.
  const [apps, setApps] = useState({ canais: [], tributosPct: 0, origem: null });
  useEffect(() => {
    if (!isSupabaseReady() || !unidadeAtiva) return;
    supabase.from("marmitaria_configuracoes").select("unidade_id, canais, tributos_pct").then(({ data }) => {
      const linhas = (data || []).filter((l) => Array.isArray(l.canais) && l.canais.length);
      const escolhida = linhas.find((l) => l.unidade_id === unidadeAtiva) || linhas[0];
      if (!escolhida) return;
      // Todos os apps com taxa preenchida, ligados ou não no Delivery (dono,
      // 28/11/2026: "por iFood e Keeta"); os desligados vêm marcados.
      setApps({ canais: escolhida.canais.filter((c) => c.ativo !== false || c.comissao_pct !== null && c.comissao_pct !== undefined && c.comissao_pct !== ""), tributosPct: Number(escolhida.tributos_pct) || 0, origem: escolhida.unidade_id === unidadeAtiva ? null : escolhida.unidade_id });
    });
  }, [unidadeAtiva]);

  // Preço fixo de um prato num canal (params.precos_canal). null volta ao do salão.
  const salvarPrecoCanal = async (fichaId, canalId, valor) => {
    const todos = { ...(params.precos_canal || {}) };
    const daFicha = { ...(todos[fichaId] || {}) };
    if (Number(valor) > 0) daFicha[canalId] = Math.round(Number(valor) * 100) / 100; else delete daFicha[canalId];
    if (Object.keys(daFicha).length) todos[fichaId] = daFicha; else delete todos[fichaId];
    const res = await salvarParams(unidadeAtiva, { precos_canal: todos });
    if (res?.error) { window.alert(`Não salvou o preço: ${res.error}`); return; }
    setParams((p) => ({ ...p, precos_canal: todos }));
  };


  useEffect(() => {
    if (!unidadeAtiva || unidadeAtiva === "todas") return;
    let vivo = true;
    setCarregando(true);
    Promise.all([fetchFichas(unidadeAtiva, dept), fetchProdutos(unidadeAtiva, dept), fetchParams(unidadeAtiva),
      dept === "bar" ? fetchInsumos(unidadeAtiva, "bar") : Promise.resolve({ data: [] })]).then(([f, p, pr, ins]) => {
      if (!vivo) return;
      setInsumosBar((ins?.data || []).filter((i) => String(i.departamento || "").toLowerCase() === "bar"));
      setErro(f.error && f.error !== "Offline" ? `Não consegui carregar as fichas: ${f.error}` : "");
      setFichas(f.data || []);
      setProdutos(p.data || []);
      setParams({ ...PARAMS_PADRAO, ...(pr.data || {}) });
      setCarregando(false);
    });
    return () => { vivo = false; };
  }, [unidadeAtiva, dept]);

  const fichasAtivas = useMemo(() => fichas.filter((f) => !f.eh_base && f.ativo !== false && f.status !== "arquivada"), [fichas]);
  const revendas = useMemo(() => (dept === "bar" ? produtosDeRevenda(insumosBar, params.revenda_bar || {}, fichasAtivas).map(fichaDeRevenda) : []), [dept, insumosBar, params.revenda_bar, fichasAtivas]);
  const linhas = useMemo(() => [...fichasAtivas, ...revendas]
    .map((f) => ({ f, r: resumoFinanceiroDaFicha(f, { fichas, produtos, params }) }))
    .sort((a, b) => String(a.f.nome_receita).localeCompare(String(b.f.nome_receita), "pt-BR")), [fichasAtivas, revendas, fichas, produtos, params]);
  // Pôr ou tirar um produto da revenda (params.revenda_bar).
  const mudarRevenda = async (insumoId, entra) => {
    const atual = params.revenda_bar || { incluir: [], excluir: [] };
    const id = String(insumoId);
    const ins = insumosBar.find((i) => String(i.id) === id);
    const padrao = ins ? revendaPorPadrao(ins) : false;
    const novo = {
      incluir: atual.incluir.filter((x) => x !== id).concat(entra && !padrao ? [id] : []),
      excluir: atual.excluir.filter((x) => x !== id).concat(!entra && padrao ? [id] : []),
    };
    const res = await salvarParams(unidadeAtiva, { revenda_bar: novo });
    if (res?.error) { window.alert(`Não salvou: ${res.error}`); return; }
    setParams((p) => ({ ...p, revenda_bar: novo }));
  };
  const naRevenda = new Set(revendas.map((f) => String(f.insumo_id)));
  const podeEntrar = insumosBar.filter((i) => !naRevenda.has(String(i.id))).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  const catDe = (f) => (dept === "bar" ? (f.revenda || tipoNoBar(f) === "produto" ? "produtos" : "drinks") : (ehPorcao(f) ? "porcoes" : "pratos"));
  const receitas = fichas.filter((f) => f.eh_base && f.ativo !== false && f.status !== "arquivada" && f.tipo_base !== "produto_pronto")
    .sort((a, b) => String(a.nome_receita).localeCompare(String(b.nome_receita), "pt-BR"));
  const porCategoria = Object.fromEntries(CATEGORIAS.map(([id]) => [id, id === "receitas" ? receitas.length : linhas.filter((l) => catDe(l.f) === id).length]));
  const daCategoria = linhas.filter((l) => catDe(l.f) === categoria);
  const salvarPrecoReceita = async (baseId, preco, qtd) => {
    const novo = comPrecoDaReceita(params.precos_receita_peso, baseId, preco, qtd);
    const res = await salvarParams(unidadeAtiva, { precos_receita_peso: novo });
    if (res?.error) return res.error;
    setParams((p) => ({ ...p, precos_receita_peso: novo }));
    return null;
  };
  const contagem = {
    todos: daCategoria.length,
    sem_preco: daCategoria.filter((l) => !(l.r.preco > 0)).length,
    cmv_alto: daCategoria.filter((l) => l.r.cmvPct !== null && l.r.cmvPct > (l.r.meta || 30)).length,
  };
  const visiveis = daCategoria.filter((l) => (!busca || casaBusca(l.f.nome_receita, busca))
    && (filtro === "todos" || (filtro === "sem_preco" ? !(l.r.preco > 0) : l.r.cmvPct !== null && l.r.cmvPct > (l.r.meta || 30))));

  if (!podeVer) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6">
        <CabecalhoTela titulo="Precificação" />
        <p className="mt-4 rounded-2xl bg-hf-elevated px-4 py-3 text-sm text-hf-text-2">Seu acesso não mostra custos e preços. Fale com a gerência.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 px-4 py-4 sm:px-6">
      <CabecalhoTela titulo="Precificação" subtitulo={dept === "bar" ? "Preço, CMV e lucro de cada drink" : "Preço, CMV e lucro de cada prato"} />
      <p className="text-[13px] text-hf-text-2">
        A receita e o custo ficam na <Link href={`/dashboard/operacao/fichas?dept=${dept}`} className="font-bold text-hf-text underline">ficha técnica</Link>. Aqui você define o preço de venda.
      </p>

      <TaxasDaCasa params={params} aberto={taxasAbertas} setAberto={setTaxasAbertas} podeEditar={podeEditar} unidadeId={unidadeAtiva}
        onSalvo={(novo) => setParams((p) => ({ ...p, ...novo }))} />

      <div className="flex gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4">
          <Search size={16} className="shrink-0 text-hf-muted" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={dept === "bar" ? "Procurar drink" : "Procurar prato"} aria-label="Procurar" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
        </label>
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-full bg-hf-elevated p-1" role="tablist" aria-label="Tipo">
        {CATEGORIAS.map(([id, rot]) => (
          <button key={id} type="button" role="tab" aria-selected={categoria === id} onClick={() => { setCategoria(id); setFiltro("todos"); }}
            className={`min-h-[40px] flex-1 whitespace-nowrap rounded-full px-3 text-sm font-bold ${categoria === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>
            {rot} <span className="opacity-60">({porCategoria[id]})</span>
          </button>
        ))}
      </div>
      {/* Sem os filtros Todos / Sem preço / CMV alto (dono, 01/12/2026). */}

      {erro && <p role="alert" className="rounded-2xl bg-hf-elevated px-4 py-2 text-sm font-bold text-hf-danger">{erro}</p>}
      {carregando ? (
        <p className="py-8 text-center font-bold text-hf-text-2"><Loader2 className="mr-2 inline animate-spin" size={18} />Carregando…</p>
      ) : categoria === "receitas" ? (
        <ul className="space-y-2">
          <li className="text-[13px] text-hf-text-2">Escolha a receita e diga quanto quer vender (ex.: 1 kg de vatapá, 1,8 kg de arroz pronto).</li>
          {receitas.filter((f) => !busca || casaBusca(f.nome_receita, busca)).map((f) => (
            <LinhaReceitaPeso key={f.id} base={f} params={params} fichas={fichas} podeEditar={podeEditar} pesosEquipe={pesosEquipe} onSalvar={salvarPrecoReceita} />
          ))}
          {!receitas.length && <li className="rounded-2xl border border-dashed border-hf-border px-4 py-8 text-center text-sm text-hf-text-2">Nenhuma receita cadastrada.</li>}
        </ul>
      ) : !visiveis.length ? (
        <p className="rounded-2xl border border-dashed border-hf-border px-4 py-8 text-center text-sm text-hf-text-2">Nada para mostrar aqui.</p>
      ) : (
        <ul className="space-y-2">
          {visiveis.map(({ f, r }) => (
            <LinhaPreco key={f.id} ficha={f} r={r} podeEditar={podeEditar} unidadeId={unidadeAtiva} params={params} apps={apps} fichas={fichas} produtos={produtos} pesosEquipe={pesosEquipe}
              onTirarRevenda={f.revenda && podeEditar ? () => { if (window.confirm(`Tirar ${f.nome_receita} da precificação? Dá para pôr de volta embaixo.`)) mudarRevenda(f.insumo_id, false); } : null}
              onSalvo={(preco, produtoId) => setProdutos((lista) => produtosComPrecoSalvo(lista, { produtoId, fichaId: f.id, nome: f.nome_receita, preco }))}
              onSalvarPrecoCanal={salvarPrecoCanal} />
          ))}
        </ul>
      )}

      {dept === "bar" && podeEditar && !carregando && podeEntrar.length > 0 && (
        <div className="rounded-2xl border border-dashed border-hf-border px-4 py-3">
          <p className="text-sm font-bold text-hf-text">Produto vendido como vem, sem ficha</p>
          <p className="text-xs text-hf-muted">Cerveja, refrigerante e água entram sozinhos. Escolha outro para pôr aqui.</p>
          <div className="mt-2 flex gap-2">
            <select value={addRevenda} onChange={(e) => setAddRevenda(e.target.value)} aria-label="Produto de revenda"
              className="h-11 min-w-0 flex-1 rounded-xl border border-hf-border bg-hf-surface px-2 text-sm font-semibold text-hf-text">
              <option value="">Escolha o produto…</option>
              {podeEntrar.map((i) => <option key={i.id} value={i.id}>{i.nome}{i.categoria ? ` · ${i.categoria}` : ""}</option>)}
            </select>
            <button type="button" disabled={!addRevenda} onClick={async () => { await mudarRevenda(addRevenda, true); setAddRevenda(""); }}
              className="h-11 shrink-0 rounded-xl bg-hf-menu px-4 text-sm font-bold text-white disabled:opacity-40">Pôr</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Receita vendida pelo peso (dono, 01/12/2026): escolhe a quantidade e vê a
// mesma precificação de um prato. O preço fica guardado por kg/L.
function LinhaReceitaPeso({ base, params, fichas, podeEditar, pesosEquipe, onSalvar }) {
  const un = unidadeDaReceita(base);
  const rotUn = un === "kg" ? "kg" : un === "l" ? "L" : "un";
  const [aberto, setAberto] = useState(false);
  const [qtd, setQtd] = useState("1");
  const q = num(qtd);
  const salvo = precoDaQuantidade(params, base.id, q);
  const [valor, setValor] = useState("");
  useEffect(() => { setValor(salvo ? String(salvo.toFixed(2)).replace(".", ",") : ""); }, [salvo]);
  const [msg, setMsg] = useState("");
  const [detalhe, setDetalhe] = useState(false);
  const ficha = useMemo(() => fichaDaReceitaPorPeso(base, q), [base, q]);
  const preco = num(valor) || 0;
  const r = useMemo(() => (ficha ? resumoFinanceiroDaFicha(ficha, { fichas: [...fichas, ficha], params, produtos: preco > 0 ? produtosComPrecoSalvo([], { fichaId: ficha.id, nome: ficha.nome_receita, preco }) : [] }) : null), [ficha, fichas, params, preco]);
  const mudou = preco > 0 && Math.abs(preco - (salvo || 0)) > 0.004;
  const margem = r?.composicao?.temPreco ? r.composicao.margemContribuicao : null;
  const cmvAlto = r && r.cmvPct !== null && r.cmvPct > (r.meta || 30);
  const nome = String(base.nome_receita || "").replace(/\s*\(base\)\s*$/i, "");
  const porUn = Number(params?.precos_receita_peso?.[base.id]) || 0;
  return (
    <li className="rounded-2xl border border-hf-border bg-hf-elevated p-3">
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex w-full min-h-11 items-center justify-between gap-2 text-left">
        <span className="min-w-0 text-lg font-black leading-snug text-hf-text">{nome}</span>
        <span className="shrink-0 text-sm font-semibold text-hf-muted">{porUn > 0 ? `${fmtReais(porUn)} / ${rotUn}` : "sem preço"} <ChevronDown size={16} className={`inline ${aberto ? "rotate-180" : ""}`} /></span>
      </button>
      {aberto && <>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[11px] font-semibold text-hf-muted">Quantidade ({rotUn})</span>
            <input value={qtd} inputMode="decimal" onFocus={selecionarTudo} onChange={(e) => setQtd(e.target.value.replace(/[^0-9.,]/g, ""))}
              className="h-11 w-full rounded-xl border border-hf-border bg-hf-bg px-2 text-right text-[16px] font-black tabular-nums outline-none focus:border-hf-accent" />
            <span className="text-xs font-bold text-hf-text-2">{q > 0 ? textoPeso(q, un) : "—"}</span>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-hf-muted">Preço dessa quantidade (R$)</span>
            <input value={valor} disabled={!podeEditar} inputMode="decimal" onFocus={selecionarTudo} onChange={(e) => setValor(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="0,00"
              className="h-11 w-full rounded-xl border border-hf-border bg-hf-bg px-2 text-right text-[16px] font-black tabular-nums outline-none focus:border-hf-accent" />
          </label>
        </div>
        {r && (r.cmvValor > 0 ? <>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            <div className="min-w-0 rounded-xl bg-hf-surface px-2 py-1.5"><p className="text-[11px] font-semibold text-hf-muted">Custo</p><p className="truncate text-sm font-black tabular-nums">{fmtReais(r.cmvValor)}</p></div>
            <div className={`min-w-0 rounded-xl px-2 py-1.5 ${cmvAlto ? "bg-hf-danger/10" : "bg-hf-surface"}`}><p className="text-[11px] font-semibold text-hf-muted">CMV</p><p className={`truncate text-sm font-black tabular-nums ${cmvAlto ? "text-hf-danger" : ""}`}>{pct(r.cmvPct)}</p></div>
            <div className="min-w-0 rounded-xl bg-hf-surface px-2 py-1.5"><p className="text-[11px] font-semibold text-hf-muted">Markup</p><p className="truncate text-sm font-black tabular-nums">{preco > 0 ? `${((preco / r.cmvValor - 1) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%` : "—"}</p></div>
            <div className="min-w-0 rounded-xl bg-hf-surface px-2 py-1.5"><p className="text-[11px] font-semibold text-hf-muted">Contribuição</p><p className={`truncate text-sm font-black tabular-nums ${margem && margem.valor < 0 ? "text-hf-danger" : ""}`}>{margem ? fmtReais(margem.valor) : "—"}</p></div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {r.precoSugerido > 0 && (
              <button type="button" disabled={!podeEditar} onClick={() => setValor(String(r.precoSugerido.toFixed(2)).replace(".", ","))} className="rounded-full bg-hf-surface px-3 py-1.5 font-semibold text-hf-text-2">
                Preço para lucro de {r.metaLucro || 0}%: <b className="text-hf-text">{fmtReais(r.precoSugerido)}</b> · <span className="underline">usar</span>
              </button>
            )}
            {mudou && podeEditar && (
              <button type="button" onClick={async () => { const e = await onSalvar(base.id, valor, q); setMsg(e ? e : "Salvo"); window.setTimeout(() => setMsg(""), 2000); }}
                className="min-h-[36px] rounded-full bg-hf-menu px-4 font-bold text-white">Salvar preço ({fmtReais(preco / q)} / {rotUn})</button>
            )}
            {msg && <span className={`font-bold ${msg === "Salvo" ? "text-hf-success" : "text-hf-danger"}`}>{msg}</span>}
          </div>
          <button type="button" onClick={() => setDetalhe(!detalhe)} aria-pressed={detalhe}
            className={`mt-2 inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-full text-xs font-bold ${detalhe ? "bg-hf-menu text-white" : "bg-hf-surface text-hf-text-2"}`}><PieChart size={14} /> Detalhado</button>
          {detalhe && r.composicao && <ComposicaoDoPreco c={r.composicao} pesosEquipe={pesosEquipe} />}
        </> : <p className="mt-2 rounded-xl bg-hf-surface px-3 py-2 text-[13px] font-semibold text-hf-warning">DADOS INSUFICIENTES: a receita está sem custo ou sem rendimento na ficha técnica.</p>)}
      </>}
    </li>
  );
}

function LinhaPreco({ ficha, r: rSalvo, podeEditar, unidadeId, onSalvo, params, apps, fichas, produtos, pesosEquipe, onSalvarPrecoCanal, onTirarRevenda }) {
  const [comparar, setComparar] = useState(false);
  const [composicao, setComposicao] = useState(false);
  const [valor, setValor] = useState(rSalvo.preco > 0 ? String(rSalvo.preco.toFixed(2)).replace(".", ",") : "");
  // Enquanto digita, CMV, sobra e comparação já mostram o preço novo (dono,
  // 28/11/2026: "quando digito o preço não muda automaticamente"). Só grava
  // ao tocar no ✓. Mesma conta (resumoFinanceiroDaFicha) com o preço digitado.
  const digitado = num(valor);
  const r = useMemo(() => (digitado > 0 && Math.abs(digitado - (rSalvo.preco || 0)) > 0.004
    ? resumoFinanceiroDaFicha(ficha, { fichas, params, produtos: produtosComPrecoSalvo(produtos, { fichaId: ficha.id, nome: ficha.nome_receita, preco: digitado }) })
    : rSalvo), [digitado, rSalvo, ficha, fichas, produtos, params]);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const mudou = num(valor) !== null && Math.abs((num(valor) || 0) - (rSalvo.preco || 0)) > 0.004;
  const cmvAlto = r.cmvPct !== null && r.cmvPct > (r.meta || 30);
  const margem = r.composicao?.temPreco ? r.composicao.margemContribuicao : null;
  const salvar = async (preco = valor) => {
    setSalvando(true); setMsg("");
    const res = await salvarPrecoDaFicha({ ficha, preco, unidadeId });
    setSalvando(false);
    if (res.error) { setMsg(res.error); return; }
    setValor(String(res.preco.toFixed(2)).replace(".", ","));
    onSalvo(res.preco, res.produtoId);
    setMsg("Salvo");
    window.setTimeout(() => setMsg(""), 2000);
  };
  const aba = composicao ? "dinheiro" : comparar ? "canais" : null;
  const abrir = (id) => { setComposicao(id === "dinheiro" && aba !== "dinheiro"); setComparar(id === "canais" && aba !== "canais"); };
  const meta = r.meta || 30;
  // Markup = preço ÷ custo (dono, 28/11/2026: "põe também o markup").
  const precoAgora = num(valor) || r.preco || 0;
  const mkp = r.cmvValor > 0 && precoAgora > 0 ? precoAgora / r.cmvValor : null;
  const sugeridoDifere = r.precoSugerido > 0 && Math.abs(r.precoSugerido - (num(valor) || 0)) / r.precoSugerido > 0.01;
  return (
    <li className="rounded-2xl border border-hf-border bg-hf-elevated p-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => abrir("dinheiro")} aria-expanded={composicao}
          className="min-w-0 flex-1 text-left text-lg font-black leading-snug text-hf-text">{ficha.nome_receita}
          {ficha.revenda
            ? <span className="mt-0.5 block text-xs font-semibold text-hf-muted">Revenda · {ficha.dose.nome}{ficha.dose.unidade !== ficha.dose.nome ? ` de ${ficha.dose.quantidade.toLocaleString("pt-BR")} ${ficha.dose.unidade}` : ""}</span>
            : tipoNoBar(ficha) && <span className="ml-1.5 align-middle rounded-full bg-hf-surface px-2 py-0.5 text-[10px] font-bold uppercase text-hf-text-2">{ROTULO_NO_BAR[tipoNoBar(ficha)]}</span>}</button>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-sm font-bold text-hf-muted">R$</span>
          <input value={valor} disabled={!podeEditar || salvando} inputMode="decimal" onFocus={selecionarTudo} aria-label={`Preço de ${ficha.nome_receita}`}
            onChange={(e) => setValor(e.target.value.replace(/[^0-9.,]/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter" && mudou) salvar(); }}
            placeholder="0,00" className="h-11 w-24 rounded-xl border border-hf-border bg-hf-bg px-2 text-right text-[16px] font-black tabular-nums text-hf-text outline-none focus:border-hf-accent" />
          {mudou && podeEditar && (
            <button type="button" onClick={() => salvar()} disabled={salvando} aria-label="Salvar preço"
              className="grid h-11 w-11 place-items-center rounded-xl bg-hf-menu text-white">{salvando ? <Loader2 size={16} className="animate-spin" /> : <Check size={18} />}</button>
          )}
        </div>
      </div>

      {/* Ficha só com o nome (dono, 30/11/2026): sem receita não há custo. */}
      {r.semReceita && (
        <a href={`/dashboard/operacao/fichas?dept=${ficha.departamento === "bar" ? "bar" : "cozinha"}`} className="mt-2 block rounded-xl border border-dashed border-hf-warning px-3 py-2 text-[13px] font-semibold text-hf-warning">
          Receita pendente: DADOS INSUFICIENTES para custo, CMV e margem. Ponha a receita na ficha técnica →
        </a>
      )}
      {!r.semReceita && <>
      {/* Os três números que importam, lado a lado. */}
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        <div className="min-w-0 rounded-xl bg-hf-surface px-2 py-1.5">
          <p className="text-[11px] font-semibold text-hf-muted">Custo</p>
          <p className="truncate text-sm font-black tabular-nums text-hf-text">{r.cmvValor > 0 ? fmtReais(r.cmvValor) : "—"}</p>
        </div>
        <div className={`min-w-0 rounded-xl px-2 py-1.5 ${cmvAlto ? "bg-hf-danger/10" : "bg-hf-surface"}`}>
          <p className="text-[11px] font-semibold text-hf-muted">CMV</p>
          <p className={`truncate text-sm font-black tabular-nums ${cmvAlto ? "text-hf-danger" : "text-hf-text"}`}>{pct(r.cmvPct)}</p>
          <p className="text-[10px] font-semibold text-hf-muted">meta {meta}%</p>
        </div>
        <div className="min-w-0 rounded-xl bg-hf-surface px-2 py-1.5">
          <p className="text-[11px] font-semibold text-hf-muted">Markup</p>
          <p className="truncate text-sm font-black tabular-nums text-hf-text">{mkp ? `${((mkp - 1) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%` : "—"}</p>
        </div>
        <div className="min-w-0 rounded-xl bg-hf-surface px-2 py-1.5">
          <p className="text-[11px] font-semibold text-hf-muted" title="Margem de contribuição: preço menos custo do produto, taxas e custos variáveis. É o que sobra para pagar os custos fixos e dar lucro.">Contribuição</p>
          <p className={`truncate text-sm font-black tabular-nums ${margem && margem.valor < 0 ? "text-hf-danger" : "text-hf-text"}`}>{margem ? fmtReais(margem.valor) : "—"}</p>
        </div>
      </div>

      {(sugeridoDifere || msg) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {sugeridoDifere && (
            <button type="button" disabled={!podeEditar} onClick={() => setValor(String(r.precoSugerido.toFixed(2)).replace(".", ","))}
              className="rounded-full bg-hf-surface px-3 py-1.5 text-left font-semibold text-hf-text-2">
              Preço para lucro de {r.metaLucro || 0}%: <b className="text-hf-text">{fmtReais(r.precoSugerido)}</b>
              {(num(valor) || 0) > r.precoSugerido ? " (o seu dá mais)" : ""} · <span className="underline">usar</span>
            </button>
          )}
          {msg && <span className={`font-bold ${msg === "Salvo" ? "text-hf-success" : "text-hf-danger"}`}>{msg}</span>}
        </div>
      )}

      {/* Abas: uma aberta por vez. */}
      <div className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-hf-surface p-1">
        {[["dinheiro", PieChart, "Detalhado"], ["canais", BarChart3, "Canais de venda"]].map(([id, Ic, rot]) => (
          <button key={id} type="button" onClick={() => abrir(id)} aria-pressed={aba === id}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full text-xs font-bold ${aba === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>
            <Ic size={14} /> {rot}
          </button>
        ))}
      </div>
      </>}
      {composicao && !r.semReceita && <ComposicaoDoPreco c={r.composicao} pesosEquipe={pesosEquipe} />}
      {composicao && onTirarRevenda && (
        <button type="button" onClick={onTirarRevenda} className="mt-2 min-h-[40px] text-sm font-semibold text-hf-danger underline">Tirar da precificação</button>
      )}
      {composicao && !ficha.revenda && (
        <div className="mt-2 rounded-xl border border-hf-border bg-hf-bg p-3">
          <p className="mb-1 text-sm font-bold text-hf-text">Custo do prato no tempo</p>
          <CustoNoTempo ficha={ficha} fichas={fichas} produtos={produtos} params={params} unidadeId={unidadeId} precoVenda={r.preco} metaCmv={r.meta || 30} />
        </div>
      )}
      {comparar && <ComparacaoCanais r={r} params={params} apps={apps} precoAtual={num(valor) || r.preco}
        fichaId={ficha.id} podeEditar={podeEditar} onSalvarPrecoCanal={onSalvarPrecoCanal} />}
    </li>
  );
}

// Quanto sobra e qual o preço mínimo em cada canal ao mesmo tempo (item 10 do
// documento da expansão). Contas do motor central (lib/financeiro/motor).
// Preço fixo de cada canal (dono, 28/11/2026: "o mesmo produto vai ter
// diferentes preços em cada plataforma e sugestões"): params.precos_canal
// [ficha][canal]. Sem preço fixo, o canal usa o preço do salão.
function ComparacaoCanais({ r, params, apps, precoAtual, fichaId, podeEditar, onSalvarPrecoCanal }) {
  const [margem, setMargem] = useState("");
  const [editando, setEditando] = useState({});
  const [salvandoCanal, setSalvandoCanal] = useState("");
  // Linhas que abrem (dono, 01/12/2026: "quero eles clicáveis").
  const [abertas, setAbertas] = useState({});
  const alternar = (k) => setAbertas((a) => ({ ...a, [k]: !a[k] }));
  const custoC = r.cmvValor > 0 ? centavos(r.cmvValor) : null;
  const fixos = (params.precos_canal && params.precos_canal[fichaId]) || {};
  const precoDoCanal = (id) => (Number(fixos[id]) > 0 ? Number(fixos[id]) : precoAtual);
  const canais = [
    { ...regrasDoSalao({ taxaCartaoPct: params.taxa_cartao_pct, impostoPct: params.imposto_pct }), precoAtualC: centavos(precoAtual) },
    // Balcão do restaurante (dono, 01/12/2026): o Pix paga o imposto da casa
    // e a taxa do Pix; o Dinheiro não paga nada. Os apps usam o imposto do Delivery.
    ...comBalcaoDinheiro(apps.canais.map(normalizarCanal)).map((c) => { const rc = regrasDoCanalDelivery(c, /^balcao/.test(c.id) ? (Number(params.imposto_pct) || apps.tributosPct) : apps.tributosPct); return { ...rc, nome: c.ativo === false ? `${rc.nome} (desligado no Delivery)` : rc.nome, precoAtualC: centavos(precoDoCanal(rc.id)) }; }),
  ];
  const porId = Object.fromEntries(canais.map((c) => [c.id, c]));
  const gravarPreco = async (id, valor) => {
    setSalvandoCanal(id);
    await onSalvarPrecoCanal(fichaId, id, valor);
    setSalvandoCanal("");
    setEditando((e) => { const n = { ...e }; delete n[id]; return n; });
  };
  const m = num(margem);
  const lista = compararCanais({ custoC, canais, margemPct: m });
  if (!custoC) return <p className="mt-2 rounded-xl bg-hf-elevated px-3 py-2 text-xs font-semibold text-hf-text-2">DADOS INSUFICIENTES: a ficha ainda não tem custo.</p>;
  const melhor = lista.filter((c) => c.margemAtualC !== null).sort((x, y) => y.margemAtualC - x.margemAtualC)[0];
  const comp = r.composicao;
  const operC = comp?.temPreco && comp.rateio?.ok ? comp.cmo.centavos + comp.operacionais.centavos + comp.proLabore.centavos : null;
  const salao = lista.find((c) => c.id === "salao");
  const sobraSalaoC = salao ? salao.margemAtualC : null;
  const lucroSalaoC = sobraSalaoC !== null && operC !== null ? sobraSalaoC - operC : null;
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-hf-elevated p-3">
      <p className="text-xs text-hf-text-2">Vendendo a <b className="text-hf-text">{textoReais(centavos(precoAtual))}</b>: o custo do produto, a plataforma, os custos operacionais e o que realmente sobra em cada canal.</p>
      <ul className="space-y-2">
        {lista.map((c) => {
          const desligado = /\(desligado no Delivery\)/.test(c.nome);
          const nome = c.nome.replace(" (desligado no Delivery)", "");
          const negativo = c.margemAtualC !== null && c.margemAtualC < 0;
          // Lucro de verdade = sobra do canal − custos operacionais da casa
          // (equipe, contas e pró-labore rateados), os mesmos do "Detalhado".
          const lucroC = c.margemAtualC !== null && operC !== null ? c.margemAtualC - operC : null;
          const prejuizo = lucroC !== null && lucroC < 0;
          // Linha que abre e mostra do que é feita.
          const linhaAbre = (chave, rot, v, partes) => {
            const k = `${c.id}:${chave}`; const aberta = !!abertas[k];
            return (
              <div>
                <button type="button" onClick={() => alternar(k)} aria-expanded={aberta} className="flex min-h-[32px] w-full items-baseline justify-between gap-2 text-left">
                  <span className="text-xs text-hf-text-2 underline decoration-dotted underline-offset-2">{rot} <ChevronDown size={12} className={`inline ${aberta ? "rotate-180" : ""}`} /></span>
                  <span className="text-xs font-semibold tabular-nums text-hf-text">{v}</span>
                </button>
                {aberta && (
                  <ul className="mb-1 ml-3 space-y-0.5 border-l border-hf-border pl-2">
                    {partes.length ? partes.map((pt, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-2 text-[11px]">
                        <span className="min-w-0 text-hf-muted">{pt.rotulo}</span>
                        <span className="shrink-0 tabular-nums text-hf-text-2">{pt.valor}</span>
                      </li>
                    )) : <li className="text-[11px] text-hf-muted">Nada cadastrado.</li>}
                  </ul>
                )}
              </div>
            );
          };
          const precoC = c.precoAtualC ?? centavos(precoAtual);
          const regrasC = porId[c.id]?.regras || [];
          const dLoja = Number(porId[c.id]?.descontoLojaPct) || 0;
          const itensPP = Number(porId[c.id]?.itensPorPedido) || 1;
          const partesTaxas = [
            ...(dLoja > 0 ? [{ rotulo: `Promoção paga pela loja (${pct(dLoja)})`, valor: textoReais(Math.round(precoC * dLoja / 100)) }] : []),
            ...regrasC.map((rg) => rg.tipo === "percentual"
              ? { rotulo: `${rg.nome} (${pct(rg.valor)})`, valor: textoReais(Math.round((rg.base === "receita_loja" ? precoC * (1 - dLoja / 100) : precoC) * rg.valor / 100)) }
              : { rotulo: `${rg.nome}${itensPP > 1 ? ` (÷ ${itensPP} itens)` : ""}`, valor: textoReais(Math.round(centavos(rg.valor) / itensPP)) }),
          ];
          const partesCusto = (comp?.cmv?.partes || []).map((pt) => ({ rotulo: pt.rotulo, valor: textoReais(centavos(pt.valor)) }));
          const grupoOper = (g, titulo) => (g && g.centavos > 0 ? [{ rotulo: `${titulo}`, valor: textoReais(g.centavos) }, ...g.partes.map((pt) => ({ rotulo: `   · ${pt.rotulo}`, valor: textoReais(centavos(pt.valor)) }))] : []);
          const partesOper = comp?.rateio?.ok ? [
            // Fixos e extras sempre separados (dono, 01/12/2026).
            ...(comp.cmo?.partes || []).map((pt) => ({ rotulo: pt.rotulo, valor: textoReais(centavos(pt.valor)) })),
            ...grupoOper(comp.operacionais, "Contas da casa"),
            ...grupoOper(comp.proLabore, "Pró-labore"),
          ] : [];
          const linha = (rot, v, forte = false, cor = "") => (
            <div className={`flex items-baseline justify-between gap-2 ${forte ? "border-t border-hf-border pt-1" : ""}`}>
              <span className={forte ? "text-sm font-black text-hf-text" : "text-xs text-hf-text-2"}>{rot}</span>
              <span className={`tabular-nums ${forte ? `text-base font-black ${cor}` : "text-xs font-semibold text-hf-text"}`}>{v}</span>
            </div>
          );
          return (
            <li key={c.id} className={`rounded-xl border bg-hf-surface p-2.5 ${melhor && c.id === melhor.id ? "border-hf-success" : prejuizo ? "border-hf-danger/40" : "border-hf-border"}`}>
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-black text-hf-text">
                {nome}
                {melhor && c.id === melhor.id ? <span className="rounded-full bg-hf-success/15 px-2 py-0.5 text-[10px] font-bold text-hf-success">Lucra mais</span> : null}
                {desligado ? <span className="rounded-full bg-hf-elevated px-2 py-0.5 text-[10px] font-bold text-hf-muted">desligado</span> : null}
              </p>
              {c.id !== "salao" && (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-hf-text-2">{Number(fixos[c.id]) > 0 ? "Preço fixo aqui" : "Mesmo preço do salão"}</span>
                  {podeEditar && (editando[c.id] !== undefined ? (
                    <>
                      <input autoFocus value={editando[c.id]} inputMode="decimal" onFocus={selecionarTudo} onChange={(e) => setEditando((x) => ({ ...x, [c.id]: e.target.value.replace(/[^0-9.,]/g, "") }))}
                        placeholder="0,00" aria-label={`Preço no ${nome}`} className="h-9 w-20 rounded-lg border border-hf-border bg-hf-bg px-2 text-right text-[16px] font-bold tabular-nums text-hf-text outline-none" />
                      <button type="button" disabled={salvandoCanal === c.id} onClick={() => gravarPreco(c.id, num(editando[c.id]))} className="h-9 rounded-lg bg-hf-menu px-3 font-bold text-white">{salvandoCanal === c.id ? "…" : "Salvar"}</button>
                      {Number(fixos[c.id]) > 0 && <button type="button" onClick={() => gravarPreco(c.id, null)} className="h-9 px-1 font-semibold text-hf-text-2 underline">usar o do salão</button>}
                    </>
                  ) : (
                    <button type="button" onClick={() => setEditando((x) => ({ ...x, [c.id]: Number(fixos[c.id]) > 0 ? String(fixos[c.id]).replace(".", ",") : "" }))} className="font-semibold text-hf-text underline">
                      {Number(fixos[c.id]) > 0 ? "mudar" : "fixar outro preço"}
                    </button>
                  ))}
                </div>
              )}
              {c.margemAtualC === null ? <p className="text-xs text-hf-muted">Sem preço.</p> : (
                <div className="mt-1 space-y-0.5">
                  {linha("Preço de venda", textoReais(c.precoAtualC ?? centavos(precoAtual)))}
                  {linhaAbre("custo", "− Custo do produto", textoReais(custoC), partesCusto)}
                  {linhaAbre("taxas", `− ${nome === "Salão" ? "Maquininha e imposto" : /^Balcão/.test(nome) ? "Taxa e imposto" : "Plataforma e imposto"}${c.natureza === "HIPÓTESE" ? " (pela fatura)" : c.natureza === "INFORMADO" ? " (taxa média)" : ""}`, c.taxasAtuaisC !== null ? textoReais(c.taxasAtuaisC) : "—", partesTaxas)}
                  {linhaAbre("oper", "− Custos operacionais", operC !== null ? textoReais(operC) : "sem dado", partesOper)}
                  {lucroC !== null
                    ? linha(prejuizo ? "Prejuízo" : "Lucro", `${textoReais(lucroC)} · ${pct((lucroC / Math.max(1, centavos(precoAtual))) * 100)}`, true, prejuizo ? "text-hf-danger" : "text-hf-success")
                    : linha("Sobra antes dos custos operacionais", textoReais(c.margemAtualC), true)}
                </div>
              )}
              {c.id !== "salao" && sobraSalaoC !== null && c.margemAtualC !== null && (() => {
                // Mesmo lucro do salão = mesma sobra (os custos operacionais por prato são os mesmos).
                const dif = c.margemAtualC - sobraSalaoC;
                const mesmo = precoParaMesmaSobra({ alvoC: sobraSalaoC, custoC, regras: porId[c.id]?.regras || [], descontoLojaPct: porId[c.id]?.descontoLojaPct || 0, itensPorPedido: porId[c.id]?.itensPorPedido || 1 });
                return (
                  <div className="mt-1 rounded-lg bg-hf-elevated px-2 py-1.5 text-[11px] text-hf-text-2">
                    <p>{lucroSalaoC !== null ? `No salão o lucro é ${textoReais(lucroSalaoC)}` : `No salão sobra ${textoReais(sobraSalaoC)}`}. Aqui {Math.abs(dif) < 1 ? "dá o mesmo" : <b className={dif < 0 ? "text-hf-danger" : "text-hf-success"}>{textoReais(Math.abs(dif))} {dif < 0 ? "a menos" : "a mais"}</b>} por venda.</p>
                    {mesmo.status === "OK" && Math.abs(dif) >= 1 && (
                      <p className="mt-0.5">Para lucrar o mesmo que no salão: vender a <b className="text-hf-text">{textoReais(mesmo.minimoC)}</b> (redondo {textoReais(mesmo.comercialC)})
                        {podeEditar && <> · <button type="button" disabled={salvandoCanal === c.id} onClick={() => gravarPreco(c.id, mesmo.comercialC / 100)} className="font-bold text-hf-text underline">fixar {textoReais(mesmo.comercialC)}</button></>}</p>
                    )}
                  </div>
                );
              })()}
              <p className="mt-1 border-t border-hf-border pt-1 text-[11px] text-hf-text-2">
                {c.preco.status === "OK"
                  ? <>{m ? `Para sobrar ${pct(m)}` : "Paga o produto e a plataforma"} a partir de <b>{textoReais(c.preco.minimoC)}</b> · preço redondo <b>{textoReais(c.preco.comercialC)}</b></>
                  : c.preco.status === "INVIAVEL" ? "Com essa sobra não existe preço possível neste canal." : "Falta dado para o preço mínimo."}
                {c.abaixoDoMinimo ? <span className="font-bold text-hf-danger"> · seu preço está abaixo</span> : null}
              </p>
            </li>
          );
        })}
      </ul>
      <label className="flex items-center justify-between gap-2 text-xs font-semibold text-hf-text-2">
        Quero que sobre (% da venda)
        <input value={margem} onChange={(e) => setMargem(e.target.value.replace(/[^0-9.,]/g, ""))} inputMode="decimal" onFocus={selecionarTudo} placeholder="ex.: 30"
          className="h-10 w-20 rounded-lg border border-hf-border bg-hf-surface px-2 text-right text-[16px] font-bold text-hf-text outline-none" />
      </label>
      <p className="text-[11px] text-hf-muted">
        ESTIMATIVA: custos operacionais = equipe (CMO), contas da casa (aluguel, energia, gás, água…) e pró-labore do mês, divididos {comp?.rateio?.descricao || "por prato"}. Toque nas linhas para ver o que tem dentro.{apps.canais.length ? ` Taxas dos apps: as configuradas no Delivery${apps.origem ? ` (unidade ${apps.origem})` : ""}.` : " Nenhum app configurado no Delivery."}
      </p>
    </div>
  );
}

// Taxas da casa: valem para todos os pratos (DP-FIN-1: as taxas saem da ficha).
function TaxasDaCasa({ params, aberto, setAberto, podeEditar, unidadeId, onSalvo }) {
  const [form, setForm] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    setForm({
      taxa_cartao_pct: String(params.taxa_cartao_pct ?? "").replace(".", ","),
      imposto_pct: String(params.imposto_pct ?? "").replace(".", ","),
      margem_alvo_pct: String(params.margem_alvo_pct ?? "").replace(".", ","),
    });
  }, [params.taxa_cartao_pct, params.imposto_pct, params.margem_alvo_pct]);
  const campos = [["taxa_cartao_pct", "Maquininha (%)"], ["imposto_pct", "Imposto (%)"], ["margem_alvo_pct", "Meta de lucro (%)"]];
  const salvar = async () => {
    const novo = Object.fromEntries(campos.map(([k]) => [k, num(form[k]) ?? 0]));
    setSalvando(true); setMsg("");
    const r = await salvarParams(unidadeId, novo);
    setSalvando(false);
    if (r?.error) { setMsg(`Não salvou: ${r.error}`); return; }
    onSalvo(novo); setMsg("Salvo");
    // Salvou: recolhe (dono, 01/12/2026).
    setAberto(false);
  };
  return (
    <section className="rounded-2xl border border-hf-border bg-hf-surface">
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 text-left">
        <span className="text-sm font-black text-hf-text">Taxas da casa</span>
        <span className="flex items-center gap-2 text-xs font-semibold text-hf-text-2">
          Maquininha {pct(params.taxa_cartao_pct)} · Imposto {pct(params.imposto_pct)} · Lucro {pct(params.margem_alvo_pct)}
          <ChevronDown size={16} className={aberto ? "rotate-180" : ""} />
        </span>
      </button>
      {aberto && (
        <div className="border-t border-hf-border p-4">
          <div className="grid grid-cols-3 gap-2">
            {campos.map(([k, rot]) => (
              <label key={k} className="block">
                <span className="text-xs font-semibold text-hf-text-2">{rot}</span>
                <input value={form[k] ?? ""} disabled={!podeEditar} inputMode="decimal" onFocus={selecionarTudo} onChange={(e) => setForm({ ...form, [k]: e.target.value.replace(/[^0-9.,]/g, "") })}
                  className="mt-1 h-11 w-full rounded-xl border border-hf-border bg-hf-bg px-2 text-[16px] font-bold text-hf-text outline-none focus:border-hf-accent" />
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-hf-muted">Valem para todos os pratos. Custos do mês (aluguel, folha…) ficam em Financeiro → Pizza do lucro.</p>
          {podeEditar && (
            <button type="button" onClick={salvar} disabled={salvando} className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-hf-menu font-bold text-white">
              {salvando ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Salvar taxas
            </button>
          )}
          {msg && <p className={`mt-2 text-sm font-bold ${msg === "Salvo" ? "text-hf-success" : "text-hf-danger"}`}>{msg}</p>}
        </div>
      )}
    </section>
  );
}

// Ao tocar num campo de valor, seleciona tudo: o que se digita substitui o
// valor antigo (dono, 02/12/2026: "fica esse 00 sobrando").
const selecionarTudo = (e) => { const el = e.target; setTimeout(() => { try { el.select(); } catch {} }, 0); };

export default function PaginaPrecificacao() {
  return <Suspense fallback={null}><Precificacao /></Suspense>;
}
