"use client";

// O QUE COMPRAR (dono, 01/12/2026): "a lista do dia, bem grande, com a data e
// o dia da semana. Conforme vai comprando, vai clicando: comprei limão, mas
// estava R$ 15 — já altera na ficha e mostra a variação. Tudo que vai
// comprando já marca como comprado, a quantidade e o valor." Ao finalizar,
// vira a compra oficial (estoque + custo médio + conta a pagar, decisão do
// dono no mesmo dia), pelo compras_confirmar de sempre.

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, Loader2, Plus, ShoppingCart, Trash2, Undo2, X } from "lucide-react";
import { useERP } from "../../../context/ERPContext";
import CabecalhoTela from "../../../components/ui/CabecalhoTela";
import { fetchInsumos } from "../../../lib/operacao";
import { fetchBaseCompras, gravarRascunhoCompra, confirmarCompraRegistro } from "../../../lib/compras-registro";
import { FORMAS_PAGAMENTO, novaChave } from "../../../lib/compras-estoque.mjs";
import { dataSP } from "../../../lib/avisos-do-jhon.mjs";
import {
  SETORES, comprasPorProduto, dataDaLista, desmarcar, itensDaCompraOficial, marcarComprado, qtdTxt, repetirLista,
  resumoDaLista, rotuloSetor, unidadeDoSetor,
} from "../../../lib/lista-compras-salva.mjs";
import { alterarItensDaLista, apagarListaCompras, atualizarPrecoDoProduto, criarListaCompras, fetchListasCompras, finalizarListaCompras } from "../../../lib/lista-compras-salva-dados";

