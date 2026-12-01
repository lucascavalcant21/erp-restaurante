"use client";

// CMV pelo consumo, semana a semana e mês a mês, desde 01/12/2026 (dono:
// "compras dão entrada, a retirada do funcionário já cria meu CMV real").
// Regras em app/lib/cmv-consumo.mjs.

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { supabase, isSupabaseReady } from "../../lib/supabase";
import { faturamentoDaJanela } from "../../lib/cmv-real.mjs";
import { INICIO_CMV_CONSUMO, apurarConsumo, cmvPct, periodos } from "../../lib/cmv-consumo.mjs";

const brl = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pctTxt = (v) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export default function CmvPorConsumo({ unidadeId, hoje, insumoPorId, fonteFaturamento }) {
  const [tipo, setTipo] = useState("semana");
  const [movs, setMovs] = useState(null);
  const [slugs, setSlugs] = useState(new Map());
  const [precos, setPrecos] = useState(new Map());
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState(null);

  useEffect(() => {
    if (!isSupabaseReady() || !unidadeId) return undefined;
    let vivo = true;
    (async () => {
      const [e, m, ins] = await Promise.all([
        supabase.from("estoques").select("id, slug").eq("unidade_id", unidadeId),
        supabase.from("estoque_movimentacoes_multi").select("id, tipo, motivo, quantidade, unidade_medida, valor_total, insumo_id, estoque_id, data_movimento")
          .eq("unidade_id", unidadeId).gte("data_movimento", `${INICIO_CMV_CONSUMO}T03:00:00Z`).order("data_movimento", { ascending: false }).limit(10000),
        supabase.from("insumos").select("id, nome, unidade_medida, custo_unitario").eq("unidade_id", unidadeId),
      ]);
      if (!vivo) return;
      setErro(e.error?.message || m.error?.message || "");
      setSlugs(new Map((e.data || []).map((x) => [x.id, x.slug])));
      setPrecos(new Map((ins.data || []).map((i) => [i.id, i])));
      setMovs(m.data || []);
    })();
    return () => { vivo = false; };
  }, [unidadeId]);

  const nomes = useMemo(() => new Map([...(insumoPorId || new Map()).values()].map((i) => [i.id, i.nome])), [insumoPorId]);
  const linhas = useMemo(() => (movs ? periodos(tipo, hoje).map((p) => {
    const a = apurarConsumo(p, movs, { slugPorEstoque: slugs, nomePorInsumo: nomes, insumoPorId: precos });
    const fat = faturamentoDaJanela(p.de, p.ateExcl, fonteFaturamento);
    return { ...a, faturamento: fat, pct: cmvPct(a.consumo, fat) };
  }) : []), [movs, tipo, hoje, slugs, nomes, fonteFaturamento]);

  return (
    <section className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-hf-border bg-hf-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <div>
            <h2 className="text-[17px] font-semibold text-hf-text">CMV pelo consumo</h2>
            <p className="text-[13px] text-hf-muted">Retiradas do estoque pelo custo médio, desde 01/12/2026. Compras = o que entrou no estoque.</p>
          </div>
          <div className="flex gap-1 rounded-full bg-hf-elevated p-1">
            {[["semana", "Semanal"], ["mes", "Mensal"]].map(([id, rot]) => (
              <button key={id} type="button" onClick={() => setTipo(id)} aria-pressed={tipo === id}
                className={`min-h-[40px] rounded-full px-4 text-[14px] font-semibold ${tipo === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>{rot}</button>
            ))}
          </div>
        </div>
        {erro && <p className="mx-4 mt-3 rounded-xl bg-hf-danger/10 px-3 py-2 text-[14px] text-hf-danger">Não consegui ler o estoque: {erro}</p>}
        {movs === null ? (
          <p className="flex items-center gap-2 px-4 py-6 text-[14px] text-hf-muted"><Loader2 size={16} className="animate-spin" /> Somando as retiradas…</p>
        ) : (
          <ul className="mt-3 divide-y divide-hf-border border-t border-hf-border">
            {linhas.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => setAberto(aberto === l.id ? null : l.id)} className="grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-4 py-3 text-left sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto]">
                  <span className="font-semibold text-hf-text">
                    {l.rotulo}{l.emAndamento && <span className="ml-2 rounded-full bg-hf-elevated px-2 py-0.5 text-[11px] font-semibold text-hf-muted">em andamento</span>}
                  </span>
                  <span className="text-right text-[15px] font-bold tabular-nums text-hf-text sm:text-left">
                    {l.retiradas === 0 ? "DADOS INSUFICIENTES" : `${brl(l.consumo)}${l.parcial ? "*" : ""}`}
                    <span className="block text-[12px] font-normal text-hf-muted">CMV (retiradas)</span>
                  </span>
                  <span className="text-[14px] tabular-nums text-hf-text-2">{brl(l.compras)}<span className="block text-[12px] text-hf-muted">compras</span></span>
                  <span className="text-[14px] tabular-nums text-hf-text-2">{l.pct.valor != null ? pctTxt(l.pct.valor) : "NÃO APURADO"}<span className="block text-[12px] text-hf-muted">CMV %</span></span>
                  <ChevronDown size={18} className={`hidden self-center text-hf-muted transition-transform sm:block ${aberto === l.id ? "rotate-180" : ""}`} />
                </button>
                {aberto === l.id && (
                  <div className="space-y-2 bg-hf-elevated px-4 py-3 text-[14px] text-hf-text-2">
                    {l.retiradas === 0 && <p>Nenhuma retirada registrada neste período: sem retirada no sistema, não há como saber o consumo.</p>}
                    {l.estimado > 0 && <p>Destes, <b className="text-hf-text">{brl(l.estimado)}</b> são ESTIMATIVA pelo preço do cadastro (produto que ainda não entrou por compra, sem custo médio).</p>}
                    {l.perdas > 0 && <p>Perdas, vencidos e quebras dentro do CMV: <b className="text-hf-text">{brl(l.perdas)}</b></p>}
                    {l.ajustes !== 0 && <p>Ajustes autorizados (fora do total): {brl(l.ajustes)}</p>}
                    {l.parcial && <p className="text-hf-warning">* Parcial: {l.semCusto.length} produto(s) retirado(s) sem custo cadastrado ({l.semCusto.slice(0, 6).join(", ")}{l.semCusto.length > 6 ? "…" : ""}). DADOS INSUFICIENTES para eles.</p>}
                    {l.pct.valor == null && <p>CMV %: {l.pct.motivo}</p>}
                    {l.porProduto.length > 0 && (
                      <div>
                        <p className="font-semibold text-hf-text">O que mais pesou</p>
                        <ul className="mt-1 space-y-0.5">
                          {l.porProduto.slice(0, 8).map((p) => <li key={p.nome} className="flex justify-between gap-2"><span className="truncate">{p.nome}</span><span className="shrink-0 tabular-nums">{brl(p.valor)}</span></li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="px-4 py-3 text-[12px] text-hf-muted">Só entra o que foi retirado no sistema. O estoque das bases fica de fora (a base é feita com ingredientes já retirados). Para conferir o que não foi registrado, use o CMV por inventário abaixo.</p>
      </div>
    </section>
  );
}
