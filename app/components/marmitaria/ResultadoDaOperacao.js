"use client";

// A operação funcionando (dono, 28/11/2026): hoje deu lucro, prejuízo ou ponto
// de equilíbrio? Quantas marmitas pagam o dia? E o mês e o ano: quantos dias em
// cada situação e quanto sobrou no fim. Contas em resultado-diario.mjs.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMarmitaria } from "./contexto";
import { Abas, Secao, brl } from "./ui";
import { fetchVendas } from "../../lib/marmitaria/dados";
import { diagnosticoDoPeriodo, margemMediaPorMarmita, pontoDeEquilibrioDoDia, porMes, resultadoDosDias } from "../../lib/marmitaria/resultado-diario.mjs";

const hojeIso = () => new Date().toLocaleDateString("sv-SE");
const ROTULO = { lucro: "Lucro", prejuizo: "Prejuízo", empate: "Ponto de equilíbrio", incompleto: "Conta incompleta" };
const COR = { lucro: "bg-hf-success", prejuizo: "bg-hf-danger", empate: "bg-hf-warning", incompleto: "bg-hf-muted" };
const TEXTO = { lucro: "text-hf-success", prejuizo: "text-hf-danger", empate: "text-hf-warning", incompleto: "text-hf-text-2" };
const mesTxt = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

