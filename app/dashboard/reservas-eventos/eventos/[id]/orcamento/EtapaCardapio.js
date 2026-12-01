"use client";

// Etapas 1 e 2: tipo do evento e cardápio. Cada produto vem de uma ficha
// técnica do sistema ou de uma ficha exclusiva criada aqui, com ingredientes
// que só existem neste evento (não aparecem nas fichas do restaurante).

import { Fragment, useMemo, useState } from "react";
import { Search, ChefHat, Wine, FlaskConical, ChevronDown, ChevronUp, UtensilsCrossed, Soup, Sparkles, Ticket, LayoutGrid } from "lucide-react";
import {
  TIPOS_EVENTO, SECOES, UNIDADES, tipoDoEvento, ingredienteVazio, custoDaFichaExclusiva, novoId, TIPOS_BASE, tipoDaBase, itensParaBase,
} from "../../../../../lib/evento-orcamento.mjs";
import { custoPorcaoDaFicha } from "../../../../../lib/evento-financeiro.mjs";
import { ingredienteDoInsumo } from "../../../../../lib/evento-simulador.mjs";
import { casaBusca } from "../../../../../lib/busca.mjs";
import { tipoFichaDe, setorId } from "../../../../../lib/ficha-modelo.mjs";
import { fmtReais } from "../../../../../lib/valor-percentual.mjs";
import { Cartao, Campo, Texto, Numero, Selecao, BotaoRemover, BotaoAdicionar } from "./ui";

const ICONE_TIPO = { combinado: LayoutGrid, buffet: Soup, alacarte: UtensilsCrossed, ticket: Ticket, unico: Sparkles };

