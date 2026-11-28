"use client";

// Início dos eventos (dono, 28/11/2026: "mais prático, uma coisa por tela,
// menos textos"): duas ações, quatro números, avisos e os próximos eventos. As contas
// estão em app/lib/eventos-inicio.mjs. Valor sem dado sai "—".

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Calculator, ChevronRight, Plus, Users } from "lucide-react";
import { useERP } from "../../context/ERPContext";
import { supabase } from "../../lib/supabase";
import { canAccessRoute } from "../../lib/permissions-catalog.mjs";
import { faseDaEtapa, normalizarEtapa, rotuloEtapa } from "../../lib/evento-financeiro.mjs";
import { fmtReais } from "../../lib/valor-percentual.mjs";
import { blocoDaData, inicioDosEventos, pagamentoDoEvento, quandoFalta, resultadoDosEventos } from "../../lib/eventos-inicio.mjs";
import { NovoEventoModal } from "./eventos/EventosKanban";
import { contagemDoEvento, eventosEmPreparo, preparativosDoEvento } from "../../lib/evento-preparativos.mjs";

const BASE = "/dashboard/reservas-eventos";
const hojeIso = () => new Date().toLocaleDateString("sv-SE");
const tituloDe = (e) => e?.nome || e?.cliente_nome || "Evento sem nome";

