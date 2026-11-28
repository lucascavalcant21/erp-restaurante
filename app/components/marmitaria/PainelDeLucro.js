"use client";

// O que mudou de custo, o que dá mais lucro e o que combinar. Contas em
// lib/marmitaria/painel-lucro.mjs; os números são os mesmos do Cardápio.

import { useEffect, useMemo, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useMarmitaria } from "./contexto";
import { useCardapio } from "./useCardapio";
import SimuladorDeVendas from "./SimuladorDeVendas";
import ComparadorDeApps from "./ComparadorDeApps";
import MotorDeLucro from "./MotorDeLucro";
import LucroPorCanal from "./LucroPorCanal";
import MetasDoNegocio from "./MetasDoNegocio";
import { rotuloDoLucro } from "../../lib/marmitaria/cardapio.mjs";
import { Abas, Aviso, Botao, Campo, Secao, Selo, brl, inputCls, lerNumero, markupPctTxt, pctTxt } from "./ui";
import { fetchVendas } from "../../lib/marmitaria/dados";
import { compararPromocoes, painelDeLucro } from "../../lib/marmitaria/painel-lucro.mjs";
import { somarDiasIso } from "../../lib/cmv-real.mjs";

const chip = (ativo) => `min-h-[40px] rounded-xl border px-3 text-sm font-bold transition ${ativo ? "border-hf-accent bg-hf-accent text-hf-accent-fg" : "border-hf-border bg-hf-surface text-hf-text-2 hover:bg-hf-elevated"}`;
const dataBr = (iso) => (iso ? iso.split("-").reverse().slice(0, 2).join("/") : "");
const sinalPct = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${pctTxt(v)}`);
const corLucro = (v) => (v < 0 ? "text-hf-danger" : "text-hf-text");

function Linha({ titulo, detalhe, valor, nota, negativo }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-hf-text">{titulo}</p>
        {detalhe && <p className="text-xs text-hf-muted">{detalhe}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p className={`text-sm font-black tabular-nums ${negativo ? "text-hf-danger" : "text-hf-text"}`}>{valor}</p>
        {nota && <p className="text-xs tabular-nums text-hf-muted">{nota}</p>}
      </div>
    </li>
  );
}

function Destaque({ rotulo, nome, valor }) {
  return (
    <div className="min-w-0 rounded-2xl bg-hf-elevated p-3">
      <p className="text-xs font-semibold text-hf-text-2">{rotulo}</p>
      <p className="mt-1 text-lg font-black tabular-nums text-hf-text">{valor}</p>
      {nome && <p className="text-xs text-hf-text-2">{nome}</p>}
    </div>
  );
}

function MudancasDeCusto({ mudancas }) {
  return (
    <Secao titulo="Mudanças de custo" subtitulo="Últimos 30 dias, com o preço de venda igual ao de hoje.">
      {!mudancas.length ? <p className="text-sm text-hf-text-2">Nenhum custo dos seus pratos mudou nesse período.</p> : (
        <ul className="space-y-3">
          {mudancas.map((m) => {
            const Icone = m.subiu ? TrendingUp : TrendingDown;
            return (
              <li key={m.insumoId} className={`rounded-2xl border-l-4 bg-hf-elevated/60 p-3 ${m.subiu ? "border-l-hf-danger" : "border-l-hf-accent"}`}>
                <p className="flex items-start gap-2 text-sm font-bold text-hf-text">
                  <Icone size={17} className={`mt-0.5 shrink-0 ${m.subiu ? "text-hf-danger" : "text-hf-accent"}`} />
                  <span>{m.nome} {m.subiu ? "subiu" : "caiu"} de {brl(m.valorAntes)} para {brl(m.valorAgora)}{m.porUnidade ? " por unidade de medida" : ""} ({sinalPct(m.pct)})</span>
                </p>
                <p className="ml-6 text-xs text-hf-muted">{m.data ? `Em ${dataBr(m.data)}` : ""}</p>
                <ul className="ml-6 mt-2 space-y-1.5">
                  {m.pratos.map((p) => (
                    <li key={p.id} className="text-sm text-hf-text-2">
                      <b className="text-hf-text">{p.nome}</b>: custo {sinalPct(p.custoPct)} ({brl(p.custoAntes)} para {brl(p.custoDepois)})
                      {p.lucroDepois != null && <>. Lucro {p.lucroDepois < p.lucroAntes ? "caiu" : "subiu"} de {brl(p.lucroAntes)} para <b className={corLucro(p.lucroDepois)}>{brl(p.lucroDepois)}</b></>}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </Secao>
  );
}

export default function PainelDeLucro({ abaInicial = "painel" }) {
  const { base, unidadeId } = useMarmitaria();
  const { canais, canal, setCanalId, combos, setCombos, ofertas, metaPct, catalogo, comum, linhas, mudancas, embutidos } = useCardapio();
  const [aba, setAba] = useState(["simulador", "metas", "apps"].includes(abaInicial) ? abaInicial : "painel");
  const [vendas, setVendas] = useState([]);
  const [itemId, setItemId] = useState("");

  useEffect(() => {
    if (!unidadeId) return;
    let vivo = true;
    const hoje = new Date().toLocaleDateString("sv-SE");
    fetchVendas(unidadeId, somarDiasIso(hoje, -30), hoje).then((r) => { if (vivo) setVendas(r.data || []); });
    return () => { vivo = false; };
  }, [unidadeId]);

  const p = useMemo(() => painelDeLucro({ linhas, vendas }), [linhas, vendas]);
  const falta = linhas[0]?.falta || null;
  const meta = lerNumero(metaPct);
  const alvoPct = meta === "" ? p.mediaPct : meta;
  const opcoes = useMemo(() => [...catalogo.marmita, ...catalogo.sobremesa.filter((i) => i.propria), ...catalogo.bebida.filter((i) => i.propria)].filter((i) => i.preco > 0 && i.custo != null), [catalogo]);
  const item = opcoes.find((i) => i.id === itemId) || opcoes[0] || null;
  const comparacao = useMemo(() => compararPromocoes({ item, comum }), [item, comum]);
  const margem = [...p.pratos].sort((a, b) => b.lucroPct - a.lucroPct);
  const pior = p.pratos[p.pratos.length - 1];

  return (
    <div className="space-y-4">
      {aba !== "apps" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase text-hf-muted">Vendendo em</span>
          {canais.map((c) => <button key={c.id} type="button" className={chip(c.id === canal.id)} onClick={() => setCanalId(c.id)}>{c.nome}</button>)}
        </div>
      )}
      <Abas abas={[{ id: "painel", rotulo: "Painel" }, { id: "metas", rotulo: "Metas" }, { id: "simulador", rotulo: "Simulador de vendas" }, { id: "apps", rotulo: "Comparar apps" }]} valor={aba} onChange={setAba} />
      {falta && <Aviso tipo="alerta">{falta}: preencha em <a href="/dashboard/marmitaria/configuracoes" className="font-bold underline">Configurações</a> para ver o lucro.</Aviso>}

      {aba === "apps" ? <ComparadorDeApps canais={canais} combos={combos} ofertas={ofertas} tributosPct={comum.tributosPct} embutidos={embutidos} /> : aba === "simulador" ? <SimuladorDeVendas linhas={linhas} embutidos={embutidos} config={base.config} vendas30={vendas} /> : aba === "metas" ? <MetasDoNegocio linhas={linhas} embutidos={embutidos} catalogo={catalogo} vendas30={vendas} pratos={p.pratos.map((x) => ({ id: linhas.find((l) => l.id === x.id)?.ficha?.id ?? x.id, nome: x.nome, lucro: x.lucro, preco: linhas.find((l) => l.id === x.id)?.sim?.com?.preco ?? 0 }))} /> : <>
      <LucroPorCanal canais={canais} combos={combos} tributosPct={comum.tributosPct} embutidos={embutidos} rotulo={rotuloDoLucro(embutidos)} />
      {!falta && <MotorDeLucro painel={p} linhas={linhas} comum={comum} metaPct={alvoPct} mudancas={mudancas} />}
      <MudancasDeCusto mudancas={mudancas} />

      {!falta && (p.pratos.length > 0 ? <>
        <Secao titulo="Lucratividade" subtitulo="Por pedido, nesta plataforma." direita={<Selo natureza="estimado" />}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Destaque rotulo="Maior lucro por pedido" nome={p.pratos[0].nome} valor={brl(p.pratos[0].lucro)} />
            <Destaque rotulo="Melhor margem" nome={margem[0].nome} valor={pctTxt(margem[0].lucroPct)} />
            <Destaque rotulo="Menor lucro por pedido" nome={pior.nome} valor={brl(pior.lucro)} />
            <Destaque rotulo={p.mediaPonderada ? "Média pelas vendas" : "Média dos pratos"} valor={pctTxt(p.mediaPct)} />
          </div>
          <ul className="mt-3 divide-y divide-hf-border">
            {p.pratos.map((x) => <Linha key={x.id} titulo={x.nome} detalhe={`${x.categoria} · Markup ${markupPctTxt(x.markup)} · CMV ${pctTxt(x.cmvPct)}`} valor={brl(x.lucro)} nota={pctTxt(x.lucroPct)} negativo={x.lucro < 0} />)}
          </ul>
        </Secao>

        <Secao titulo="O que mais rendeu" subtitulo="Vendas lançadas nos últimos 30 dias × lucro de hoje por pedido." direita={<Selo natureza="estimado" />}>
          {p.maisGanho.length ? (
            <ul className="divide-y divide-hf-border">
              {p.maisGanho.map((x) => <Linha key={x.id} titulo={x.nome} detalhe={`${x.vendidas.toLocaleString("pt-BR")} vendidas`} valor={brl(x.ganho)} negativo={x.ganho < 0} />)}
            </ul>
          ) : <p className="text-sm text-hf-text-2">DADOS INSUFICIENTES: nenhuma venda lançada nos últimos 30 dias.</p>}
        </Secao>
      </> : <Secao titulo="Lucratividade"><p className="text-sm text-hf-text-2">DADOS INSUFICIENTES: faltam pratos com preço e custo nesta plataforma.</p></Secao>)}

      {!falta && <>
        <Secao titulo="Combos" subtitulo="Comparados com os mesmos itens vendidos separados." direita={<Selo natureza="simulacao" />}>
          {p.combos.length ? (
            <ul className="divide-y divide-hf-border">
              {p.combos.map((c) => <Linha key={c.id} titulo={c.nome} detalhe={c.lucroSem == null ? null : `Separado: ${brl(c.lucroSem)}`} valor={brl(c.lucro)} nota={c.diferenca == null ? pctTxt(c.lucroPct) : `${c.diferenca >= 0 ? "+" : "−"} ${brl(Math.abs(c.diferenca))} por pedido`} negativo={c.lucro < 0} />)}
            </ul>
          ) : <p className="text-sm text-hf-text-2">Nenhum combo com preço no Cardápio.</p>}
        </Secao>

        <Secao titulo="Promoções" subtitulo="O que sobra em cada pedido." direita={<Selo natureza="simulacao" />}>
          {p.promocoes.length > 0 && (
            <ul className="mb-3 divide-y divide-hf-border">
              {p.promocoes.map((c) => <Linha key={c.id} titulo={`${c.nome}: ${c.rotulo}`} detalhe={c.prejuizo ? "Dá prejuízo em cada pedido" : c.vezes > 1 ? `Precisa vender ${c.vezes.toLocaleString("pt-BR")}× mais para empatar` : null} valor={brl(c.lucro)} nota={pctTxt(c.lucroPct)} negativo={c.lucro < 0} />)}
            </ul>
          )}
          {item ? <>
            <Campo rotulo="2 por 1 ou só desconto? Compare">
              <select className={inputCls} value={item.id} onChange={(e) => setItemId(e.target.value)}>{opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
            </Campo>
            <ul className="mt-2 divide-y divide-hf-border">
              {comparacao.map((c) => <Linha key={c.id} titulo={c.rotulo} detalhe={`Cliente paga ${brl(c.paga)} e leva ${c.unidades}`} valor={brl(c.lucro)} nota={c.unidades > 1 ? `${brl(c.lucroPorUnidade)} por unidade` : pctTxt(c.lucroPct)} negativo={c.lucro < 0} />)}
            </ul>
          </> : <p className="text-sm text-hf-text-2">Faltam itens com preço e custo para comparar.</p>}
        </Secao>

        {/* As sugestões de combo foram para o módulo Combos (dono, 28/11/2026). */}
        <a href="/dashboard/marmitaria/marmitas/combos?aba=sugestoes" className="flex min-h-[56px] items-center justify-between rounded-2xl border border-hf-border bg-hf-surface px-4 text-sm font-bold text-hf-text">
          Sugestões de combos, com o lucro em cada plataforma <span aria-hidden="true">→</span>
        </a>
      </>}
      </>}
    </div>
  );
}
