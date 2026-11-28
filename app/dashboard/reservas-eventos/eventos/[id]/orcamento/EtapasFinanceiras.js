"use client";

// Etapas 6, 7 e 9: custos financeiros e preço, DRE do evento e pagamentos
// recebidos (o orçamento para o cliente está em EtapaProposta.js). Contas em resumoDoOrcamento
// (evento-orcamento.mjs). O DRE aqui é só do evento: não lê nem escreve o DRE
// do restaurante.

import { useEffect, useState } from "react";
import { Wand2, Info } from "lucide-react";
import BuffetDoEvento, { EquilibrioDoBuffet } from "./Buffet";
import { situacaoDoPagamento } from "../../../../../lib/evento-calendario.mjs";
import { fetchModeloProposta } from "../../../../../lib/parametros";
import { FORMAS_PAGAMENTO, SECOES, novoId, realizadoDoEvento, conferenciaDoEvento } from "../../../../../lib/evento-orcamento.mjs";
import { parseNumero } from "../../../../../lib/ficha-calculos.mjs";
import { fmtReais, fmtPct } from "../../../../../lib/valor-percentual.mjs";
import { Cartao, Acordeao, Campo, Texto, Numero, ModoValor, BotaoRemover, BotaoAdicionar, LinhaValor, vp } from "./ui";

