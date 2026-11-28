"use client";

import { useState, useEffect, useMemo, Fragment } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, PieChart, Search, Loader2, X, Save, AlertTriangle, Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useERP } from "../../../context/ERPContext";
import { fetchFichas } from "../../../lib/operacao";
import { fetchProdutos } from "../../../lib/vendas";
import { fetchColaboradores, fetchRecibosPrestacaoUnidade } from "../../../lib/rh";
import { fetchParams, salvarParams, PARAMS_PADRAO } from "../../../lib/parametros";
import { fetchPainelCaixa } from "../../../lib/financeiro";
import { calcularCMO } from "../../../lib/cmo.mjs";
import {
  contasPorDia, equilibrioDoCardapio, mediaItensPorDia,
  simularCardapio, LIMITE_PRATOS, LIMITE_BEBIDAS,
} from "../../../lib/custo-diario.mjs";
import { dadosDoPrato, fatiasDoPrato, precoSugerido } from "../../../lib/pizza-do-prato.mjs";
import { lacunasDoCusto } from "../../../lib/lacunas-custo.mjs";
import PizzaDoPrato from "../../operacao/fichas/PizzaDoPrato";
import VisaoPeriodo from "./VisaoPeriodo";
import { DESPESAS_OPERACIONAIS, DESPESAS_VARIAVEIS, contasFixas, pesoNoFaturamento } from "../../../lib/composicao-preco.mjs";
import { fmtReais, fmtPct, percentualDe } from "../../../lib/valor-percentual.mjs";
import CampoDecimal from "../../../components/CampoDecimal";
import NoBolso from "../../../components/metas/NoBolso";

const fmt = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Os custos do mês que o dono preenche aqui mesmo, sem ir a outra tela.
// Despesas operacionais do mês: a lista única da composição do preço.
const CAMPOS_FIXO = DESPESAS_OPERACIONAIS;
const CAMPOS_VARIAVEL = [
  ...DESPESAS_VARIAVEIS.map(([chave, rotulo]) => [chave, `${rotulo} (%)`]),
  // Estes dois vieram da tela Ponto de Equilíbrio, absorvida por esta. São
  // estimativas do cardápio inteiro: a pizza de cada prato usa o CMV e a
  // embalagem REAIS da ficha, não estes.
  ["meta_cmv", "Meta de CMV (%)"],
  // Meta de lucro: configuração, comparada com o resultado calculado de cada
  // prato (nunca o substitui). É também o alvo do preço sugerido.
  ["margem_alvo_pct", "Meta de lucro (%)"],
];
// Embalagem fica fora do grupo de percentuais: uma caixa custa o que custa,
// não uma fatia do preço. Na conta do equilíbrio ela vira percentual pelo
// preço médio do cardápio.
const CAMPOS_REAIS = [["embalagem_valor", "Embalagem (R$ por prato)"]];
const CAMPOS_VOLUME = [["dias_operacao_mes", "Dias que abre no mês"], ["pratos_por_dia", "Pratos por dia"]];

// Campo de número dos custos, com vírgula automática (CampoDecimal): só se
// digitam os números. Valor zero aparece VAZIO, com o zero no placeholder — a
// tela não fica coberta de zeros que não são informação. Vazio e zero
// significam a mesma coisa aqui: sem custo.
function CampoNumero({ rotulo, valor, onChange, step = "0.01", destacado = false }) {
  const casas = step === "1" ? 0 : step === "0.1" ? 1 : 2;
  return (
    <label className="min-w-0">
      <span className="block truncate text-3xs font-bold text-fg">{rotulo}</span>
      <CampoDecimal
        casas={casas} placeholder="0"
        value={Number(valor) ? valor : ""}
        onChange={(e) => onChange(e.target.value)}
        className={`mt-0.5 h-10 w-full min-w-0 rounded-lg border px-2 text-sm font-bold text-slate-800 outline-none placeholder:font-medium placeholder:text-dim focus:border-emerald-500 ${destacado ? "border-slate-400 bg-white" : "border-line bg-card"}`}
      />
    </label>
  );
}

// O aviso e a pizza de um prato aberto (no cartão do celular e na tabela).
function DetalheDoPrato({ x, paramsComCmo }) {
  return (
    <div className="mt-3 md:mx-auto md:max-w-xl">
      {(x.entrada.semCusto || x.entrada.semRendimento) && (
        <p className="mb-3 flex items-start gap-1.5 rounded-lg bg-card px-2.5 py-2 text-3xs font-bold text-slate-900">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          {x.entrada.semCusto
            ? "Este item não tem custo de produto na ficha (revenda, por exemplo). O lucro está alto porque falta o custo, não porque ele é bom."
            : "A ficha não diz em quantas porções rende, então o rendimento inteiro está valendo como uma porção. Se ela rende mais de uma, defina o peso da porção na ficha."}
        </p>
      )}
      <div className="mx-auto max-w-md">
        <PizzaDoPrato {...x.entrada} />
        {!x.entrada.semCusto && <NoBolso lucro={x.conta.prejuizo > 0 ? -x.conta.prejuizo : x.conta.lucro} preco={x.conta.preco} metaPct={paramsComCmo.margem_alvo_pct ?? null} metaReais={paramsComCmo.lucro_alvo_reais ?? null} rotulo="Lucro" />}
      </div>
    </div>
  );
}

/* Contas do mês como cadastro (dono, 28/11/2026: "não consigo criar ou apagar
 * custos"): cada conta numa linha com o valor; dá para renomear, apagar e criar.
 * As padrão do sistema, ao apagar, só somem da lista (valor vai a zero). */