// Uma escolha por tela, sem textos longos (dono, 28/11/2026).
export function EtapaTipo({ orc, setOrc, modelos = [], onAplicarModelo, onRemoverModelo }) {
  const [verModelos, setVerModelos] = useState(false);
  return (
    <div className="space-y-3">
      <h2 className="text-base font-bold text-hf-text">Tipo do evento</h2>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo do evento">
        {TIPOS_EVENTO.filter((t) => !t.oculto || orc.tipo === t.id).map((t) => {
          const Icone = ICONE_TIPO[t.id];
          const ativo = orc.tipo === t.id;
          return (
            <button key={t.id} type="button" role="radio" aria-checked={ativo} onClick={() => setOrc((o) => ({ ...o, tipo: t.id }))}
              className={`flex min-h-[64px] items-center gap-3 rounded-2xl border-2 px-3 text-left transition-colors ${ativo ? "border-hf-menu bg-hf-surface" : "border-hf-border bg-hf-surface"}`}>
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${ativo ? "bg-hf-menu text-white" : "bg-hf-elevated text-hf-text"}`}><Icone size={20} /></span>
              <span className="min-w-0 flex-1">
                <strong className="block text-[15px] font-bold text-hf-text">{t.rotulo}</strong>
                <span className="block truncate text-xs text-hf-text-2">{t.secoes.map((x) => SECOES[x].rotulo).join(" · ")}</span>
              </span>
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${ativo ? "border-hf-menu bg-hf-menu" : "border-hf-border"}`}>{ativo && <span className="h-2 w-2 rounded-full bg-white" />}</span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => setVerModelos((v) => !v)} aria-expanded={verModelos}
        className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-hf-border bg-hf-surface px-3 text-sm font-bold text-hf-text">
        Começar de um modelo <span className="flex items-center gap-1 text-hf-text-2">{modelos.length} {verModelos ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
      </button>
      {verModelos && (
        modelos.length === 0 ? (
          <p className="px-1 text-sm text-hf-text-2">Nenhum modelo. No Resumo, use “Salvar modelo”.</p>
        ) : (
          <ul className="divide-y divide-hf-border rounded-2xl border border-hf-border bg-hf-surface px-3">
            {modelos.map((m) => (
              <li key={m.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-sm font-bold text-hf-text">{m.nome}</strong>
                  <span className="text-xs text-hf-text-2">{tipoDoEvento(m.orcamento?.tipo).rotulo} · {(m.orcamento?.cardapio || []).length} itens</span>
                </span>
                <button type="button" onClick={() => onAplicarModelo?.(m)} className="h-10 rounded-xl bg-hf-menu px-4 text-sm font-bold text-white">Usar</button>
                <BotaoRemover rotulo={`Apagar modelo ${m.nome}`} onClick={() => onRemoverModelo?.(m)} />
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

// Busca de ficha técnica para a seção (bar → fichas do bar; comida → cozinha).
// Antes listava só as 30 primeiras em ordem alfabética, sem bases: no
// cardápio real só apareciam os "Adicional - …" (pedido do dono, 27/10/2026).
// Agora mostra todas, separadas em Pratos prontos e Bases, por
// categoria, com os adicionais no fim.
const ehAdicionalFicha = (f) => /^adiciona(l|is)\b/i.test(String(f?.nome_receita || "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Pesquisar também pelo insumo (pedido do dono, 27/10/2026): "camarão" acha as
// fichas que levam camarão. Devolve o nome do insumo que casou (ou null).
const insumosDaFicha = (f) => (f.fichas_ingredientes || []).map((i) => i?.insumos?.nome || i?.nome || "").filter(Boolean);
const insumoQueCasa = (f, t) => (t ? insumosDaFicha(f).find((n) => semAcento(n).includes(t)) || null : null);
function BuscaFicha({ fichas, setor, onEscolher, onFechar }) {
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("prontos");
  const [categoria, setCategoria] = useState("");
  // cadastro único com o delivery (21/11/2026): bebida do delivery (categoria Bebidas) vale no bar
  const setorDe = (f) => (/bebida|refrigerante|refri|suco|agua|cerveja|drink/i.test(String(f.categoria || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")) ? "bar" : setorId(f.departamento));
  const doSetor = useMemo(() => (fichas || []).filter((f) => f.ativo !== false && (!setor || setorDe(f) === setor)), [fichas, setor]);
  // Receitas, Pratos, Porções e Drinks (dono, 01/12/2026); no bar, Receitas e Drinks.
  const porTipo = useMemo(() => ({
    prontos: doSetor.filter((f) => tipoFichaDe(f) !== "pre_preparo" && f.tipo_base !== "porcao"),
    porcoes: doSetor.filter((f) => tipoFichaDe(f) !== "pre_preparo" && f.tipo_base === "porcao"),
    preparos: doSetor.filter((f) => tipoFichaDe(f) === "pre_preparo"),
  }), [doSetor]);
  const abas = setor === "bar" ? [["preparos", "Receitas"], ["prontos", "Drinks"]]
    : [["preparos", "Receitas"], ["prontos", setor ? "Pratos" : "Pratos e drinks"], ["porcoes", "Porções"]];
  const grupos = useMemo(() => {
    const t = semAcento(busca.trim());
    const m = new Map();
    for (const f of porTipo[tipo]) {
      if (t && !semAcento(f.nome_receita).includes(t) && !insumoQueCasa(f, t)) continue;
      const cat = ehAdicionalFicha(f) ? "Adicionais" : String(f.categoria || "").trim() || "Outros";
      if (categoria && cat !== categoria) continue;
      if (!m.has(cat)) m.set(cat, []);
      m.get(cat).push(f);
    }
    const peso = (c) => (c === "Adicionais" ? 2 : c === "Outros" ? 1 : 0);
    return [...m.entries()].sort(([a], [b]) => peso(a) - peso(b) || a.localeCompare(b, "pt-BR"))
      .map(([cat, lista]) => [cat, lista.sort((x, y) => String(x.nome_receita).localeCompare(String(y.nome_receita), "pt-BR"))]);
  }, [porTipo, tipo, busca, categoria]);
  const categorias = useMemo(() => {
    const set = new Set(porTipo[tipo].map((f) => (ehAdicionalFicha(f) ? "Adicionais" : String(f.categoria || "").trim() || "Outros")));
    return [...set].sort((a, b) => (a === "Adicionais") - (b === "Adicionais") || a.localeCompare(b, "pt-BR"));
  }, [porTipo, tipo]);
  const total = grupos.reduce((t, [, l]) => t + l.length, 0);
  return (
    <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className={`mb-2 grid ${abas.length === 3 ? "grid-cols-3" : "grid-cols-2"} gap-1 rounded-xl bg-white p-1 ring-1 ring-slate-200`} role="tablist" aria-label="Tipo de ficha">
        {abas.map(([id, rot]) => (
          <button key={id} type="button" role="tab" aria-selected={tipo === id} onClick={() => { setTipo(id); setCategoria(""); }}
            className={`h-9 rounded-lg text-sm font-bold ${tipo === id ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}>
            {rot} <span className="text-xs font-semibold opacity-70">{porTipo[id].length}</span>
          </button>
        ))}
      </div>
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={`Buscar ${tipo === "preparos" ? "receita" : tipo === "porcoes" ? "porção" : setor === "bar" ? "drink" : "prato"} ou insumo (ex.: camarão)…`}
          className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500" />
      </div>
      {categorias.length > 1 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {["", ...categorias].map((c) => (
            <button key={c || "todas"} type="button" onClick={() => setCategoria(c)} aria-pressed={categoria === c}
              className={`h-8 shrink-0 rounded-full border px-3 text-xs font-bold ${categoria === c ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}>{c || "Todas"}</button>
          ))}
        </div>
      )}
      <div className="mt-2 max-h-80 overflow-y-auto rounded-xl bg-white">
        {total === 0 && <p className="p-4 text-center text-sm font-semibold text-slate-500">Nenhuma ficha encontrada.</p>}
        {grupos.map(([cat, lista]) => (
          <div key={cat}>
            <p className="sticky top-0 bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-wide text-slate-500">{cat} · {lista.length}</p>
            <ul className="divide-y divide-slate-100">
              {lista.map((f) => {
                const c = custoPorcaoDaFicha(f, fichas);
                const t = semAcento(busca.trim());
                const peloInsumo = t && !semAcento(f.nome_receita).includes(t) ? insumoQueCasa(f, t) : null;
                return (
                  <li key={f.id}>
                    <button type="button" onClick={() => onEscolher(f)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-emerald-50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-slate-900">{f.nome_receita}</span>
                        {peloInsumo ? <span className="block truncate text-[11px] font-semibold text-emerald-700">leva {peloInsumo}</span> : null}
                      </span>
                      <span className={`shrink-0 text-xs font-bold tabular-nums ${c > 0 ? "text-slate-600" : "text-amber-700"}`}>{c > 0 ? `${fmtReais(c)} / porção` : "sem custo"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <button type="button" onClick={onFechar} className="mt-2 text-sm font-bold text-slate-600 hover:text-slate-900">Fechar</button>
    </div>
  );
}

// Ingredientes da ficha exclusiva — quantidades para UMA porção.
function EditorExclusiva({ item, alterarItem, insumos = [] }) {
  const c = custoDaFichaExclusiva(item.ingredientes);
  // Ingrediente do cadastro (pedido do dono, 31/10/2026): o preço vem do produto; só diz quanto usa.
  const [busca, setBusca] = useState("");
  const achados = busca.trim().length >= 2 ? insumos.filter((i) => casaBusca(i.nome, busca)).slice(0, 6) : [];
  const porId = new Map(c.linhas.map((l) => [l.id, l]));
  const mudarIng = (id, campo, valor) => alterarItem({ ingredientes: item.ingredientes.map((g) => (g.id === id ? { ...g, [campo]: valor } : g)) });
  return (
    <div className="mt-3 rounded-2xl border border-zinc-200 bg-zinc-100/40 p-3 sm:p-4">
      <p className="mb-3 text-xs font-semibold text-zinc-900">
        Ingredientes para <strong>uma porção</strong> (um prato, um drink). Busque um ingrediente do cadastro (o preço vem do produto) ou crie um próprio, com a embalagem como você compra. Diga quanto vai na porção. A receita fica só neste evento.
      </p>
      <Campo rotulo="Peso da porção pronta (g)" ajuda="Opcional. Necessário para informar o buffet em gramas por pessoa." className="mb-3 max-w-xs">
        <Numero valor={item.peso_porcao_g} onChange={(v) => alterarItem({ peso_porcao_g: v })} sufixo="g" />
      </Campo>
      <div className="space-y-3">
        {item.ingredientes.map((g) => {
          const l = porId.get(g.id);
          return (
            <div key={g.id} className="grid grid-cols-2 gap-x-2 gap-y-3 rounded-xl border border-zinc-200 bg-white p-3 sm:grid-cols-12 sm:items-start">
              <Campo rotulo="Ingrediente" className="col-span-2 sm:col-span-4"><Texto valor={g.nome} onChange={(v) => mudarIng(g.id, "nome", v)} placeholder="Ex.: Cachaça" /></Campo>
              <Campo rotulo="Preço da embalagem" className="col-span-2 sm:col-span-3"><Numero valor={g.preco_embalagem} onChange={(v) => mudarIng(g.id, "preco_embalagem", v)} prefixo="R$" placeholder="0,00" /></Campo>
              <Campo rotulo="Embalagem com" className="col-span-2 sm:col-span-5">
                <div className="flex gap-1">
                  <Numero valor={g.tamanho_embalagem} onChange={(v) => mudarIng(g.id, "tamanho_embalagem", v)} placeholder="1" className="flex-1" />
                  <Selecao valor={g.unidade_embalagem} onChange={(v) => mudarIng(g.id, "unidade_embalagem", v)} opcoes={UNIDADES} className="!w-24" aria-label="Unidade da embalagem" />
                </div>
              </Campo>
              <Campo rotulo="Vai na porção" className="col-span-2 sm:col-span-4">
                <div className="flex gap-1">
                  <Numero valor={g.quantidade} onChange={(v) => mudarIng(g.id, "quantidade", v)} placeholder="50" className="flex-1" />
                  <Selecao valor={g.unidade_uso} onChange={(v) => mudarIng(g.id, "unidade_uso", v)} opcoes={UNIDADES} className="!w-24" aria-label="Unidade usada" />
                </div>
              </Campo>
              <Campo rotulo="Aproveitamento" ajuda="100% = sem perda" className="sm:col-span-3"><Numero valor={g.aproveitamento_pct} onChange={(v) => mudarIng(g.id, "aproveitamento_pct", v)} sufixo="%" /></Campo>
              <div className="flex items-start justify-between gap-2 sm:col-span-5">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wide text-slate-600">Custo na porção</span>
                  <span className={`block h-11 pt-2.5 text-sm font-black tabular-nums ${l && (!l.compativel || !l.completo) ? "text-amber-700" : "text-slate-900"}`}>
                    {l && !l.compativel ? "unidades não combinam" : l && !l.completo ? "—" : fmtReais(l?.custo || 0)}
                  </span>
                </div>
                <BotaoRemover rotulo={`Remover ${g.nome || "ingrediente"}`} onClick={() => alterarItem({ ingredientes: item.ingredientes.filter((x) => x.id !== g.id) })} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64 max-w-full">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ingrediente do cadastro" aria-label="Buscar ingrediente do cadastro"
              className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500" />
            {achados.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                {achados.map((i) => (
                  <li key={i.id}><button type="button" onClick={() => { alterarItem({ ingredientes: [...item.ingredientes, { ...ingredienteDoInsumo(i), quantidade: "" }] }); setBusca(""); }}
                    className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50">{i.nome} <span className="text-slate-500">· {i.unidade_medida}</span></button></li>
                ))}
              </ul>
            )}
          </div>
          <BotaoAdicionar onClick={() => alterarItem({ ingredientes: [...item.ingredientes, ingredienteVazio()] })}>Ingrediente próprio</BotaoAdicionar>
        </div>
        <span className="text-sm font-bold text-slate-700">Custo da porção: <span className="font-black text-slate-900">{fmtReais(c.custoPorcao)}</span></span>
      </div>
    </div>
  );
}

function LinhaItem({ item, convidados, alterarItem, remover, aberto, alternar, ehBar, onVincular, mesaFechada = false, insumos = [] }) {
  const exclusiva = item.origem === "exclusiva";
  // Ordem do dono (28/10/2026): 1 nome do prato, 2 receita, 3 porção.
  const semReceita = !!item.receita_pendente;
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
      {/* Linha 1: o que é + nome + excluir */}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <span className={`mb-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide ${exclusiva ? "bg-zinc-100 text-zinc-800" : "bg-slate-100 text-slate-700"}`}>
            {exclusiva ? <><FlaskConical size={11} /> Exclusiva do evento</> : <><ChefHat size={11} /> Ficha técnica</>}
          </span>
          <Texto valor={item.nome} onChange={(v) => alterarItem({ nome: v })} aria-label="Nome do prato" placeholder="Nome do prato" />
          {!semReceita && (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] font-semibold text-slate-500">
              {!exclusiva && item.ficha ? <>Receita: ficha técnica “{item.ficha.nome_receita}”</> : exclusiva ? "Receita: ingredientes deste evento" : null}
              {onVincular && <button type="button" onClick={onVincular} className="font-bold text-emerald-700 hover:underline">trocar pela ficha técnica</button>}
            </span>
          )}
        </div>
        <div className="pt-6"><BotaoRemover rotulo={`Remover ${item.nome}`} onClick={remover} /></div>
      </div>

      {semReceita && (
        <div className="mt-3 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 p-3">
          <p className="text-sm font-black text-slate-900">Qual é a receita?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={onVincular} className="flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-black text-white hover:bg-emerald-700"><ChefHat size={16} /> Usar uma ficha técnica</button>
            <button type="button" onClick={() => { alterarItem({ receita_pendente: false, ingredientes: [ingredienteVazio()] }); if (!aberto) alternar(); }} className="flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50"><FlaskConical size={16} /> Montar os ingredientes</button>
          </div>
        </div>
      )}
      {/* Linha 2: quantidade, custos e ingredientes — cada caixa com o título em cima do valor */}
      <div className={`mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-stretch ${semReceita ? "hidden" : ""}`}>
        <div className="col-span-2 rounded-xl bg-slate-50 p-2.5 sm:col-span-1">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">{item.emTotal ? (mesaFechada ? "Quantidade na mesa" : "Quantidade no evento") : ehBar ? "Doses por pessoa" : item.emGramas ? "Gramas por pessoa" : item.dividido ? `Porções de ${item.divisaoG} g por pessoa` : "Porções por pessoa"}</span>
            {!mesaFechada && (
              <span className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200" role="radiogroup" aria-label="Medir por">
                {/* "total": quantidade fechada para o evento (2 bolos, 30 sanduíches, 1 suco de 2 L) */}
                {(ehBar ? [["porcao", "por pessoa"], ["total", "total"]] : [["porcao", "porções"], ["g", "gramas"], ["total", "total"]]).map(([m, rot]) => {
                  const atual = item.emTotal ? "total" : item.emGramas ? "g" : "porcao";
                  const ativo = m === atual;
                  return (
                    <button key={m} type="button" role="radio" aria-checked={ativo} onClick={() => alterarItem({ medida: m })}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${ativo ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}>{rot}</button>
                  );
                })}
              </span>
            )}
          </div>
          {item.emTotal ? (
            <div className="space-y-1.5">
              {/* dono, 21/11/2026: quantas gramas (ou ml, ou unidades) vão no evento inteiro */}
              <span className="inline-flex flex-wrap rounded-lg bg-white p-0.5 ring-1 ring-slate-200" role="radiogroup" aria-label="Unidade da quantidade">
                {[[ehBar ? "ml" : "g", ehBar ? "ml" : "gramas"], ["un", "unidades"], ["porcao", "porções"]].map(([u, rot]) => {
                  const atual = item.unidadeTotal || "porcao";
                  return <button key={u} type="button" role="radio" aria-checked={atual === u} onClick={() => alterarItem({ unidade_total: u })}
                    className={`min-h-[32px] rounded-md px-2 py-0.5 text-[11px] font-bold ${atual === u ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}>{rot}</button>;
                })}
              </span>
              <Numero valor={item.quantidade_total} onChange={(v) => alterarItem({ quantidade_total: v })}
                sufixo={item.unidadeTotal === "g" ? "g" : item.unidadeTotal === "ml" ? "ml" : item.unidadeTotal === "un" ? "un" : item.pesoPorcao > 0 ? `× ${item.pesoPorcao} ${ehBar ? "ml" : "g"}` : "porções"} aria-label="Quantidade para o evento" />
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                Dividir em {ehBar ? "copos" : "fatias"} de
                <span className="w-24"><Numero valor={item.fatia_g} onChange={(v) => alterarItem({ fatia_g: v })} sufixo={ehBar ? "ml" : "g"} aria-label={ehBar ? "Tamanho do copo" : "Peso da fatia"} /></span>
              </label>
              {item.fatias != null && <span className="block text-xs font-black text-emerald-800">Dá {item.fatias.toLocaleString("pt-BR")} {ehBar ? "copos" : "fatias"}{convidados > 0 ? ` · ${(item.fatias / convidados).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por pessoa` : ""}</span>}
            </div>
          ) : item.emGramas
            ? <Numero valor={item.gramas_por_pessoa} onChange={(v) => alterarItem({ gramas_por_pessoa: v })} sufixo="g" aria-label="Gramas por pessoa" />
            : <Numero valor={item.por_pessoa} onChange={(v) => alterarItem({ por_pessoa: v })} aria-label={ehBar ? "Doses por pessoa" : "Porções por pessoa"} />}
          {/* Divisão do prato: o peso vem da ficha; o dono escolhe o tamanho da porção da mesa. */}
          {!ehBar && !item.emGramas && !item.emTotal && (
            <div className="mt-2 space-y-1">
              <span className="block text-[11px] font-bold text-slate-600">{item.pesoPorcao > 0 ? <>Prato da ficha: <b className="text-slate-900">{item.pesoPorcao.toLocaleString("pt-BR")} g</b></> : "A ficha não tem o peso do prato."}</span>
              {item.pesoPorcao > 0 && (
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                  Dividir em porções de
                  <span className="w-24"><Numero valor={item.fatia_g} onChange={(v) => alterarItem({ fatia_g: v })} sufixo="g" aria-label="Peso da porção dividida" /></span>
                </label>
              )}
              {item.dividido && <span className="block text-xs font-black text-emerald-800">1 prato = {item.porcoesPorFicha.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} porções de {item.divisaoG} g · {fmtReais(item.custoPorcaoDividida)} cada</span>}
            </div>
          )}
          {item.emGramas && item.pesoPorcao > 0 && <span className="mt-1 block text-[11px] font-medium text-slate-500">= {item.porPessoa.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} porção de {item.pesoPorcao} g</span>}
        </div>
        <div className="rounded-xl bg-slate-50 p-2.5">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-600">{item.dividido ? `Custo da porção de ${item.divisaoG} g` : "Custo da porção"}</span>
          <span className={`mt-2 block text-base font-black tabular-nums ${item.semCusto ? "text-amber-700" : "text-slate-900"}`}>{item.semCusto ? "sem custo" : fmtReais(item.dividido ? item.custoPorcaoDividida : item.custoPorcao)}</span>
          {item.dividido && !item.semCusto && <span className="block text-[11px] font-bold text-slate-500">prato inteiro {fmtReais(item.custoPorcao)}</span>}
        </div>
        <div className="rounded-xl bg-slate-50 p-2.5">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-600">{item.emTotal ? "Custo total" : "Custo por pessoa"}</span>
          <span className="mt-2 block text-base font-black tabular-nums text-slate-900">{fmtReais(item.emTotal ? item.custoTotalFixo : item.custoPorPessoa)}</span>
          {item.emTotal && convidados > 0 && item.custoTotalFixo > 0 && <span className="block text-[11px] font-bold text-slate-500">{fmtReais(item.custoTotalFixo / convidados)} por pessoa</span>}
        </div>
        {exclusiva && (
          <button type="button" onClick={alternar} aria-expanded={aberto}
            className="col-span-2 flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-zinc-200 px-3 text-sm font-bold text-zinc-800 hover:bg-zinc-100 sm:col-span-1">
            Ingredientes {aberto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        )}
      </div>
      <div className="mt-2">
        <Texto valor={item.descricao} onChange={(v) => alterarItem({ descricao: v })} placeholder="Descrição para o cliente (opcional) — ex.: com farofa de manteiga e vinagrete"
          className="!h-9 text-xs" aria-label="Descrição para o cliente" />
      </div>
      {!semReceita && item.problemas.length > 0 && <p className="mt-2 text-xs font-bold text-amber-700">{item.problemas.join(" · ")}</p>}
      {convidados > 0 && item.custoPorPessoa > 0 && (
        <p className="mt-1 text-xs font-medium text-slate-500">{item.dividido
          ? <>{(Number(item.porPessoa) * convidados * item.porcoesPorFicha).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} porções de {item.divisaoG} g para {convidados} pessoas = {Math.ceil(Number(item.porPessoa) * convidados - 1e-9).toLocaleString("pt-BR")} pratos · {fmtReais(item.custoPorPessoa * convidados)}</>
          : <>{(Number(item.porPessoa) * convidados).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} porções para {convidados} pessoas · {fmtReais(item.custoPorPessoa * convidados)}</>}</p>
      )}
      {exclusiva && aberto && <EditorExclusiva item={item} alterarItem={alterarItem} insumos={insumos} />}
    </li>
  );
}

export function EtapaCardapio({ orc, setOrc, resumo, fichas, insumos = [], bases = [], onSalvarBase, onUsarBase, onApagarBase }) {
  const tipo = tipoDoEvento(orc.tipo);
  // Seção em quantidade fechada: o tipo inteiro (Ticket) ou a Mesa montada do Combinado.
  const modoFechado = orc.financeiro?.modo_preco === "fechado";
  const fechadaNa = (secao) => !!tipo.quantidadeFechada || modoFechado || !!SECOES[secao]?.fechada;
  const novoFechado = (secao) => (fechadaNa(secao) ? { medida: "total", quantidade_total: "", unidade_total: secao === "bar" ? "ml" : "g" } : {});
  const mudarModo = (m) => setOrc((o) => ({ ...o, financeiro: { ...o.financeiro, modo_preco: m },
    cardapio: m === "fechado" ? o.cardapio.map((i) => (i.medida === "total" ? i : { ...i, medida: "total", unidade_total: i.secao === "bar" ? "ml" : "g", quantidade_total: "" })) : o.cardapio }));
  const kgL = (g, bar) => (g >= 1000 ? `${(g / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${bar ? "L" : "kg"}` : `${Number(g).toLocaleString("pt-BR")} ${bar ? "ml" : "g"}`);
  const [buscando, setBuscando] = useState(null); // seção com a busca aberta
  const [vinculando, setVinculando] = useState(null); // prato (id) escolhendo a ficha técnica
  const [novoNome, setNovoNome] = useState({}); // seção → nome digitado
  // 1º o nome do prato; a receita e a porção vêm depois (pedido do dono, 28/10/2026).
  const adicionarPeloNome = (secao) => {
    const nome = String(novoNome[secao] || "").trim();
    if (!nome) return;
    const fechado = novoFechado(secao);
    setOrc((o) => ({ ...o, cardapio: [...o.cardapio, { id: novoId(), secao, origem: "exclusiva", nome, descricao: "", por_pessoa: "1", ingredientes: [], receita_pendente: true, ...fechado }] }));
    setNovoNome((x) => ({ ...x, [secao]: "" }));
  };
  const vincularFicha = (itemId, f) => {
    setOrc((o) => ({ ...o, cardapio: o.cardapio.map((i) => (i.id === itemId ? { ...i, origem: "ficha", ficha_id: f.id, custo_porcao_gravado: custoPorcaoDaFicha(f, fichas) || 0, receita_pendente: false, ingredientes: [] } : i)) }));
    setVinculando(null);
  };
  const [abertos, setAbertos] = useState(() => new Set());
  const alterarItem = (id, mud) => setOrc((o) => ({ ...o, cardapio: o.cardapio.map((i) => (i.id === id ? { ...i, ...mud } : i)) }));
  const remover = (id) => setOrc((o) => ({ ...o, cardapio: o.cardapio.filter((i) => i.id !== id) }));
  const adicionarFicha = (secao, f) => {
    // Ticket por pessoa: o item já entra em quantidade fechada para o evento.
    const fechado = novoFechado(secao);
    setOrc((o) => ({ ...o, cardapio: [...o.cardapio, { id: novoId(), secao, origem: "ficha", ficha_id: f.id, nome: f.nome_receita, descricao: "", por_pessoa: "1", custo_porcao_gravado: custoPorcaoDaFicha(f, fichas) || 0, ...fechado }] }));
    setBuscando(null);
  };
  const alternar = (id) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const [aberto, setAberto] = useState(null); // item com o editor aberto (um por vez)
  const [novoEm, setNovoEm] = useState(null); // seção com o campo "prato novo" aberto
  const [verBases, setVerBases] = useState(false);
  const [verPorPrato, setVerPorPrato] = useState(false);
  const custoPP = resumo.cmvPorPessoa;
  const preco = Number(resumo.precoPorPessoa) || 0;

  return (
    <div className="space-y-3">
      {/* Uma coisa por tela (dono, 28/11/2026): o cardápio em linhas curtas,
          como as fichas do delivery; toque no prato para porcionar. */}
      {!tipo.quantidadeFechada && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-hf-elevated p-1" role="radiogroup" aria-label="Montar o cardápio por">
          {[["pessoa", "Por pessoa"], ["fechado", "Quantidade fechada"]].map(([id, rot]) => {
            const sel = (orc.financeiro?.modo_preco || "pessoa") === id;
            return <button key={id} type="button" role="radio" aria-checked={sel} onClick={() => mudarModo(id)} className={`min-h-[40px] rounded-lg text-sm font-semibold ${sel ? "bg-hf-surface text-hf-text shadow-sm" : "text-hf-text-2"}`}>{rot}</button>;
          })}
        </div>
      )}
      {(tipo.quantidadeFechada || modoFechado) && (
        <div className="flex items-center gap-3 rounded-2xl border border-hf-border bg-hf-surface p-3">
          <label className="w-32 shrink-0 text-xs font-semibold text-hf-text-2">Pessoas
            <Numero valor={orc.cliente?.convidados ?? ""} onChange={(v) => setOrc((o) => ({ ...o, cliente: { ...o.cliente, convidados: v } }))} aria-label="Quantas pessoas vão comer" />
          </label>
          <div className="grid flex-1 grid-cols-2 gap-2 text-center">
            <div><p className="text-[11px] font-semibold text-hf-muted">Custo total</p><p className="text-sm font-black tabular-nums text-hf-text">{fmtReais(resumo.cmv)}</p></div>
            <div><p className="text-[11px] font-semibold text-hf-muted">Por pessoa</p><p className="text-sm font-black tabular-nums text-hf-text">{resumo.convidados > 0 ? fmtReais(resumo.cmv / resumo.convidados) : "—"}</p></div>
          </div>
        </div>
      )}

      {tipo.secoes.map((s) => {
        const sec = SECOES[s];
        const itens = resumo.itens.filter((i) => i.secao === s);
        const Icone = s === "bar" ? Wine : ChefHat;
        const totalSec = sec.fechada ? resumo.custoMesa : itens.reduce((t, i) => t + i.custoPorPessoa, 0);
        return (
          <section key={s} className="rounded-2xl border border-hf-border bg-hf-surface">
            <header className="flex items-center gap-2 border-b border-hf-border px-3 py-2.5">
              <Icone size={18} className="text-hf-text-2" />
              <h3 className="flex-1 text-[15px] font-bold text-hf-text">{sec.rotulo} <span className="text-xs font-semibold text-hf-muted">{itens.length || ""}</span></h3>
              {itens.length > 0 && <span className="text-sm font-bold tabular-nums text-hf-text">{fmtReais(totalSec)}<span className="text-xs font-medium text-hf-muted">{sec.fechada ? "" : "/pessoa"}</span></span>}
            </header>
            {sec.fechada && (
              <div className="flex items-center gap-2 border-b border-hf-border px-3 py-2">
                <label className="w-40 text-xs font-semibold text-hf-text-2">Preço da mesa
                  <Numero valor={orc.financeiro?.preco_mesa ?? ""} onChange={(v) => setOrc((o) => ({ ...o, financeiro: { ...o.financeiro, preco_mesa: v } }))} prefixo="R$" placeholder="0,00" aria-label="Preço da mesa montada" />
                </label>
                {resumo.precoSugeridoMesa ? <button type="button" onClick={() => setOrc((o) => ({ ...o, financeiro: { ...o.financeiro, preco_mesa: String(resumo.precoSugeridoMesa) } }))} className="mt-4 min-h-[40px] rounded-lg border border-hf-border px-2 text-xs font-bold text-hf-text">Sugerido {fmtReais(resumo.precoSugeridoMesa)}</button> : null}
              </div>
            )}
            <ul className="divide-y divide-hf-border">
              {itens.map((i) => {
                const pendente = !!i.receita_pendente;
                const qtd = i.emTotal ? `${Number(i.quantidade_total || 0).toLocaleString("pt-BR")} ${i.unidadeTotal === "porcao" || !i.unidadeTotal ? "porções" : i.unidadeTotal} no total` : i.emGramas ? `${i.gramas_por_pessoa || 0} g por pessoa` : `${Number(i.porPessoa || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${s === "bar" ? "dose" : "porção"} por pessoa`;
                const valor = i.emTotal ? i.custoTotalFixo : i.custoPorPessoa;
                return (
                  <Fragment key={i.id}>
                    <li>
                      <button type="button" onClick={() => setAberto(aberto === i.id ? null : i.id)} aria-expanded={aberto === i.id}
                        className="flex min-h-[56px] w-full items-center gap-3 px-3 py-2 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-hf-text">{i.nome || "Sem nome"}</span>
                          <span className={`block truncate text-xs ${pendente || i.semCusto ? "font-semibold text-hf-warning" : "text-hf-text-2"}`}>{pendente ? "Escolher a receita" : i.semCusto ? "Sem custo na ficha" : qtd}</span>
                        </span>
                        {!pendente && <span className="shrink-0 text-right text-sm font-bold tabular-nums text-hf-text">{fmtReais(valor)}<span className="block text-[10px] font-medium text-hf-muted">{i.emTotal ? "total" : "por pessoa"}</span></span>}
                        {aberto === i.id ? <ChevronUp size={16} className="shrink-0 text-hf-muted" /> : <ChevronDown size={16} className="shrink-0 text-hf-muted" />}
                      </button>
                    </li>
                    {aberto === i.id && (
                      <li className="bg-hf-elevated p-2">
                        <ul><LinhaItem item={i} convidados={resumo.convidados} ehBar={s === "bar"} mesaFechada={fechadaNa(s)} insumos={insumos} onVincular={() => setVinculando(vinculando === i.id ? null : i.id)}
                          alterarItem={(m) => alterarItem(i.id, m)} remover={() => { remover(i.id); setAberto(null); }} aberto={abertos.has(i.id)} alternar={() => alternar(i.id)} /></ul>
                        {vinculando === i.id && <BuscaFicha fichas={fichas} setor={sec.setor} onEscolher={(f) => vincularFicha(i.id, f)} onFechar={() => setVinculando(null)} />}
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ul>
            <div className="grid grid-cols-2 gap-2 p-2">
              <button type="button" onClick={() => { setBuscando(buscando === s ? null : s); setNovoEm(null); }} aria-expanded={buscando === s}
                className="min-h-[44px] rounded-xl bg-hf-menu px-2 text-sm font-bold text-white">+ Ficha técnica</button>
              <button type="button" onClick={() => { setNovoEm(novoEm === s ? null : s); setBuscando(null); }} aria-expanded={novoEm === s}
                className="min-h-[44px] rounded-xl border border-hf-border px-2 text-sm font-bold text-hf-text">+ {s === "bar" ? "Drink novo" : "Prato novo"}</button>
            </div>
            {novoEm === s && (
              <form className="flex gap-2 px-2 pb-2" onSubmit={(e) => { e.preventDefault(); adicionarPeloNome(s); setNovoEm(null); }}>
                <span className="min-w-0 flex-1"><Texto valor={novoNome[s] || ""} onChange={(v) => setNovoNome((x) => ({ ...x, [s]: v }))} placeholder={s === "bar" ? "Nome do drink" : "Nome do prato"} aria-label={`Nome do ${s === "bar" ? "drink" : "prato"}`} /></span>
                <button type="submit" disabled={!String(novoNome[s] || "").trim()} className="h-11 rounded-xl bg-hf-menu px-4 text-sm font-bold text-white disabled:opacity-40">Criar</button>
              </form>
            )}
            {buscando === s && <div className="px-2 pb-2"><BuscaFicha fichas={fichas} setor={sec.setor} onEscolher={(f) => adicionarFicha(s, f)} onFechar={() => setBuscando(null)} /></div>}
          </section>
        );
      })}

      {/* Precificação no estilo do delivery: custo, CMV, markup e o que sobra. */}
      {resumo.itens.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-hf-border bg-hf-elevated p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-hf-text">Precificação</h3>
            <span className="text-[11px] font-semibold text-hf-muted">Só você vê</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[
              ["Custo", fmtReais(custoPP), "por pessoa"],
              ["CMV", preco > 0 && custoPP > 0 ? `${((custoPP / preco) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—", "do preço"],
              ["Markup", preco > 0 && custoPP > 0 ? `${((preco / custoPP - 1) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%` : "—", "sobre o custo"],
              ["Lucro bruto", preco > 0 ? fmtReais(preco - custoPP) : "—", "por pessoa"],
            ].map(([rot, val, sub]) => (
              <div key={rot} className="min-w-0 rounded-xl bg-hf-surface p-2 text-center">
                <p className="text-[10px] font-semibold uppercase text-hf-muted">{rot}</p>
                <p className={`truncate text-sm font-black tabular-nums ${rot === "Lucro bruto" && preco > 0 ? (preco - custoPP < 0 ? "text-hf-danger" : "text-hf-success") : "text-hf-text"}`}>{val}</p>
                <p className="truncate text-[10px] text-hf-muted">{sub}</p>
              </div>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-xs font-semibold text-hf-text-2">Vender a (por pessoa)
              <Numero valor={orc.financeiro?.preco_por_pessoa || ""} onChange={(v) => setOrc((o) => ({ ...o, financeiro: { ...o.financeiro, preco_por_pessoa: v } }))} prefixo="R$" placeholder="0,00" aria-label="Preço por pessoa" />
            </label>
            {resumo.precoSugeridoPorPessoa ? (
              <button type="button" onClick={() => setOrc((o) => ({ ...o, financeiro: { ...o.financeiro, preco_por_pessoa: String(resumo.precoSugeridoPorPessoa) } }))}
                className="min-h-[44px] shrink-0 rounded-xl border border-hf-border bg-hf-surface px-3 text-xs font-bold text-hf-text">Sugerido<span className="block tabular-nums">{fmtReais(resumo.precoSugeridoPorPessoa)}</span></button>
            ) : null}
          </div>
          <p className="text-[11px] text-hf-text-2">Lucro bruto = preço − cardápio, antes de equipe, aluguel e taxas. O lucro líquido está no topo.</p>
          <button type="button" onClick={() => setVerPorPrato((v) => !v)} aria-expanded={verPorPrato} className="flex min-h-[40px] w-full items-center justify-between text-sm font-semibold text-hf-text">
            Custo por prato {verPorPrato ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {verPorPrato && (
            <div className="divide-y divide-hf-border rounded-xl bg-hf-surface px-3">
              {resumo.itens.map((i) => (
                <div key={i.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="min-w-0 truncate text-hf-text-2">{i.nome}</span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-hf-text">{i.emTotal ? (resumo.pessoasConsumo > 0 ? fmtReais(i.custoTotalFixo / resumo.pessoasConsumo) : "—") : fmtReais(i.custoPorPessoa)}</span>
                </div>
              ))}
              {resumo.convidados > 0 && <div className="flex justify-between py-1.5 text-sm font-bold"><span>× {resumo.pessoasConsumo.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} pessoas{resumo.sobraPct > 0 ? ` + ${resumo.sobraPct.toLocaleString("pt-BR")}%` : ""}</span><span className="tabular-nums">{fmtReais(resumo.cmv)}</span></div>}
            </div>
          )}
          {!tipo.quantidadeFechada && !modoFechado && (
            <label className="flex items-center justify-between gap-3 text-xs font-semibold text-hf-text-2">Sobra de segurança na compra
              <span className="w-28"><Numero valor={orc.sobra_pct} onChange={(v) => setOrc((o) => ({ ...o, sobra_pct: v }))} sufixo="%" aria-label="Sobra de segurança" /></span>
            </label>
          )}
        </section>
      )}

      {onSalvarBase && (
        <>
          <button type="button" onClick={() => setVerBases((v) => !v)} aria-expanded={verBases}
            className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-hf-border bg-hf-surface px-3 text-sm font-bold text-hf-text">
            Bases do cardápio <span className="flex items-center gap-1 text-hf-text-2">{bases.length} {verBases ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
          </button>
          {verBases && <BasesDoCardapio orc={orc} bases={bases} onSalvar={onSalvarBase} onUsar={onUsarBase} onApagar={onApagarBase} />}
        </>
      )}
    </div>
  );
}

/* Bases do cardápio (pedido do dono, 29/10/2026): buffet base, mesa de
 * comidas e bebidas base. Salva quantas quiser e põe em qualquer evento. */
function BasesDoCardapio({ orc, bases, onSalvar, onUsar, onApagar }) {
  const [filtro, setFiltro] = useState("todas");
  const [salvando, setSalvando] = useState(null); // tipo da base sendo salva
  const [nome, setNome] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const lista = bases.filter((b) => filtro === "todas" || b.tipo === filtro);
  const chip = (ativo) => `h-9 rounded-full border px-3 text-xs font-bold transition ${ativo ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
  const salvar = async () => {
    setOcupado(true);
    const ok = await onSalvar(nome, salvando);
    setOcupado(false);
    if (ok) { setSalvando(null); setNome(""); }
  };
  return (
    <Cartao titulo="Bases" descricao="Cardápios que você repete: use em qualquer evento.">
      <div className="flex flex-wrap items-center gap-2">
        {[["todas", `Todas (${bases.length})`], ...TIPOS_BASE.map((t) => [t.id, `${t.rotulo} (${bases.filter((b) => b.tipo === t.id).length})`])].map(([id, rot]) => (
          <button key={id} type="button" className={chip(filtro === id)} onClick={() => setFiltro(id)}>{rot}</button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">{bases.length ? "Nenhuma base desse tipo." : "Nenhuma base ainda."}</p>
      ) : (
        <ul className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((b) => {
            const Icone = tipoDaBase(b.tipo).grupo === "bebida" ? Wine : ChefHat;
            return (
              <li key={b.id} className="rounded-2xl border border-slate-200 bg-white p-3">
                <div className="flex items-start gap-2">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Icone size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black text-slate-900">{b.nome}</p>
                    <p className="text-xs text-slate-500">{tipoDaBase(b.tipo).rotulo} · {(b.itens || []).length} item(ns)</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{(b.itens || []).map((i) => i.nome).filter(Boolean).join(", ")}</p>
                  </div>
                  <BotaoRemover rotulo={`Apagar base ${b.nome}`} onClick={() => onApagar?.(b)} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => onUsar?.(b, false)} className="h-9 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700">Adicionar ao cardápio</button>
                  <button type="button" onClick={() => { if (window.confirm(`Trocar as ${tipoDaBase(b.tipo).grupo === "bebida" ? "bebidas" : "comidas"} deste evento pela base “${b.nome}”?`)) onUsar?.(b, true); }} className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">Trocar</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4 border-t border-slate-100 pt-3">
        {salvando ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[220px] flex-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">Nome da {tipoDaBase(salvando).rotulo.toLowerCase()}
              <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipoDaBase(salvando).rotulo} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm font-medium normal-case text-slate-900" />
            </label>
            <span className="text-xs text-slate-500">{itensParaBase(orc, salvando).length} item(ns) do cardápio</span>
            <button type="button" disabled={ocupado} onClick={salvar} className="h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-60">{ocupado ? "Salvando…" : "Salvar base"}</button>
            <button type="button" onClick={() => setSalvando(null)} className="h-11 rounded-xl px-3 text-sm font-bold text-slate-600">Cancelar</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase text-slate-500">Salvar como</span>
            {TIPOS_BASE.map((t) => {
              const n = itensParaBase(orc, t.id).length;
              return <button key={t.id} type="button" disabled={!n} onClick={() => { setSalvando(t.id); setNome(""); }} className={`${chip(false)} disabled:opacity-40`} title={n ? "" : "Sem pratos desse tipo no cardápio"}>+ {t.rotulo}</button>;
            })}
          </div>
        )}
      </div>
    </Cartao>
  );
}
