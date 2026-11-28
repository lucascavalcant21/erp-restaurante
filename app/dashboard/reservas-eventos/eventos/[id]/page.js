"use client";

// Evento: orçamento em etapas, na ordem em que o dono monta um evento:
// tipo → cardápio → equipe → aluguel e extras → cliente → custos e preço →
// DRE → orçamento para o cliente → pagamentos → compras.
// Contas em evento-orcamento.mjs. O orçamento grava sozinho (com uma pausa
// depois da última alteração) em eventos.operacao_detalhes.orcamento, e as
// colunas que o funil, a agenda e a tela inicial leem são atualizadas junto.

import { fetchFichasDoEvento, fetchInsumosDoEvento } from "../../../../lib/eventos-cadastro";
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Calendar, Users, Check, Loader2, CloudOff, AlertTriangle, Copy, BookmarkPlus, X, LayoutGrid, PartyPopper, UtensilsCrossed, UserRound, Sparkles, Contact, Calculator, BarChart3, FileText, Wallet, ShoppingCart } from "lucide-react";
import ComprasTab from "./ComprasTab";
import { contagemDoEvento, marcarCompra, preparativosDoEvento } from "../../../../lib/evento-preparativos.mjs";
import { EtapaTipo, EtapaCardapio } from "./orcamento/EtapaCardapio";
import { EtapaEquipe, EtapaExtras, EtapaCliente } from "./orcamento/EtapasCadastro";
import { EtapaFinanceiro, EtapaDRE, EtapaPagamentos } from "./orcamento/EtapasFinanceiras";
import { EtapaProposta } from "./orcamento/EtapaProposta";
import { supabase } from "../../../../lib/supabase";
import { useERP } from "../../../../context/ERPContext";
import { fetchFichas, fetchInsumos } from "../../../../lib/operacao";
import { fetchParamsDaCasa, PARAMS_PADRAO, fetchModelosEvento, adicionarModeloEvento, removerModeloEvento, fetchBasesEvento, adicionarBaseEvento, removerBaseEvento } from "../../../../lib/parametros";
import { FUNIL_ETAPAS, rotuloEtapa, normalizarEtapa, faseDaEtapa } from "../../../../lib/evento-financeiro.mjs";
import {
  orcamentoDoEvento, resumoDoOrcamento, pendenciasDoOrcamento, listaDeComprasDoOrcamento, camposDoEventoParaGravar, CAMPOS_ESSENCIAIS, tipoDoEvento,
  historicoDoCliente, conflitosDeEquipe, sugestoesDeEquipe, modeloDoOrcamento, aplicarModelo, baseDoCardapio, aplicarBase, copiaDoOrcamento, resumoParaFunil,
  bancoSemOrcamento, mensagemErroEvento, erroDeColunaDeEventos, MSG_BANCO_EVENTOS,
} from "../../../../lib/evento-orcamento.mjs";
import { fmtReais, fmtPct } from "../../../../lib/valor-percentual.mjs";

// "Resumo" primeiro (dono, 24/11/2026: "rápido e prático como o delivery"):
// cartões de cada etapa com o que já está feito, como o Início do Delivery.
const ETAPAS = [
  { id: "resumo", rotulo: "Resumo", icone: LayoutGrid },
  { id: "tipo", rotulo: "Tipo", icone: PartyPopper },
  { id: "cardapio", rotulo: "Cardápio", icone: UtensilsCrossed },
  { id: "equipe", rotulo: "Equipe", icone: UserRound },
  { id: "extras", rotulo: "Espaço e decoração", icone: Sparkles },
  { id: "cliente", rotulo: "Cliente", icone: Contact },
  { id: "financeiro", rotulo: "Custos e preço", icone: Calculator },
  { id: "dre", rotulo: "DRE do evento", icone: BarChart3 },
  { id: "proposta", rotulo: "Orçamento", icone: FileText },
  { id: "pagamentos", rotulo: "Pagamentos", icone: Wallet },
  { id: "compras", rotulo: "Compras", icone: ShoppingCart },
];

// Grava descartando coluna que este banco não tenha (o schema não tem fonte
// canônica); sem as essenciais, não grava.
async function gravarEvento(id, campos) {
  const dados = { ...campos };
  for (let tentativa = 0; tentativa < 15; tentativa++) {
    const { error } = await supabase.from("eventos").update(dados).eq("id", id);
    if (!error) return { ok: true, dados };
    const m = /Could not find the '([a-z_]+)' column|column "?([a-z_]+)"? of relation "?eventos"? does not exist/i.exec(error.message || "");
    const col = m && (m[1] || m[2]);
    if (!col || !(col in dados) || CAMPOS_ESSENCIAIS.includes(col)) return { ok: false, erro: error.message };
    delete dados[col];
  }
  return { ok: false, erro: "Não foi possível gravar o evento." };
}