function ContasDoMes({ params, setParams, editar }) {
  const [renomeando, setRenomeando] = useState(null);
  const contas = contasFixas(params);
  const total = contas.reduce((t, c) => t + (Number(c.valor) || 0), 0);
  const mudarPropria = (id, m) => setParams((p) => ({ ...p, custos_proprios: (p.custos_proprios || []).map((c) => (String(c.id) === id ? { ...c, ...m } : c)) }));
  const renomear = (c, nome) => c.propria
    ? mudarPropria(c.id, { nome })
    : setParams((p) => ({ ...p, rotulos_custos: { ...(p.rotulos_custos || {}), [c.chave]: nome } }));
  const apagar = (c) => {
    if (!window.confirm(`Apagar "${c.rotulo}" dos custos do mês?`)) return;
    if (c.propria) setParams((p) => ({ ...p, custos_proprios: (p.custos_proprios || []).filter((x) => String(x.id) !== c.id) }));
    else setParams((p) => ({ ...p, [c.chave]: 0, custos_ocultos: [...new Set([...(p.custos_ocultos || []), c.chave])] }));
  };
  const criar = () => {
    const id = `c${Date.now().toString(36)}`;
    setParams((p) => ({ ...p, custos_proprios: [...(p.custos_proprios || []), { id, nome: "", valor: 0 }] }));
    setRenomeando(`proprio:${id}`);
  };
  const ocultas = DESPESAS_OPERACIONAIS.filter(([k]) => (params.custos_ocultos || []).includes(k) && !(Number(params[k]) > 0));
  return (
    <section className="mt-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Custos fixos do mês</p>
        <p className="text-sm font-black tabular-nums text-fg">{fmt(total)}</p>
      </div>
      <ul className="mt-1.5 divide-y divide-line rounded-xl border border-line bg-card">
        {contas.map((c) => (
          <li key={c.chave} className="flex items-center gap-2 px-2 py-1.5">
            <div className="min-w-0 flex-1">
              {renomeando === c.chave ? (
                <input autoFocus defaultValue={c.propria ? (params.custos_proprios || []).find((x) => String(x.id) === c.id)?.nome || "" : c.rotulo} maxLength={60}
                  onBlur={(e) => { renomear(c, e.target.value.trim()); setRenomeando(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} placeholder="Nome do custo"
                  aria-label="Nome do custo" className="h-10 w-full rounded-lg border border-emerald-500 bg-white px-2 text-sm font-bold text-slate-800 outline-none" />
              ) : (
                <button type="button" onClick={() => setRenomeando(c.chave)} className="flex min-h-[40px] w-full items-center gap-1.5 text-left text-sm font-bold text-fg">
                  <span className="truncate">{c.rotulo}</span><Pencil size={12} className="shrink-0 text-subtle" aria-label="Renomear" />
                </button>
              )}
            </div>
            <CampoDecimal casas={2} placeholder="0" value={Number(c.valor) ? c.valor : ""} aria-label={`Valor de ${c.rotulo}`}
              onChange={(e) => (c.propria ? mudarPropria(c.id, { valor: Number(e.target.value) || 0 }) : editar(c.chave, e.target.value))}
              className="h-10 w-28 shrink-0 rounded-lg border border-line bg-card px-2 text-right text-sm font-bold text-slate-800 outline-none placeholder:text-dim focus:border-emerald-500" />
            <button type="button" onClick={() => apagar(c)} aria-label={`Apagar ${c.rotulo}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-subtle hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={criar} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-dashed border-line px-3 text-sm font-bold text-fg"><Plus size={15} /> Adicionar custo</button>
        {ocultas.length > 0 && (
          <select value="" onChange={(e) => { const k = e.target.value; if (k) setParams((p) => ({ ...p, custos_ocultos: (p.custos_ocultos || []).filter((x) => x !== k) })); }}
            aria-label="Trazer de volta um custo apagado" className="min-h-[44px] rounded-xl border border-line bg-card px-2 text-sm font-semibold text-fg-soft">
            <option value="">Trazer de volta…</option>
            {ocultas.map(([k, r]) => <option key={k} value={k}>{params.rotulos_custos?.[k] || r}</option>)}
          </select>
        )}
      </div>
      <p className="mt-1 text-2xs font-semibold text-subtle">Lembre de salvar. Toque no nome para renomear.</p>
    </section>
  );
}

// Como os custos do mês (CMO, despesas, pró-labore) entram em cada produto.
function PainelRateio({ params, editar, faturamento30 }) {
  const porFaturamento = Number(params.rateio_por_faturamento) === 1;
  const fat = Number(params.faturamento_mes_ref) || 0;
  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Rateio na precificação</p>
      <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Método de rateio">
        {[[0, "Por prato", "custo do mês ÷ pratos no mês — mesmo valor para todo produto"],
          [1, "Pelo faturamento", "custo do mês ÷ faturamento — proporcional ao preço"]].map(([v, rotulo, ajuda]) => (
          <button key={v} type="button" role="radio" aria-checked={(porFaturamento ? 1 : 0) === v}
            onClick={() => editar("rateio_por_faturamento", v)}
            className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-left ${(porFaturamento ? 1 : 0) === v ? "border-emerald-500 bg-emerald-50" : "border-line bg-card"}`}>
            <span className="block text-xs font-black text-fg">{rotulo}</span>
            <span className="block text-3xs font-semibold text-subtle">{ajuda}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div className="w-48">
          <CampoNumero rotulo="Faturamento mensal de referência (R$)" valor={params.faturamento_mes_ref} onChange={(v) => editar("faturamento_mes_ref", v)} destacado={porFaturamento && !fat} />
        </div>
        <p className="min-w-0 flex-1 text-2xs font-bold text-fg">
          {faturamento30 !== null
            ? <>Vendas registradas nos últimos 30 dias: <b className="text-slate-800">{fmtReais(faturamento30)}</b> (real).{" "}
                <button type="button" onClick={() => editar("faturamento_mes_ref", Math.round(faturamento30 * 100) / 100)} className="font-black text-accent underline underline-offset-2">usar este valor</button></>
            : "Sem vendas registradas nos últimos 30 dias para medir o faturamento — informe uma referência."}
        </p>
      </div>
    </div>
  );
}

// Pró-labore dos sócios: categoria própria — não é CMO nem lucro.
function PainelProLabore({ lista, faturamentoRef, onChange }) {
  const total = lista.reduce((s, p) => s + (Number(p.valor_mensal) || 0), 0);
  const mudar = (i, campo, valor) => onChange(lista.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)));
  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Pró-labore (por mês)</p>
        <p className="text-2xs font-bold text-fg">
          {fmtReais(total)}{faturamentoRef > 0 && total > 0 ? ` · ${fmtPct(percentualDe(total, faturamentoRef))} do faturamento` : ""}
        </p>
      </div>
      <div className="mt-1.5 space-y-2">
        {lista.map((p, i) => (
          <div key={p.id || i} className="grid grid-cols-[minmax(0,1fr)_110px_110px_36px] items-end gap-2">
            <label className="min-w-0">
              <span className="block truncate text-3xs font-bold text-fg">Sócio</span>
              <input value={p.socio} onChange={(e) => mudar(i, "socio", e.target.value)} placeholder="Nome"
                className="mt-0.5 h-10 w-full min-w-0 rounded-lg border border-line bg-card px-2 text-sm font-bold text-slate-800 outline-none focus:border-emerald-500" />
            </label>
            <CampoNumero rotulo="Valor mensal" valor={p.valor_mensal} onChange={(v) => mudar(i, "valor_mensal", Number(v) || 0)} />
            <label className="min-w-0">
              <span className="block truncate text-3xs font-bold text-fg">A partir de</span>
              <input type="month" value={p.competencia || ""} onChange={(e) => mudar(i, "competencia", e.target.value)}
                className="mt-0.5 h-10 w-full min-w-0 rounded-lg border border-line bg-card px-1 text-xs font-bold text-slate-800 outline-none focus:border-emerald-500" />
            </label>
            <button type="button" onClick={() => onChange(lista.filter((_, j) => j !== i))} aria-label={`Remover ${p.socio || "sócio"}`}
              className="grid h-10 w-9 place-items-center rounded-lg border border-line text-subtle hover:text-red-600"><X size={14} /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...lista, { id: `pl${Date.now()}`, socio: "", valor_mensal: 0, competencia: "" }])}
        className="mt-2 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-fg hover:border-emerald-300">
        + Adicionar sócio
      </button>
      <p className="mt-1.5 text-3xs font-semibold text-subtle">Entra no preço por rateio, como o CMO e as despesas. A unidade é a selecionada no topo.</p>
    </div>
  );
}

const ABAS = [
  { id: "todos", rotulo: "Tudo" },
  { id: "cozinha", rotulo: "Cozinha" },
  { id: "bar", rotulo: "Bar" },
];

export default function PizzaDoLucroPage() {
  const router = useRouter();
  const { unidadeAtiva } = useERP();
  const [fichas, setFichas] = useState([]);
  const [produtos, setProdutos] = useState([]);
  const [params, setParams] = useState(PARAMS_PADRAO);
  const [cmo, setCmo] = useState(null);
  const [equipe, setEquipe] = useState([]);
  // A visao pode vir pela URL: o aviso do painel manda ?ver=conferir para cair
  // direto no que esta faltando, em vez de largar a pessoa na aba de pratos e
  // esperar que ela ache a aba certa.
  const [visao, setVisao] = useState(() => {
    if (typeof window === "undefined") return "pratos";
    const ver = new URLSearchParams(window.location.search).get("ver");
    return ["pratos", "periodo", "dia", "simulacao", "conferir"].includes(ver) ? ver : "pratos";
  }); // pratos | dia | simulacao | conferir
  // Cardápio montado: { fichaId: quantidade no mês }.
  const [montado, setMontado] = useState({});
  const [buscaMontar, setBuscaMontar] = useState("");
  // Média real de itens vendidos por dia, medida nas vendas dos últimos 30
  // dias. Existe para o dono não ter que adivinhar o número que mais pesa
  // na conta.
  const [medido, setMedido] = useState(null);
  // Faturamento real dos últimos 30 dias (soma das vendas): referência para o
  // rateio proporcional e para o peso do CMO na operação.
  const [faturamento30, setFaturamento30] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState("todos");
  const [escolhida, setEscolhida] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  // null = decide sozinho. Quem ainda não preencheu precisa ver os campos;
  // quem já preencheu não quer a configuração ocupando o topo das três abas
  // toda vez que abre a tela.
  const [painelAberto, setPainelAberto] = useState(null);

  useEffect(() => {
    if (!unidadeAtiva || unidadeAtiva === "todas") return;
    let ativo = true;
    setLoading(true);
    Promise.all([
      fetchFichas(unidadeAtiva), fetchProdutos(unidadeAtiva), fetchParams(unidadeAtiva),
      fetchColaboradores(unidadeAtiva), fetchRecibosPrestacaoUnidade(unidadeAtiva),
      (() => {
        const fim = new Date();
        const inicio = new Date(fim.getTime() - 30 * 86400000);
        return fetchPainelCaixa(unidadeAtiva, inicio.toISOString(), fim.toISOString());
      })(),
    ]).then(([resFichas, resProdutos, resParams, resEquipe, resRecibos, resCaixa]) => {
      if (!ativo) return;
      setFichas(resFichas.data || []);
      setProdutos(resProdutos.data || []);
      const carregados = { ...PARAMS_PADRAO, ...(resParams.data || {}) };
      setParams(carregados);
      // A decisão de abrir ou não é tomada UMA VEZ, com o que veio do banco.
      // Antes ela era recalculada a cada tecla: ao digitar o primeiro número
      // no Aluguel a condição "já configurado" virava verdadeira e o painel
      // fechava no meio da digitação, embaralhando o que estava sendo escrito.
      // Se as vendas dizem outra coisa, o painel abre: o divisor errado faz o
      // cardapio inteiro mentir, e fechado ninguem descobre isso.
      const medicao = mediaItensPorDia(resCaixa?.data?.vendas || []);
      const noBanco = Number(carregados.pratos_por_dia) || 0;
      const discorda = medicao.temDados && noBanco > 0
        && Math.abs(Math.round(medicao.media) - noBanco) / noBanco >= 0.1;
      setPainelAberto(discorda || !(
        Number(carregados.dias_operacao_mes) > 0
        && Number(carregados.pratos_por_dia) > 0
        && contasFixas(carregados).some((c) => Number(c.valor) > 0)
      ));
      // Usa o cálculo que o DRE já usa: folha dos contratados + diárias de
      // extras EFETIVAMENTE PAGAS (recibo). Duas contas de CMO no mesmo
      // sistema acabariam divergindo.
      setEquipe(resEquipe.data || []);
      setCmo(calcularCMO({ colaboradores: resEquipe.data || [], recibos: resRecibos.data || [] }));
      setMedido(medicao);
      const vendas30 = resCaixa?.data?.vendas || [];
      setFaturamento30(vendas30.length ? vendas30.reduce((s, v) => s + (Number(v.total) || 0), 0) : null);
      setLoading(false);
    });
    return () => { ativo = false; };
  }, [unidadeAtiva]);

  // O CMO NÃO é digitado: sai do RH (folha dos contratados) mais as diárias de
  // extras com recibo pago. Digitar de novo um número que o sistema já sabe é
  // pedir para os dois ficarem diferentes.
  // Encargos e provisões: % configurado sobre a folha dos contratados.
  const cmoEncargos = cmo ? (cmo.folha * (Number(params.encargos_folha_pct) || 0)) / 100 : 0;
  const cmoTotal = cmo ? cmo.total + cmoEncargos : 0;
  const paramsComCmo = useMemo(() => ({
    ...params,
    custo_cmo_mes: cmoTotal,
    cmo_folha_mes: cmo ? cmo.folha : 0,
    cmo_extras_mes: cmo ? cmo.extras : 0,
    cmo_encargos_mes: cmoEncargos,
  }), [params, cmo, cmoTotal, cmoEncargos]);

  const editar = (chave, valor) => {
    setSalvo(false);
    // Texto intermediário ("." , "-", vazio) vira 0 em vez de NaN: um NaN aqui
    // contamina o custo inteiro e aparece como "R$ NaN" na tela.
    const n = Number(valor);
    setParams((p) => ({ ...p, [chave]: Number.isFinite(n) ? n : 0 }));
  };

  const salvar = async () => {
    setSalvando(true);
    // Grava o CMO calculado, não zero. Esta tela recalcula ao vivo a cada
    // abertura, mas o parâmetro custo_cmo_mes é lido por outras contas do
    // sistema: gravar zero derrubaria o custo fixo delas pelo valor inteiro da
    // folha, sem ninguém perceber. O valor gravado é o retrato para quem lê.
    // Grava o retrato do CMO aberto (folha, extras, encargos): as fichas
    // mostram o CMO rateado parte a parte a partir dele.
    const resposta = await salvarParams(unidadeAtiva, {
      ...params,
      custo_cmo_mes: cmoTotal,
      cmo_folha_mes: cmo ? cmo.folha : 0,
      cmo_extras_mes: cmo ? cmo.extras : 0,
      cmo_encargos_mes: cmoEncargos,
    });
    setSalvando(false);
    if (!resposta?.error) { setSalvo(true); setTimeout(() => setSalvo(false), 2500); }
  };

  const ranking = useMemo(() => {
    return fichas
      .filter((f) => !f.eh_base)
      .map((f) => {
        const entrada = dadosDoPrato(f, { fichas, produtos, params: paramsComCmo });
        // A abertura do CMO (folha, extras, encargos) vem de paramsComCmo.
        const conta = fatiasDoPrato(entrada);
        // Os mesmos valores da pizza, prontos para as colunas da lista.
        const porFatia = (id) => conta.fatias.find((x) => x.id === id)?.valor || 0;
        return {
          ficha: f, entrada, conta,
          cmv: porFatia("cmv"), cmoUnit: porFatia("cmo"),
          fixoUnit: porFatia("fixo"), variavelUnit: porFatia("variavel"), proLaboreUnit: porFatia("prolabore"),
          sugerido: entrada.semCusto
            ? null
            : precoSugerido({ ...entrada, margemAlvoPct: paramsComCmo.margem_alvo_pct, lucroAlvoReais: paramsComCmo.lucro_alvo_reais, params: paramsComCmo }),
        };
      })
      .filter((x) => x.conta.preco > 0)
      .sort((a, b) => {
        // Do que mais sobra para o que menos sobra. Quem dá prejuízo tem sobra
        // negativa e cai no fim sozinho, sem precisar de regra.
        const sobra = (x) => (x.conta.prejuizo > 0 ? -x.conta.prejuizo : x.conta.lucro) / x.conta.preco;
        return sobra(b) - sobra(a);
      });
  }, [fichas, produtos, paramsComCmo]);

  const daAba = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return ranking.filter((x) => {
      if (aba !== "todos" && x.entrada.departamento !== aba) return false;
      return !q || String(x.ficha.nome_receita || "").toLowerCase().includes(q);
    });
  }, [ranking, busca, aba]);

  const filtrado = daAba;

  const atual = escolhida ? ranking.find((x) => x.ficha.id === escolhida) : filtrado[0];
  const contarAba = (id) => ranking.filter((x) => id === "todos" || x.entrada.departamento === id).length;
  const semVolume = !(Number(params.dias_operacao_mes) > 0 && Number(params.pratos_por_dia) > 0);
  // Enquanto não carregou, o painel fica aberto: melhor mostrar os campos do
  // que piscar fechado e abrir.
  const abrirPainel = painelAberto !== false;

  // O que as vendas dizem, arredondado para prato inteiro.
  const medidoDia = medido?.temDados ? Math.round(medido.media) : null;
  const usandoOutro = Number(params.pratos_por_dia) || 0;
  // "Diferente" com folga: brigar por um prato a mais ou a menos e barulho,
  // mas 10% de erro no divisor e 10% de erro no custo de TODO prato da casa.
  const medidoDiverge = medidoDia != null && usandoOutro > 0
    && Math.abs(medidoDia - usandoOutro) / usandoOutro >= 0.1;

  // O que impede os numeros desta tela de estarem certos. Sai de fichas e
  // produtos, que a tela ja carregou — nenhuma consulta a mais.
  const lacunas = useMemo(() => lacunasDoCusto({ fichas, produtos }), [fichas, produtos]);

  const dias = Number(params.dias_operacao_mes) || 0;
  const contasDia = useMemo(() => contasPorDia(params, dias), [params, dias]);
  // CMO com encargos (o mesmo que entra na composição do preço).
  const proLaboreMes = (params.pro_labore || []).reduce((s, p) => s + (Number(p.valor_mensal) || 0), 0);
  // Preço médio do que se vende de verdade, para converter a embalagem em
  // reais num percentual sobre a venda.
  const precoMedio = useMemo(() => {
    const comPreco = ranking.filter((x) => x.conta.preco > 0);
    if (!comPreco.length) return 0;
    return comPreco.reduce((soma, x) => soma + x.conta.preco, 0) / comPreco.length;
  }, [ranking]);

  const equilibrio = useMemo(
    () => equilibrioDoCardapio({ params, cmoMes: cmoTotal, precoMedio }),
    [params, cmoTotal, precoMedio]);

  const pratosNoMes = (Number(params.dias_operacao_mes) || 0) * (Number(params.pratos_por_dia) || 0);
  const rateioPorPratoTotal = pratosNoMes > 0
    ? (contasDia.totalMes + cmoTotal + proLaboreMes) / pratosNoMes : 0;

  // O cardápio montado, com os dados que cada prato já tem na lista.
  const itensMontados = useMemo(() => {
    return Object.entries(montado)
      .map(([id, quantidade]) => {
        const linha = ranking.find((x) => x.ficha.id === id);
        if (!linha) return null;
        return {
          id,
          nome: linha.ficha.nome_receita,
          departamento: linha.entrada.departamento,
          preco: linha.entrada.preco,
          custoCmvUnit: linha.entrada.custoIngredientes + linha.entrada.custoEmbalagem,
          impostoPct: linha.entrada.impostoPct,
          taxaMaquininhaPct: linha.entrada.taxaMaquininhaPct,
          quantidade,
        };
      })
      .filter(Boolean);
  }, [montado, ranking]);

  const cardapio = useMemo(
    () => simularCardapio({ itens: itensMontados, custoFixoMes: contasDia.totalMes + proLaboreMes, cmoMes: cmoTotal }),
    [itensMontados, contasDia.totalMes, proLaboreMes, cmoTotal]);

  const qtdPratos = itensMontados.filter((x) => x.departamento !== "bar").length;
  const qtdBebidas = itensMontados.filter((x) => x.departamento === "bar").length;

  const podeAdicionar = (dep) => (dep === "bar" ? qtdBebidas < LIMITE_BEBIDAS : qtdPratos < LIMITE_PRATOS);

  const adicionar = (linha) => {
    if (montado[linha.ficha.id] !== undefined) return;
    if (!podeAdicionar(linha.entrada.departamento)) return;
    setMontado((m) => ({ ...m, [linha.ficha.id]: 100 }));
    setBuscaMontar("");
  };
  const mudarQtd = (id, v) => setMontado((m) => ({ ...m, [id]: Math.max(0, Number(v) || 0) }));
  const remover = (id) => setMontado((m) => { const p = { ...m }; delete p[id]; return p; });

  // Sugestões de quem ainda não está no cardápio.
  const sugestoes = useMemo(() => {
    const q = buscaMontar.trim().toLowerCase();
    if (!q) return [];
    return ranking
      .filter((x) => montado[x.ficha.id] === undefined
        && String(x.ficha.nome_receita || "").toLowerCase().includes(q))
      .slice(0, 8);
  }, [buscaMontar, ranking, montado]);


  return (
    <div className="min-h-screen bg-hf-bg pb-16">
      <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => router.push("/dashboard/financeiro")}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-card text-slate-900 hover:bg-slate-200"
            aria-label="Voltar ao módulo Financeiro">
            <ArrowLeft size={19} />
          </button>
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight text-fg">
              <PieChart className="text-success" size={24} /> Pizza do Lucro
            </h1>
            <p className="text-xs font-bold text-fg">Para onde vai cada real que você vende.</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {[["pratos", "Pizza dos pratos"], ["periodo", "Visão do período"], ["dia", "Custo por dia"], ["simulacao", "Simulação"], ["conferir", "O que falta"]].map(([id, rotulo]) => (
            <button key={id} onClick={() => setVisao(id)}
              className={`rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-widest transition-colors ${visao === id ? "bg-accent text-accent-fg" : "border border-line bg-card text-fg hover:bg-white"}`}>
              {rotulo}
            </button>
          ))}
        </div>

        {/* Custos do mês, editáveis aqui mesmo. */}
        <div className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setPainelAberto(!abrirPainel)}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
              aria-expanded={abrirPainel}>
              <ChevronDown size={16} className={`shrink-0 text-subtle transition-transform ${abrirPainel ? "" : "-rotate-90"}`} />
              <span className="min-w-0">
                <span className="block text-3xs font-bold uppercase tracking-widest text-subtle">Custos do mês</span>
                {/* Fechado, a linha precisa dizer o suficiente para ninguém
                    abrir só para conferir se está preenchido. */}
                {!abrirPainel && (
                  <span className="block truncate text-2xs font-bold text-fg">
                    {fmt(contasDia.totalMes)} de despesas + {fmt(cmoTotal)} de CMO{proLaboreMes > 0 ? ` + ${fmt(proLaboreMes)} de pró-labore` : ""} · {dias || 0} dias · toque para editar
                  </span>
                )}
              </span>
            </button>
            {abrirPainel && (
              <button onClick={salvar} disabled={salvando}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-accent-fg hover:bg-accent disabled:opacity-50">
                {salvando ? <Loader2 size={14} className="animate-spin" /> : salvo ? <Check size={14} /> : <Save size={14} />}
                {salvando ? "Salvando..." : salvo ? "Salvo" : "Salvar"}
              </button>
            )}
          </div>

          {/* FORA do painel de propósito. Fechado — que é como ele abre quando
              os campos já têm número —, este aviso ficava escondido justamente
              de quem mais precisa dele: o divisor errado não estraga uma linha
              da tela, estraga o custo de TODO prato da casa. */}
          {medidoDiverge && (
            <div className="mt-3 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-xl bg-white px-3 py-2.5 text-2xs font-bold text-slate-900">
              <AlertTriangle size={13} className="mt-px shrink-0 text-subtle" />
              {/* `flex-1` prende o texto na MESMA linha do ícone. Sem isso, na
                  largura do celular o texto não cabia ao lado e descia inteiro,
                  deixando o ícone sozinho numa linha só dele. */}
              <span className="min-w-0 flex-1">
                A conta está dividindo o custo por <b className="text-slate-800">{usandoOutro} por dia</b>, mas
                suas vendas dos últimos 30 dias deram{" "}
                <b className="text-slate-800">{medidoDia} itens por dia</b>{" "}
                ({medido.totalItens.toLocaleString("pt-BR")} itens em {medido.diasComVenda} dias com movimento).
              </span>
              {/* Abre o painel junto: o botao Salvar so existe com ele aberto,
                  e adotar um numero que nao chega ao banco nao adianta nada. */}
              <button type="button"
                onClick={() => { editar("pratos_por_dia", medidoDia); setPainelAberto(true); }}
                className="font-black text-accent underline underline-offset-2">
                usar {medidoDia}
              </button>
            </div>
          )}
          {abrirPainel && (<>

          {/* CMO não tem campo: vem pronto do RH. */}
          <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2.5">
            <p className="text-3xs font-bold uppercase tracking-widest text-accent">CMO — mão de obra</p>
            <p className="text-lg font-black text-emerald-800">{cmo ? fmt(cmo.total) : "—"}</p>
            <p className="text-3xs font-bold text-emerald-700/80">
              {cmo ? `${fmt(cmo.folha)} de folha + ${fmt(cmo.extras)} de extras (${cmo.recibos} recibo(s) pago(s))` : ""}
              {" · vem do RH e dos Extras, não precisa digitar"}
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <div className="w-44">
                <CampoNumero rotulo="Encargos e provisões (% da folha)" valor={params.encargos_folha_pct} onChange={(v) => editar("encargos_folha_pct", v)} step="0.1" />
              </div>
              <p className="min-w-0 flex-1 text-3xs font-bold text-emerald-700/80">
                {cmo ? <>Com encargos: <b className="text-emerald-800">{fmtReais(cmoTotal)}</b> por mês ({fmtReais(cmoEncargos)} de encargos, configurado). </> : null}
                {(() => {
                  const fat = Number(params.faturamento_mes_ref) || 0;
                  const peso = pesoNoFaturamento(cmoTotal, fat);
                  return peso === null
                    ? "Informe o faturamento mensal de referência abaixo para ver quanto o CMO pesa na operação."
                    : <>CMO da operação: <b className="text-emerald-800">{fmtPct(peso)}</b> do faturamento ({fmtReais(cmoTotal)} ÷ {fmtReais(fat)}).</>;
                })()}
              </p>
            </div>
            {cmo && cmo.extrasEmAberto > 0 && (
              <p className="mt-1 text-3xs font-bold text-slate-900">
                Faltam {fmt(cmo.extrasEmAberto)} em recibos de extra ainda não pagos. Enquanto não forem, não entram no CMO e o lucro abaixo aparece maior do que é.
              </p>
            )}
          </div>

          <ContasDoMes params={params} setParams={(fn) => { setSalvo(false); setParams(fn); }} editar={editar} />

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Custo variável (% da venda)</p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {CAMPOS_VARIAVEL.map(([chave, rotulo]) => (
                  <CampoNumero key={chave} rotulo={rotulo} valor={params[chave]} onChange={(v) => editar(chave, v)} step="0.1" />
                ))}
                {CAMPOS_REAIS.map(([chave, rotulo]) => (
                  <CampoNumero key={chave} rotulo={rotulo} valor={params[chave]} onChange={(v) => editar(chave, v)} step="0.01" />
                ))}
                {/* Quem já tinha embalagem em % não pode ver a conta mudar em
                    silêncio: a tela converte o valor antigo e oferece. */}
                {Number(params.embalagem_pct) > 0 && !Number(params.embalagem_valor) && precoMedio > 0 && (
                  <p className="col-span-2 text-2xs font-bold text-fg">
                    Você tinha {Number(params.embalagem_pct)}% de embalagem aqui. No prato médio de {fmt(precoMedio)} isso dava{" "}
                    <button type="button" onClick={() => editar("embalagem_valor", (precoMedio * Number(params.embalagem_pct)) / 100)}
                      className="font-black text-accent underline underline-offset-2">
                      {fmt((precoMedio * Number(params.embalagem_pct)) / 100)} por prato
                    </button>
                    {" "}— toque para usar esse valor.
                  </p>
                )}
              </div>
            </div>
            <div>
              <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Volume (divide o fixo e o CMO)</p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {CAMPOS_VOLUME.map(([chave, rotulo]) => (
                  <CampoNumero key={chave} rotulo={rotulo} valor={params[chave]} onChange={(v) => editar(chave, v)} step="1" destacado={semVolume} />
                ))}
              </div>
              {/* Mostra o que o rateio PRODUZ, enquanto se digita. Estes dois
                  campos são silenciosos demais: trocar 100 por 1 multiplica o
                  custo de cada prato por cem e faz o cardápio inteiro virar
                  prejuízo, sem nada na tela dizendo o porquê. Vendo o valor
                  por prato, o erro salta. */}
              {!semVolume && (
                <p className="mt-1.5 text-2xs font-bold text-fg">
                  {Number(params.rateio_por_faturamento) === 1
                    ? <>Rateio pelo faturamento: dias e pratos por dia não dividem o custo do prato (servem ao custo por dia).</>
                    : <>Cada prato carrega <b className="text-slate-800">{fmt(rateioPorPratoTotal)}</b> de despesas, CMO e pró-labore
                      {" "}({(Number(params.dias_operacao_mes) || 0) * (Number(params.pratos_por_dia) || 0)} pratos no mês).</>}
                </p>
              )}
              {/* Dentro do painel, ao lado do campo: aqui a medição é conferência
                  ("bate com o que estou usando?"). O convite para adotar fica na
                  faixa acima, que aparece mesmo com o painel fechado. */}
              {medido?.temDados && (
                <p className="mt-1 text-2xs font-bold text-fg">
                  Medido nas suas vendas:{" "}
                  <b className="text-slate-800">{medidoDia} itens por dia</b>{" "}
                  ({medido.totalItens.toLocaleString("pt-BR")} itens em {medido.diasComVenda} dias com movimento
                  nos últimos 30 dias).
                </p>
              )}
              {medido && !medido.temDados && (
                <p className="mt-1 text-2xs font-bold text-fg">
                  Sem vendas registradas nos últimos 30 dias, não dá para medir esse número aqui — ele fica por sua conta.
                </p>
              )}
            </div>
          </div>

          <PainelRateio params={params} editar={editar} faturamento30={faturamento30} />
          <PainelProLabore lista={params.pro_labore || []} faturamentoRef={Number(params.faturamento_mes_ref) || 0}
            onChange={(lista) => { setSalvo(false); setParams((p) => ({ ...p, pro_labore: lista })); }} />

          {semVolume && (
            <p className="mt-2 flex items-start gap-1.5 text-2xs font-bold text-slate-900">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              Sem dias de operação e pratos por dia não dá para dividir o fixo nem o CMO por prato — e o lucro aparece maior do que é.
            </p>
          )}
          </>)}
        </div>

        {loading ? (
          <div className="grid min-h-[40vh] place-items-center"><Loader2 className="animate-spin text-success" size={32} /></div>
        ) : visao === "periodo" ? (
          <VisaoPeriodo unidadeAtiva={unidadeAtiva} params={paramsComCmo} />
        ) : visao === "dia" ? (
          // A conta do dia mora numa tela só (Financeiro > Custo por dia):
          // contratados por turno, extras pelo recibo da noite e um canal por
          // vez. Aqui ficava uma cópia que quebrava no celular.
          <a href="/dashboard/financeiro/custo-do-dia" className="mt-4 flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 shadow-sm">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-fg">Abrir Custo por dia</span>
              <span className="block text-xs text-subtle">Quanto cada conta e cada pessoa custa por dia, por canal, e quanto vender para pagar tudo.</span>
            </span>
            <ChevronDown size={18} className="-rotate-90 shrink-0 text-subtle" />
          </a>
        ) : visao === "simulacao" ? (
          <div className="mt-4 space-y-4">
            {/* Montar o cardápio: escolher os itens e dizer quanto vende de
                cada um. É a pergunta que o dono faz de verdade — "com este
                cardápio, o mês fecha?" — e que uma simulação de um prato só
                não responde. */}
            <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Monte o cardápio</p>
                <p className="text-2xs font-bold text-fg">
                  {qtdPratos}/{LIMITE_PRATOS} pratos · {qtdBebidas}/{LIMITE_BEBIDAS} bebidas
                </p>
              </div>

              <div className="relative mt-2">
                <label className="flex items-center gap-2 rounded-xl border border-line bg-card px-3">
                  <Search size={16} className="shrink-0 text-subtle" />
                  <input value={buscaMontar} onChange={(e) => setBuscaMontar(e.target.value)}
                    placeholder="Buscar para adicionar ao cardápio..."
                    className="h-10 min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-800 outline-none placeholder:font-medium placeholder:text-subtle" />
                  {buscaMontar && <button onClick={() => setBuscaMontar("")} className="text-subtle hover:text-fg-soft"><X size={15} /></button>}
                </label>
                {!!sugestoes.length && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-line bg-card shadow-lg">
                    {sugestoes.map((x) => {
                      const cabe = podeAdicionar(x.entrada.departamento);
                      return (
                        <li key={x.ficha.id}>
                          <button type="button" onClick={() => adicionar(x)} disabled={!cabe}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-white disabled:opacity-40">
                            <span className="min-w-0 flex-1 truncate font-bold text-fg-soft">{x.ficha.nome_receita}</span>
                            <span className="shrink-0 font-bold text-subtle">{fmt(x.conta.preco)}</span>
                            {!cabe && <span className="shrink-0 text-3xs font-bold uppercase text-subtle">limite</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {!itensMontados.length ? (
                <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs font-bold text-subtle">
                  Busque acima e adicione os itens. Cada um entra com 100 por mês — ajuste a quantidade depois.
                </p>
              ) : (
                <>
                {/* Celular: um cartão por item, sem rolar de lado. */}
                <ul className="mt-3 divide-y divide-line rounded-xl border border-line md:hidden">
                  {cardapio.itens.map((it) => (
                    <li key={it.id} className="px-3 py-2.5">
                      <div className="flex items-start gap-2">
                        <p className="min-w-0 flex-1 text-sm font-bold leading-snug text-fg">
                          {it.nome} <span className="text-3xs font-bold uppercase text-subtle">{it.departamento === "bar" ? "bebida" : "prato"}</span>
                        </p>
                        <button type="button" onClick={() => remover(it.id)} aria-label={`Tirar ${it.nome}`}
                          className="-mr-2 -mt-1 grid h-9 w-9 shrink-0 place-items-center text-dim hover:text-slate-900"><X size={15} /></button>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-subtle">
                          Qtd/mês
                          <input type="number" inputMode="numeric" min="0" step="10" value={it.quantidade}
                            onChange={(e) => mudarQtd(it.id, e.target.value)}
                            className="h-10 w-20 rounded-lg border border-line bg-card px-2 text-right text-sm font-black text-slate-800 outline-none focus:border-emerald-500" />
                        </label>
                        <div className="min-w-0 flex-1 text-right text-xs font-semibold tabular-nums text-subtle">
                          <p>{fmt(it.preco)} · fatura <span className="font-bold text-fg">{fmt(it.receita)}</span></p>
                          <p>sobra <span className="font-black text-fg">{fmt(it.contribuicaoTotal)}</span> · {it.pctDaReceita.toFixed(0)}% da receita</p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-3xs font-bold uppercase tracking-widest text-subtle">
                        <th className="py-2 pr-2">Item</th>
                        <th className="whitespace-nowrap py-2 px-2 text-right">Preço</th>
                        <th className="whitespace-nowrap py-2 px-2 text-right">Qtd / mês</th>
                        <th className="whitespace-nowrap py-2 px-2 text-right">Fatura</th>
                        <th className="whitespace-nowrap py-2 px-2 text-right">Sobra dele</th>
                        <th className="whitespace-nowrap py-2 px-2 text-right">% da receita</th>
                        <th className="py-2 pl-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cardapio.itens.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 pr-2 font-bold text-fg-soft">
                            {it.nome}
                            <span className="ml-1.5 text-3xs font-bold uppercase text-subtle">{it.departamento === "bar" ? "bebida" : "prato"}</span>
                          </td>
                          <td className="whitespace-nowrap py-2 px-2 text-right font-bold text-fg">{fmt(it.preco)}</td>
                          <td className="whitespace-nowrap py-2 px-2 text-right">
                            <input type="number" min="0" step="10" value={it.quantidade}
                              onChange={(e) => mudarQtd(it.id, e.target.value)}
                              className="h-9 w-24 rounded-lg border border-line bg-card px-2 text-right text-sm font-black text-slate-800 outline-none focus:border-emerald-500" />
                          </td>
                          <td className="whitespace-nowrap py-2 px-2 text-right font-bold text-fg">{fmt(it.receita)}</td>
                          {/* A sobra DELE é o que esta linha deixa para pagar o
                              fixo — não é lucro: o fixo ainda não foi tirado. */}
                          <td className={`whitespace-nowrap py-2 px-2 text-right font-black ${it.contribuicaoTotal < 0 ? "text-fg" : "text-slate-800"}`}>
                            {fmt(it.contribuicaoTotal)}
                          </td>
                          <td className="whitespace-nowrap py-2 px-2 text-right font-bold text-subtle">{it.pctDaReceita.toFixed(0)}%</td>
                          <td className="py-2 pl-2 text-right">
                            <button type="button" onClick={() => remover(it.id)} aria-label={`Tirar ${it.nome}`}
                              className="text-dim hover:text-slate-900"><X size={14} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>

            {!!itensMontados.length && (
              <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
                <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Resultado do mês</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl bg-white px-3 py-2.5">
                    <p className="text-3xs font-bold uppercase tracking-wider text-subtle">Fatura</p>
                    <p className="text-lg font-black text-slate-800">{fmt(cardapio.receita)}</p>
                    <p className="text-3xs font-bold text-subtle">{cardapio.quantidadeTotal.toLocaleString("pt-BR")} itens vendidos</p>
                  </div>
                  <div className="rounded-xl bg-white px-3 py-2.5">
                    <p className="text-3xs font-bold uppercase tracking-wider text-subtle">CMV + variável</p>
                    <p className="text-lg font-black text-slate-800">{fmt(cardapio.cmvTotal + cardapio.variavelTotal)}</p>
                    <p className="text-3xs font-bold text-subtle">{fmt(cardapio.cmvTotal)} de mercadoria</p>
                  </div>
                  <div className="rounded-xl bg-white px-3 py-2.5">
                    <p className="text-3xs font-bold uppercase tracking-wider text-subtle">Fixo + folha</p>
                    <p className="text-lg font-black text-slate-800">{fmt(cardapio.fixoTotal)}</p>
                    <p className="text-3xs font-bold text-subtle">entra uma vez, não por item</p>
                  </div>
                  <div className={`rounded-xl px-3 py-2.5 ${cardapio.sobra >= 0 ? "bg-emerald-50" : "bg-slate-200"}`}>
                    <p className={`text-3xs font-bold uppercase tracking-wider ${cardapio.sobra >= 0 ? "text-accent" : "text-slate-900"}`}>
                      {cardapio.sobra >= 0 ? "Sobra para você" : "Falta"}
                    </p>
                    <p className={`text-lg font-black ${cardapio.sobra >= 0 ? "text-accent" : "text-slate-800"}`}>{fmt(Math.abs(cardapio.sobra))}</p>
                    <p className={`text-3xs font-bold ${cardapio.sobra >= 0 ? "text-emerald-700/70" : "text-fg"}`}>
                      margem média {cardapio.margemMediaPct.toFixed(1)}%
                    </p>
                  </div>
                </div>

                <p className="mt-3 border-t border-line-soft pt-3 text-sm font-bold text-fg-soft">
                  {cardapio.faltaParaEmpatar > 0 ? (
                    <>Faltam <b className="text-fg">{fmt(cardapio.faltaParaEmpatar)}</b> de margem para o mês empatar. Vender mais, subir preço ou baixar custo — a coluna “Sobra dele” diz quais itens puxam para cima.</>
                  ) : (
                    <>Este cardápio paga tudo e ainda deixa <b className="text-accent">{fmt(cardapio.sobra)}</b> no mês.</>
                  )}
                </p>
                <p className="mt-1 text-2xs font-bold text-subtle">
                  “Sobra dele” é o que cada item deixa depois do próprio custo e dos variáveis — o fixo e a folha são descontados uma vez, do total.
                </p>
              </div>
            )}
          </div>
        ) : !ranking.length ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-card p-12 text-center text-sm font-bold text-subtle">
            Nenhum prato com preço de venda ainda. Defina o preço nas fichas para ver a pizza.
          </p>
        ) : visao === "conferir" ? (
          /* O QUE FALTA
           *
           * Todo numero desta tela depende de quatro coisas ligadas, e elas
           * moram em tres telas: o insumo precisa de preco, a ficha precisa de
           * ingredientes e rendimento, e o produto do cardapio precisa de preco
           * E de estar LIGADO a uma ficha.
           *
           * O quarto e o que ninguem adivinha. Sem a ligacao, o prato nao entra
           * na conta — sem erro, sem aviso. A media aparece bonita cobrindo um
           * terco da casa. Aqui o buraco fica visivel, com o caminho de onde se
           * resolve cada um. */
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-line bg-card p-4">
              <p className="text-3xs font-bold uppercase tracking-widest text-subtle">Quanto do cardápio entra na conta</p>
              <p className="mt-1.5 text-4xl font-bold tracking-tight"
                style={{ fontVariantNumeric: "tabular-nums", color: lacunas.cobertura.pct >= 90 ? "var(--accent)" : "var(--danger-strong)" }}>
                {lacunas.cobertura.total ? `${Math.round(lacunas.cobertura.pct)}%` : "—"}
              </p>
              <p className="mt-1 text-2xs font-bold text-fg">
                {lacunas.cobertura.total
                  ? `${lacunas.cobertura.cobertos} de ${lacunas.cobertura.total} itens com preço estão ligados a uma ficha.`
                  : "Nenhum item do cardápio tem preço de venda ainda."}
              </p>
              {lacunas.pendencias === 0 && lacunas.cobertura.total > 0 && (
                <p className="mt-3 rounded-xl bg-accent-soft px-3 py-2 text-2xs font-bold" style={{ color: "var(--accent-strong)" }}>
                  Nada faltando. Os números desta tela cobrem o cardápio inteiro.
                </p>
              )}
            </div>

            {[
              ["Sem ficha ligada — ficam fora do CMV", lacunas.produtosSemFicha,
               "O produto tem preço mas não aponta para nenhuma ficha, então o custo dele não existe para o sistema.",
               "/dashboard/operacao/produtos", "Abrir Produtos", true],
              ["Apontam para uma ficha que não existe mais", lacunas.produtosComFichaQuebrada,
               "Pior que não ligado: parece configurado e custa zero.",
               "/dashboard/operacao/produtos", "Abrir Produtos", true],
              ["Ingredientes sem preço", lacunas.ingredientesSemPreco,
               "Entram na ficha valendo zero e derrubam o CMV de todo prato que os usa. O primeiro da lista é o que trava mais fichas.",
               `/dashboard/operacao/ingredientes?dept=${aba === "bar" ? "bar" : "cozinha"}`, "Abrir Ingredientes", true],
              ["Fichas sem rendimento", lacunas.fichasSemRendimento,
               "Sem saber quanto rende, não dá para dividir o custo por porção.",
               `/dashboard/operacao/fichas?dept=${aba === "bar" ? "bar" : "cozinha"}`, "Abrir Fichas", false],
              ["Fichas sem ingrediente", lacunas.fichasSemIngrediente,
               "A ficha existe e custa zero. Produto pronto não entra aqui — ele não precisa de receita.",
               `/dashboard/operacao/fichas?dept=${aba === "bar" ? "bar" : "cozinha"}`, "Abrir Fichas", false],
              ["Com ficha e sem preço de venda", lacunas.produtosSemPreco,
               "Dá para saber o custo, não dá para saber se o preço cobre.",
               "/dashboard/operacao/produtos", "Abrir Produtos", false],
            ].filter(([, lista]) => lista.length > 0).map(([titulo, lista, porque, href, acao, grave]) => (
              <div key={titulo} className="overflow-hidden rounded-2xl border border-line bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-1 self-stretch rounded-full" style={{ background: grave ? "var(--danger-strong)" : "var(--subtle)" }} />
                    <p className="text-sm font-bold text-fg">{titulo} <span className="text-fg">({lista.length})</span></p>
                  </div>
                  <button onClick={() => router.push(href)}
                    className="shrink-0 text-2xs font-bold text-accent underline underline-offset-2">{acao} →</button>
                </div>
                <p className="px-4 pb-2 text-2xs font-medium text-fg">{porque}</p>
                <ul className="border-t border-line-soft">
                  {lista.slice(0, 8).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-2 last:border-b-0">
                      <span className="min-w-0 flex-1 truncate text-2xs font-bold text-fg-soft">{item.nome}</span>
                      <span className="shrink-0 text-3xs font-bold text-fg">
                        {item.fichas ? `em ${item.fichas} ficha${item.fichas > 1 ? "s" : ""}` : item.preco ? fmt(item.preco) : item.departamento || ""}
                      </span>
                    </li>
                  ))}
                </ul>
                {lista.length > 8 && (
                  <p className="px-4 py-2 text-3xs font-bold text-subtle">e mais {lista.length - 8}.</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                {ABAS.map((a) => (
                  <button key={a.id} onClick={() => { setAba(a.id); setEscolhida(null); }}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${aba === a.id ? "bg-accent text-accent-fg" : "border border-line bg-card text-fg hover:bg-white"}`}>
                    {a.rotulo}
                    <span className={`rounded-full px-1.5 text-3xs ${aba === a.id ? "bg-white/25" : "bg-card text-fg"}`}>{contarAba(a.id)}</span>
                  </button>
                ))}
              </div>

              <label className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-card px-3">
                <Search size={16} className="shrink-0 text-subtle" />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar prato..."
                  className="h-10 min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-800 outline-none placeholder:font-medium placeholder:text-subtle" />
                {busca && <button onClick={() => setBusca("")} className="text-subtle hover:text-fg-soft"><X size={15} /></button>}
              </label>

              {/* O cabeçalho acompanha a rolagem (dono, 28/11/2026): a tabela rola
                  dentro do quadro e a linha Prato · CMV · … fica sempre à vista. */}
              {/* Celular (dono, 28/11/2026: "não quero ficar arrastando para a
                  lateral"): um cartão por prato, sem rolagem de lado. Toque abre
                  a conta inteira e a pizza. A tabela fica para tela grande. */}
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line md:hidden">
                {filtrado.map((x) => {
                  const ehAtual = atual && atual.ficha.id === x.ficha.id;
                  const duvidoso = x.entrada.semCusto;
                  const pct = x.conta.preco > 0 ? (x.conta.lucro / x.conta.preco) * 100 : 0;
                  return (
                    <li key={x.ficha.id} className={ehAtual ? "bg-emerald-50/40" : ""}>
                      <button type="button" onClick={() => setEscolhida(escolhida === x.ficha.id ? null : x.ficha.id)} aria-expanded={!!ehAtual}
                        className="flex w-full items-center gap-2 px-4 py-3 text-left">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold leading-snug text-fg">{x.ficha.nome_receita}</p>
                          <p className="mt-0.5 text-xs font-semibold tabular-nums text-subtle">
                            Venda {fmt(x.conta.preco)} · Sobra <span className="font-bold text-fg">{x.conta.prejuizo > 0 ? `\u2212\u00A0${fmt(x.conta.prejuizo)}` : fmt(x.conta.lucro)}</span>
                          </p>
                          {x.entrada.semCusto && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded bg-card px-1.5 py-0.5 text-3xs font-bold uppercase text-fg"><AlertTriangle size={9} /> sem custo</span>
                          )}
                        </div>
                        <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-black tabular-nums ${x.conta.prejuizo > 0 ? "bg-slate-200 text-fg-soft" : duvidoso ? "bg-card text-fg" : "bg-emerald-100 text-emerald-800"}`}>
                          {x.conta.prejuizo > 0 ? "prejuízo" : fmtPct(pct)}
                        </span>
                        <ChevronDown size={16} className={`shrink-0 text-subtle transition-transform ${ehAtual ? "rotate-180" : ""}`} />
                      </button>
                      {ehAtual && (
                        <div className="px-4 pb-4">
                          {/* Uma linha por custo, "R$ 7,79 (39%)" (dono, 28/11/2026). */}
                          <dl className="divide-y divide-line rounded-xl border border-line px-4 text-sm">
                            {[["CMV", x.cmv], ["Variáveis", x.variavelUnit], ["CMO", x.cmoUnit], ["Operacionais", x.fixoUnit], ["Pró-labore", x.proLaboreUnit]].map(([r, v]) => (
                              <div key={r} className="flex items-baseline justify-between gap-3 py-2">
                                <dt className="font-semibold text-subtle">{r}</dt>
                                <dd className="whitespace-nowrap text-right font-bold tabular-nums text-fg">{fmtReais(v)} <span className="font-semibold text-subtle">({((pv) => (pv == null ? "—" : `${pv.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`))(percentualDe(v, x.conta.preco))})</span></dd>
                              </div>
                            ))}
                            <div className="flex items-baseline justify-between gap-3 py-2">
                              <dt className="font-semibold text-subtle">Sugerido</dt>
                              <dd className={`text-right font-black tabular-nums ${x.sugerido === null ? "text-dim" : x.sugerido > x.conta.preco ? "text-accent" : "text-fg"}`}>{x.sugerido === null ? "—" : fmt(x.sugerido)}</dd>
                            </div>
                          </dl>
                          <DetalheDoPrato x={x} paramsComCmo={paramsComCmo} />
                        </div>
                      )}
                    </li>
                  );
                })}
                {!filtrado.length && <li className="py-8 text-center text-xs font-bold text-subtle">Nenhum prato aqui.</li>}
              </ul>

              <div className="mt-3 hidden max-h-[70vh] overflow-auto overscroll-contain md:block">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_rgb(var(--hf-border))]">
                    <tr className="border-b border-line text-3xs font-bold uppercase tracking-widest text-subtle">
                      <th className="py-2 pr-2">Prato</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">CMV</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">Variáveis</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">CMO</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">Operacionais</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">Pró-labore</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">Venda</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">Sugerido</th>
                      <th className="whitespace-nowrap py-2 px-2 text-right">Sobra</th>
                      <th className="whitespace-nowrap py-2 pl-2 text-right">% da venda</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtrado.map((x) => {
                      const ehAtual = atual && atual.ficha.id === x.ficha.id;
                      const duvidoso = x.entrada.semCusto;
                      const pct = x.conta.preco > 0 ? (x.conta.lucro / x.conta.preco) * 100 : 0;
                      return (
                        <Fragment key={x.ficha.id}>
                        <tr onClick={() => setEscolhida(escolhida === x.ficha.id ? null : x.ficha.id)}
                          className={`cursor-pointer transition-colors ${ehAtual ? "bg-emerald-50" : "hover:bg-white"}`}>
                          <td className="py-2 pr-2 font-bold text-fg-soft">
                            <span className="mr-1.5">{x.ficha.nome_receita}</span>
                            {x.entrada.semCusto && (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-card px-1.5 py-0.5 text-3xs font-bold uppercase text-fg">
                                <AlertTriangle size={9} /> sem custo
                              </span>
                            )}
                          </td>
                          {[x.cmv, x.variavelUnit, x.cmoUnit, x.fixoUnit, x.proLaboreUnit].map((v, i) => (
                            <td key={i} className="whitespace-nowrap py-2 px-2 text-right font-bold text-fg">
                              {fmtReais(v)}
                              <span className="block text-3xs font-semibold text-subtle">{fmtPct(percentualDe(v, x.conta.preco))}</span>
                            </td>
                          ))}
                          <td className="whitespace-nowrap py-2 px-2 text-right font-bold text-fg">{fmt(x.conta.preco)}</td>
                          {/* Verde só quando o sugerido é MAIOR que o preço de
                              hoje: é o caso em que há dinheiro na mesa. */}
                          <td className={`whitespace-nowrap py-2 px-2 text-right font-black ${x.sugerido === null ? "text-dim" : x.sugerido > x.conta.preco ? "text-accent" : "text-subtle"}`}
                            title={x.sugerido === null ? "Sem custo de ingrediente na ficha não dá para sugerir preço." : ""}>
                            {x.sugerido === null ? "—" : fmt(x.sugerido)}
                          </td>
                          <td className="whitespace-nowrap py-2 px-2 text-right font-black text-slate-800">
                            {x.conta.prejuizo > 0 ? `\u2212\u00A0${fmt(x.conta.prejuizo)}` : fmt(x.conta.lucro)}
                          </td>
                          <td className="whitespace-nowrap py-2 pl-2 text-right">
                            <span className={`inline-block whitespace-nowrap rounded-lg px-2 py-0.5 font-black ${x.conta.prejuizo > 0 ? "bg-slate-200 text-fg-soft" : duvidoso ? "bg-card text-fg" : "bg-emerald-100 text-emerald-800"}`}>
                              {x.conta.prejuizo > 0 ? "prejuízo" : fmtPct(pct)}
                            </span>
                          </td>
                        </tr>
                        {/* A pizza abre AQUI, colada na linha que foi clicada.
                            Num cartão separado embaixo da lista ela ficava a
                            cem linhas de distância do prato que explica. */}
                        {ehAtual && (
                          <tr>
                            <td colSpan={10} className="bg-white px-3 py-4">
                              <DetalheDoPrato x={x} paramsComCmo={paramsComCmo} />
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
                {!filtrado.length && <p className="py-8 text-center text-xs font-bold text-subtle">Nenhum prato aqui.</p>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
