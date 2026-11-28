"use client";

// Resultado de cada dia, do mês e do ano de um negócio (dono, 28/11/2026:
// "esse controle diário, semanal, mensal e anual tem que servir para tudo").
// Só mostra: as contas vêm de resultadoDosDias (resultado-diario.mjs).

import { useState } from "react";
import Link from "next/link";
import { diagnosticoDoPeriodo, porMes } from "../../lib/marmitaria/resultado-diario.mjs";

const brl = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const ROTULO = { lucro: "Lucro", prejuizo: "Prejuízo", empate: "Ponto de equilíbrio", incompleto: "Conta incompleta" };
const COR = { lucro: "bg-hf-success", prejuizo: "bg-hf-danger", empate: "bg-hf-warning", incompleto: "bg-hf-muted" };
const TEXTO = { lucro: "text-hf-success", prejuizo: "text-hf-danger", empate: "text-hf-warning", incompleto: "text-hf-text-2" };
const mesTxt = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const diaTxt = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });

/**
 * r: saída de resultadoDosDias (dias do ano inteiro). linhas: rótulos das
 * linhas do dia. aviso: { texto, href, link } quando falta dado. vazio: texto
 * quando não há movimento, com o link para lançar.
 */
export default function ResultadoDosDias({ titulo = "Resultado de cada dia", r, hoje, diasOperacao = 0, linhas = {}, aviso = null, vazio = null }) {
  const [visao, setVisao] = useState("mes");
  if (!r) return null;
  const doMes = r.dias.filter((d) => d.data.slice(0, 7) === hoje.slice(0, 7) && d.data <= hoje);
  const ultimo = doMes.find((d) => d.data === hoje) || doMes[doMes.length - 1] || null;
  const diag = diagnosticoDoPeriodo(doMes, { diasOperacao });
  const ano = porMes(r.dias.filter((d) => d.data.slice(0, 4) === hoje.slice(0, 4) && d.data <= hoje));
  const L = { receita: "Vendas", taxas: "− Taxas e imposto", cmv: "− Custo da mercadoria (CMV)", variaveis: "− Custos por item", extras: "− Extras do dia (recibos)", fixos: "− Contas e equipe do dia", ...linhas };

  return (
    <section className="space-y-3 rounded-2xl border border-hf-border bg-hf-surface p-3">
      <h2 className="text-sm font-semibold text-hf-text">{titulo}</h2>
      {aviso && (
        <p className="rounded-xl border border-hf-warning/40 bg-hf-warning/10 p-3 text-xs text-hf-text">
          {aviso.texto} {aviso.href && <Link href={aviso.href} className="font-bold underline">{aviso.link}</Link>}
        </p>
      )}

      {ultimo ? (
        <div className="rounded-xl bg-hf-elevated p-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-hf-muted">{ultimo.data === hoje ? "Hoje" : `Último dia lançado · ${diaTxt(ultimo.data)}`}</p>
              <p className={`text-2xl font-black tabular-nums ${TEXTO[ultimo.status]}`}>{brl(ultimo.resultado)}</p>
            </div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold text-white ${COR[ultimo.status]}`}>{ultimo.semVenda ? "Sem venda lançada" : ROTULO[ultimo.status]}</span>
          </div>
          <div className="mt-2 space-y-0.5 text-xs">
            {["receita", "taxas", "cmv", "variaveis", "extras", "fixos"].filter((k) => k === "receita" || ultimo[k] > 0).map((k) => (
              <div key={k} className="flex justify-between gap-3"><span className="text-hf-text-2">{L[k]}</span><span className="tabular-nums text-hf-text">{brl(ultimo[k])}</span></div>
            ))}
          </div>
        </div>
      ) : vazio ? <p className="rounded-xl bg-hf-elevated p-3 text-sm text-hf-text-2">{vazio.texto} {vazio.href && <Link href={vazio.href} className="font-bold underline">{vazio.link}</Link>}</p> : null}

      <div className="grid grid-cols-2 gap-1 rounded-full bg-hf-elevated p-1">
        {[["mes", "Este mês"], ["ano", `Ano de ${hoje.slice(0, 4)}`]].map(([id, rot]) => (
          <button key={id} type="button" onClick={() => setVisao(id)} aria-pressed={visao === id}
            className={`min-h-[40px] rounded-full text-sm font-semibold ${visao === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>{rot}</button>
        ))}
      </div>

      {visao === "mes" ? (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["lucro", "no lucro"], ["prejuizo", "no vermelho"], ["empate", "no equilíbrio"]].map(([k, rot]) => (
              <div key={k} className="rounded-xl border border-hf-border p-2">
                <p className={`text-xl font-black tabular-nums ${TEXTO[k]}`}>{diag[k]}</p>
                <p className="text-[11px] text-hf-muted">dias {rot}</p>
              </div>
            ))}
          </div>
          {diag.incompleto > 0 && <p className="text-xs text-hf-muted">{diag.incompleto} {diag.incompleto === 1 ? "dia ficou" : "dias ficaram"} de fora por falta de venda lançada ou de custo.</p>}
          {doMes.length > 0 && (
            <div className="flex flex-wrap gap-1" aria-label="Dias do mês">
              {doMes.map((d) => <span key={d.data} title={`${d.data.slice(8)}: ${brl(d.resultado)}`} className={`grid h-8 w-8 place-items-center rounded-lg text-[11px] font-bold text-white ${COR[d.status]}`}>{Number(d.data.slice(8))}</span>)}
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3 rounded-xl border border-hf-border p-3">
            <p className="text-sm font-semibold capitalize text-hf-text">{mesTxt(hoje.slice(0, 7))}</p>
            <p className={`text-lg font-black tabular-nums ${diag.status ? TEXTO[diag.status] : "text-hf-text"}`}>{diag.dias ? brl(diag.resultado) : "—"}</p>
          </div>
          <p className="text-xs text-hf-muted">
            {diag.dias ? `${brl(diag.receita)} em vendas em ${diag.dias} dias com movimento.` : "Nenhum dia com movimento ainda."}
            {diag.previsaoMes !== null ? ` No ritmo de agora, o mês fecha em ${brl(diag.previsaoMes)} (PROJEÇÃO).` : ""}
          </p>
        </div>
      ) : ano.length ? (
        <div className="space-y-2">
          {ano.map((m) => (
            <div key={m.mes} className="flex items-center justify-between gap-3 rounded-xl border border-hf-border p-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold capitalize text-hf-text">{mesTxt(m.mes)}</p>
                <p className="text-xs text-hf-muted"><span className="text-hf-success">{m.lucro} no lucro</span> · <span className="text-hf-danger">{m.prejuizo} no vermelho</span> · {m.empate} no equilíbrio</p>
              </div>
              <p className={`shrink-0 font-black tabular-nums ${m.status ? TEXTO[m.status] : ""}`}>{brl(m.resultado)}</p>
            </div>
          ))}
          <p className="text-sm font-semibold text-hf-text">No ano: {brl(ano.reduce((s, m) => s + m.resultado, 0))}</p>
        </div>
      ) : <p className="text-sm text-hf-muted">Nenhum dia com movimento neste ano.</p>}
    </section>
  );
}
