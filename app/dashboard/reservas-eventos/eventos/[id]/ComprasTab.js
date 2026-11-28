"use client";

// Lista de compras do evento: listaDeComprasDoOrcamento (evento-orcamento.mjs).
// Fichas exclusivas entram pelos ingredientes cadastrados no evento.
// Cada prato × porções servidas, abrindo as bases até o cru, com a
// quantidade BRUTA (perda do ingrediente) e o custo de compra. A versão
// anterior lia colunas que não existem no cadastro (custo_unit, peso_unit) e
// ignorava rendimento, perda e subfichas.

import { useState } from "react";
import { ShoppingCart, Printer, AlertTriangle } from "lucide-react";
import { fmtReais, fmtPct, percentualDe } from "../../../../lib/valor-percentual.mjs";

// 1.250 g → "1,25 kg"; 0,35 kg → "350 g".
function fmtQtd(q, unidade) {
  const u = String(unidade || "").toLowerCase();
  const n = Number(q) || 0;
  const num = (x, c = 2) => x.toLocaleString("pt-BR", { maximumFractionDigits: c });
  if (u === "g" && n >= 1000) return `${num(n / 1000, 3)} kg`;
  if (u === "ml" && n >= 1000) return `${num(n / 1000, 3)} L`;
  if (u === "kg" && n > 0 && n < 1) return `${num(n * 1000, 0)} g`;
  if (u === "l" && n > 0 && n < 1) return `${num(n * 1000, 0)} ml`;
  return `${num(n, 3)} ${u === "l" ? "L" : u}`;
}

// Preço de compra por unidade de compra (R$/kg, R$/L, R$/un) a partir do custo e da quantidade.
function precoUnitario(item) {
  const u = String(item.unidade || "").toLowerCase();
  const q = Number(item.quantidade) || 0;
  if (!(q > 0) || !(item.custo > 0)) return null;
  if (u === "g") return { valor: item.custo / (q / 1000), un: "kg" };
  if (u === "ml") return { valor: item.custo / (q / 1000), un: "L" };
  return { valor: item.custo / q, un: u === "l" ? "L" : u || "un" };
}

// O que já foi comprado fica gravado no evento (operacao_detalhes.compras),
// para o Início dos eventos perguntar "o que você já comprou?" (dono, 28/11/2026).
export default function ComprasTab({ lista, valor = 0, nItens = 0, cmvCardapio = null, comprados = null, onMarcar = null }) {
  const [locais, setLocais] = useState(() => new Set());
  const marcados = comprados ? new Set(Object.keys(comprados).filter((k) => comprados[k])) : locais;
  // Por categoria do insumo (como na prateleira do fornecedor); sem categoria = "Outros".
  const porCategoria = Object.entries(lista.itens.reduce((m, x) => { const c = x.categoria || "Outros"; (m[c] ||= []).push(x); return m; }, {}))
    .sort(([a], [b]) => (a === "Outros") - (b === "Outros") || a.localeCompare(b, "pt-BR"));
  const alternar = (k) => {
    if (onMarcar) { onMarcar(String(k), !marcados.has(String(k)), lista.itens.length); return; }
    setLocais((m) => { const n = new Set(m); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  };

  const qtdComprados = lista.itens.filter((i) => marcados.has(String(i.insumo_id || i.nome))).length;
  // Lista de marcar, como no mercado (dono, 28/11/2026: "uma coisa por tela,
  // menos texto"): totais no alto e um item por linha.
  return (
    <div className="space-y-3">
      <section className="grid grid-cols-3 gap-2 text-center">
        {[["Compras", fmtReais(lista.total)], ["% do evento", valor > 0 ? fmtPct(percentualDe(lista.total, valor)) : "—"], ["Comprados", `${qtdComprados}/${lista.itens.length}`]].map(([rot, val]) => (
          <div key={rot} className="min-w-0 rounded-xl border border-hf-border bg-hf-surface p-2"><p className="truncate text-[11px] font-semibold text-hf-muted">{rot}</p><p className="truncate text-sm font-black tabular-nums text-hf-text">{val}</p></div>
        ))}
      </section>
      {lista.itens.length > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-hf-elevated print:hidden" aria-hidden="true"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${(qtdComprados / lista.itens.length) * 100}%` }} /></div>
      )}
      {lista.avisos.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{lista.avisos.join(" ")}</span>
        </div>
      )}
      {lista.itens.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-hf-border bg-hf-surface/60 p-6 text-center text-sm text-hf-text-2">
          <ShoppingCart size={32} className="mx-auto mb-2 opacity-50" />
          Monte o cardápio e informe as pessoas.
        </div>
      ) : (
        porCategoria.map(([cat, itens]) => (
          <section key={cat} className="break-inside-avoid rounded-2xl border border-hf-border bg-hf-surface">
            <header className="flex items-center justify-between gap-2 border-b border-hf-border px-3 py-2">
              <h3 className="text-sm font-bold text-hf-text">{cat}</h3>
              <span className="text-sm font-bold tabular-nums text-hf-text-2">{fmtReais(itens.reduce((t, x) => t + x.custo, 0))}</span>
            </header>
            <ul className="divide-y divide-hf-border">
              {itens.map((item) => {
                const k = String(item.insumo_id || item.nome);
                const pu = precoUnitario(item);
                const ok = marcados.has(k);
                return (
                  <li key={k}>
                    <label className={`flex min-h-[56px] cursor-pointer items-center gap-3 px-3 py-2 ${ok ? "opacity-50" : ""}`}>
                      <input type="checkbox" checked={ok} onChange={() => alternar(k)} aria-label={`Comprado: ${item.nome}`} className="h-6 w-6 shrink-0 rounded border-slate-300 accent-emerald-600 print:hidden" />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-sm font-bold text-hf-text ${ok ? "line-through" : ""}`}>{item.nome}</span>
                        <span className="block truncate text-xs text-hf-text-2">{pu ? `${fmtReais(pu.valor)}/${pu.un}` : <span className="font-bold text-amber-700">sem preço</span>}{item.exclusivo ? " · exclusivo" : ""}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-black tabular-nums text-hf-text">{fmtQtd(item.quantidade, item.unidade)}</span>
                        <span className="block text-xs tabular-nums text-hf-text-2">{fmtReais(item.custo)}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {lista.itens.length > 0 && (
        <button onClick={() => window.print()} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-hf-border bg-hf-surface text-sm font-bold text-hf-text print:hidden">
          <Printer size={16} /> Imprimir lista
        </button>
      )}
      {cmvCardapio != null && <p className="px-1 text-xs text-hf-muted print:hidden">Pelo preço de compra atual. CMV do cardápio pelas fichas: {fmtReais(cmvCardapio)}.</p>}
    </div>
  );
}