const fmtNumBR = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function EtapaFinanceiro({ orc, setOrc, resumo: r, fichas = [] }) {
  const f = orc.financeiro;
  const mudar = (m) => setOrc((o) => ({ ...o, financeiro: { ...o.financeiro, ...m } }));
  const mudarComissao = (id, m) => mudar({ comissoes: f.comissoes.map((c) => (c.id === id ? { ...c, ...m } : c)) });
  const fechado = r.modoPreco === "fechado";
  const usarSugerido = () => r.precoSugeridoPorPessoa && mudar({ preco_por_pessoa: fmtNumBR(r.precoSugeridoPorPessoa) });
  const sugerido = r.precoSugeridoPorPessoa;
  const minimo = r.precoMinimoPorPessoa;
  const kgL = (g, un) => (g >= 1000 ? `${(g / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${un === "ml" ? "L" : "kg"}` : `${g.toLocaleString("pt-BR")} ${un}`);
  const [verFatias, setVerFatias] = useState(false);
  const fatias = r.receita > 0 ? [
    ["Cardápio", r.cmv, "#0f766e"], ["Equipe", r.equipe, "#2563eb"], ["Espaço e decoração", r.extras, "#7c3aed"],
    ["Impostos e cartão", r.imposto + r.maquininha, "#b45309"], ["Comissões e pró-labore", r.comissoesTotal + r.prolabore, "#64748b"],
    [r.lucro >= 0 ? "Lucro líquido" : "Prejuízo", Math.abs(r.lucro), r.lucro >= 0 ? "#15803d" : "#dc2626"],
  ].filter(([, v]) => v > 0) : [];
  const baseFatias = fatias.reduce((t, [, v]) => t + v, 0) || 1;
  const pctOuValor = (x) => (x?.modo === "pct" ? (parseNumero(x.valor) > 0 ? `${x.valor}%` : null) : parseNumero(x?.valor) > 0 ? fmtReais(parseNumero(x.valor)) : null);
  // Uma decisão por tela (dono, 28/11/2026): o preço e o resultado primeiro;
  // meta, taxas, comissões e crianças ficam recolhidos com o valor ao lado.
  return (
    <div className="space-y-3">
      <section className="space-y-3 rounded-2xl border border-hf-border bg-hf-surface p-3">
        <Campo rotulo={r.temMesa ? "Valor por pessoa (buffet e bar)" : "Valor por pessoa"}>
          <Numero valor={f.preco_por_pessoa} onChange={(v) => mudar({ preco_por_pessoa: v })} prefixo="R$" placeholder="0,00" className="[&_input]:h-14 [&_input]:text-xl [&_input]:font-black" />
        </Campo>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={usarSugerido} disabled={!sugerido} className="min-h-[56px] rounded-xl border border-hf-border bg-hf-elevated px-3 text-left disabled:opacity-60">
            <span className="block text-[11px] font-semibold text-hf-muted">Sugerido (meta)</span>
            <span className="flex items-center gap-1 text-base font-black tabular-nums text-hf-text">{sugerido ? fmtReais(sugerido) : "—"}{sugerido && <Wand2 size={13} className="text-hf-muted" />}</span>
          </button>
          <div className="min-h-[56px] rounded-xl border border-hf-border bg-hf-elevated px-3 py-2">
            <span className="block text-[11px] font-semibold text-hf-muted">Equilíbrio (lucro zero)</span>
            <span className="block text-base font-black tabular-nums text-hf-text">{minimo ? fmtReais(minimo) : "—"}</span>
          </div>
        </div>
        {r.precoSugeridoRedondo && sugerido && r.precoSugeridoRedondo !== sugerido && (
          <button type="button" onClick={() => mudar({ preco_por_pessoa: fmtNumBR(r.precoSugeridoRedondo) })} className="min-h-[40px] text-xs font-bold text-hf-text-2 underline">Usar {fmtReais(r.precoSugeridoRedondo)} (redondo)</button>
        )}
        {r.temMesa && (
          <Campo rotulo="Mesa montada (pacote)" ajuda={`Custo ${fmtReais(r.custoMesa)}${r.precoSugeridoMesa ? ` · sugerido ${fmtReais(r.precoSugeridoMesa)}` : ""}`}>
            <Numero valor={f.preco_mesa} onChange={(v) => mudar({ preco_mesa: v })} prefixo="R$" placeholder="0,00" />
          </Campo>
        )}
        {!(r.convidados > 0) && <p className="flex items-center gap-2 text-xs font-bold text-hf-warning"><Info size={14} /> Informe as pessoas (etapa Cliente).</p>}
        {fechado && r.convidados > 0 && <p className="text-xs text-hf-text-2">Cardápio {fmtReais(r.cmv)} ÷ {r.convidados} pessoas = <b>{fmtReais(r.custoCardapioPorPessoa)}</b> por pessoa{(r.totalComidaG > 0 || r.totalBebidaMl > 0) ? ` · ${[r.totalComidaG > 0 && kgL(r.totalComidaG, "g"), r.totalBebidaMl > 0 && kgL(r.totalBebidaMl, "ml")].filter(Boolean).join(" + ")}` : ""}</p>}
      </section>

      <section className="grid grid-cols-3 gap-2">
        {[
          ["Total", r.receita > 0 ? fmtReais(r.receita) : "—", "text-hf-text"],
          ["Lucro líquido", r.receita > 0 ? fmtReais(r.lucro) : "—", r.receita > 0 ? (r.prejuizo ? "text-hf-danger" : "text-hf-success") : "text-hf-muted"],
          [r.meta.falta > 0 ? "Falta p/ meta" : "Meta", r.receita > 0 && r.meta.valor !== null ? fmtReais(r.meta.falta > 0 ? r.meta.falta : r.meta.valor) : "—", r.meta.falta > 0 ? "text-hf-warning" : "text-hf-text"],
        ].map(([rot, val, cor]) => (
          <div key={rot} className="min-w-0 rounded-xl border border-hf-border bg-hf-surface p-2 text-center">
            <p className="truncate text-[11px] font-semibold text-hf-muted">{rot}</p>
            <p className={`truncate text-sm font-black tabular-nums ${cor}`}>{val}</p>
          </div>
        ))}
      </section>

      {fatias.length > 0 && (
        <button type="button" onClick={() => setVerFatias((v) => !v)} aria-expanded={verFatias} className="block w-full rounded-2xl border border-hf-border bg-hf-surface p-3 text-left">
          <span className="flex items-center justify-between text-sm font-bold text-hf-text">Para onde vai o dinheiro <span className="text-xs font-semibold text-hf-muted">{verFatias ? "fechar" : "ver"}</span></span>
          <span className="mt-2 flex h-3 overflow-hidden rounded-full bg-hf-elevated">{fatias.map(([n, v, c]) => <span key={n} style={{ width: `${(v / baseFatias) * 100}%`, background: c }} />)}</span>
          {verFatias && (
            <span className="mt-2 grid gap-1 text-sm">
              {fatias.map(([n, v, c]) => (
                <span key={n} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-hf-text-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{n}</span>
                  <span className="font-bold tabular-nums text-hf-text">{fmtReais(v)} <span className="text-xs text-hf-muted">{fmtPct((v / r.receita) * 100)}</span></span>
                </span>
              ))}
            </span>
          )}
        </button>
      )}

      <Acordeao titulo="Meta de lucro" valor={r.meta.emReais && parseNumero(f.meta_lucro_reais_pessoa) > 0 ? `${fmtReais(parseNumero(f.meta_lucro_reais_pessoa))}/pessoa` : parseNumero(f.meta_lucro_pct) > 0 ? `${f.meta_lucro_pct}%` : "—"}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Por convidado" ajuda={r.meta.emReais && r.meta.valor !== null ? `${fmtReais(r.meta.valor)} no evento.` : "Preenchida, vale no lugar da %."}><Numero valor={f.meta_lucro_reais_pessoa ?? ""} onChange={(v) => mudar({ meta_lucro_reais_pessoa: v })} prefixo="R$" placeholder="0,00" /></Campo>
          {!r.meta.emReais && <Campo rotulo="Em porcentagem"><Numero valor={f.meta_lucro_pct} onChange={(v) => mudar({ meta_lucro_pct: v })} sufixo="%" /></Campo>}
        </div>
      </Acordeao>

      <Acordeao titulo="Taxas" valor={`${parseNumero(f.imposto_pct) || 0}% + ${parseNumero(f.maquininha_pct) || 0}%`}>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Impostos"><Numero valor={f.imposto_pct} onChange={(v) => mudar({ imposto_pct: v })} sufixo="%" /></Campo>
          <Campo rotulo="Maquininha"><Numero valor={f.maquininha_pct} onChange={(v) => mudar({ maquininha_pct: v })} sufixo="%" /></Campo>
        </div>
        {parseNumero(f.maquininha_pct) > 0 && (
          <button type="button" onClick={() => mudar({ maquininha_pct: "0" })} className="mt-3 min-h-[40px] rounded-xl border border-hf-border px-3 text-sm font-bold text-hf-text">Pago no PIX (sem maquininha)</button>
        )}
        {!(parseNumero(f.imposto_pct) > 0) && !(parseNumero(f.maquininha_pct) > 0) && (
          <p className="mt-3 text-xs text-hf-text-2">Padrão da casa em <a href="/dashboard/financeiro/resultado" className="font-bold underline">Financeiro → Resultado do mês</a>.</p>
        )}
      </Acordeao>

      <Acordeao titulo="Pró-labore e comissões" valor={r.prolabore + r.comissoesTotal > 0 ? fmtReais(r.prolabore + r.comissoesTotal) : "—"}>
        <div className="flex flex-wrap items-end gap-2">
          <Campo rotulo="Seu pró-labore" className="min-w-0 flex-1"><Numero valor={f.prolabore.valor} onChange={(v) => mudar({ prolabore: { ...f.prolabore, valor: v } })}
            prefixo={f.prolabore.modo === "valor" ? "R$" : undefined} sufixo={f.prolabore.modo === "pct" ? "%" : undefined} /></Campo>
          <ModoValor modo={f.prolabore.modo} onChange={(m) => mudar({ prolabore: { ...f.prolabore, modo: m } })} />
        </div>
        <div className="mt-3 space-y-3 border-t border-hf-border pt-3">
          {f.comissoes.map((c) => (
            <div key={c.id} className="flex flex-wrap items-end gap-2">
              <Campo rotulo="Comissão de" className="min-w-0 basis-full"><Texto valor={c.nome} onChange={(v) => mudarComissao(c.id, { nome: v })} placeholder="Vendedor, cerimonialista..." /></Campo>
              <Campo rotulo="Valor" className="min-w-0 flex-1"><Numero valor={c.valor} onChange={(v) => mudarComissao(c.id, { valor: v })}
                prefixo={c.modo === "valor" ? "R$" : undefined} sufixo={c.modo === "pct" ? "%" : undefined} /></Campo>
              <ModoValor modo={c.modo} onChange={(m) => mudarComissao(c.id, { modo: m })} />
              <BotaoRemover rotulo={`Remover comissão ${c.nome || ""}`} onClick={() => mudar({ comissoes: f.comissoes.filter((x) => x.id !== c.id) })} />
            </div>
          ))}
          <BotaoAdicionar onClick={() => mudar({ comissoes: [...f.comissoes, { id: novoId(), nome: "", modo: "pct", valor: "" }] })}>Comissão</BotaoAdicionar>
        </div>
      </Acordeao>

      <Acordeao titulo="Crianças e desconto" valor={[r.criancas > 0 ? `${r.criancas} crianças` : null, pctOuValor(f.desconto) ? `−${pctOuValor(f.desconto)}` : null].filter(Boolean).join(" · ") || "—"}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Criança paga" ajuda={f.preco_crianca.modo === "pct" ? "% do adulto" : "Valor fixo"}>
            <div className="flex gap-2">
              <Numero valor={f.preco_crianca.valor} onChange={(v) => mudar({ preco_crianca: { ...f.preco_crianca, valor: v } })} className="flex-1"
                prefixo={f.preco_crianca.modo === "valor" ? "R$" : undefined} sufixo={f.preco_crianca.modo === "pct" ? "%" : undefined} />
              <ModoValor modo={f.preco_crianca.modo} onChange={(m) => mudar({ preco_crianca: { ...f.preco_crianca, modo: m } })} />
            </div>
          </Campo>
          <Campo rotulo="Criança come" ajuda="% do que um adulto come"><Numero valor={f.consumo_crianca_pct} onChange={(v) => mudar({ consumo_crianca_pct: v })} sufixo="%" /></Campo>
          <Campo rotulo="Desconto no total" ajuda={r.desconto > 0 ? `= ${fmtReais(r.desconto)}` : undefined}>
            <div className="flex gap-2">
              <Numero valor={f.desconto.valor} onChange={(v) => mudar({ desconto: { ...f.desconto, valor: v } })} className="flex-1"
                prefixo={f.desconto.modo === "valor" ? "R$" : undefined} sufixo={f.desconto.modo === "pct" ? "%" : undefined} />
              <ModoValor modo={f.desconto.modo} onChange={(m) => mudar({ desconto: { ...f.desconto, modo: m } })} />
            </div>
          </Campo>
        </div>
      </Acordeao>

      <EquilibrioDoBuffet orc={orc} fichas={fichas} resumo={r} />
    </div>
  );
}