const brl = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (v) => `${v > 0 ? "+" : ""}${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const lerNumero = (t) => { const s = String(t ?? "").trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };

function Comprei({ item, onFechar, onConfirmar, salvando }) {
  const [qtd, setQtd] = useState(String(item.qtd_comprada ?? item.qtd ?? "").replace(".", ","));
  const [valor, setValor] = useState(item.valor_pago ? String(item.valor_pago).replace(".", ",") : "");
  const q = lerNumero(qtd); const v = lerNumero(valor);
  return (
    <div className="space-y-3 rounded-2xl border border-hf-border bg-hf-elevated p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[17px] font-semibold text-hf-text">{item.nome}</p>
        <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-10 w-10 place-items-center rounded-full border border-hf-border bg-hf-surface"><X size={16} /></button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-[13px] font-medium text-hf-muted">Quanto comprou ({item.rotulo})
          <input autoFocus inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value.replace(/[^\d,.]/g, ""))}
            className="mt-1 h-12 w-full rounded-xl border border-hf-border bg-hf-surface px-3 text-center text-[19px] font-bold tabular-nums" />
        </label>
        <label className="block text-[13px] font-medium text-hf-muted">Quanto pagou no total (R$)
          <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ""))} placeholder="0,00"
            className="mt-1 h-12 w-full rounded-xl border border-hf-border bg-hf-surface px-3 text-center text-[19px] font-bold tabular-nums" />
        </label>
      </div>
      {q > 0 && v > 0 && <p className="text-[14px] text-hf-text-2">= {brl(v / q)} por {item.rotulo}</p>}
      <button type="button" disabled={salvando || !(q > 0) || !(v > 0)} onClick={() => onConfirmar(q, v)}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-hf-menu text-[16px] font-semibold text-white disabled:opacity-50">
        {salvando ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Comprei
      </button>
    </div>
  );
}

function Finalizar({ lista, unidadeId, insumoPorId, onFechar, onFeito }) {
  const [base, setBase] = useState(null);
  const [fornecedor, setFornecedor] = useState("");
  const [forma, setForma] = useState("pix");
  const [gerarConta, setGerarConta] = useState(true);
  const [vencimento, setVencimento] = useState(dataSP(new Date()));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [chave] = useState(() => novaChave());
  const resumo = resumoDaLista(lista.itens);

  useEffect(() => { fetchBaseCompras(unidadeId).then((r) => setBase(r.data || { estoques: [], fornecedores: [] })); }, [unidadeId]);

  const estoqueDo = (ins) => {
    const est = base?.estoques || [];
    const alvo = lista.setor === "bar" ? "bar" : lista.setor === "cozinha" ? "cozinha" : String(ins?.departamento || "").toLowerCase() === "bar" ? "bar" : "cozinha";
    return (est.find((e) => e.slug === alvo) || est.find((e) => !String(e.slug || "").startsWith("pre-preparos")) || est[0])?.id || null;
  };

  const confirmar = async () => {
    setEnviando(true); setErro("");
    const hoje = dataSP(new Date());
    const { linhas, faltando } = itensDaCompraOficial(lista.itens, insumoPorId, estoqueDo);
    if (faltando.length) { setErro(`Estes produtos não estão mais no cadastro: ${faltando.join(", ")}.`); setEnviando(false); return; }
    const rasc = await gravarRascunhoCompra({
      compra: {
        unidade_id: unidadeId, fornecedor_id: fornecedor || null, data_compra: hoje, data_recebimento: hoje,
        forma_pagamento: forma, data_vencimento: gerarConta ? vencimento : null,
        observacao: `Lista de compras de ${dataDaLista(lista.data).data} (${rotuloSetor(lista.setor)})`,
      },
      itens: linhas, chave,
    });
    if (rasc.error) { setErro(rasc.error); setEnviando(false); return; }
    const conf = await confirmarCompraRegistro({ compra_id: rasc.data.id, gerar_conta_pagar: gerarConta, data_vencimento: gerarConta ? vencimento : null });
    if (conf.error) { setErro(`A compra ficou como rascunho em Compras e custo médio. Motivo: ${conf.error}`); setEnviando(false); return; }
    const nome = (base?.fornecedores || []).find((f) => f.id === fornecedor)?.nome || null;
    const fin = await finalizarListaCompras(lista.id, { compraId: rasc.data.id, localNome: nome });
    // o que não foi comprado vai para uma lista nova de hoje
    const faltou = repetirLista((lista.itens || []).filter((i) => !i.comprado));
    if (faltou.length) await criarListaCompras({ unidadeId, setor: lista.setor, data: hoje, itens: faltou });
    setEnviando(false);
    onFeito(fin.error ? `Compra lançada, mas a lista não fechou: ${fin.error}` : `Compra lançada: ${brl(resumo.gasto)}. Entrou no estoque${gerarConta ? " e na conta a pagar" : ""}.${faltou.length ? ` ${faltou.length} ${faltou.length === 1 ? "item que faltou foi" : "itens que faltaram foram"} para uma lista nova.` : ""}`);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Finalizar compra" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => !enviando && onFechar()}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-hf-surface p-5 sm:rounded-[24px]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[20px] font-semibold text-hf-text">Finalizar compra</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-11 w-11 place-items-center rounded-full text-hf-muted"><X size={22} /></button>
        </div>
        <p className="text-[15px] text-hf-text-2">{resumo.comprados} {resumo.comprados === 1 ? "item comprado" : "itens comprados"} · <b className="text-hf-text">{brl(resumo.gasto)}</b>. Entra no estoque e atualiza o custo médio.{resumo.faltam ? ` Os ${resumo.faltam} que faltaram vão para uma lista nova.` : ""}</p>
        {!base ? <p className="mt-4 flex items-center gap-2 text-hf-muted"><Loader2 size={16} className="animate-spin" /> Carregando…</p> : (
          <div className="mt-4 space-y-3">
            <label className="block text-[13px] font-medium text-hf-muted">Onde comprou (opcional)
              <select value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} className="mt-1 h-12 w-full rounded-xl border border-hf-border bg-white px-3 text-[16px]">
                <option value="">Não informar</option>
                {(base.fornecedores || []).filter((f) => f.ativo !== false && (!f.unidade_id || f.unidade_id === unidadeId)).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
            </label>
            <div>
              <p className="text-[13px] font-medium text-hf-muted">Como pagou</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {FORMAS_PAGAMENTO.filter((f) => ["pix", "dinheiro", "cartao_debito", "cartao_credito", "boleto", "a_prazo"].includes(f.codigo)).map((f) => (
                  <button key={f.codigo} type="button" onClick={() => setForma(f.codigo)} aria-pressed={forma === f.codigo}
                    className={`min-h-[44px] rounded-full px-4 text-[14px] font-medium ${forma === f.codigo ? "bg-hf-menu text-white" : "border border-hf-border bg-white text-hf-text"}`}>{f.rotulo}</button>
                ))}
              </div>
            </div>
            <label className="flex min-h-[44px] items-center gap-3 text-[15px] text-hf-text">
              <input type="checkbox" checked={gerarConta} onChange={(e) => setGerarConta(e.target.checked)} className="h-5 w-5" /> Lançar na conta a pagar
            </label>
            {gerarConta && (
              <label className="block text-[13px] font-medium text-hf-muted">Vencimento
                <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} className="mt-1 h-12 w-full rounded-xl border border-hf-border bg-white px-3 text-[16px]" />
              </label>
            )}
            {erro && <p role="alert" className="rounded-xl bg-hf-danger/10 px-3 py-2 text-[14px] text-hf-danger">{erro}</p>}
            <button type="button" onClick={confirmar} disabled={enviando}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-hf-menu text-[16px] font-semibold text-white disabled:opacity-60">
              {enviando ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Lançar a compra
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CartaoLista({ lista, insumoPorId, nomeUsuario, onMudou, onAviso }) {
  const [aberto, setAberto] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [finalizar, setFinalizar] = useState(false);
  const { dia, data } = dataDaLista(lista.data);
  const r = resumoDaLista(lista.itens);
  const itens = [...(lista.itens || [])].sort((a, b) => Number(a.comprado) - Number(b.comprado));

  const comprei = async (item, qtd, valor) => {
    const insumo = insumoPorId.get(item.insumo_id);
    const m = marcarComprado(item, insumo, { qtd, valor, quem: nomeUsuario });
    if (m.erro) { onAviso(m.erro); return; }
    setSalvando(true);
    const res = await alterarItensDaLista(lista.id, (atuais) => atuais.map((i) => (i.insumo_id === item.insumo_id ? m.item : i)));
    let txt = `${item.nome}: comprado.`;
    if (!res.error && m.atualizarCadastro && insumo) {
      const p = await atualizarPrecoDoProduto(insumo.id, m.atualizarCadastro);
      const varia = m.item.variacao_pct;
      txt = p.error ? `${item.nome}: comprado, mas o preço do produto não atualizou (${p.error}).`
        : `${item.nome}: ${brl(valor / qtd)} por ${item.rotulo}${varia != null ? ` (${pct(varia)})` : ""}. Preço e fichas atualizados.`;
    }
    setSalvando(false);
    if (res.error) { onAviso(`Não marcou: ${res.error}`); return; }
    setAberto(null);
    onAviso(txt);
    onMudou(res.data);
  };
  const desfazer = async (item) => {
    setSalvando(true);
    const res = await alterarItensDaLista(lista.id, (atuais) => atuais.map((i) => (i.insumo_id === item.insumo_id ? desmarcar(i) : i)));
    setSalvando(false);
    if (res.error) onAviso(res.error); else onMudou(res.data);
  };
  const apagar = async () => {
    if (!window.confirm("Apagar esta lista? Ela some do histórico.")) return;
    const res = await apagarListaCompras(lista.id);
    if (res.error) onAviso(res.error); else onMudou(null, lista.id);
  };

  return (
    <section className="overflow-hidden rounded-3xl border border-hf-border bg-hf-surface">
      <div className="border-b border-hf-border px-4 py-4">
        <p className="text-[28px] font-bold leading-tight text-hf-text">{dia}</p>
        <p className="text-[20px] font-semibold text-hf-text-2">{data}</p>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-hf-muted">
          <span className="rounded-full bg-hf-elevated px-3 py-1 font-semibold text-hf-text">{rotuloSetor(lista.setor)}</span>
          {r.comprados} de {r.total} comprados · gasto {brl(r.gasto)}
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-hf-elevated"><div className="h-full bg-hf-success" style={{ width: `${r.total ? (r.comprados / r.total) * 100 : 0}%` }} /></div>
      </div>
      <ul className="divide-y divide-hf-border">
        {itens.map((i) => aberto === i.insumo_id ? (
          <li key={i.insumo_id} className="p-2"><Comprei item={i} salvando={salvando} onFechar={() => setAberto(null)} onConfirmar={(q, v) => comprei(i, q, v)} /></li>
        ) : (
          <li key={i.insumo_id} className={`flex items-center gap-3 px-4 py-3 ${i.comprado ? "bg-hf-success/5" : ""}`}>
            <button type="button" onClick={() => setAberto(i.insumo_id)} aria-label={i.comprado ? `Corrigir ${i.nome}` : `Marcar ${i.nome} como comprado`}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 ${i.comprado ? "border-hf-success bg-hf-success text-white" : "border-hf-border-strong bg-white"}`}>
              {i.comprado && <Check size={18} />}
            </button>
            <button type="button" onClick={() => setAberto(i.insumo_id)} className="min-w-0 flex-1 text-left">
              <span className={`block text-[18px] font-semibold ${i.comprado ? "text-hf-text-2" : "text-hf-text"}`}>{i.nome}</span>
              {i.comprado ? (
                <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-hf-text-2">
                  comprou {qtdTxt(i.qtd_comprada, i.rotulo)} · {brl(i.valor_pago)} · {brl(i.valor_pago / i.qtd_comprada)}/{i.rotulo}
                  {i.variacao_pct != null && i.variacao_pct !== 0 && (
                    <span className={`inline-flex items-center font-semibold ${i.variacao_pct > 0 ? "text-hf-danger" : "text-hf-success"}`}>
                      {i.variacao_pct > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{pct(i.variacao_pct)}{i.preco_antes != null ? ` (era ${brl(i.preco_antes)})` : ""}
                    </span>
                  )}
                </span>
              ) : <span className="block text-[15px] text-hf-text-2">{qtdTxt(i.qtd, i.rotulo)}</span>}
            </button>
            {i.comprado && (
              <button type="button" onClick={() => desfazer(i)} disabled={salvando} aria-label={`Desfazer ${i.nome}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-hf-muted"><Undo2 size={18} /></button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 border-t border-hf-border p-3">
        {r.comprados > 0 && (
          <button type="button" onClick={() => setFinalizar(true)} className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-full bg-hf-menu px-5 text-[16px] font-semibold text-white">
            <ShoppingCart size={18} /> Finalizar compra
          </button>
        )}
        {r.comprados === 0 && (
          <button type="button" onClick={apagar} className="flex min-h-[48px] items-center gap-2 rounded-full border border-hf-border px-4 text-[14px] text-hf-danger"><Trash2 size={16} /> Apagar lista</button>
        )}
      </div>
      {finalizar && (
        <Finalizar lista={lista} unidadeId={lista.unidade_id} insumoPorId={insumoPorId} onFechar={() => setFinalizar(false)}
          onFeito={(t) => { setFinalizar(false); onAviso(t); onMudou(null, null, true); }} />
      )}
    </section>
  );
}

function Historico({ listas, hoje }) {
  const [aberta, setAberta] = useState(null);
  const mais = useMemo(() => comprasPorProduto(listas, hoje, 30), [listas, hoje]);
  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
        <h2 className="px-4 pb-1 pt-3 text-[16px] font-semibold text-hf-text">O que mais compramos · últimos 30 dias</h2>
        <p className="px-4 pb-2 text-[13px] text-hf-muted">Comparado com os 30 dias anteriores.</p>
        {!mais.length ? <p className="px-4 pb-4 text-[14px] text-hf-muted">DADOS INSUFICIENTES: ainda não há listas salvas nestes 30 dias.</p> : (
          <ul className="divide-y divide-hf-border">
            {mais.slice(0, 15).map((p) => (
              <li key={`${p.insumo_id}${p.rotulo}`} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-hf-text">{p.nome}</span>
                  <span className="block text-[12px] text-hf-muted">{p.vezes} {p.vezes === 1 ? "lista" : "listas"}{p.gasto ? ` · gasto ${brl(p.gasto)}` : ""}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[15px] font-bold tabular-nums text-hf-text">{qtdTxt(p.atual, p.rotulo)}</span>
                  <span className={`block text-[12px] font-semibold ${p.variacao_pct == null ? "text-hf-muted" : p.variacao_pct > 0 ? "text-hf-warning" : "text-hf-success"}`}>
                    {p.variacao_pct == null ? "sem comparação" : `${pct(p.variacao_pct)} vs. antes`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
        <h2 className="px-4 py-3 text-[16px] font-semibold text-hf-text">Listas salvas</h2>
        {!listas.length ? <p className="px-4 pb-4 text-[14px] text-hf-muted">Nenhuma lista salva ainda.</p> : (
          <ul className="divide-y divide-hf-border">
            {listas.map((l) => {
              const r = resumoDaLista(l.itens); const d = dataDaLista(l.data);
              return (
                <li key={l.id}>
                  <button type="button" onClick={() => setAberta(aberta === l.id ? null : l.id)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-hf-text">{d.dia}, {d.data}</span>
                      <span className="block text-[12px] text-hf-muted">{rotuloSetor(l.setor)} · {r.total} itens · {l.status === "finalizada" ? `comprada${l.local_nome ? ` em ${l.local_nome}` : ""}` : "aberta"}</span>
                    </span>
                    <span className="shrink-0 text-[15px] font-semibold tabular-nums text-hf-text">{r.gasto ? brl(r.gasto) : "—"}</span>
                    <ChevronDown size={18} className={`shrink-0 text-hf-muted transition-transform ${aberta === l.id ? "rotate-180" : ""}`} />
                  </button>
                  {aberta === l.id && (
                    <ul className="space-y-1 bg-hf-elevated px-4 py-2 text-[14px] text-hf-text-2">
                      {(l.itens || []).map((i) => (
                        <li key={i.insumo_id} className="flex justify-between gap-2">
                          <span className="truncate">{i.comprado ? "✓ " : ""}{i.nome}</span>
                          <span className="shrink-0 tabular-nums">{i.comprado ? `${qtdTxt(i.qtd_comprada, i.rotulo)} · ${brl(i.valor_pago)}` : qtdTxt(i.qtd, i.rotulo)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Conteudo() {
  const { unidades, unidadeAtiva, sessao } = useERP();
  const params = useSearchParams();
  // Cada setor compra separado (dono, 01/12/2026): cozinha, bar, delivery e eventos.
  const setoresDisponiveis = useMemo(() => SETORES.filter((s) => unidadeDoSetor(s.id, unidades, unidadeAtiva)), [unidades, unidadeAtiva]);
  const [setor, setSetor] = useState(params.get("setor") || "cozinha");
  const [aba, setAba] = useState("comprar");
  const [listas, setListas] = useState([]);
  const [insumos, setInsumos] = useState(new Map());
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const hoje = dataSP(new Date());
  const ids = useMemo(() => [...new Set(SETORES.map((s) => unidadeDoSetor(s.id, unidades, unidadeAtiva)).filter(Boolean))], [unidades, unidadeAtiva]);

  const carregar = useCallback(async () => {
    if (!ids.length) { setCarregando(false); return; }
    const [rl, ...ri] = await Promise.all([fetchListasCompras(ids, { limite: 300 }), ...ids.map((u) => fetchInsumos(u))]);
    setListas(rl.data || []);
    setInsumos(new Map(ri.flatMap((r) => r.data || []).map((i) => [i.id, i])));
    setErro(rl.error || "");
    setCarregando(false);
  }, [ids]);
  useEffect(() => { carregar(); }, [carregar]);

  const avisar = (t) => { setAviso(t); setTimeout(() => setAviso(""), 7000); };
  const doSetor = listas.filter((l) => l.setor === setor);
  const abertas = doSetor.filter((l) => l.status === "aberta");
  const abertasPorSetor = (id) => listas.filter((l) => l.setor === id && l.status === "aberta").length;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-2">
      <CabecalhoTela titulo="O que comprar" subtitulo="Marque o que comprou, com a quantidade e o valor" embutido>
        <Link href={`/dashboard/operacao/listas-de-compras?setor=${setor}`} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-hf-menu px-4 text-[14px] font-semibold text-white"><Plus size={17} /> Nova lista</Link>
      </CabecalhoTela>
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {setoresDisponiveis.map((s) => (
          <button key={s.id} type="button" onClick={() => setSetor(s.id)} aria-pressed={setor === s.id}
            className={`min-h-[44px] shrink-0 rounded-full px-5 text-[15px] font-semibold ${setor === s.id ? "bg-hf-menu text-white" : "border border-hf-border bg-hf-surface text-hf-text"}`}>
            {s.rotulo}{abertasPorSetor(s.id) ? ` (${abertasPorSetor(s.id)})` : ""}
          </button>
        ))}
      </div>
      <div role="tablist" className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-hf-elevated p-1">
        {[["comprar", `Para comprar${abertas.length ? ` (${abertas.length})` : ""}`], ["historico", "Histórico"]].map(([id, rot]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
            className={`min-h-[44px] rounded-full text-[15px] font-semibold ${aba === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>{rot}</button>
        ))}
      </div>
      {erro && <p role="alert" className="mb-3 rounded-2xl bg-hf-danger/10 px-4 py-3 text-[14px] text-hf-danger">{erro}</p>}
      {carregando ? (
        <p className="flex items-center gap-2 py-6 text-[15px] text-hf-muted"><Loader2 size={18} className="animate-spin" /> Carregando as listas…</p>
      ) : aba === "historico" ? (
        <Historico listas={doSetor} hoje={hoje} />
      ) : !abertas.length ? (
        <div className="rounded-3xl border border-dashed border-hf-border p-8 text-center">
          <p className="text-[17px] font-semibold text-hf-text">Nenhuma lista de {rotuloSetor(setor).toLowerCase()} para comprar.</p>
          <Link href={`/dashboard/operacao/listas-de-compras?setor=${setor}`} className="mt-3 inline-flex min-h-[48px] items-center gap-2 rounded-full bg-hf-menu px-5 text-[15px] font-semibold text-white"><Plus size={17} /> Fazer a lista</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {abertas.map((l) => (
            <CartaoLista key={l.id} lista={l} insumoPorId={insumos} nomeUsuario={sessao?.nome || ""} onAviso={avisar}
              onMudou={(nova, apagadaId, recarregar) => {
                if (recarregar) { carregar(); return; }
                setListas((xs) => (apagadaId ? xs.filter((x) => x.id !== apagadaId) : xs.map((x) => (x.id === nova?.id ? nova : x))));
                if (nova) carregar();
              }} />
          ))}
        </div>
      )}
      {aviso && <p role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-xl rounded-2xl bg-hf-menu px-4 py-3 text-[15px] font-semibold text-white shadow-lg">{aviso}</p>}
    </div>
  );
}

export default function OQueComprarPage() {
  return <Suspense fallback={null}><Conteudo /></Suspense>;
}
