"use client";

// ESTOQUE DAS BASES (dono, 23/11/2026): quanto tem pronto de cada base, com
// "Produzi" (entrada) e "Usei / Perdi / Venceu" (retirada). Lê o estoque
// espelho das bases (pre-preparos-cozinha / -bar) e movimenta pelo motor do
// ERP (estoque_movimentar, via registrarMovimentoMulti). Regras em
// app/lib/estoque-bases.mjs.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Loader2, Minus, Plus, Search, X } from "lucide-react";
import CabecalhoTela from "../ui/CabecalhoTela";
import { useERP } from "../../context/ERPContext";
import { usePermission } from "../access-control/PermissionGate";
import { supabase, isSupabaseReady } from "../../lib/supabase";
import { registrarMovimentoMulti } from "../../lib/estoques-multiplos";
import { novaChave } from "../../lib/contas-pagar.mjs";
import { MOTIVOS_BASE, SLUGS_BASES, filtrarBases, lerQuantidade, montarEstoqueBases, nomeSemBase, paraUnidadeDoSaldo, textoSaldo, unidadesDeDigitar } from "../../lib/estoque-bases.mjs";

const pill = (ativo) => `min-h-[44px] shrink-0 rounded-full px-4 text-sm font-bold ${ativo ? "bg-hf-menu text-white" : "border border-hf-border bg-hf-surface text-hf-text-2"}`;