export function EtapaDRE({ orc, setOrc, resumo: r, fichas = [], recebido = 0 }) {
  const real = realizadoDoEvento(orc, r, { recebido });
  const estilo = { receita: "font-black text-slate-900", subtotal: "font-black text-slate-900 bg-slate-50", resultado: "font-black text-base", custo: "font-semibold text-slate-700", info: "text-slate-500" };
  const taxasPP = r.convidados > 0 ? (r.imposto + r.maquininha + r.comissoesTotal + r.prolabore) / r.convidados : 0;
  const conf = conferenciaDoEvento(r, real);
  const corConf = { ok: "border-emerald-200 bg-emerald-50", atencao: "border-amber-200 bg-amber-50", alerta: "border-red-200 bg-red-50", sem_dado: "border-slate-200 bg-slate-50" }[conf.situacao];
  // Uma coisa por vez (dono, 28/11/2026): DRE, realizado e custo por pessoa em abas.
  const [vista, setVista] = useState("dre");
  const VISTAS = [["dre", "DRE"], ["realizado", "Realizado"], ["pessoa", "Por pessoa"], ["buffet", "Buffet"]];
  return (
    <div className="space-y-3">
      <div className={`rounded-2xl border p-3 ${corConf}`}>
        <p className="text-sm font-bold text-slate-900">{conf.texto}</p>
        {conf.aviso && <p className="mt-1 text-xs text-slate-600">{conf.aviso}</p>}
        {conf.estouros.length > 0 && (
          <ul className="mt-2 space-y-1">
            {conf.estouros.map((e) => <li key={e.id} className="text-sm font-bold text-red-700">{e.rotulo}: gastou {fmtReais(e.real)}, orçado {fmtReais(e.orcado)} (+{fmtReais(e.diferenca)}{e.pct !== null ? `, ${e.pct.toLocaleString("pt-BR")}%` : ""})</li>)}
          </ul>
        )}
      </div>
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-hf-elevated p-1" role="tablist" aria-label="Visão do resultado">
        {VISTAS.map(([id, rot]) => (
          <button key={id} type="button" role="tab" aria-selected={vista === id} onClick={() => setVista(id)}
            className={`min-h-[40px] rounded-lg text-[13px] font-semibold ${vista === id ? "bg-hf-surface text-hf-text shadow-sm" : "text-hf-text-2"}`}>{rot}</button>
        ))}
      </div>
      {vista === "buffet" && <BuffetDoEvento orc={orc} setOrc={setOrc} resumo={r} fichas={fichas} />}
      {vista === "dre" && <Cartao titulo="DRE do evento" descricao="Só deste evento. Não entra no DRE do restaurante.">
        {!(r.receita > 0) && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">Defina o valor por pessoa (etapa Custos e preço).</p>}
        <ul className="divide-y divide-hf-border">
          {r.dre.map((l) => {
            const cor = l.tipo === "resultado" ? (r.prejuizo ? "text-red-600" : "text-emerald-700") : "";
            return (
              <li key={l.id} className={`flex items-baseline justify-between gap-3 py-2 text-sm ${estilo[l.tipo]} ${l.tipo === "subtotal" ? "-mx-3 px-3" : ""}`}>
                <span className={`min-w-0 ${cor}`}>{l.rotulo}</span>
                <span className={`shrink-0 text-right tabular-nums ${cor}`}>{fmtReais(l.valor)}
                  <span className="block text-[11px] font-medium text-slate-500">{fmtPct(l.pct)}{l.porPessoa !== null ? ` · ${fmtReais(l.porPessoa)}/pessoa` : ""}</span>
                </span>
              </li>
            );
          })}
        </ul>
        {r.meta.valor !== null && r.receita > 0 && (
          <p className={`mt-3 text-sm font-bold ${r.meta.atingida ? "text-emerald-700" : "text-amber-700"}`}>
            Meta de lucro: {fmtReais(r.meta.valor)}. {r.meta.atingida ? (r.meta.margem > 0 ? `Atingida, com ${fmtReais(r.meta.margem)} de margem de segurança.` : "Atingida.") : `Faltam ${fmtReais(r.meta.falta)}. Sugerido: ${r.precoSugeridoPorPessoa ? fmtReais(r.precoSugeridoPorPessoa) : "—"} por pessoa.`}
          </p>
        )}
      </Cartao>}

      {vista === "realizado" && <Cartao titulo="Orçado × realizado" descricao="Depois do evento, lance o que foi gasto de verdade. Linha em branco fica com o valor orçado.">
        <ul className="divide-y divide-hf-border">
          {real.linhas.map((l) => {
            const ruim = l.receita ? l.diferenca < -0.009 : l.diferenca > 0.009;
            const bom = l.receita ? l.diferenca > 0.009 : l.diferenca < -0.009;
            return (
              <li key={l.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-hf-text">{l.rotulo}</span>
                  <span className="block text-[11px] text-hf-text-2">Orçado {fmtReais(l.orcado)}{l.origem !== "orcado" ? <b className={`ml-1 ${ruim ? "text-red-600" : bom ? "text-emerald-700" : ""}`}>{l.diferenca > 0 ? "+" : ""}{fmtReais(l.diferenca)}</b> : null}{l.receita && real.recebido > 0 ? ` · recebido ${fmtReais(real.recebido)}` : ""}</span>
                </span>
                <Numero valor={orc.realizado?.[l.id] ?? ""} onChange={(v) => setOrc((o) => ({ ...o, realizado: { ...(o.realizado || {}), [l.id]: v } }))}
                  prefixo="R$" placeholder={fmtNumBR(l.real)} className="w-36 shrink-0 [&_input]:h-11 [&_input]:text-right" aria-label={`${l.rotulo} realizado`} />
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex items-baseline justify-between border-t-2 border-hf-border pt-2 font-black">
          <span className="text-hf-text">Lucro real</span>
          <span className={`text-right tabular-nums ${real.lucroReal < 0 ? "text-red-600" : "text-emerald-700"}`}>{fmtReais(real.lucroReal)}
            <span className="block text-[11px] font-semibold text-hf-text-2">orçado {fmtReais(real.lucroOrcado)} · {real.diferencaLucro > 0 ? "+" : ""}{fmtReais(real.diferencaLucro)}</span>
          </span>
        </div>
        {real.lancadas === 0 && <p className="mt-2 text-xs font-medium text-slate-500">Nenhum custo real lançado ainda.</p>}
      </Cartao>}

      {vista === "pessoa" && <Cartao titulo="Custo por pessoa" descricao="Quanto custa cada produto por convidado, e o custo final por pessoa contra o valor que você escolheu.">
        <div className="divide-y divide-slate-100">
          {r.itens.map((i) => <LinhaValor key={i.id} rotulo={<>{i.nome} <span className="text-xs font-medium text-slate-500">· {SECOES[i.secao].rotulo}</span></>} valor={fmtReais(i.custoPorPessoa)} />)}
          <LinhaValor forte rotulo="Cardápio por pessoa" valor={fmtReais(r.cmvPorPessoa)} />
          {r.convidados > 0 && (
            <>
              <LinhaValor rotulo="Equipe por pessoa" valor={fmtReais(r.equipe / r.convidados)} />
              <LinhaValor rotulo="Espaço, decoração e extras por pessoa" valor={fmtReais(r.extras / r.convidados)} />
              {r.receita > 0 && <LinhaValor rotulo="Taxas, comissões e pró-labore por pessoa" valor={fmtReais(taxasPP)} />}
              <LinhaValor forte rotulo="Custo por pessoa" valor={fmtReais(r.custoTotalPorPessoa ?? r.custoOperacaoPorPessoa)} />
            </>
          )}
          <LinhaValor forte rotulo={r.criancas > 0 || r.desconto > 0 ? "Valor médio por pessoa (com crianças e desconto)" : "Valor por pessoa para o cliente"}
            valor={r.precoPorPessoa > 0 ? fmtReais(r.criancas > 0 || r.desconto > 0 ? r.precoMedioPorPessoa : r.precoPorPessoa) : "—"} tom="text-emerald-700" />
          {r.lucroPorPessoa !== null && <LinhaValor forte rotulo="Lucro líquido por pessoa" valor={fmtReais(r.lucroPorPessoa)} tom={r.prejuizo ? "text-red-600" : "text-emerald-700"} />}
        </div>
      </Cartao>}
    </div>
  );
}


export function EtapaPagamentos({ pagamentos, salvarPagamentos, resumo: r, salvando, orc, setOrc, unidadeAtiva }) {
  const hoje = new Date().toISOString().slice(0, 10);
  // Vencimento do restante (dono, 21/11/2026): padrão pela condição da proposta
  // (X dias antes do evento); pode trocar por evento.
  const [restanteDias, setRestanteDias] = useState(null);
  useEffect(() => { if (unidadeAtiva) fetchModeloProposta(unidadeAtiva).then((x) => setRestanteDias(x?.data?.pagamento?.restante_dias ?? null)); }, [unidadeAtiva]);
  const sit = situacaoDoPagamento({ total: r.receita, pagamentos, vencimentoRestante: orc?.financeiro?.vencimento_restante, dataEvento: orc?.cliente?.data_evento, restanteDias, hojeIso: hoje });
  const mudarVencimento = (v) => setOrc?.((o) => ({ ...o, financeiro: { ...o.financeiro, vencimento_restante: v } }));
  const [novo, setNovo] = useState({ valor: "", data: hoje, metodo: "PIX", obs: "Sinal" });
  const [registrando, setRegistrando] = useState(false);
  const recebido = pagamentos.reduce((t, p) => t + (Number(p.valor) || 0), 0);
  const registrar = async () => {
    const valor = parseNumero(novo.valor);
    if (!(valor > 0)) return;
    const ok = await salvarPagamentos([...pagamentos, { ...novo, id: novoId(), valor }]);
    if (ok) { setNovo({ valor: "", data: hoje, metodo: novo.metodo, obs: "Restante" }); setRegistrando(false); }
  };
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-hf-border bg-hf-surface p-3">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["Evento", fmtReais(r.receita), "text-hf-text"], ["Recebido", fmtReais(recebido), "text-emerald-700"], ["Falta", fmtReais(Math.max(0, r.receita - recebido)), r.receita - recebido > 0.009 ? "text-amber-700" : "text-hf-text"]].map(([rot, val, tom]) => (
            <div key={rot} className="min-w-0">
              <p className="text-[11px] font-semibold text-hf-muted">{rot}</p>
              <p className={`truncate text-sm font-black tabular-nums ${tom}`}>{val}</p>
            </div>
          ))}
        </div>
        {r.receita > 0 && <div className="mt-2 h-2 overflow-hidden rounded-full bg-hf-elevated" aria-hidden="true"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, (recebido / r.receita) * 100)}%` }} /></div>}
      </section>
      {!registrando && sit.estado !== "pago" && (
        <button type="button" onClick={() => setRegistrando(true)} className="min-h-[52px] w-full rounded-2xl bg-hf-menu text-base font-bold text-white">+ Registrar pagamento</button>
      )}
      {(sit.estado === "parcial" || sit.estado === "nada") && (
        <div className={`rounded-2xl border p-3 ${sit.atrasado ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 basis-full">
              <p className={`text-sm font-bold ${sit.atrasado ? "text-red-700" : "text-slate-900"}`}>
                {sit.atrasado ? `Restante de ${fmtReais(sit.falta)} ATRASADO há ${sit.diasAtraso} dia(s)` : sit.vencimento ? `Restante de ${fmtReais(sit.falta)} vence em ${new Date(`${sit.vencimento}T12:00:00`).toLocaleDateString("pt-BR")}${sit.venceEm === 0 ? " (hoje)" : sit.venceEm ? ` (em ${sit.venceEm} dia(s))` : ""}` : `Falta ${fmtReais(sit.falta)}: defina quando vence`}
              </p>
            </div>
            <Campo rotulo="Vence em" className="w-full">
              <input type="date" value={orc?.financeiro?.vencimento_restante || sit.vencimento || ""} onChange={(e) => mudarVencimento(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500" />
            </Campo>
          </div>
        </div>
      )}
      {sit.estado === "pago" && <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-base font-black text-emerald-800">Pago integralmente{sit.ultimaData ? ` (último pagamento em ${new Date(`${sit.ultimaData}T12:00:00`).toLocaleDateString("pt-BR")})` : ""}.</p>}
      {(registrando || sit.estado === "pago") && registrando && <Cartao titulo="Registrar pagamento" acoes={<button type="button" onClick={() => setRegistrando(false)} className="min-h-[40px] px-2 text-sm font-semibold text-hf-text-2">Cancelar</button>}>
        <div className="space-y-4">
          {r.receita > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-bold text-slate-600">Valor rápido</p>
              <div className="flex flex-wrap gap-2">
                {[["Sinal 30%", r.receita * 0.3, "Sinal"], ["Sinal 50%", r.receita * 0.5, "Sinal"], ["Restante", Math.max(0, r.receita - recebido), "Restante"]].filter(([, v]) => v > 0.009).map(([rot, v, obs]) => (
                  <button key={rot} type="button" onClick={() => setNovo({ ...novo, valor: fmtNumBR(v), obs })} className="h-10 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-sm font-black text-emerald-900 hover:bg-emerald-100">{rot} · {fmtReais(v)}</button>
                ))}
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Valor"><Numero valor={novo.valor} onChange={(v) => setNovo({ ...novo, valor: v })} prefixo="R$" placeholder="0,00" className="[&_input]:h-12 [&_input]:text-lg [&_input]:font-black" /></Campo>
            <Campo rotulo="Data"><input type="date" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500" /></Campo>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-600">Forma</p>
            <div role="radiogroup" aria-label="Forma de pagamento" className="flex flex-wrap gap-2">
              {FORMAS_PAGAMENTO.map((fp) => (
                <button key={fp} type="button" role="radio" aria-checked={novo.metodo === fp} onClick={() => setNovo({ ...novo, metodo: fp })}
                  className={`h-10 rounded-xl border px-3 text-sm font-bold ${novo.metodo === fp ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"}`}>{fp}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-600">É o quê?</p>
            <div className="flex flex-wrap items-center gap-2">
              {["Sinal", "Parcela", "Restante", "Pagamento total"].map((o) => (
                <button key={o} type="button" aria-pressed={novo.obs === o} onClick={() => setNovo({ ...novo, obs: o })}
                  className={`h-10 rounded-xl border px-3 text-sm font-bold ${novo.obs === o ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"}`}>{o}</button>
              ))}
              <span className="min-w-[10rem] flex-1"><Texto valor={novo.obs} onChange={(v) => setNovo({ ...novo, obs: v })} placeholder="ou escreva" aria-label="Observação" /></span>
            </div>
          </div>
          <button type="button" onClick={registrar} disabled={salvando || !(parseNumero(novo.valor) > 0)} className="h-12 w-full rounded-xl bg-emerald-600 px-4 text-base font-black text-white hover:bg-emerald-700 disabled:opacity-50">
            Registrar {parseNumero(novo.valor) > 0 ? fmtReais(parseNumero(novo.valor)) : "pagamento"}
          </button>
        </div>
      </Cartao>}
      <Cartao titulo="Pagamentos recebidos">
        {pagamentos.length === 0 ? <p className="text-sm font-medium text-slate-500">Nenhum pagamento registrado.</p> : (
          <ul className="divide-y divide-slate-100">
            {pagamentos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="text-sm font-bold text-slate-900">{p.data ? new Date(`${String(p.data).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—"}</span>
                <span className="text-sm font-semibold text-slate-700">{p.metodo}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-600">{p.obs}</span>
                <span className="whitespace-nowrap text-sm font-black tabular-nums text-emerald-700">{fmtReais(p.valor)}</span>
                <BotaoRemover rotulo="Remover pagamento" onClick={() => salvarPagamentos(pagamentos.filter((x) => x.id !== p.id))} />
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
