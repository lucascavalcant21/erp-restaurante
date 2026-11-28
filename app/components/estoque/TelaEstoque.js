"use client";
// ESTOQUE EM UMA TELA (pedidos do dono, 27/10/2026: "ver todos os produtos,
// lançar e retirar com um toque, mínimo e máximo pelo ritmo" e "deixe uma
// coisa só, no estoque está cheio de páginas"). Todos os produtos de todos os
// locais; tocar no produto abre a movimentação (MovimentarEstoque fixo) por
// cima, sem sair da tela. Ritmo = REAL; sugestão = ESTIMATIVA; sem histórico
// suficiente = DADOS INSUFICIENTES. Regras em estoque-ritmo.mjs.

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, Minus, Pencil, Plus, Search, Settings2, Sparkles, X } from "lucide-react";
import { useERP } from "../../context/ERPContext";
import { unidadeValida } from "../../lib/contas-pagar.mjs";
import MovimentarEstoque from "./MovimentarEstoque";
import { hasPermission } from "../../lib/permissions-catalog.mjs";
import { carregarVisaoEstoque, salvarMinMax } from "../../lib/estoque-visao";
import { ESTADOS, locaisDeEstadoQueFaltam, destinoDoEstado, GRUPOS_ESTOQUE, grupoDoEstoque, rotuloDoGrupo } from "../../lib/estoque-areas.mjs";
import { salvarEstoque } from "../../lib/estoques-multiplos";
import { PADRAO_RITMO } from "../../lib/estoque-ritmo.mjs";
import { casaBusca } from "../../lib/busca.mjs";

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmt = (n) => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
// ml e g grandes ficam ilegíveis (7.304 ml): mostra também em L/kg.
const MAIOR = { ml: "L", g: "kg" };
const emMaior = (n, un) => { const u = MAIOR[String(un || "").toLowerCase()]; return u && Math.abs(n) >= 1000 ? ` (${fmt(n / 1000)} ${u})` : ""; };
const AREAS = [["todas", "Todas"], ["cozinha", "Cozinha"], ["bar", "Bar"], ["salao", "Salão"], ["limpeza", "Limpeza"], ["embalagens", "Embalagens"], ["marmitaria", "Marmitaria"], ["outros", "Outros"]];
// Bar em garrafas/latas (pedido do dono, 28/10/2026): a linha traz `contagem`
// { nome, fator }; o banco segue em ml/L e aqui só se divide para mostrar.
const pluralEmb = (nome, n) => (Math.abs(n) === 1 ? nome : `${nome}s`);
const qtd = (l, n) => (l.contagem ? fmt(n / l.contagem.fator) : fmt(n));
const un = (l, n) => (l.contagem ? pluralEmb(l.contagem.nome, n / l.contagem.fator) : l.unidade);
// "24 latas de 350 ml" (pedido do dono, 28/10/2026): o conteúdo de cada embalagem, não o total em ml.
const extra = (l, n) => (l.contagem ? ` de ${fmt(l.contagem.fator)} ${l.unidade}` : emMaior(n, l.unidade));
const qtdNum = (l, n) => (l.contagem ? Math.round((Number(n) / l.contagem.fator) * 100) / 100 : n);
const paraBanco = (l, v) => (l.contagem && v !== "" && v != null ? Math.round(Number(v) * l.contagem.fator * 1000) / 1000 : v);
const COR = { zerado: "#B42318", baixo: "#B45309", acima: "#1D4ED8", ok: "#047857", parado: "#6B7280" };
const ROTULO = { zerado: "Acabou", baixo: "Abaixo do mínimo", acima: "Acima do máximo", ok: "Em dia", parado: "Sem uso" };
const ORDEM = { zerado: 0, baixo: 1, acima: 2, ok: 3, parado: 4 };
const CHAVE_REGRAS = "hefisto:estoque:regras-minmax";

function lerRegras(u) {
  try { const r = JSON.parse(localStorage.getItem(`${CHAVE_REGRAS}:${u}`) || "null"); return r && typeof r === "object" ? r : {}; } catch { return {}; }
}