export default function EventoPage() {
  const { id } = useParams();
  const router = useRouter();
  const { unidadeAtiva, unidadeInfo, sessao } = useERP();
  const [outrosEventos, setOutrosEventos] = useState([]);
  const [modelos, setModelos] = useState([]);
  const [bases, setBases] = useState([]);
  const [paramsSis, setParamsSis] = useState(PARAMS_PADRAO);
  const [painel, setPainel] = useState(null); // "modelo" | "duplicar"
  const [aviso, setAviso] = useState("");

  const [evento, setEvento] = useState(null);
  const [orc, setOrc] = useState(null);
  const [fichas, setFichas] = useState([]);
  const [insumos, setInsumos] = useState([]); // ingredientes do cadastro para o prato próprio
  const [carregando, setCarregando] = useState(true);
  const [etapa, setEtapa] = useState("tipo");
  const [gravacao, setGravacao] = useState({ estado: "salvo", erro: "" });
  // A etapa aberta fica no endereço: recarregar volta nela (dono, 24/11/2026).
  useEffect(() => {
    if (carregando) return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("etapa") !== etapa) { url.searchParams.set("etapa", etapa); window.history.replaceState(window.history.state, "", url.href); }
    } catch { /* segue */ }
  }, [etapa, carregando]);
  const [salvandoPag, setSalvandoPag] = useState(false);
  const carregado = useRef(false);
  const trilhaRef = useRef(null);
  const eventoRef = useRef(null);
  eventoRef.current = evento;

  useEffect(() => {
    if (!unidadeAtiva || !id) return;
    let ativo = true;
    carregado.current = false;
    (async () => {
      setCarregando(true);
      const outros = (colunas) => supabase.from("eventos").select(colunas).eq("unidade_id", unidadeAtiva).neq("id", id);
      const [{ data, error }, resFichas, resParams, resOutrosCompleto, resModelos] = await Promise.all([
        supabase.from("eventos").select("*").eq("id", id).single(),
        fetchFichasDoEvento(unidadeAtiva),
        fetchParamsDaCasa(unidadeAtiva),
        // Outros eventos da loja: histórico do cliente, conflito de equipe e nomes já usados.
        outros("id, nome, cliente_nome, cliente_telefone, data_evento, valor_contratado, capacidade, funil_status, operacao_detalhes"),
        fetchModelosEvento(unidadeAtiva),
      ]);
      if (!ativo) return;
      // Banco sem a EVENTOS-ORC-1: o histórico do cliente sai só com as colunas que existem.
      const resOutros = resOutrosCompleto.error && erroDeColunaDeEventos(resOutrosCompleto.error.message)
        ? await outros("id, nome, cliente_nome, cliente_telefone, data_evento, valor_contratado, capacidade, funil_status")
        : resOutrosCompleto;
      if (!ativo) return;
      const params = { ...PARAMS_PADRAO, ...(resParams.data || {}) };
      let equipeLegada = [];
      if (!error && data && !data.operacao_detalhes?.orcamento) {
        // Evento de antes do orçamento em etapas: a equipe estava nesta tabela.
        const eq = await supabase.from("evento_equipe").select("*").eq("evento_id", id);
        equipeLegada = eq.error ? [] : eq.data || [];
      }
      if (!ativo) return;
      setFichas(resFichas.data || []);
      fetchInsumosDoEvento(unidadeAtiva).then((r) => { if (ativo) setInsumos(r.data || []); });
      setOutrosEventos(resOutros.error ? [] : resOutros.data || []);
      setModelos(resModelos.data || []);
      fetchBasesEvento(unidadeAtiva).then((r) => { if (ativo) setBases(r.data || []); });
      setParamsSis(params);
      if (!error && data) {
        const o = orcamentoDoEvento(data, params, equipeLegada);
        setEvento(data);
        setOrc(o);
        // ?etapa=pagamentos (vindo do calendário) abre direto na etapa.
        const naUrl = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("etapa") : null;
        setEtapa(ETAPAS.some((x) => x.id === naUrl) ? naUrl : "resumo");
      }
      setCarregando(false);
    })();
    return () => { ativo = false; };
  }, [unidadeAtiva, id]);

  const resumo = useMemo(() => (orc ? resumoDoOrcamento(orc, fichas) : null), [orc, fichas]);
  const compras = useMemo(() => (orc && etapa === "compras" ? listaDeComprasDoOrcamento(orc, fichas) : null), [orc, fichas, etapa]);
  const etapaFunil = normalizarEtapa(evento?.funil_status);
  const pagamentos = Array.isArray(evento?.historico_pagamentos) ? evento.historico_pagamentos : [];
  const recebido = pagamentos.reduce((t, p) => t + (Number(p.valor) || 0), 0);
  const pendencias = useMemo(() => (orc && resumo ? pendenciasDoOrcamento(orc, resumo, { hojeIso: new Date().toISOString().slice(0, 10), etapa: etapaFunil, recebido }) : []),
    [orc, resumo, etapaFunil, recebido]);

  const semColunas = bancoSemOrcamento(evento);

  // No celular a trilha de etapas rola para o lado: mantém a etapa aberta à vista.
  useEffect(() => {
    const trilha = trilhaRef.current;
    const botao = trilha?.querySelector(`[data-etapa="${etapa}"]`);
    if (!trilha || !botao) return;
    trilha.scrollTo({ left: botao.offsetLeft - trilha.clientWidth / 2 + botao.clientWidth / 2, behavior: "smooth" });
  }, [etapa, carregando]);

  // Gravação automática: 900 ms depois da última alteração. Sem a coluna do
  // orçamento no banco não tenta: o aviso no topo explica.
  useEffect(() => {
    if (!orc || !evento) return;
    if (!carregado.current) { carregado.current = true; return; }
    if (bancoSemOrcamento(eventoRef.current)) { setGravacao({ estado: "bloqueado", erro: MSG_BANCO_EVENTOS }); return; }
    setGravacao({ estado: "pendente", erro: "" });
    const t = setTimeout(async () => {
      setGravacao({ estado: "salvando", erro: "" });
      const atual = eventoRef.current;
      const campos = camposDoEventoParaGravar(orc, resumoDoOrcamento(orc, fichas), atual?.operacao_detalhes);
      const res = await gravarEvento(atual.id, campos);
      if (res.ok) {
        setEvento((e) => ({ ...e, ...res.dados }));
        setGravacao({ estado: "salvo", erro: "" });
      } else {
        setGravacao({ estado: "erro", erro: mensagemErroEvento(res.erro) });
      }
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orc]);

  // Avisa antes de sair com alteração ainda não gravada.
  useEffect(() => {
    if (gravacao.estado !== "pendente" && gravacao.estado !== "salvando") return;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [gravacao.estado]);

  const historico = useMemo(() => (orc ? historicoDoCliente(outrosEventos, orc.cliente, id) : []), [outrosEventos, orc, id]);
  const conflitos = useMemo(() => (orc ? conflitosDeEquipe(orc, outrosEventos) : []), [outrosEventos, orc]);
  const sugestoesEquipe = useMemo(() => sugestoesDeEquipe(outrosEventos), [outrosEventos]);

  const salvarModelo = async (nome) => {
    const m = modeloDoOrcamento(orc, nome);
    const res = await adicionarModeloEvento(unidadeAtiva, m);
    if (res.error) { setAviso(`Não salvou o modelo: ${res.error}`); return; }
    setModelos(res.data);
    setPainel(null);
    setAviso(`Modelo “${m.nome}” salvo. Use em qualquer evento, na etapa Tipo.`);
  };
  const usarModelo = (m) => {
    if (orc.cardapio.length && !window.confirm(`Trocar o cardápio, a equipe, os extras e o preço deste evento pelos do modelo “${m.nome}”?`)) return;
    setOrc((o) => aplicarModelo(o, m, paramsSis));
    setAviso(`Modelo “${m.nome}” aplicado.`);
  };
  const apagarModelo = async (m) => {
    if (!window.confirm(`Apagar o modelo “${m.nome}”? Os eventos que já usaram não mudam.`)) return;
    const res = await removerModeloEvento(unidadeAtiva, m.id);
    if (res.error) setAviso(`Não apagou: ${res.error}`); else setModelos(res.data);
  };
  const salvarBase = async (nome, tipoBase) => {
    const b = baseDoCardapio(orc, { nome, tipo: tipoBase });
    if (!b.itens.length) { setAviso("Não há pratos desse tipo no cardápio para salvar."); return false; }
    const res = await adicionarBaseEvento(unidadeAtiva, b);
    if (res.error) { setAviso(`Não salvou a base: ${res.error}`); return false; }
    setBases(res.data);
    setAviso(`Base “${b.nome}” salva com ${b.itens.length} item(ns).`);
    return true;
  };
  const usarBase = (b, substituir) => {
    setOrc((o) => aplicarBase(o, b, { substituir }));
    setAviso(`Base “${b.nome}” ${substituir ? "trocada" : "adicionada"} no cardápio.`);
  };
  const apagarBase = async (b) => {
    if (!window.confirm(`Apagar a base “${b.nome}”? Os eventos que já usaram não mudam.`)) return;
    const res = await removerBaseEvento(unidadeAtiva, b.id);
    if (res.error) setAviso(`Não apagou: ${res.error}`); else setBases(res.data);
  };
  // Novo evento com tudo deste, menos data, pagamentos e realizado.
  const duplicar = async (dataNova) => {
    const copia = copiaDoOrcamento(orc);
    copia.cliente.data_evento = dataNova;
    const r = resumoDoOrcamento(copia, fichas);
    const { data, error } = await supabase.from("eventos").insert([{
      nome: copia.cliente.nome_evento, cliente_nome: copia.cliente.cliente_nome || null, cliente_telefone: copia.cliente.cliente_telefone || null,
      data_evento: dataNova, capacidade: Math.round(Number(r.convidados) || 0), local_evento: copia.cliente.local_evento || null,
      tipo_evento: "buffet", funil_status: "NOVO CONTATO", status: "ativo", unidade_id: unidadeAtiva, responsavel_id: sessao?.id || null,
      valor_contratado: r.receita, operacao_detalhes: { orcamento: copia, resumo: resumoParaFunil(r) },
    }]).select("id").single();
    if (error) { setAviso(`Não duplicou: ${mensagemErroEvento(error.message)}`); return; }
    router.push(`/dashboard/reservas-eventos/eventos/${data.id}`);
  };

  // Preparativos e compras marcadas: só o pedaço de operacao_detalhes muda; a
  // gravação automática do orçamento lê o evento atualizado e não apaga.
  const gravarDetalhe = async (chave, valor) => {
    const atual = eventoRef.current;
    if (!atual) return;
    const detalhes = { ...(atual.operacao_detalhes || {}), [chave]: valor };
    setEvento((e) => ({ ...e, operacao_detalhes: detalhes }));
    eventoRef.current = { ...atual, operacao_detalhes: detalhes };
    const res = await gravarEvento(atual.id, { operacao_detalhes: detalhes });
    if (!res.ok) setAviso(`Não salvou: ${mensagemErroEvento(res.erro)}`);
  };
  const marcarPreparativo = (idItem, feito) => gravarDetalhe("preparativos", { ...(eventoRef.current?.operacao_detalhes?.preparativos || {}), [idItem]: feito });
  const marcarComprado = (chave, comprado, total) => gravarDetalhe("compras", marcarCompra(eventoRef.current?.operacao_detalhes?.compras || {}, chave, comprado, { total }));
  const prep = useMemo(() => (evento ? preparativosDoEvento(evento) : null), [evento]);
  const contagem = useMemo(() => (evento ? contagemDoEvento(evento, new Date().toLocaleDateString("sv-SE")) : null), [evento]);

  const mudarFunil = async (novo) => {
    const antes = evento.funil_status;
    setEvento((e) => ({ ...e, funil_status: novo }));
    const { error } = await supabase.from("eventos").update({ funil_status: novo }).eq("id", evento.id);
    if (error) {
      setEvento((e) => ({ ...e, funil_status: antes }));
      setAviso(`Não mudou a etapa: ${mensagemErroEvento(error.message)}`);
    }
  };

  const salvarPagamentos = useCallback(async (lista) => {
    setSalvandoPag(true);
    const { error } = await supabase.from("eventos").update({ historico_pagamentos: lista }).eq("id", evento.id);
    setSalvandoPag(false);
    if (error) { setGravacao({ estado: "erro", erro: mensagemErroEvento(error.message) }); return false; }
    setEvento((e) => ({ ...e, historico_pagamentos: lista }));
    return true;
  }, [evento?.id]);

  if (!unidadeAtiva) return <div className="p-8 text-center text-hf-text">Selecione uma loja.</div>;
  if (carregando) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="animate-spin text-hf-accent" size={28} /></div>;
  if (!evento || !orc) return (
    <div className="p-8 text-center">
      <p className="font-bold text-hf-text">Evento não encontrado.</p>
      <Link href="/dashboard/reservas-eventos/eventos" className="mt-3 inline-flex min-h-[44px] items-center font-bold text-hf-accent">← Voltar ao funil</Link>
    </div>
  );

  const c = orc.cliente;
  const idx = ETAPAS.findIndex((e) => e.id === etapa);
  const feito = {
    resumo: true,
    tipo: true,
    cardapio: resumo.itens.length > 0,
    equipe: orc.equipe.length > 0,
    extras: orc.extras.length > 0,
    cliente: !!(c.cliente_nome && c.data_evento && resumo.convidados > 0),
    financeiro: resumo.precoPorPessoa > 0,
    dre: resumo.itens.length > 0 && resumo.receita > 0,
    proposta: false,
    pagamentos: recebido > 0,
    compras: false,
  };
  const props = { orc, setOrc, resumo, fichas, insumos };
  // Sem cardápio não há custo: o lucro seria a receita inteira (100%), que é
  // número inventado. Mostra "—" e o que falta.
  const temCusto = resumo.itens.length > 0;

  return (
    <main className="min-h-screen overflow-x-clip bg-hf-bg pb-24 print:bg-white print:pb-0">
      <header className="border-b border-hf-border bg-hf-surface px-4 pb-3 pt-1 sm:px-8 sm:pb-4 sm:pt-4 print:hidden">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/dashboard/reservas-eventos" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-hf-text-2 hover:text-hf-text">
              <ArrowLeft size={16} /> Eventos
            </Link>
            <EstadoGravacao g={semColunas ? { estado: "bloqueado" } : gravacao} />
          </div>
          {semColunas && (
            <div role="alert" className="flex gap-2 rounded-xl border border-hf-warning/30 bg-hf-warning/5 px-3 py-2.5 text-sm text-hf-text">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-hf-warning" />
              <p>{MSG_BANCO_EVENTOS} Dá para montar e conferir as contas, mas nada fica gravado ao sair desta tela.</p>
            </div>
          )}
          {aviso && (
            <p className="flex items-center justify-between gap-3 rounded-xl border border-hf-accent/20 bg-hf-accent/5 px-3 py-2 text-sm font-semibold text-hf-text">
              {aviso}<button type="button" onClick={() => setAviso("")} aria-label="Fechar aviso" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-hf-muted hover:bg-hf-elevated"><X size={16} /></button>
            </p>
          )}
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <select value={etapaFunil} onChange={(e) => mudarFunil(e.target.value)} aria-label="Etapa do funil"
                  className="h-9 max-w-[60vw] cursor-pointer rounded-lg border border-hf-accent/30 bg-hf-accent/10 px-2.5 text-xs font-bold text-hf-accent outline-none focus:ring-2 focus:ring-hf-accent/20">
                  {FUNIL_ETAPAS.map((e) => <option key={e} value={e}>{rotuloEtapa(e)}</option>)}
                </select>
                <span className="rounded-lg bg-hf-elevated px-2.5 py-1.5 text-xs font-bold text-hf-text-2">{tipoDoEvento(orc.tipo).rotulo}</span>
              </div>
              <h1 className="truncate text-xl font-black leading-tight tracking-tight text-hf-text sm:text-3xl">{c.nome_evento || c.cliente_nome || "Evento sem nome"}</h1>
              {/* No celular: cliente, data, pessoas e total numa linha só (dono, 28/11/2026). */}
              <p className="truncate text-sm text-hf-text-2 sm:hidden">
                {[c.cliente_nome && c.nome_evento ? c.cliente_nome : null, c.data_evento ? new Date(`${c.data_evento}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "sem data", resumo.convidados ? `${resumo.convidados} pessoas` : null, resumo.receita > 0 ? fmtReais(resumo.receita) : null].filter(Boolean).join(" · ")}
              </p>
              {c.cliente_nome && c.nome_evento && <p className="hidden font-semibold text-hf-text-2 sm:block">{c.cliente_nome}</p>}
            </div>
            <div className="hidden grid-cols-3 gap-2 sm:grid sm:grid-cols-4">
              <Indicador rotulo="Data" valor={<><Calendar size={13} /> {c.data_evento ? new Date(`${c.data_evento}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "A definir"}</>} />
              <Indicador rotulo="Pessoas" valor={<><Users size={13} /> {resumo.convidados || "—"}</>} />
              <span className="hidden sm:block"><Indicador rotulo="Por pessoa" valor={resumo.precoPorPessoa > 0 ? fmtReais(resumo.precoPorPessoa) : "—"} /></span>
              <Indicador rotulo="Total" valor={resumo.receita > 0 ? fmtReais(resumo.receita) : "—"} destaque />
            </div>
          </div>
          {painel && <PainelAcao tipo={painel} onFechar={() => setPainel(null)} onModelo={salvarModelo} onDuplicar={duplicar} nomeSugerido={c.nome_evento || tipoDoEvento(orc.tipo).rotulo} />}
        </div>
      </header>

      <nav className="sticky top-0 z-10 border-b border-hf-border bg-hf-bg/95 px-2 backdrop-blur sm:px-6 print:hidden" aria-label="Etapas do orçamento">
        {/* Sem barra de rolagem: no computador as etapas quebram linha; no celular deslizam sem a barra. */}
        <ol ref={trilhaRef} className="relative mx-auto flex max-w-7xl gap-1 overflow-x-auto py-2 lg:gap-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap lg:overflow-visible">
          {ETAPAS.map((e, i) => {
            const ativo = e.id === etapa;
            return (
              <li key={e.id} className="shrink-0">
                <button type="button" onClick={() => setEtapa(e.id)} aria-current={ativo ? "step" : undefined} data-etapa={e.id}
                  className={`flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-bold transition lg:px-2 lg:text-[13px] ${ativo ? "bg-hf-accent text-hf-accent-fg" : "text-hf-text-2 hover:bg-hf-elevated hover:text-hf-text"}`}>
                  {e.id === "resumo" ? <e.icone size={16} /> : (
                    <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-black ${ativo ? "bg-hf-surface text-hf-accent" : feito[e.id] ? "bg-hf-accent text-hf-accent-fg" : "bg-hf-elevated text-hf-text-2"}`}>
                      {feito[e.id] && !ativo ? <Check size={12} strokeWidth={3} /> : i}
                    </span>
                  )}
                  {e.rotulo}
                </button>
              </li>
            );
          })}
        </ol>
        {/* No celular, os números que importam ficam sempre à vista, sem rolar
            até o fim (dono, 28/11/2026). No computador, a coluna da direita. */}
        <FaixaResultado resumo={resumo} temCusto={temCusto} pendencias={pendencias} />
      </nav>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_300px] print:block print:p-0">
        <div className="min-w-0">
          {etapa === "resumo" && (
            <ResumoDoEvento etapas={ETAPAS.slice(1)} feito={feito} linhas={linhasDoResumo({ orc, resumo, c, recebido, temCusto })}
              onAbrir={setEtapa} painel={painel} setPainel={setPainel}
              prep={["fechamento", "confirmados"].includes(faseDaEtapa(evento?.funil_status).id) ? prep : null} contagem={contagem} onMarcar={marcarPreparativo} />
          )}
          {etapa === "tipo" && <EtapaTipo {...props} modelos={modelos} onAplicarModelo={usarModelo} onRemoverModelo={apagarModelo} />}
          {etapa === "cardapio" && <EtapaCardapio {...props} bases={bases} onSalvarBase={salvarBase} onUsarBase={usarBase} onApagarBase={apagarBase} />}
          {etapa === "equipe" && <EtapaEquipe {...props} sugestoesEquipe={sugestoesEquipe} conflitos={conflitos} />}
          {etapa === "extras" && <EtapaExtras {...props} />}
          {etapa === "cliente" && <EtapaCliente {...props} unidadeAtiva={unidadeAtiva} historico={historico} />}
          {etapa === "financeiro" && <EtapaFinanceiro {...props} />}
          {etapa === "dre" && <EtapaDRE {...props} recebido={recebido} />}
          {etapa === "proposta" && <EtapaProposta {...props} unidadeAtiva={unidadeAtiva} casa={unidadeInfo?.nome || ""} eventoId={id} telefoneCasa={unidadeInfo?.telefone || ""} criadoEm={evento?.created_at || null} />}
          {etapa === "pagamentos" && <EtapaPagamentos pagamentos={pagamentos} salvarPagamentos={salvarPagamentos} resumo={resumo} salvando={salvandoPag} orc={orc} setOrc={setOrc} unidadeAtiva={unidadeAtiva} />}
          {etapa === "compras" && compras && <ComprasTab lista={compras} valor={resumo.receita} nItens={resumo.itens.length} cmvCardapio={resumo.cmv}
            comprados={evento?.operacao_detalhes?.compras?.marcados || {}} onMarcar={marcarComprado} />}

          <div className="mt-6 flex items-center justify-between gap-3 print:hidden">
            {idx > 0 ? (
              <button type="button" onClick={() => setEtapa(ETAPAS[idx - 1].id)} className="flex h-11 items-center gap-2 rounded-xl border border-hf-border bg-hf-surface px-4 text-sm font-bold text-hf-text hover:bg-hf-elevated">
                <ArrowLeft size={16} /> {ETAPAS[idx - 1].rotulo}
              </button>
            ) : <span />}
            {idx < ETAPAS.length - 1 && (
              <button type="button" onClick={() => setEtapa(ETAPAS[idx + 1].id)} className="flex h-11 items-center gap-2 rounded-xl bg-hf-accent px-5 text-sm font-bold text-hf-accent-fg hover:brightness-110">
                {ETAPAS[idx + 1].rotulo} <ArrowRight size={16} />
              </button>
            )}
          </div>
        </div>

        <aside className="hidden space-y-4 print:hidden lg:sticky lg:top-20 lg:block lg:self-start">
          <section className="rounded-2xl border border-hf-border bg-hf-surface p-5">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wide text-hf-muted">Resumo do evento</h2>
            <Linha rotulo="Cardápio por pessoa" valor={temCusto ? fmtReais(resumo.cmvPorPessoa) : "—"} />
            <Linha rotulo="Custo por pessoa" valor={!temCusto ? "—" : resumo.custoTotalPorPessoa !== null ? fmtReais(resumo.custoTotalPorPessoa) : resumo.custoOperacaoPorPessoa !== null ? fmtReais(resumo.custoOperacaoPorPessoa) : "—"} />
            <Linha rotulo="Valor por pessoa" valor={resumo.precoPorPessoa > 0 ? fmtReais(resumo.precoPorPessoa) : "—"} />
            {temCusto && resumo.precoSugeridoPorPessoa && <Linha rotulo="Sugerido para a meta" valor={fmtReais(resumo.precoSugeridoPorPessoa)} suave />}
            <div className="mt-3 border-t border-hf-border pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-hf-muted">Lucro líquido</p>
              {temCusto && resumo.receita > 0 ? (
                <>
                  <p className={`text-2xl font-black tabular-nums ${resumo.prejuizo ? "text-hf-danger" : resumo.meta.atingida ? "text-hf-accent" : "text-hf-text"}`}>{fmtReais(resumo.lucro)}</p>
                  <p className="text-sm font-semibold text-hf-text-2">{fmtPct(resumo.lucroPct)} do evento</p>
                  {/* Meta sempre em reais (pedido do dono, 06/11/2026). */}
                  {resumo.meta.valor !== null && <Linha rotulo="Meta de lucro" valor={fmtReais(resumo.meta.valor)} />}
                  {resumo.meta.margem > 0 && <Linha rotulo="Margem de segurança" valor={fmtReais(resumo.meta.margem)} />}
                  {resumo.meta.falta > 0 && <Linha rotulo="Falta para a meta" valor={fmtReais(resumo.meta.falta)} />}
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-hf-muted">Sem dados apurados</p>
                  <p className="mt-0.5 text-xs text-hf-muted">{!temCusto ? "Monte o cardápio para calcular o custo e o lucro." : "Defina o valor por pessoa."}</p>
                </>
              )}
            </div>
          </section>
          <section className={`rounded-2xl border p-5 ${pendencias.length ? "border-hf-warning/30 bg-hf-warning/5" : "border-hf-accent/20 bg-hf-accent/5"}`}>
            <h2 className={`mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${pendencias.length ? "text-hf-warning" : "text-hf-accent"}`}>
              {pendencias.length ? <AlertTriangle size={14} /> : <Check size={14} />} {pendencias.length ? "Falta" : "Tudo preenchido"}
            </h2>
            {pendencias.length > 0 && <ul className="space-y-1">{pendencias.map((p) => <li key={p} className="text-sm font-medium text-hf-text">• {p}</li>)}</ul>}
          </section>
        </aside>
      </div>
    </main>
  );
}

// O que mostrar em cada cartão do Resumo. Sem dado: o que falta fazer.
function linhasDoResumo({ orc, resumo, c, recebido, temCusto }) {
  const n = (x, um, varios) => `${x} ${x === 1 ? um : varios}`;
  return {
    tipo: tipoDoEvento(orc.tipo).rotulo,
    cardapio: resumo.itens.length ? n(resumo.itens.length, "item", "itens") : "Escolher os pratos",
    equipe: orc.equipe.length ? n(orc.equipe.length, "função", "funções") : "Montar a equipe",
    extras: orc.extras.length ? n(orc.extras.length, "item", "itens") : "Opcional",
    cliente: c.cliente_nome || "Nome, data e pessoas",
    financeiro: resumo.precoPorPessoa > 0 ? `${fmtReais(resumo.precoPorPessoa)} por pessoa` : "Definir o preço",
    dre: temCusto && resumo.receita > 0 ? `Lucro ${fmtReais(resumo.lucro)}` : "Sem dados apurados",
    proposta: "Gerar para o cliente",
    pagamentos: recebido > 0 ? `Recebido ${fmtReais(recebido)}` : "Nenhum pagamento",
    compras: temCusto ? "Lista pronta" : "Depois do cardápio",
  };
}

// Resumo do evento em cartões (modelo do Delivery): toque e vai para a etapa.
function ResumoDoEvento({ etapas, feito, linhas, onAbrir, painel, setPainel, prep = null, contagem = null, onMarcar }) {
  return (
    <div className="space-y-3">
      {prep && <Preparativos prep={prep} contagem={contagem} onMarcar={onMarcar} onAbrir={onAbrir} />}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {etapas.map((e) => {
          const Icone = e.icone;
          return (
            <button key={e.id} type="button" onClick={() => onAbrir(e.id)}
              className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-hf-border bg-hf-surface p-2.5 text-left transition hover:border-hf-border-strong hover:shadow-sm">
              <span className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-xl ${feito[e.id] ? "bg-hf-success/10 text-hf-success" : "bg-hf-elevated text-hf-text"}`}>
                <Icone size={19} />
                {feito[e.id] && <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-hf-success text-white" aria-label="Feito"><Check size={10} strokeWidth={3} /></span>}
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-bold leading-tight text-hf-text">{e.rotulo}</span>
                <span className="block truncate text-xs font-medium text-hf-text-2">{linhas[e.id]}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setPainel(painel === "modelo" ? null : "modelo")} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hf-border bg-hf-surface px-2 text-sm font-semibold text-hf-text-2 hover:bg-hf-elevated"><BookmarkPlus size={16} /> Salvar modelo</button>
        <button type="button" onClick={() => setPainel(painel === "duplicar" ? null : "duplicar")} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hf-border bg-hf-surface px-2 text-sm font-semibold text-hf-text-2 hover:bg-hf-elevated"><Copy size={16} /> Duplicar</button>
      </div>
    </div>
  );
}

// Custo, preço e lucro por pessoa numa linha; o alerta abre o que falta.
function FaixaResultado({ resumo, temCusto, pendencias }) {
  const [aberta, setAberta] = useState(false);
  const custo = !temCusto ? null : resumo.custoTotalPorPessoa ?? resumo.custoOperacaoPorPessoa ?? resumo.cmvPorPessoa;
  const temLucro = temCusto && resumo.receita > 0;
  const celula = (rotulo, valor, cor = "text-hf-text") => (
    <span className="min-w-0 flex-1 text-center">
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-hf-muted">{rotulo}</span>
      <span className={`block truncate text-sm font-black tabular-nums ${cor}`}>{valor}</span>
    </span>
  );
  return (
    <div className="mx-auto max-w-7xl pb-2 lg:hidden">
      <div className="flex items-center gap-1 rounded-xl border border-hf-border bg-hf-surface px-2 py-1.5">
        {celula("Custo/pessoa", custo != null ? fmtReais(custo) : "—")}
        {celula("Preço/pessoa", resumo.precoPorPessoa > 0 ? fmtReais(resumo.precoPorPessoa) : "—")}
        {celula("Lucro", temLucro ? fmtReais(resumo.lucro) : "—", temLucro ? (resumo.prejuizo ? "text-hf-danger" : "text-hf-success") : "text-hf-muted")}
        {pendencias.length > 0 && (
          <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} aria-label={`${pendencias.length} pendências`}
            className="flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg bg-hf-warning/10 px-2 text-xs font-bold text-hf-warning"><AlertTriangle size={13} /> {pendencias.length}</button>
        )}
      </div>
      {aberta && pendencias.length > 0 && (
        <ul className="mt-1 space-y-0.5 rounded-xl border border-hf-warning/30 bg-hf-surface p-2 text-xs font-medium text-hf-text">
          {pendencias.map((p) => <li key={p}>• {p}</li>)}
        </ul>
      )}
    </div>
  );
}

const COR_URGENCIA = { hoje: "bg-hf-danger", urgente: "bg-hf-danger", semana: "bg-hf-warning", tranquilo: "bg-hf-accent" };

// Preparativos do evento fechado: contagem, o que já está pronto e o que falta.
function Preparativos({ prep, contagem, onMarcar, onAbrir }) {
  return (
    <section className="rounded-2xl border border-hf-border bg-hf-surface p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-hf-text">Preparativos</h2>
        <span className="text-sm font-bold tabular-nums text-hf-text-2">{prep.feitos} de {prep.total} prontos</span>
      </div>
      {contagem && (
        <div className="mt-2">
          <div className="flex items-baseline justify-between text-xs font-semibold"><span className="text-hf-text">{contagem.texto}</span><span className="text-hf-muted">{contagem.pct}% do caminho</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-hf-elevated" aria-hidden="true"><div className={`h-full rounded-full ${COR_URGENCIA[contagem.urgencia]}`} style={{ width: `${contagem.pct}%` }} /></div>
        </div>
      )}
      <ul className="mt-3 divide-y divide-hf-border">
        {prep.itens.map((i) => (
          <li key={i.id} className="flex min-h-[48px] items-center gap-3 py-1.5">
            {i.auto ? (
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${i.feito ? "bg-hf-success text-white" : "border-2 border-hf-border"}`}>{i.feito ? <Check size={14} strokeWidth={3} /> : null}</span>
            ) : (
              <input type="checkbox" checked={i.feito} onChange={(e) => onMarcar(i.id, e.target.checked)} aria-label={i.rotulo} className="h-6 w-6 shrink-0 rounded accent-hf-success" />
            )}
            <span className="min-w-0 flex-1">
              <span className={`block text-sm ${i.feito ? "text-hf-text-2" : "font-semibold text-hf-text"}`}>{i.rotulo}</span>
              {i.auto && <span className="block text-xs text-hf-muted">{i.detalhe}</span>}
            </span>
            {i.auto && i.etapa && !i.feito && (
              <button type="button" onClick={() => onAbrir(i.etapa)} className="min-h-[40px] shrink-0 rounded-xl border border-hf-border px-3 text-xs font-bold text-hf-text">Abrir</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// Formulário curto no topo: nome do modelo, ou data do evento duplicado.
function PainelAcao({ tipo, onFechar, onModelo, onDuplicar, nomeSugerido }) {
  const [valor, setValor] = useState(tipo === "modelo" ? nomeSugerido : "");
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e) => {
    e.preventDefault();
    if (!valor) return;
    setEnviando(true);
    await (tipo === "modelo" ? onModelo(valor) : onDuplicar(valor));
    setEnviando(false);
  };
  return (
    <form onSubmit={enviar} className="flex flex-wrap items-end gap-2 rounded-2xl border border-hf-border bg-hf-elevated/60 p-3">
      <label className="min-w-[200px] flex-1">
        <span className="mb-1 block text-xs font-semibold text-hf-text-2">{tipo === "modelo" ? "Nome do modelo" : "Data do novo evento"}</span>
        <input autoFocus type={tipo === "modelo" ? "text" : "date"} value={valor} onChange={(e) => setValor(e.target.value)} required
          className="h-11 w-full rounded-xl border border-hf-border bg-hf-surface px-3 text-sm font-semibold text-hf-text outline-none focus:border-hf-accent focus:ring-2 focus:ring-hf-accent/15" />
      </label>
      <button type="submit" disabled={enviando || !valor} className="h-11 rounded-xl bg-hf-accent px-4 text-sm font-bold text-hf-accent-fg hover:brightness-110 disabled:opacity-50">
        {enviando ? "Salvando…" : tipo === "modelo" ? "Salvar modelo" : "Criar cópia"}
      </button>
      <button type="button" onClick={onFechar} className="h-11 rounded-xl px-3 text-sm font-bold text-hf-text-2 hover:text-hf-text">Cancelar</button>
      <p className="basis-full text-xs text-hf-muted">{tipo === "modelo" ? "Guarda tipo, cardápio, equipe, extras, taxas e preço — sem os dados do cliente." : "O novo evento copia tudo deste (cliente, cardápio, equipe, extras e preço), começa no início do funil e sem pagamentos."}</p>
    </form>
  );
}

function Indicador({ rotulo, valor, destaque = false }) {
  return (
    <div className={`min-w-0 rounded-xl border px-3 py-2 ${destaque ? "border-hf-accent/30 bg-hf-accent/5" : "border-hf-border bg-hf-surface"}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-hf-muted">{rotulo}</p>
      <p className={`flex items-center gap-1 whitespace-nowrap text-sm font-black tabular-nums ${destaque ? "text-hf-accent" : "text-hf-text"}`}>{valor}</p>
    </div>
  );
}

function Linha({ rotulo, valor, suave = false }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className={`text-sm ${suave ? "text-hf-muted" : "font-medium text-hf-text-2"}`}>{rotulo}</span>
      <span className={`whitespace-nowrap text-sm tabular-nums ${suave ? "font-semibold text-hf-muted" : "font-bold text-hf-text"}`}>{valor}</span>
    </div>
  );
}

function EstadoGravacao({ g }) {
  if (g.estado === "bloqueado") return <span className="flex items-center gap-1.5 rounded-lg bg-hf-warning/10 px-2.5 py-1 text-xs font-bold text-hf-warning"><CloudOff size={14} /> Não grava (banco desatualizado)</span>;
  if (g.estado === "erro") return <span className="flex max-w-full items-center gap-1.5 rounded-lg bg-hf-danger/10 px-2.5 py-1 text-xs font-bold text-hf-danger" title={g.erro}><CloudOff size={14} className="shrink-0" /> <span className="truncate">Não gravou: {g.erro}</span></span>;
  if (g.estado === "pendente" || g.estado === "salvando") return <span className="flex items-center gap-1.5 text-xs font-bold text-hf-muted"><Loader2 size={14} className="animate-spin" /> Salvando…</span>;
  return <span className="flex items-center gap-1.5 text-xs font-bold text-hf-accent"><Check size={14} /> Salvo</span>;
}