export function Movimentar({ base, onFechar, onFeito, nomeUsuario, tipoInicial = "entrada" }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [motivo, setMotivo] = useState(MOTIVOS_BASE[tipoInicial]?.[0]?.codigo || "producao");
  const unidades = unidadesDeDigitar(base.unidade);
  const [un, setUn] = useState(unidades[0].id);
  const [qtdTxt, setQtdTxt] = useState("");
  const [validade, setValidade] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [chave] = useState(() => novaChave());
  const qtd = lerQuantidade(qtdTxt);
  const fator = unidades.find((u) => u.id === un)?.fator || 1;
  const noSaldo = qtd ? paraUnidadeDoSaldo(qtd, fator) : null;

  async function confirmar() {
    if (!noSaldo) { setErro("Digite a quantidade (ex.: 1,8)."); return; }
    setEnviando(true); setErro("");
    const r = await registrarMovimentoMulti({
      unidadeId: base.unidadeId, estoqueId: base.estoqueId, insumoId: base.insumoId, tipo: tipo === "entrada" ? "entrada" : "saida",
      quantidade: noSaldo, motivo, chave, validade: tipo === "entrada" ? validade || null : null,
      quantidadeInformada: qtd, unidadeInformada: un, usuarioNome: nomeUsuario || "", origem: "movimentacao",
    });
    setEnviando(false);
    if (r?.error) { setErro(r.error); return; }
    onFeito(r.data?.novo_saldo);
  }

  return (
    <div className="space-y-3 rounded-3xl border border-hf-border bg-hf-surface p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1"><p className="text-[17px] font-black text-hf-text">{base.nome}</p><p className="text-[13px] text-hf-muted">Tem agora: <b>{textoSaldo(base.saldo, base.unidade)}</b></p></div>
        <button type="button" aria-label="Fechar" onClick={onFechar} className="grid h-11 w-11 place-items-center rounded-full border border-hf-border"><X size={16} /></button>
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-full bg-hf-elevated p-1">
        {[["entrada", "Entrou", Plus], ["saida", "Saiu", Minus]].map(([id, rot, I]) => (
          <button key={id} type="button" aria-pressed={tipo === id} onClick={() => { setTipo(id); setMotivo(MOTIVOS_BASE[id][0].codigo); }}
            className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-full text-sm font-black ${tipo === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}><I size={15} /> {rot}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">{MOTIVOS_BASE[tipo].map((m) => <button key={m.codigo} type="button" aria-pressed={motivo === m.codigo} onClick={() => setMotivo(m.codigo)} className={pill(motivo === m.codigo)}>{m.rotulo}</button>)}</div>
      <div className="flex items-center gap-2">
        <input autoFocus inputMode="decimal" value={qtdTxt} onChange={(e) => setQtdTxt(e.target.value.replace(/[^\d,.]/g, ""))} placeholder="ex.: 1,8" aria-label="Quantidade"
          className="h-12 min-w-0 flex-1 rounded-full border border-hf-border bg-hf-surface px-4 text-center text-[20px] font-extrabold tabular-nums outline-none focus:border-hf-accent" />
        {unidades.map((u) => <button key={u.id} type="button" aria-pressed={un === u.id} onClick={() => setUn(u.id)} className={pill(un === u.id)}>{u.id}</button>)}
      </div>
      {tipo === "entrada" && (
        <label className="block"><span className="text-[13px] font-medium text-hf-muted">Validade (opcional)</span>
          <input type="date" value={validade} onChange={(e) => setValidade(e.target.value)} className="mt-1 h-12 w-full rounded-full border border-hf-border bg-hf-surface px-4 text-[16px] font-semibold outline-none" />
        </label>
      )}
      {tipo === "saida" && base.saldo > 0 && (
        <button type="button" onClick={() => { setUn(unidades[0].id); setQtdTxt(String(base.saldo).replace(".", ",")); }}
          className="min-h-[44px] text-[14px] font-semibold text-hf-text-2 underline">Acabou: dar baixa em tudo ({textoSaldo(base.saldo, base.unidade)})</button>
      )}
      {noSaldo && fator !== 1 && <p className="text-[13px] text-hf-muted">= {textoSaldo(noSaldo, base.unidade)} no estoque</p>}
      {erro && <p role="alert" className="text-[14px] font-semibold text-hf-danger">{erro}</p>}
      <button type="button" onClick={confirmar} disabled={enviando || !noSaldo} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-hf-menu text-[15px] font-black text-white disabled:opacity-50">
        {enviando ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Confirmar
      </button>
    </div>
  );
}

export default function EstoqueBases() {
  const { unidadeAtiva, sessao } = useERP();
  const podeMexer = usePermission("cozinha.base_stock.create");
  const [estoques, setEstoques] = useState([]);
  const [linhas, setLinhas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [setor, setSetor] = useState("todos");
  // Cozinha é só cozinha e bar só bar (dono, 24/11/2026): vindo da área
  // (?dept=cozinha ou ?dept=bar), a tela fica travada no setor, sem as pílulas.
  const [setorTravado, setSetorTravado] = useState(null);
  useEffect(() => {
    try {
      const d = new URLSearchParams(window.location.search).get("dept");
      if (d === "cozinha" || d === "bar") { setSetorTravado(d); setSetor(d); }
    } catch { /* segue */ }
  }, []);
  const [busca, setBusca] = useState("");
  const [abertoId, setAbertoId] = useState(null);
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(async () => {
    if (!isSupabaseReady() || !unidadeAtiva || unidadeAtiva === "todas") { setCarregando(false); return; }
    const { data: est, error: e1 } = await supabase.from("estoques").select("id, slug, nome").eq("unidade_id", unidadeAtiva).in("slug", SLUGS_BASES);
    if (e1) { setErro(e1.message); setCarregando(false); return; }
    const ids = (est || []).map((e) => e.id);
    const { data: its, error: e2 } = ids.length
      ? await supabase.from("estoque_itens").select("id, estoque_id, insumo_id, ficha_tecnica_id, quantidade_atual, local_interno, insumos(nome, unidade_medida)").in("estoque_id", ids)
      : { data: [], error: null };
    setErro(e2?.message || "");
    setEstoques(est || []);
    setLinhas(its || []);
    setCarregando(false);
  }, [unidadeAtiva]);
  useEffect(() => { setCarregando(true); carregar(); }, [carregar]);

  const lista = useMemo(() => montarEstoqueBases(linhas, estoques).map((b) => ({ ...b, unidadeId: unidadeAtiva })), [linhas, estoques, unidadeAtiva]);
  const visiveis = filtrarBases(lista, { setor, busca });
  const temBar = lista.some((b) => b.setor === "bar");
  const prontas = visiveis.filter((b) => b.saldo !== 0);
  const zeradas = visiveis.filter((b) => b.saldo === 0);
  const buscando = !!busca.trim();
  const localDe = (b) => (setorTravado ? b.local : `${b.setor === "bar" ? "Bar" : "Cozinha"}${b.local ? ` · ${b.local}` : ""}`);

  // Uma linha da lista (dono, 01/12/2026: "mude isso" — sem um cartão por
  // base e sem a parede de "0 kg"): nome sem "(base)", quantidade à direita.
  const linha = (b, miudo = false) => abertoId === b.id ? (
    <li key={b.id} className="p-2"><Movimentar base={{ ...b, nome: nomeSemBase(b.nome) }} nomeUsuario={sessao?.nome || sessao?.email || ""} onFechar={() => setAbertoId(null)}
      onFeito={() => { setAbertoId(null); setAviso(`${nomeSemBase(b.nome)}: lançado.`); setTimeout(() => setAviso(""), 3000); carregar(); }} /></li>
  ) : (
    <li key={b.id}>
      <button type="button" disabled={!podeMexer} onClick={() => setAbertoId(b.id)} className={`flex w-full items-center gap-3 px-4 text-left disabled:cursor-default ${miudo ? "min-h-[48px] py-2" : "min-h-[56px] py-2.5"}`}>
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${miudo ? "text-[15px] font-medium text-hf-text-2" : "text-[16px] font-semibold text-hf-text"}`}>{nomeSemBase(b.nome)}</span>
          {!miudo && localDe(b) && <span className="block text-[12px] text-hf-muted">{localDe(b)}</span>}
        </span>
        {miudo
          ? <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-hf-muted"><Plus size={14} /> Lançar</span>
          : <span className={`shrink-0 text-[17px] font-bold tabular-nums ${b.negativo ? "text-hf-danger" : "text-hf-text"}`}>{textoSaldo(b.saldo, b.unidade)}</span>}
      </button>
    </li>
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-5 sm:px-6">
      <CabecalhoTela titulo="Estoque de bases" subtitulo="Quanto tem pronto de cada base" />
      {aviso && <p role="status" className="rounded-full bg-hf-elevated px-4 py-2 text-sm font-bold text-hf-text">{aviso}</p>}
      {erro && <p role="alert" className="rounded-2xl bg-hf-elevated px-4 py-2 text-sm font-bold text-hf-danger">Não consegui carregar: {erro}</p>}
      {!setorTravado && <div className="flex flex-wrap gap-2 pb-1">
        {[["todos", "Todas"], ["cozinha", "Cozinha"], ...(temBar ? [["bar", "Bar"]] : [])].map(([id, rot]) => <button key={id} type="button" onClick={() => setSetor(id)} className={pill(setor === id)}>{rot}</button>)}
      </div>}
      {lista.length > 6 && (
        <label className="flex h-12 items-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4"><Search size={16} className="text-hf-muted" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar base" aria-label="Procurar base" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
        </label>
      )}
      {carregando ? (
        <p className="py-8 text-center font-bold text-hf-text-2"><Loader2 className="mr-2 inline animate-spin" size={18} />Carregando…</p>
      ) : !lista.length ? (
        <div className="rounded-3xl border border-dashed border-hf-border px-4 py-8 text-center">
          <p className="font-black text-hf-text">Nenhuma base no estoque ainda.</p>
          <p className="mt-1 text-sm text-hf-muted">Toda base da Cozinha e do Bar aparece aqui sozinha depois de criada em Bases.</p>
        </div>
      ) : (
        <>
          <section className="overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
            <h2 className="flex items-center gap-1.5 px-4 pb-1 pt-3 text-[15px] font-bold text-hf-text"><Check size={17} className="text-hf-success" /> Pronto agora</h2>
            {prontas.length ? (
              <ul className="divide-y divide-hf-border">{prontas.map((b) => linha(b))}</ul>
            ) : (
              <p className="px-4 pb-4 text-[14px] text-hf-muted">{buscando ? "Nenhuma base pronta com esse nome." : "Nada pronto agora. Quando produzir na Produção do dia, entra aqui sozinho."}</p>
            )}
          </section>

          {zeradas.length > 0 && (
            <details open={buscando} className="group overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
              <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 px-4 text-[15px] font-semibold text-hf-text-2">
                Sem estoque ({zeradas.length})
                <ChevronDown size={18} className="transition-transform group-open:rotate-180" />
              </summary>
              <ul className="divide-y divide-hf-border border-t border-hf-border">{zeradas.map((b) => linha(b, true))}</ul>
            </details>
          )}
          {podeMexer && <p className="px-1 text-[13px] text-hf-muted">Toque numa base para lançar o que entrou ou saiu.</p>}
        </>
      )}
    </div>
  );
}
