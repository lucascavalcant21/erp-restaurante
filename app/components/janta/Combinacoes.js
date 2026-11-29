"use client";

// Combinações da janta (dono, 28/11/2026): "Fiz as combinações. Essa eu vou
// usar na segunda, quarta e sexta; outra na quinta e no sábado; outra no
// domingo de manhã; outra no domingo à noite." Cada combinação junta receitas
// (fichas de produção da janta, cada uma com a porção por pessoa) e vale nos
// dias marcados, num turno. Contas em janta-funcionarios.mjs.

import { useState } from "react";
import { ChevronDown, Plus, Trash2, Users } from "lucide-react";
import { DIAS_SEMANA, TURNOS, marcarDia, mudarTurno, normalizarCombinacao, cardapioDaCombinacao, novoIdJanta } from "../../lib/janta-funcionarios.mjs";

const CURTO = { seg: "Seg", ter: "Ter", qua: "Qua", qui: "Qui", sex: "Sex", sab: "Sáb", dom: "Dom" };
const porcaoTxt = (p) => {
  const v = Number(String(p?.porcao ?? "").replace(",", "."));
  if (!(v > 0)) return "sem porção";
  return `${v.toLocaleString("pt-BR")} ${p.porcao_modo === "un" ? (v === 1 ? "unidade" : "unidades") : p.porcao_modo === "ml" ? "ml" : "g"}`;
};