export default function ResultadoDaOperacao({ doMes, versao = 0 }) {
  const { unidadeId, custos } = useMarmitaria();
  const [visao, setVisao] = useState("mes");
  const [vendasAno, setVendasAno] = useState(null);
  const hoje = hojeIso();
  const ano = hoje.slice(0, 4);

  useEffect(() => {
    if (visao !== "ano" || !unidadeId) return;
    let vivo = true;
    fetchVendas(unidadeId, `${ano}-01-01`, hoje).then((r) => { if (vivo) setVendasAno(r.data || []); });
    return () => { vivo = false; };
  }, [visao, unidadeId, ano, hoje, versao]);

  const custoPorFicha = useMemo(() => new Map([...custos.entries()].filter(([, c]) => c.completo).map(([id, c]) => [id, c.total])), [custos]);
  const entrada = (vendas) => ({
    vendas, custoPorFicha, recibos: doMes?.recibos || [], variaveisPorMarmita: doMes?.variaveisPorMarmita || 0,
    fixosMes: doMes ? doMes.fixosContasMes + doMes.contratadosMes : null, diasOperacao: doMes?.diasOperacao || 0,
  });
  const mes = useMemo(() => (doMes ? resultadoDosDias(entrada(doMes.vendas || [])) : null), [doMes, custoPorFicha]); // eslint-disable-line react-hooks/exhaustive-deps
  const doAno = useMemo(() => {
    if (!doMes || !vendasAno) return null;
    const r = resultadoDosDias({ ...entrada(vendasAno), recibos: (doMes.recibos || []).filter((x) => String(x.data_trabalho || "").startsWith(ano)) });
    return porMes(r.dias);
  }, [doMes, vendasAno, custoPorFicha, ano]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!doMes || !mes) return null;
  const diasDoMes = mes.dias.filter((d) => d.data.slice(0, 7) === hoje.slice(0, 7) && d.data <= hoje);
  const dHoje = diasDoMes.find((d) => d.data === hoje) || null;
  const margem = margemMediaPorMarmita(diasDoMes.length ? diasDoMes : mes.dias);
  const pe = pontoDeEquilibrioDoDia({ hoje: dHoje, margemPorMarmita: margem, fixosDia: mes.fixosDia || 0, extrasHoje: dHoje?.extras || 0 });
  const diag = diagnosticoDoPeriodo(diasDoMes, { diasOperacao: doMes.diasOperacao });
  const faltaConfig = !mes.temFixos;

  return (
    <Secao titulo="Resultado da operação" subtitulo="Lucro, prejuízo ou ponto de equilíbrio, dia a dia, com as vendas e os custos lançados.">
      {faltaConfig && (
        <p className="mb-3 rounded-xl border border-hf-warning/40 bg-hf-warning/10 p-3 text-sm text-hf-text">
          Falta informar os dias de operação e os custos fixos para dividir o custo por dia.{" "}
          <Link href="/dashboard/marmitaria/configuracoes/custos" className="font-bold underline">Preencher custos</Link>
        </p>
      )}

      {/* Hoje */}
      <div className="rounded-2xl bg-hf-menu p-4 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-white/70">Hoje</p>
            <p className="mt-1 text-3xl font-bold tabular-nums">{dHoje ? brl(dHoje.resultado) : "Sem movimento"}</p>
          </div>
          {dHoje && <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold text-white ${COR[dHoje.status]}`}>{dHoje.semVenda ? "Sem venda lançada" : ROTULO[dHoje.status]}</span>}
        </div>
        {dHoje ? (
          <div className="mt-3 space-y-0.5 border-t border-white/15 pt-3 text-xs">
            {[["Vendas", dHoje.receita, `${dHoje.marmitas} marmitas`], ["− Taxas dos apps e imposto", dHoje.taxas], ["− Custo das marmitas", dHoje.cmv], ["− Custos por marmita", dHoje.variaveis],
              ["− Extras de hoje (recibos)", dHoje.extras], ["− Contas e equipe do dia", dHoje.fixos]].filter(([, v], i) => i === 0 || v > 0).map(([rot, v, extra]) => (
              <div key={rot} className="flex justify-between gap-3"><span className="text-white/75">{rot}{extra ? ` · ${extra}` : ""}</span><span className="tabular-nums">{brl(v)}</span></div>
            ))}
            {dHoje.semCusto > 0 && <p className="text-white/80">{dHoje.semCusto} marmita(s) sem custo na ficha: o resultado está otimista.</p>}
          </div>
        ) : <p className="mt-2 text-sm text-white/75">Nenhuma venda nem recibo de extra lançado hoje.</p>}
        <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-sm">
          {pe.status !== "OK" ? pe.motivo
            : pe.faltam > 0 ? <>Para pagar o dia ({brl(pe.custoDia)}): <b>{pe.marmitasParaEmpatar} marmitas</b>. Faltam <b>{pe.faltam}</b>. A partir daí, cada marmita deixa {brl(pe.margemPorMarmita)} de lucro.</>
              : <>O dia já está pago ({pe.marmitasParaEmpatar} marmitas pagam {brl(pe.custoDia)}). Cada marmita a mais deixa {brl(pe.margemPorMarmita)} de lucro.</>}
        </p>
      </div>

      <div className="mt-3"><Abas abas={[{ id: "mes", rotulo: "Este mês" }, { id: "ano", rotulo: `Ano de ${ano}` }]} valor={visao} onChange={setVisao} /></div>

      {visao === "mes" ? (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["lucro", "no lucro"], ["prejuizo", "no vermelho"], ["empate", "no equilíbrio"]].map(([k, rot]) => (
              <div key={k} className="rounded-xl border border-hf-border bg-hf-surface p-2">
                <p className={`text-2xl font-black tabular-nums ${TEXTO[k]}`}>{diag[k]}</p>
                <p className="text-xs text-hf-muted">dias {rot}</p>
              </div>
            ))}
          </div>
          {diag.incompleto > 0 && <p className="text-xs text-hf-muted">{diag.incompleto} {diag.incompleto === 1 ? "dia ficou" : "dias ficaram"} de fora: falta custo na ficha ou os custos fixos.</p>}
          {diasDoMes.length > 0 && (
            <div className="flex flex-wrap gap-1" aria-label="Dias do mês">
              {diasDoMes.map((d) => (
                <span key={d.data} title={`${d.data.slice(8)}: ${brl(d.resultado)}`} className={`grid h-8 w-8 place-items-center rounded-lg text-[11px] font-bold text-white ${COR[d.status]}`}>{Number(d.data.slice(8))}</span>
              ))}
            </div>
          )}
          <div className="rounded-xl border border-hf-border bg-hf-surface p-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold text-hf-text">Resultado de {mesTxt(hoje.slice(0, 7))} até hoje</p>
              <p className={`text-lg font-black tabular-nums ${diag.status ? TEXTO[diag.status] : "text-hf-text"}`}>{diag.dias ? brl(diag.resultado) : "—"}</p>
            </div>
            <p className="mt-1 text-xs text-hf-muted">
              {diag.dias ? `${diag.marmitas} marmitas, ${brl(diag.receita)} em vendas, em ${diag.dias} dias com movimento.` : "Nenhum dia com movimento ainda."}
              {diag.previsaoMes !== null ? ` Se o ritmo continuar, o mês fecha em ${brl(diag.previsaoMes)} (PROJEÇÃO).` : ""}
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {!doAno ? <p className="text-sm text-hf-muted">Carregando o ano…</p> : !doAno.length ? <p className="text-sm text-hf-muted">Nenhum dia com movimento em {ano}.</p> : (
            <>
              {doAno.map((m) => (
                <div key={m.mes} className="flex items-center justify-between gap-3 rounded-xl border border-hf-border bg-hf-surface p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold capitalize text-hf-text">{mesTxt(m.mes)}</p>
                    <p className="text-xs text-hf-muted"><span className="text-hf-success">{m.lucro} no lucro</span> · <span className="text-hf-danger">{m.prejuizo} no vermelho</span> · {m.empate} no equilíbrio</p>
                  </div>
                  <p className={`shrink-0 text-base font-black tabular-nums ${m.status ? TEXTO[m.status] : ""}`}>{brl(m.resultado)}</p>
                </div>
              ))}
              {(() => { const total = doAno.reduce((s, m) => s + m.resultado, 0); return (
                <p className="text-sm font-semibold text-hf-text">No ano: <span className={total >= 0 ? "text-hf-success" : "text-hf-danger"}>{brl(total)}</span> · {doAno.reduce((s, m) => s + m.lucro, 0)} dias no lucro, {doAno.reduce((s, m) => s + m.prejuizo, 0)} no vermelho, {doAno.reduce((s, m) => s + m.empate, 0)} no equilíbrio.</p>
              ); })()}
              <p className="text-xs text-hf-muted">Contas e equipe do mês atual valem para os meses anteriores (ESTIMATIVA).</p>
            </>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-hf-muted">Vendas e recibos: REAL. Custo das marmitas pela ficha e contas divididas pelos dias de operação: ESTIMATIVA. Dia sem venda e sem recibo não conta.</p>
    </Secao>
  );
}
