"use client";

// O mesmo prato, um lucro em cada canal: o destaque compara os canais de um item e
// a tabela mostra todos. Sem preço, custo ou taxa, o valor fica vazio, nunca zero.

import { useMemo, useState } from "react";
import { useMarmitaria } from "./contexto";
import { Selo, brl } from "./ui";
import { custoPorcaoDaFicha } from "../../lib/evento-financeiro.mjs";
import { lucroPorCanal, porQueCai } from "../../lib/marmitaria/lucro-por-canal.mjs";

const LIMITE = 8;
const sinal = (v) => (v > 0 ? `+${brl(v)}` : v < 0 ? `−${brl(Math.abs(v))}` : brl(0));
const corDoValor = (v) => (v > 0 ? "text-hf-success" : v < 0 ? "text-hf-danger" : "text-hf-text-2");

// Comparativo entre as plataformas (dono, 28/11/2026): visual limpo, um prato por
// linha e o lucro de cada plataforma embaixo; a melhor fica marcada.
function CartaoDoCanal({ valor, nome, simulado, melhor }) {
  const lucro = valor?.lucro ?? null;
  return (
    <div className={`min-w-0 rounded-2xl border p-3 text-center ${melhor ? "border-hf-success/40 bg-hf-success/5" : "border-hf-border bg-hf-surface"}`}>
      <p className="truncate text-xs font-bold uppercase tracking-wide text-hf-text-2">{nome}{simulado ? " · simulado" : ""}</p>
      <p className={`mt-1 text-xl font-black tabular-nums ${lucro == null ? "text-hf-muted" : corDoValor(lucro)}`}>{lucro == null ? "Sem dados" : sinal(lucro)}</p>
      {valor?.preco > 0 && <p className="text-[11px] text-hf-text-2">vendido a {brl(valor.preco)}</p>}
    </div>
  );
}

function Tabela({ canais, itens, rotulo }) {
  const [tudo, setTudo] = useState(false);
  const visiveis = tudo ? itens : itens.slice(0, LIMITE);
  const cols = { gridTemplateColumns: `repeat(${canais.length}, minmax(0, 1fr))` };
  return (
    <div className="overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
      <div className="grid gap-1 border-b border-hf-border bg-hf-elevated px-3 py-2 text-center" style={cols} aria-hidden="true">
        {canais.map((c) => <span key={c.id} className="truncate text-[11px] font-bold uppercase text-hf-text-2">{c.nome}</span>)}
      </div>
      <ul className="divide-y divide-hf-border" aria-label={`${rotulo} por pedido em cada plataforma`}>
        {visiveis.map((i) => {
          const maior = Math.max(...canais.map((c) => i.valores[c.id]?.lucro ?? -Infinity));
          return (
            <li key={i.id} className="px-3 py-2">
              <p className="truncate text-sm font-bold text-hf-text" title={i.nome}>{i.nome}</p>
              <div className="mt-1 grid gap-1 text-center" style={cols}>
                {canais.map((c) => {
                  const lucro = i.valores[c.id]?.lucro ?? null;
                  const top = lucro != null && lucro === maior && canais.length > 1;
                  return (
                    <span key={c.id} aria-label={`${c.nome}: ${lucro == null ? "sem dados" : sinal(lucro)}`}
                      className={`rounded-lg py-1 text-[13px] font-black tabular-nums ${top ? "bg-hf-success/10" : ""} ${lucro == null ? "text-hf-muted" : corDoValor(lucro)}`}>{lucro == null ? "—" : sinal(lucro)}</span>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
      {itens.length > LIMITE && <button type="button" onClick={() => setTudo(!tudo)} className="min-h-[44px] w-full border-t border-hf-border text-sm font-bold text-hf-text hover:bg-hf-elevated">{tudo ? "Ver menos" : `Ver todos os ${itens.length}`}</button>}
    </div>
  );
}

export default function LucroPorCanal({ canais, combos, tributosPct, embutidos, rotulo }) {
  const { base, custos } = useMarmitaria();
  const { itens, faltas } = useMemo(() => lucroPorCanal({
    marmitas: base.marmitas, custos, fichas: base.fichas, combos, canais, tributosPct, embutidos,
    custoFicha: (f) => { const c = custoPorcaoDaFicha(f, base.fichas); return c > 0 ? c : null; },
  }), [base, custos, combos, canais, tributosPct, embutidos]);
  const [itemId, setItemId] = useState("");
  const comLucro = itens.filter((i) => i.melhor);
  const item = comLucro.find((i) => i.id === itemId) || comLucro[0] || null;
  const motivos = useMemo(() => porQueCai(item, { embutidos, custos }), [item, embutidos, custos]);

  return (
    <section aria-labelledby="lucro-canal" className="rounded-3xl border border-hf-border bg-hf-surface p-4 sm:p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="lucro-canal" className="text-lg font-bold text-hf-text">Comparativo entre as plataformas</h2>
          <p className="text-sm text-hf-text-2">{rotulo} por pedido em cada plataforma.</p>
        </div>
        <Selo natureza="estimado" />
      </div>

      {!item ? (
        <div className="mt-4 rounded-2xl border border-hf-border p-4">
          <p className="text-sm font-black text-hf-text">DADOS INSUFICIENTES</p>
          <p className="mt-1 text-sm text-hf-text-2">{faltas.length ? `${faltas.join(" · ")}.` : "Faltam itens com preço e custo completo."}</p>
          <a href={faltas.length ? "/dashboard/marmitaria/configuracoes" : "/dashboard/marmitaria/marmitas"} className="mt-2 inline-flex min-h-[44px] items-center text-sm font-bold text-hf-text underline">{faltas.length ? "Preencher em Configurações" : "Abrir a Ficha técnica"}</a>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="sr-only">Escolha o prato</span>
            <select value={item.id} onChange={(e) => setItemId(e.target.value)} className="block h-12 w-full truncate rounded-xl border border-hf-border bg-hf-surface px-3 text-base font-bold text-hf-text outline-none focus:border-hf-accent">
              {comLucro.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </select>
          </label>
          <div className={`grid gap-2 ${canais.length === 1 ? "grid-cols-1" : "grid-cols-2"} ${canais.length > 2 ? "lg:grid-cols-4" : ""}`}>
            {canais.map((c) => <CartaoDoCanal key={c.id} nome={c.nome} simulado={c.simulado} valor={item.valores[c.id]} melhor={item.melhor?.canalId === c.id && canais.length > 1} />)}
          </div>
          {motivos.length > 0 && (
            <div>
              <p className="text-sm font-bold text-hf-text">O {item.pior.canal} rende {brl(item.diferenca)} a menos que o {item.melhor.canal}:</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {motivos.map((m) => <li key={m.rotulo} className="rounded-full bg-hf-elevated px-3 py-1.5 text-sm font-bold text-hf-text">− {m.rotulo} {brl(m.valor)}</li>)}
              </ul>
            </div>
          )}
          <Tabela canais={canais} itens={itens} rotulo={rotulo} />
          <p className="text-xs text-hf-text-2">Com as taxas e os preços de cada plataforma. Simulado = plataforma desligada, pela taxa média.{faltas.length ? ` ${faltas.join(" · ")}.` : ""}</p>
        </div>
      )}
    </section>
  );
}