export default function InicioEventos() {
  const { unidadeAtiva, sessao } = useERP();
  const router = useRouter();
  const [eventos, setEventos] = useState(null);
  const [erro, setErro] = useState("");
  const [novo, setNovo] = useState(false);
  const hoje = hojeIso();

  useEffect(() => {
    if (!unidadeAtiva) return;
    let vivo = true;
    supabase.from("eventos").select("*").eq("unidade_id", unidadeAtiva).neq("tipo_evento", "especial")
      .order("data_evento", { ascending: true })
      .then(({ data, error }) => {
        if (!vivo) return;
        setErro(error ? `Não foi possível carregar os eventos: ${error.message}` : "");
        setEventos(error ? [] : data || []);
      });
    return () => { vivo = false; };
  }, [unidadeAtiva]);

  const r = useMemo(() => (eventos ? inicioDosEventos(eventos, hoje) : null), [eventos, hoje]);
  const resultado = useMemo(() => (eventos ? resultadoDosEventos(eventos, hoje) : null), [eventos, hoje]);
  const emPreparo = useMemo(() => (eventos ? eventosEmPreparo(eventos, hoje).slice(0, 5) : []), [eventos, hoje]);
  const pode = (href) => !sessao?.gerenciado || canAccessRoute(sessao, href);

  const pessoasHoje = r ? r.hoje.reduce((t, e) => t + (Number(e.capacidade) || 0), 0) : 0;

  // Uma tela só (dono, 28/11/2026: "uma coisa por tela, sem precisar abaixar,
  // menos texto"): duas ações, quatro números que levam aonde importa, avisos
  // e os próximos eventos em linhas curtas. Agenda e Funil já estão nas abas.
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <button type="button" onClick={() => setNovo(true)} className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-hf-menu px-4 text-base font-bold text-white hover:brightness-110"><Plus size={20} /> Novo evento</button>
        {pode(`${BASE}/rapido`) && <Link href={`${BASE}/rapido`} className="inline-flex min-h-[52px] items-center gap-2 rounded-2xl border border-hf-border bg-hf-surface px-4 text-sm font-bold text-hf-text"><Calculator size={18} /> Simular</Link>}
      </div>

      {erro && <p role="alert" className="rounded-xl border border-hf-danger/30 bg-hf-danger/5 px-3 py-2.5 text-sm text-hf-text">{erro}</p>}

      {!r ? (
        <div className="rounded-2xl border border-hf-border bg-hf-surface p-6 text-sm text-hf-muted">Carregando…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Numero rotulo="Eventos hoje" valor={String(r.hoje.length)} nota={r.hoje.length ? `${pessoasHoje} pessoas` : null} href={`${BASE}/agenda`} />
            <Numero rotulo="Em aberto" valor={String(r.abertos.n)} nota={r.abertos.valor > 0 ? fmtReais(r.abertos.valor) : r.abertos.n ? "sem preço" : null} href={`${BASE}/eventos`} />
            <Numero rotulo="Fechados no mês" valor={String(r.fechadosMes.n)} nota={r.fechadosMes.valor > 0 ? fmtReais(r.fechadosMes.valor) : null} href={`${BASE}/eventos`} />
            <Numero rotulo="A receber" valor={r.aReceber === null ? "—" : fmtReais(r.aReceber)} destaque href={`${BASE}/eventos`} />
          </div>

          {r.atrasados > 0 && (
            <Link href={`${BASE}/eventos`} className="flex min-h-[48px] items-center gap-2 rounded-xl border border-hf-warning/30 bg-hf-warning/5 px-3 text-sm font-semibold text-hf-text">
              <AlertTriangle size={16} className="shrink-0 text-hf-warning" />
              <span className="min-w-0 flex-1">{r.atrasados} com data passada: atualizar etapa</span>
              <ChevronRight size={16} className="shrink-0 text-hf-muted" />
            </Link>
          )}

          {r.hoje.length > 0 && (
            <section className="rounded-2xl border border-hf-border bg-hf-surface px-3">
              {r.hoje.map((e) => (
                <Link key={e.id} href={`${BASE}/eventos/${e.id}`} className="flex min-h-[56px] items-center gap-3 border-b border-hf-border py-2 last:border-0">
                  <span className="rounded-lg bg-hf-menu px-2 py-1 text-xs font-bold text-white">Hoje</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-hf-text">{tituloDe(e)}</span>
                    <span className="block truncate text-xs text-hf-text-2">{[e.hora_inicio && String(e.hora_inicio).slice(0, 5), Number(e.capacidade) > 0 && `${e.capacidade} pessoas`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <ChevronRight size={16} className="text-hf-muted" />
                </Link>
              ))}
            </section>
          )}

          {emPreparo.length > 0 && emPreparo.slice(0, 2).map((e) => <AvisoPreparo key={e.id} e={e} hoje={hoje} />)}

          <section>
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-hf-text">Próximos 30 dias</h2>
              {r.maisProximos > 0 && <Link href={`${BASE}/eventos`} className="text-xs font-bold text-hf-text-2">+{r.maisProximos}</Link>}
            </div>
            {r.proximos.length ? (
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {r.proximos.map((e) => <CartaoProximo key={e.id} e={e} hoje={hoje} />)}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-hf-border bg-hf-surface/60 px-3 py-3 text-sm text-hf-text-2">Nenhum evento marcado.</p>
            )}
          </section>

          {resultado && resultado.ano.eventos > 0 && <ResultadoEventos res={resultado} />}
        </>
      )}

      {novo && (
        <NovoEventoModal onClose={() => setNovo(false)} unidadeAtiva={unidadeAtiva} usuarioId={sessao?.id}
          onSuccess={(id) => { setNovo(false); if (id) router.push(`${BASE}/eventos/${id}`); }} />
      )}
    </div>
  );
}

const COR_URGENCIA = { hoje: "bg-hf-danger", urgente: "bg-hf-danger", semana: "bg-hf-warning", tranquilo: "bg-hf-accent" };

function AvisoPreparo({ e, hoje }) {
  const c = contagemDoEvento(e, hoje);
  const p = preparativosDoEvento(e);
  const href = `${BASE}/eventos/${e.id}`;
  return (
    <div className="rounded-2xl border border-hf-border bg-hf-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-hf-text">{tituloDe(e)}</p>
          <p className="text-xs text-hf-muted">{p.feitos} de {p.total} preparativos prontos</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${c?.urgencia === "tranquilo" ? "bg-hf-elevated text-hf-text" : "bg-hf-danger/10 text-hf-danger"}`}>{c?.texto}</span>
      </div>
      {c && <div className="mt-2 h-2 overflow-hidden rounded-full bg-hf-elevated" aria-hidden="true"><div className={`h-full rounded-full ${COR_URGENCIA[c.urgencia]}`} style={{ width: `${c.pct}%` }} /></div>}
      {p.perguntas.length > 0 && (
        <ul className="mt-2 space-y-1">{p.perguntas.slice(0, 2).map((q) => <li key={q} className="text-sm text-hf-text-2">{q}</li>)}</ul>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href={`${href}?etapa=compras`} className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-hf-border text-sm font-bold text-hf-text">Lista de compras</Link>
        <Link href={`${href}?etapa=resumo`} className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-hf-menu text-sm font-bold text-white">Preparativos</Link>
      </div>
    </div>
  );
}

const COR_ST = { lucro: "bg-hf-success", prejuizo: "bg-hf-danger", empate: "bg-hf-warning", incompleto: "bg-hf-muted" };
const TXT_ST = { lucro: "text-hf-success", prejuizo: "text-hf-danger", empate: "text-hf-warning", incompleto: "text-hf-text-2" };
const ROT_ST = { lucro: "Lucro", prejuizo: "Prejuízo", empate: "Só pagou as contas", incompleto: "Sem orçamento" };

// Resultado dos eventos que já aconteceram (dono, 28/11/2026).
function ResultadoEventos({ res }) {
  const [visao, setVisao] = useState("mes");
  const p = res[visao];
  const mesAtual = new Date().toLocaleDateString("sv-SE").slice(0, 7);
  const lista = res.lista.filter((x) => visao === "ano" || x.data.slice(0, 7) === mesAtual).slice(0, 8);
  return (
    <section className="space-y-3 rounded-2xl border border-hf-border bg-hf-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-hf-text">Resultado dos eventos</h2>
        <div className="flex gap-1 rounded-full bg-hf-elevated p-1">
          {[["mes", "Mês"], ["ano", "Ano"]].map(([id, rot]) => (
            <button key={id} type="button" onClick={() => setVisao(id)} className={`min-h-[36px] rounded-full px-3 text-xs font-bold ${visao === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>{rot}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[["lucro", "no lucro"], ["prejuizo", "no prejuízo"], ["empate", "só pagaram as contas"]].map(([k, rot]) => (
          <div key={k} className="rounded-xl border border-hf-border p-2">
            <p className={`text-xl font-black tabular-nums ${TXT_ST[k]}`}>{p[k]}</p>
            <p className="text-[11px] leading-tight text-hf-muted">{rot}</p>
          </div>
        ))}
      </div>
      <div className="flex items-baseline justify-between gap-3 rounded-xl bg-hf-elevated p-3">
        <span className="text-sm text-hf-text-2">{p.eventos} {p.eventos === 1 ? "evento" : "eventos"} · {fmtReais(p.receita)} faturados</span>
        <span className={`text-lg font-black tabular-nums ${p.resultado >= 0 ? "text-hf-success" : "text-hf-danger"}`}>{fmtReais(p.resultado)}</span>
      </div>
      {lista.length > 0 && (
        <ul className="divide-y divide-hf-border">
          {lista.map((x) => (
            <li key={x.id}>
              <Link href={`${BASE}/eventos/${x.id}?etapa=dre`} className="flex min-h-[52px] items-center gap-3 py-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COR_ST[x.status]}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-hf-text">{x.nome}</span>
                  <span className="block text-xs text-hf-muted">{new Date(`${x.data}T12:00:00`).toLocaleDateString("pt-BR")} · {ROT_ST[x.status]}{x.status === "incompleto" ? "" : x.natureza === "ESTIMATIVA" ? " · pelo orçamento" : " · com gastos reais"}</span>
                </span>
                <span className={`shrink-0 text-sm font-black tabular-nums ${TXT_ST[x.status]}`}>{x.lucro === null ? "—" : fmtReais(x.lucro)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-hf-muted">Lance o que foi gasto de verdade no DRE do evento para trocar o orçado pelo real.</p>
    </section>
  );
}

function Numero({ rotulo, valor, nota = null, href, destaque = false }) {
  const miolo = (
    <>
      <span className="block text-xs font-semibold text-hf-muted">{rotulo}</span>
      <span className={`block truncate text-lg font-black tabular-nums ${destaque ? "text-hf-accent" : "text-hf-text"}`}>{valor}</span>
      {nota && <span className="block truncate text-[11px] text-hf-text-2">{nota}</span>}
    </>
  );
  const classe = `block min-h-[72px] rounded-2xl border p-3 ${destaque ? "border-hf-accent/30 bg-hf-accent/5" : "border-hf-border bg-hf-surface"}`;
  return href ? <Link href={href} className={classe}>{miolo}</Link> : <div className={classe}>{miolo}</div>;
}

function CartaoProximo({ e, hoje }) {
  const b = blocoDaData(String(e.data_evento || "").slice(0, 10));
  const p = pagamentoDoEvento(e);
  const etapa = normalizarEtapa(e.funil_status);
  // Barra de pagamento só para evento fechado: proposta ainda não cobra.
  const fechado = ["fechamento", "confirmados"].includes(faseDaEtapa(e.funil_status).id);
  const pct = p.valor > 0 ? Math.min(100, Math.round((p.recebido / p.valor) * 100)) : 0;
  return (
    <Link href={`${BASE}/eventos/${e.id}`} className="flex gap-3 rounded-2xl border border-hf-border bg-hf-surface p-3 transition hover:border-hf-border-strong hover:shadow-sm">
      {b && (
        <div className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl bg-hf-menu py-2 text-white">
          <span className="text-[10px] font-bold tracking-wide text-white/70">{b.semana}</span>
          <span className="text-2xl font-black leading-none tabular-nums">{b.dia}</span>
          <span className="text-[11px] font-bold tracking-wide">{b.mes}</span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-sm font-bold text-hf-text">{tituloDe(e)}</p>
          <span className="shrink-0 text-xs font-bold text-hf-text-2">{quandoFalta(String(e.data_evento).slice(0, 10), hoje)}</span>
        </div>
        {e.cliente_nome && e.nome && <p className="truncate text-xs text-hf-text-2">{e.cliente_nome}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <span className="rounded-md bg-hf-accent/10 px-1.5 py-0.5 text-hf-accent">{rotuloEtapa(etapa)}</span>
          {Number(e.capacidade) > 0 && <span className="inline-flex items-center gap-1 rounded-md bg-hf-elevated px-1.5 py-0.5 text-hf-text-2"><Users size={12} /> {e.capacidade}</span>}
          {p.valor > 0 && <span className="ml-auto font-bold tabular-nums text-hf-text">{fmtReais(p.valor)}</span>}
        </div>
        {fechado && p.valor > 0 && (
          <div className="mt-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-hf-elevated" aria-hidden="true"><div className="h-full rounded-full bg-hf-success" style={{ width: `${pct}%` }} /></div>
            <p className="mt-0.5 text-[11px] font-medium text-hf-muted">{p.quitado ? "Pago" : p.recebido > 0 ? `Recebido ${fmtReais(p.recebido)} · falta ${fmtReais(p.falta)}` : "Nada recebido ainda"}</p>
          </div>
        )}
      </div>
    </Link>
  );
}