function Combinacao({ c, janta, alterar, onIrReceitas }) {
  const [aberta, setAberta] = useState(!c.nome);
  const receitas = janta.producao || [];
  const escolhidas = c.receitas.map((id) => receitas.find((r) => r.id === id)).filter(Boolean);
  const livres = receitas.filter((r) => !c.receitas.includes(r.id));
  const mudar = (fn) => alterar((j) => { j.combinacoes = (j.combinacoes || []).map((x) => (x.id === c.id ? normalizarCombinacao(fn({ ...x })) : x)); return j; });
  const umaPessoa = cardapioDaCombinacao(janta, c, { pessoas: 1 });
  return (
    <article className="rounded-3xl border border-hf-border bg-hf-surface p-4">
      <button type="button" onClick={() => setAberta(!aberta)} aria-expanded={aberta} className="flex min-h-[48px] w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-black text-hf-text">{c.nome || "Combinação sem nome"}</span>
          <span className="block text-[12px] text-hf-muted">
            {c.dias.length ? DIAS_SEMANA.filter((d) => c.dias.includes(d.id)).map((d) => CURTO[d.id]).join(", ") : "nenhum dia"} · {c.turno === "manha" ? "manhã" : "noite"} · {escolhidas.length} receita(s)
          </span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-hf-text-2 ${aberta ? "rotate-180" : ""}`} />
      </button>
      {aberta && (
        <div className="mt-3 space-y-3">
          <input value={c.nome} onChange={(e) => mudar((x) => { x.nome = e.target.value; return x; })} placeholder="Nome (ex.: Feijoada da semana)" aria-label="Nome da combinação"
            className="h-11 w-full rounded-full border border-hf-border bg-hf-surface px-4 text-sm font-bold text-hf-text outline-none focus:border-hf-accent" />

          <div>
            <p className="text-xs font-black uppercase tracking-wider text-hf-muted">Quando</p>
            <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-full bg-hf-elevated p-1">
              {TURNOS.map((t) => (
                <button key={t.id} type="button" onClick={() => alterar((j) => { j.combinacoes = mudarTurno(j.combinacoes, c.id, t.id); return j; })} aria-pressed={c.turno === t.id}
                  className={`min-h-[40px] rounded-full text-sm font-bold ${c.turno === t.id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>{t.rotulo}</button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1">
              {DIAS_SEMANA.map((d) => {
                const on = c.dias.includes(d.id);
                return (
                  <button key={d.id} type="button" aria-pressed={on} aria-label={d.rotulo} onClick={() => alterar((j) => { j.combinacoes = marcarDia(j.combinacoes, c.id, d.id); return j; })}
                    className={`min-h-[44px] rounded-xl border text-xs font-black ${on ? "border-hf-text bg-hf-text text-white" : "border-hf-border bg-hf-surface text-hf-text-2"}`}>{CURTO[d.id]}</button>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-hf-muted">Marcar um dia aqui tira ele de outra combinação do mesmo turno.</p>
          </div>

          <div>
            <p className="text-xs font-black uppercase tracking-wider text-hf-muted">Receitas · por pessoa</p>
            <ul className="mt-1.5 divide-y divide-hf-border rounded-2xl border border-hf-border">
              {escolhidas.map((r) => (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-hf-text">{r.nome || "Receita sem nome"}</span>
                  <span className={`shrink-0 text-sm tabular-nums ${porcaoTxt(r) === "sem porção" ? "font-bold text-hf-warning" : "font-semibold text-hf-text-2"}`}>{porcaoTxt(r)}</span>
                  <button type="button" onClick={() => mudar((x) => { x.receitas = x.receitas.filter((id) => id !== r.id); return x; })} aria-label={`Tirar ${r.nome}`}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-hf-text-2 hover:text-hf-danger"><Trash2 size={15} /></button>
                </li>
              ))}
              {!escolhidas.length && <li className="px-3 py-3 text-sm text-hf-muted">Nenhuma receita ainda.</li>}
            </ul>
            {livres.length > 0 ? (
              <select value="" onChange={(e) => { const id = e.target.value; if (id) mudar((x) => { x.receitas = [...x.receitas, id]; return x; }); }} aria-label="Pôr receita"
                className="mt-2 h-11 w-full rounded-full border border-dashed border-hf-border bg-hf-surface px-4 text-sm font-bold text-hf-text">
                <option value="">+ Pôr receita…</option>
                {livres.map((r) => <option key={r.id} value={r.id}>{r.nome || "Receita sem nome"} · {porcaoTxt(r)}</option>)}
              </select>
            ) : (
              <button type="button" onClick={onIrReceitas} className="mt-2 text-sm font-bold text-hf-accent underline">Criar ou trazer receitas</button>
            )}
            {umaPessoa.semPorcao.length > 0 && <p className="mt-1 text-[12px] font-semibold text-hf-warning">Sem porção por pessoa: {umaPessoa.semPorcao.join(", ")}. Ponha em Receitas.</p>}
          </div>

          <button type="button" onClick={() => { if (window.confirm(`Apagar a combinação "${c.nome || "sem nome"}"? As receitas ficam.`)) alterar((j) => { j.combinacoes = j.combinacoes.filter((x) => x.id !== c.id); return j; }); }}
            className="inline-flex min-h-[40px] items-center gap-1 text-sm font-semibold text-hf-danger"><Trash2 size={14} /> Apagar combinação</button>
        </div>
      )}
    </article>
  );
}

export default function Combinacoes({ janta, alterar, onIrReceitas }) {
  const lista = janta.combinacoes || [];
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 text-[13px] text-hf-text-2"><Users size={16} className="mt-0.5 shrink-0" /> Junte as receitas e diga em que dias servir. A quantidade de cada uma sai da porção por pessoa e do número de pessoas do dia.</p>
      {lista.map((c) => <Combinacao key={c.id} c={c} janta={janta} alterar={alterar} onIrReceitas={onIrReceitas} />)}
      <button type="button" onClick={() => alterar((j) => { j.combinacoes = [...(j.combinacoes || []), normalizarCombinacao({ id: novoIdJanta("c") })]; return j; })}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full border-2 border-dashed border-hf-border text-sm font-black text-hf-text-2 hover:border-hf-accent hover:text-hf-accent">
        <Plus size={16} /> Nova combinação
      </button>
    </div>
  );
}