export default function TelaEstoque({ inicial = {} }) {
  const { unidadeAtiva, sessao } = useERP();
  // Mínimo e máximo: quem só lança (cozinha) vê, mas não muda.
  const podeVerCusto = !sessao?.gerenciado || hasPermission(sessao, "estoque.overview.view_costs") || hasPermission(sessao, "estoque.overview.view_values");
  const podeMinMax = !sessao?.gerenciado || hasPermission(sessao, "estoque.all_products.edit") || hasPermission(sessao, "estoque.overview.edit");
  // Movimentação aberta por cima: { estoque, insumo, tipo } (produto) ou { livre: true } (outro produto/local).
  const [mov, setMov] = useState(inicial.estoque && inicial.insumo ? { estoque: inicial.estoque, insumo: inicial.insumo, tipo: inicial.tipo || "" } : null);
  const [linhas, setLinhas] = useState([]);
  const [estoques, setEstoques] = useState([]);
  const [estado, setEstado] = useState("todos");
  const [criandoLocais, setCriandoLocais] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [area, setArea] = useState(AREAS.some(([id]) => id === inicial.area) ? inicial.area : "todas");
  // Aberto pelo módulo da Cozinha ou do Bar: só a área dele, sem os outros filtros (dono, 24/11/2026).
  const areaTravada = inicial.area === "cozinha" || inicial.area === "bar" || inicial.area === "embalagens";
  // Grupos (Hortifrúti, Carne vermelha, Suína… / Cervejas, Destilados…), pedido do dono, 30/10/2026.
  const [grupo, setGrupo] = useState("todos");
  useEffect(() => { setGrupo("todos"); }, [area]);
  const [situacao, setSituacao] = useState("todas");
  const [regras, setRegras] = useState({});
  const [verRegras, setVerRegras] = useState(false);
  const [edicao, setEdicao] = useState({}); // id → { minimo, maximo }
  const [salvando, setSalvando] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => { if (unidadeValida(unidadeAtiva)) setRegras(lerRegras(unidadeAtiva)); }, [unidadeAtiva]);

  const carregar = useCallback(async () => {
    if (!unidadeValida(unidadeAtiva)) { setCarregando(false); return; }
    setCarregando(true);
    const r = await carregarVisaoEstoque(unidadeAtiva, { regras });
    setLinhas(r.linhas); setEstoques(r.estoques || []); setErro(r.erro || ""); setCarregando(false);
  }, [unidadeAtiva, regras]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    if (!mov) return;
    const esc = (e) => { if (e.key === "Escape") setMov(null); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [mov]);

  const mudarRegra = (k, v) => {
    const n = Math.max(0, Math.min(90, Math.round(Number(v) || 0)));
    const novo = { ...regras, [k]: n };
    setRegras(novo);
    try { localStorage.setItem(`${CHAVE_REGRAS}:${unidadeAtiva}`, JSON.stringify(novo)); } catch { /* segue */ }
  };
  // Cria os locais de abertos e do expositor (o dono toca; grava com a sessão dele).
  const faltam = useMemo(() => locaisDeEstadoQueFaltam(estoques), [estoques]);
  async function criarLocaisDeEstado() {
    setCriandoLocais(true);
    const erros = [];
    for (const d of faltam) {
      const r = await salvarEstoque({ unidade_id: unidadeAtiva, nome: d.nome, slug: d.slug, tipo: d.tipo, status: "ativo" });
      if (r.error) erros.push(`${d.nome}: ${r.error}`);
    }
    setCriandoLocais(false);
    avisar(erros.length ? `Não deu para criar: ${erros.join("; ")}` : "Locais criados: agora dá para abrir e gelar os produtos.");
    carregar();
  }
  const avisar = (t) => { setAviso(t); setTimeout(() => setAviso(""), 3500); };

  const comGrupo = useMemo(() => linhas.map((l) => (["cozinha", "bar"].includes(l.area) ? { ...l, grupo: grupoDoEstoque(l) } : l)), [linhas]);
  const temGrupos = area === "cozinha" || area === "bar";
  const contagemGrupos = useMemo(() => {
    const c = {};
    for (const l of comGrupo) if (l.area === area && (estado === "todos" || l.estado === estado)) c[l.grupo] = (c[l.grupo] || 0) + 1;
    return c;
  }, [comGrupo, area, estado]);
  const ordemGrupo = (l) => (temGrupos ? GRUPOS_ESTOQUE[area].findIndex((g) => g.id === l.grupo) : 0);
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return comGrupo.filter((l) => {
      if (area !== "todas" && l.area !== area) return false;
      if (estado !== "todos" && l.estado !== estado) return false;
      if (temGrupos && grupo !== "todos" && l.grupo !== grupo) return false;
      if (situacao === "sem_min" && l.minimo > 0) return false;
      if (situacao === "sugestao" && !(l.sugestao.ok && (l.sugestao.minimo !== l.minimo || l.sugestao.maximo !== l.maximo))) return false;
      if (["zerado", "baixo", "acima", "parado"].includes(situacao) && l.situacao !== situacao) return false;
      return !q || casaBusca(`${l.nome} ${l.categoria} ${l.local}`, q);
    }).sort((a, b) => ordemGrupo(a) - ordemGrupo(b) || ORDEM[a.situacao] - ORDEM[b.situacao] || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [comGrupo, busca, area, situacao, estado, grupo, temGrupos]); // eslint-disable-line react-hooks/exhaustive-deps

  const resumo = useMemo(() => ({
    total: linhas.length,
    zerado: linhas.filter((l) => l.situacao === "zerado").length,
    baixo: linhas.filter((l) => l.situacao === "baixo").length,
    comSugestao: linhas.filter((l) => l.sugestao.ok && (l.sugestao.minimo !== l.minimo || l.sugestao.maximo !== l.maximo)).length,
  }), [linhas]);

  async function salvar(lista, rotulo) {
    setSalvando(rotulo);
    const { falhas } = await salvarMinMax(lista);
    setSalvando("");
    if (falhas.length) avisar(`${lista.length - falhas.length} salvo(s); ${falhas.length} com erro: ${falhas[0].erro}`);
    else avisar(lista.length > 1 ? `Mínimo e máximo salvos em ${lista.length} produtos.` : "Mínimo e máximo salvos.");
    setEdicao((e) => { const n = { ...e }; for (const a of lista) delete n[a.id]; return n; });
    carregar();
  }
  const aplicarTodas = () => {
    const lista = filtradas.filter((l) => l.sugestao.ok && (l.sugestao.minimo !== l.minimo || l.sugestao.maximo !== l.maximo)).map((l) => ({ id: l.id, minimo: l.sugestao.minimo, maximo: l.sugestao.maximo }));
    if (!lista.length) return;
    if (!confirm(`Usar o mínimo e o máximo sugeridos em ${lista.length} produto(s) da lista? Dá para mudar depois.`)) return;
    salvar(lista, "todas");
  };

  if (!unidadeValida(unidadeAtiva)) {
    return <p className="p-8 text-center font-bold text-hf-text-2">Selecione uma unidade para ver o estoque.</p>;
  }
  const r = { ...PADRAO_RITMO, ...regras };
  const campoRegra = (k, rotulo) => (
    <label className="flex flex-col gap-1 text-xs font-bold text-hf-text-2">
      {rotulo}
      <input type="number" min={0} max={90} value={r[k]} onChange={(e) => mudarRegra(k, e.target.value)} className="h-10 w-24 rounded-xl border border-hf-border bg-hf-surface px-3 text-base font-black text-hf-text" />
    </label>
  );

  return (
    <>
      <div className="mx-auto max-w-[1500px] space-y-3 px-3 py-3 sm:px-6">
        {/* Topo enxuto (dono, 28/11/2026: "tire tudo isso"): sem texto de
            instrução, sem os quatro quadros e sem fileiras de botões. Busca,
            + (lançar outro produto), ajuste do mínimo/máximo e os filtros em
            listas de escolher, numa altura só. */}
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-hf-text-2" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto…" aria-label="Buscar produto" className="h-11 w-full rounded-xl border border-hf-border bg-hf-surface pl-10 pr-9 text-base font-semibold text-hf-text placeholder:text-hf-muted" />
            {busca ? <button onClick={() => setBusca("")} aria-label="Limpar busca" className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center"><X size={16} /></button> : null}
          </div>
          <button onClick={() => setMov({ livre: true })} aria-label="Lançar outro produto" title="Lançar outro produto" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-hf-accent text-white"><Plus size={20} /></button>
          {podeMinMax && <button onClick={() => setVerRegras((v) => !v)} aria-label="Mínimo e máximo" aria-pressed={verRegras} title="Mínimo e máximo" className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${verRegras ? "border-hf-text bg-hf-elevated" : "border-hf-border bg-hf-surface"} text-hf-text`}><Settings2 size={18} /></button>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {!areaTravada && (
            <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Área" className="h-10 min-w-0 rounded-xl border border-hf-border bg-hf-surface px-2 text-sm font-bold text-hf-text">
              {AREAS.map(([id, rot]) => <option key={id} value={id}>{id === "todas" ? "Todas as áreas" : rot}</option>)}
            </select>
          )}
          <select value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação" className={`h-10 min-w-0 rounded-xl border px-2 text-sm font-bold ${situacao !== "todas" ? "border-hf-text text-hf-text" : "border-hf-border text-hf-text"} bg-hf-surface`}>
            <option value="todas">Todos ({resumo.total})</option>
            <option value="zerado">Acabou ({resumo.zerado})</option>
            <option value="baixo">Abaixo do mínimo ({resumo.baixo})</option>
            {podeMinMax && <option value="sugestao">Com sugestão nova ({resumo.comSugestao})</option>}
          </select>
          {["todas", "cozinha", "bar"].includes(area) && (
            <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Fechado ou aberto" className="h-10 min-w-0 rounded-xl border border-hf-border bg-hf-surface px-2 text-sm font-bold text-hf-text">
              {[["todos", "Fechado/aberto"], ...ESTADOS.filter((e) => area !== "cozinha" || e.id !== "gelada").map((e) => [e.id, e.rotulo])].map(([id, rot]) => <option key={id} value={id}>{rot}</option>)}
            </select>
          )}
          {temGrupos && (
            <select value={grupo} onChange={(e) => setGrupo(e.target.value)} aria-label="Categoria" className="h-10 min-w-0 rounded-xl border border-hf-border bg-hf-surface px-2 text-sm font-bold text-hf-text">
              {[["todos", "Todas as categorias", Object.values(contagemGrupos).reduce((a, b) => a + b, 0)], ...GRUPOS_ESTOQUE[area].filter((g) => contagemGrupos[g.id]).map((g) => [g.id, g.rotulo, contagemGrupos[g.id]])].map(([id, rot, n]) => <option key={id} value={id}>{rot} ({n})</option>)}
            </select>
          )}
        </div>

        {verRegras ? (
          <div className="rounded-2xl border border-hf-border bg-hf-surface p-4">
            {/* Texto simples (pedido do dono, 28/10/2026: "isso não entendi nada"). */}
            <p className="text-base font-black text-hf-text">Como o sistema sugere o mínimo e o máximo</p>
            <p className="mt-1 text-sm font-semibold text-hf-text-2">Responda 3 perguntas. O sistema olha quanto você retira de cada produto e calcula sozinho.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {campoRegra("prazoReposicaoDias", "Quantos dias o fornecedor leva para entregar?")}
              {campoRegra("segurancaDias", "Quantos dias a mais, por segurança?")}
              {campoRegra("intervaloCompraDias", "De quantos em quantos dias você compra?")}
            </div>
            <div className="mt-3 rounded-xl bg-hf-elevated p-3 text-sm font-semibold text-hf-text">
              <p><b>Exemplo:</b> sai 1 garrafa por dia.</p>
              <p className="mt-1">• <b>Mínimo: {r.prazoReposicaoDias + r.segurancaDias} garrafas</b> — o suficiente para esperar a entrega ({r.prazoReposicaoDias} dias) e mais {r.segurancaDias} de segurança. Chegou no mínimo, é hora de comprar.</p>
              <p className="mt-1">• <b>Máximo: {r.prazoReposicaoDias + r.segurancaDias + r.intervaloCompraDias} garrafas</b> — o mínimo mais o que sai até a próxima compra ({r.intervaloCompraDias} dias). Compre até chegar nele.</p>
            </div>
            <p className="mt-2 text-xs font-semibold text-hf-text-2">A conta usa as retiradas dos últimos {r.janelaDias} dias. Produto novo ou quase sem uso fica sem sugestão até ter histórico.</p>
            {faltam.length > 0 && (
              <button onClick={criarLocaisDeEstado} disabled={criandoLocais} className="mt-3 inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-dashed border-hf-accent px-3 text-sm font-bold text-hf-accent disabled:opacity-60">
                {criandoLocais ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Criar locais: {faltam.map((d) => d.nome).join(", ")}
              </button>
            )}
          </div>
        ) : null}

        {aviso ? <p role="status" className="rounded-xl bg-hf-elevated px-3 py-2 text-sm font-bold text-hf-text">{aviso}</p> : null}

        {filtradas.some((l) => l.sugestao.ok && (l.sugestao.minimo !== l.minimo || l.sugestao.maximo !== l.maximo)) ? (
          podeMinMax && <button onClick={aplicarTodas} disabled={!!salvando} className="inline-flex h-11 items-center gap-2 rounded-xl bg-hf-accent px-4 text-sm font-black text-white disabled:opacity-60">
            {salvando === "todas" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Usar a sugestão em todos da lista
          </button>
        ) : null}

        {erro ? <p className="rounded-xl bg-red-50 p-4 font-bold text-red-800">{erro}</p> : carregando ? (
          <p className="p-8 text-center font-bold text-hf-text-2"><Loader2 className="mr-2 inline animate-spin" size={18} />Calculando o ritmo do estoque…</p>
        ) : !filtradas.length ? (
          <p className="p-8 text-center font-bold text-hf-text-2">Nenhum produto nesta seleção.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
            {filtradas.map((l, i) => {
              const titulo = temGrupos && grupo === "todos" && (i === 0 || filtradas[i - 1].grupo !== l.grupo)
                ? <li key={`g-${l.grupo}`} className="col-span-full pt-2 text-sm font-black uppercase tracking-wide text-hf-text-2">{rotuloDoGrupo(area, l.grupo)}</li> : null;
              const ed = edicao[l.id];
              const s = l.sugestao;
              const temNova = s.ok && (s.minimo !== l.minimo || s.maximo !== l.maximo);
              return (
                <Fragment key={l.id}>{titulo}
                {/* Cartão compacto (dono, 28/11/2026: "melhore tudo isso"): nome e
                    situação, saldo com − e +, e uma linha só com valor e
                    mínimo/máximo. Sem o texto de "dados insuficientes" no cartão:
                    sem histórico, simplesmente não há sugestão. */}
                <li className="rounded-2xl border border-hf-border bg-hf-surface px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => setMov({ estoque: l.estoque_id, insumo: l.insumo_id, tipo: "" })} className="min-w-0 text-left">
                      <p className="font-black leading-tight text-hf-text">{l.nome}</p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-hf-muted">{l.local}{l.grupo ? ` · ${rotuloDoGrupo(l.area, l.grupo)}` : l.categoria ? ` · ${l.categoria}` : ""}{l.estado ? ` · ${l.estado === "gelada" ? "Gelada" : l.estado === "aberto" ? "Aberto" : "Fechado"}` : ""}</p>
                    </button>
                    <span className="shrink-0 rounded-md bg-hf-elevated px-1.5 py-0.5 text-[10px] font-black uppercase" style={{ color: COR[l.situacao] }}>{ROTULO[l.situacao]}</span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="min-w-0 leading-tight"><span className="text-2xl font-black" style={{ color: COR[l.situacao] }}>{qtd(l, l.saldo)}</span> <span className="text-sm font-bold text-hf-text-2">{un(l, l.saldo)}{extra(l, l.saldo)}</span></p>
                    <div className="flex shrink-0 gap-1.5">
                      <button type="button" onClick={() => setMov({ estoque: l.estoque_id, insumo: l.insumo_id, tipo: "saida" })} aria-label={`Retirar ${l.nome}`} title="Retirar" className="grid h-11 w-12 place-items-center rounded-xl border border-hf-border bg-hf-surface text-hf-text"><Minus size={20} /></button>
                      <button type="button" onClick={() => setMov({ estoque: l.estoque_id, insumo: l.insumo_id, tipo: "entrada" })} aria-label={`Adicionar ${l.nome}`} title="Adicionar" className="grid h-11 w-12 place-items-center rounded-xl bg-hf-accent text-white"><Plus size={20} /></button>
                    </div>
                  </div>
                  {l.estado === "fechado" && l.saldo > 0 && (() => {
                    const origem = estoques.find((e) => e.id === l.estoque_id);
                    const ab = destinoDoEstado(estoques, origem, "aberto");
                    const gel = l.area === "bar" ? destinoDoEstado(estoques, origem, "gelada") : null;
                    if (!ab && !gel) return null;
                    return (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {ab && <button type="button" onClick={() => setMov({ estoque: l.estoque_id, insumo: l.insumo_id, tipo: "transferencia", destino: ab.id })} className="h-9 rounded-xl border border-hf-border bg-hf-surface px-3 text-sm font-bold text-hf-text">Abrir → {ab.nome}</button>}
                        {gel && <button type="button" onClick={() => setMov({ estoque: l.estoque_id, insumo: l.insumo_id, tipo: "transferencia", destino: gel.id })} className="h-9 rounded-xl border border-hf-border bg-hf-surface px-3 text-sm font-bold text-hf-text">Gelar → Expositor</button>}
                      </div>
                    );
                  })()}

                  {podeMinMax && ed ? (
                    <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-hf-border pt-2">
                      <label className="flex flex-col gap-1 text-[11px] font-black uppercase text-hf-text-2">Mínimo
                        <input type="number" inputMode="decimal" min={0} step="any" autoFocus value={ed.minimo ?? ""} onChange={(e) => setEdicao((x) => ({ ...x, [l.id]: { ...x[l.id], minimo: e.target.value } }))} className="h-10 w-20 rounded-xl border border-hf-border bg-hf-surface px-2 text-base font-black text-hf-text" placeholder="0" />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-black uppercase text-hf-text-2">Máximo
                        <input type="number" inputMode="decimal" min={0} step="any" value={ed.maximo ?? ""} onChange={(e) => setEdicao((x) => ({ ...x, [l.id]: { ...x[l.id], maximo: e.target.value } }))} className="h-10 w-20 rounded-xl border border-hf-border bg-hf-surface px-2 text-base font-black text-hf-text" placeholder="0" />
                      </label>
                      <button onClick={() => salvar([{ id: l.id, minimo: paraBanco(l, ed.minimo), maximo: paraBanco(l, ed.maximo) }], l.id)} disabled={salvando === l.id} className="inline-flex h-10 items-center gap-1 rounded-xl bg-hf-accent px-3 text-sm font-black text-white"><Check size={16} /> Salvar</button>
                      <button onClick={() => setEdicao((x) => { const n = { ...x }; delete n[l.id]; return n; })} className="h-10 rounded-xl px-2 text-sm font-bold text-hf-text-2">Cancelar</button>
                    </div>
                  ) : (
                    <div className="mt-1.5 flex items-center gap-2">
                      {/* Valor do cadastro: ESTIMATIVA. */}
                      <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-hf-text-2">
                        {podeVerCusto && (l.valor ? <>{brl(l.valor.unitario)} {l.valor.unidade === "garrafa" || l.valor.unidade === "lata" || l.contagem ? `a ${l.valor.unidade}` : `o ${l.valor.unidade}`} · {brl(l.valor.total)} no estoque · </> : <>Sem preço · </>)}
                        Mín {l.minimo ? qtd(l, l.minimo) : "—"} · Máx {l.maximo ? qtd(l, l.maximo) : "—"}
                        {l.cobertura != null ? <> · dá {l.cobertura} dia(s)</> : null}
                      </p>
                      {podeMinMax ? <button onClick={() => setEdicao((x) => ({ ...x, [l.id]: { minimo: l.minimo ? qtdNum(l, l.minimo) : "", maximo: l.maximo ? qtdNum(l, l.maximo) : "" } }))} aria-label={`Editar mínimo e máximo de ${l.nome}`} title="Editar mínimo e máximo" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-hf-text-2 hover:bg-hf-elevated"><Pencil size={15} /></button> : null}
                    </div>
                  )}
                  {s.ok && temNova && podeMinMax ? (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-hf-elevated px-2.5 py-1.5">
                      <p className="text-xs font-semibold text-hf-text-2">Sugestão: mín {qtd(l, s.minimo)} · máx {qtd(l, s.maximo)} <span className="opacity-80">(sai {qtd(l, l.ritmo.saida.dia)}/dia)</span></p>
                      <button onClick={() => salvar([{ id: l.id, minimo: s.minimo, maximo: s.maximo }], l.id)} disabled={salvando === l.id} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-hf-accent px-2 text-xs font-black text-hf-text"><Sparkles size={13} /> Usar</button>
                    </div>
                  ) : null}
                </li>
                </Fragment>
              );
            })}
          </ul>
        )}
      </div>

      {mov ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setMov(null); }}>
          <div role="dialog" aria-modal="true" aria-label="Movimentar produto" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-hf-bg pt-3 shadow-xl sm:rounded-3xl">
            <div className="flex items-center justify-between px-4 pb-1">
              <p className="text-sm font-black text-hf-text">{mov.livre ? "Lançar outro produto" : "Retirar ou adicionar"}</p>
              <button type="button" onClick={() => setMov(null)} aria-label="Fechar" className="grid h-10 w-10 place-items-center rounded-full text-hf-text-2 hover:bg-hf-elevated"><X size={20} /></button>
            </div>
            <MovimentarEstoque key={JSON.stringify(mov)} unidade={unidadeAtiva} sessao={sessao} fixo={!mov.livre}
              inicial={mov.livre ? { area: area === "todas" ? "" : area } : { estoque: mov.estoque, insumo: mov.insumo, tipo: mov.tipo, destino: mov.destino }}
              onFeito={() => carregar()} />
          </div>
        </div>
      ) : null}
    </>
  );
}
