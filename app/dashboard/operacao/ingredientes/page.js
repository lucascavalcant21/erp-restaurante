"use client";

import { useRascunho } from "../../../lib/useRascunho";
import { nomeEmbalagemDoBar, nomeEmbalagemDaCozinha, ehAGranel, OPCOES_EMBALAGEM_COZINHA } from "../../../lib/estoque-unidades.mjs";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Edit3,
  FileText,
  ChevronDown,
  History,
  Mic,
  MicOff,
  Package,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useERP } from "../../../context/ERPContext";
import { fetchFornecedores } from "../../../lib/fornecedores";
import { fetchHistoricoPrecos, fetchInsumos, removerInsumo, salvarInsumo, tirarDasFichas, trocarNasFichas, usosEmFichas } from "../../../lib/operacao";
import ExcluirEmUso from "../../../components/cadastro/ExcluirEmUso";
import { nomeRepetido } from "../../../lib/nomes-unicos.mjs";
import { fetchPrecosDoInsumo, salvarPrecoFornecedor } from "../../../lib/insumo-fornecedores";
import { CATEGORIAS_INSUMO, adivinharCategoria, categoriaDoProdutoBar, obterTodasCategoriasInsumo, salvarNovaCategoriaCustom } from "../../../lib/categorias-insumo";
import { comprimirFotoParaIA } from "../../../lib/imagem";
import {
  UNIDADES_INGREDIENTE,
  calcularCustoSolicitado,
  calcularPrecoNormalizado,
  normalizarBusca,
  ordenarIngredientes,
  parseNumeroBR,
  precoNormalizadoDoInsumo,
  textoPesquisavel, camposPesquisaveis,
  unidadeNormalizada,
  unidadesIngredientePorDepartamento,
  setorParaGravar,
  setorDoFormulario,
  ehCozinhaEBar,
  insumoEstaNoSetor,
} from "../../../lib/ingredientes-utils.mjs";
import { fmtBRL } from "../../../components/ui";
import { custoDoInsumo, empanamentoDaComposicao, unidadesDaComposicao } from "../../../lib/custo-rendimento.mjs";
import { criarEscuta, vozDisponivel } from "../../../lib/hefisto-voz";
import { registrarAuditoria } from "../../../lib/hefisto-acoes";
import CampoDecimal from "../../../components/CampoDecimal";
import { fetchComSessao } from "../../../lib/api-sessao.js";
import { casaBusca } from "../../../lib/busca.mjs";
import { contaDoPacote, pesosDoInsumo } from "../../../lib/ficha-calculos.mjs";
import CabecalhoTela from "../../../components/ui/CabecalhoTela";

// Gramas (ou ml) por unidade-base do cadastro: o pacote vem em kg, g, L ou ml.
const GRAMAS_POR_BASE_UI = { kg: 1000, g: 1, l: 1000, ml: 1 };
const gramasDoPacote = (tamanho, unidade) => { const f = GRAMAS_POR_BASE_UI[String(unidade || "").toLowerCase()]; const t = Number(tamanho); return f && t > 0 ? t * f : 0; };

const PAGE_SIZE = 10;

const ORDENACOES = [
  { value: "nome-asc", label: "Nome A–Z" },
  { value: "nome-desc", label: "Nome Z–A" },
  { value: "maior-preco", label: "Maior preço" },
  { value: "menor-preco", label: "Menor preço" },
  { value: "recentes", label: "Atualizado recentemente" },
];

const unidadeLabel = unidade => UNIDADES_INGREDIENTE.find(item => item.value === unidade)?.label || unidade;
// "ambos" (cozinha e bar) usa as categorias do setor principal
const setorPrincipal = form => (form.departamento === "ambos" ? (form.departamento_principal || "cozinha") : form.departamento);

function novoFormulario(departamento = "cozinha") {
  const ehBar = departamento === "bar";
  const ehEmb = departamento === "embalagens";
  return {
    id: null,
    departamento,
    nome: "",
    nome_interno: "",
    marca: "",
    categoria: "",
    codigo_interno: "",
    tamanho_embalagem: "1",
    unidade_medida: ehBar ? "ml" : ehEmb ? "un" : "kg",
    unidade_comercial: ehBar ? "garrafa" : "pacote",
    valor_embalagem: "",
    fornecedor_atual_id: "",
    fornecedor_ids: [],
    densidade_g_ml: "",
    peso_bruto_g: "",
    perda_g: "",
    peso_peca_g: "",
    pecas_por_kg: "",
    unidades_pacote: "",
    porcao_g: "",
    empanado: false,
    ganho_pct: "",
    custo_empanado_kg: "",
    empanamento_itens: [],
    empanamento_peso_g: "",
  };
}

function fmtQuantidade(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

function fmtDataHoraBR(iso) {
  if (!iso) return "—";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "—";
  return `${data.toLocaleDateString("pt-BR")} às ${data.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

function nomeFornecedorAtual(insumo) {
  const atual = (insumo.fornecedores_vinculados || []).find(
    fornecedor => fornecedor.id === insumo.fornecedor_atual_id,
  );
  return atual?.nome || insumo.fornecedor || insumo.fornecedores_vinculados?.[0]?.nome || "Não informado";
}

// Custo efetivo na lista: só aparece quando a perda ou o empanamento mudam o
// custo — o de compra continua visível na linha de cima.
function CustoEfetivoLinha({ insumo }) {
  const c = custoDoInsumo(insumo);
  if (!(c.custoEfetivo > 0) || Math.abs(c.custoEfetivo - c.custoCompra) < 0.00001) return null;
  return (
    <p className="mt-0.5 text-2xs font-black text-accent-strong" title={insumo.empanado ? "Custo por kg do produto empanado pronto" : `Compra ÷ rendimento de ${(c.rendimento * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}>
      Efetivo {fmtBRL(c.custoEfetivo)}/{c.unidadeBase}
    </p>
  );
}

const fmtG = (g) => `${Number(g || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} g`;
const fmtPct = (p) => `${Number(p || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

function LinhaCusto({ rotulo, valor, forte = false }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-xs font-semibold text-fg">{rotulo}</span>
      <span className={forte ? "text-sm font-black text-accent-strong" : "text-xs font-bold text-slate-900"}>{valor}</span>
    </div>
  );
}

// Composição do formulário no formato gravado: só linhas completas.
function composicaoParaGravar(form) {
  const itens = (form.empanamento_itens || [])
    .map(it => ({ insumo_id: it.insumo_id, quantidade: parseNumeroBR(it.quantidade), unidade: it.unidade }))
    .filter(it => it.insumo_id && Number.isFinite(it.quantidade) && it.quantidade > 0);
  return itens.length ? itens : null;
}

function insumoDoFormulario(form, composicao = null) {
  return {
    id: form.id || null,
    preco_normalizado: calcularPrecoNormalizado(parseNumeroBR(form.tamanho_embalagem), form.unidade_medida, parseNumeroBR(form.valor_embalagem)),
    unidade_medida: form.unidade_medida,
    peso_bruto_padrao: form.peso_bruto_g,
    perda_g: form.perda_g,
    empanado: form.empanado,
    ganho_pct: form.ganho_pct,
    custo_empanado_kg: form.custo_empanado_kg,
    empanamento_itens: composicao,
    empanamento_peso_g: form.empanamento_peso_g,
  };
}

// Ingredientes do empanamento: cada um com quantidade e unidade para o lote
// do peso bruto acima. O custo de cada um é o atual do cadastro dele.
function EditorComposicao({ form, setForm, insumos }) {
  const itens = form.empanamento_itens || [];
  const opcoes = useMemo(() => (insumos || [])
    .filter(i => i.id !== form.id)
    .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR")), [insumos, form.id]);
  const porId = useMemo(() => new Map(opcoes.map(i => [i.id, i])), [opcoes]);
  const mudar = (idx, campo, valor) => {
    const novos = itens.map((it, i) => {
      if (i !== idx) return it;
      const atualizado = { ...it, [campo]: valor };
      if (campo === "insumo_id") {
        const permitidas = unidadesDaComposicao(porId.get(valor));
        if (!permitidas.includes(atualizado.unidade)) atualizado.unidade = permitidas[0];
      }
      return atualizado;
    });
    setForm({ ...form, empanamento_itens: novos });
  };
  const campo = "h-10 rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none focus:border-emerald-500";
  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      <p className="text-xs font-bold text-slate-900">Composição do empanamento</p>
      <p className="mt-0.5 text-2xs font-medium text-subtle">Quantidades para o lote de {form.peso_bruto_g ? `${form.peso_bruto_g} g` : "peso bruto informado acima"}. O custo de cada item vem do cadastro dele, sempre atualizado.</p>
      <div className="mt-2 space-y-2">
        {itens.map((it, idx) => {
          const comp = porId.get(it.insumo_id);
          return (
            <div key={idx} className="grid grid-cols-[1fr_84px_68px_36px] items-center gap-2">
              <select aria-label="Ingrediente do empanamento" value={it.insumo_id || ""} onChange={e => mudar(idx, "insumo_id", e.target.value)} className={campo}>
                <option value="">Escolher ingrediente…</option>
                {opcoes.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
              </select>
              <input aria-label="Quantidade" inputMode="decimal" value={it.quantidade} placeholder="0" onChange={e => !e.target.value.startsWith("-") && mudar(idx, "quantidade", e.target.value)} className={`${campo} text-right`} />
              <select aria-label="Unidade" value={it.unidade} onChange={e => mudar(idx, "unidade", e.target.value)} className={campo}>
                {unidadesDaComposicao(comp).map(u => <option key={u} value={u}>{u}</option>)}
              </select>
              <button type="button" aria-label="Remover item" title="Remover" onClick={() => setForm({ ...form, empanamento_itens: itens.filter((_, i) => i !== idx) })} className="flex h-10 w-9 items-center justify-center rounded-xl border border-line text-fg hover:text-red-600">
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => setForm({ ...form, empanamento_itens: [...itens, { insumo_id: "", quantidade: "", unidade: "g" }] })} className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-bold text-fg hover:border-emerald-300">
        <Plus size={14} /> Adicionar ingrediente
      </button>
      {itens.length > 0 && (
        <label className="mt-3 block">
          <span className="text-xs font-bold text-slate-900">Peso ganho pelo produto no lote (g) — opcional</span>
          <input inputMode="decimal" value={form.empanamento_peso_g} onChange={e => !e.target.value.startsWith("-") && setForm({ ...form, empanamento_peso_g: e.target.value })} placeholder="Vazio = soma do peso da composição" className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 text-xs outline-none focus:border-emerald-500" />
          <span className="mt-1 block text-2xs font-medium text-subtle">Pese o lote pronto se puder: nem toda farinha usada gruda no produto.</span>
        </label>
      )}
    </div>
  );
}

// A conta inteira à vista, com os números que a ficha técnica vai usar.
// Tudo sai de custoDoInsumo (custo-rendimento.mjs) — nenhuma conta aqui.
function PainelCustoEfetivo({ form, componentes = [] }) {
  const composicao = form.empanado ? composicaoParaGravar(form) : null;
  let insumo = insumoDoFormulario(form, composicao);
  const comp = composicao ? empanamentoDaComposicao(insumo, componentes) : null;
  if (comp && !comp.erro) insumo = { ...insumo, ganho_pct: comp.ganho_pct, custo_empanado_kg: comp.custo_empanado_kg };
  const c = custoDoInsumo(insumo);
  if (!(c.custoCompra > 0)) return null;
  if (c.erro || comp?.erro) {
    return <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">{c.erro || `Empanamento: ${comp.erro}`}</p>;
  }
  if (!c.perdaConfigurada && !form.empanado) return null;
  const un = c.unidadeBase;
  const e = c.empanado;
  return (
    <div className="mt-3 rounded-xl border border-line bg-card p-3">
      <LinhaCusto rotulo="Custo de compra" valor={`${fmtBRL(c.custoCompra)}/${un}`} />
      {c.pesoBrutoG != null && <LinhaCusto rotulo="Peso bruto" valor={fmtG(c.pesoBrutoG)} />}
      {c.perdaG != null && <LinhaCusto rotulo="Perda" valor={fmtG(c.perdaG)} />}
      <LinhaCusto rotulo="Perda (%)" valor={fmtPct(c.perdaPct)} />
      <LinhaCusto rotulo="Rendimento" valor={fmtPct(c.rendimento * 100)} />
      {c.pesoLiquidoG != null && <LinhaCusto rotulo="Peso aproveitável" valor={fmtG(c.pesoLiquidoG)} />}
      <LinhaCusto rotulo="Custo efetivo após rendimento" valor={`${fmtBRL(c.custoLimpo)}/${un}`} forte={!e} />
      {!e && c.custoLimpo > c.custoCompra && (
        <p className="mt-1 text-2xs font-medium text-subtle">{fmtBRL(c.custoCompra)} ÷ {fmtPct(c.rendimento * 100)}: aumento efetivo de {fmtPct((c.custoLimpo / c.custoCompra - 1) * 100)} no custo. É este valor que a ficha técnica usa.</p>
      )}
      {e && !e.erro && (
        <div className="mt-2 border-t border-line pt-2">
          <p className="mb-1 text-2xs font-bold uppercase tracking-wider text-subtle">Empanamento (lote de {fmtG(e.pesoBrutoG)} bruto)</p>
          <LinhaCusto rotulo="Peso líquido antes do empanamento" valor={fmtG(e.pesoLiquidoG)} />
          <LinhaCusto rotulo="Peso adicionado pelo empanamento" valor={fmtG(e.pesoAdicionadoG)} />
          <LinhaCusto rotulo="Peso final" valor={fmtG(e.pesoFinalG)} />
          <LinhaCusto rotulo="Custo da matéria-prima" valor={fmtBRL(e.custoMateriaPrima)} />
          <LinhaCusto rotulo="Custo do empanamento" valor={fmtBRL(e.custoEmpanamento)} />
          {comp?.detalhe?.itens?.map((it, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3 pl-3 text-2xs text-fg">
              <span>{it.nome} · {Number(it.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {it.unidade}</span>
              <span className="font-bold">{fmtBRL(it.custo)}</span>
            </div>
          ))}
          <LinhaCusto rotulo="Custo total" valor={fmtBRL(e.custoTotal)} />
          <LinhaCusto rotulo="Custo final" valor={`${fmtBRL(e.custoPorKgFinal)}/kg`} forte />
        </div>
      )}
    </div>
  );
}

function CalculadoraRapida({ insumo, estado, onChange }) {
  const unidadeInicial = insumo.unidade_medida || "kg";
  const quantidade = estado?.quantidade ?? "";
  const unidade = estado?.unidade || unidadeInicial;
  // Quem pergunta "quanto custam 200 g" está pensando no produto limpo: a
  // conta usa o custo efetivo (compra ÷ rendimento), o mesmo da ficha técnica.
  const custo = custoDoInsumo(insumo);
  const comPerda = custo.custoEfetivo > 0 && Math.abs(custo.custoEfetivo - custo.custoCompra) > 0.00001;
  const resultado = calcularCustoSolicitado({ ...insumo, preco_normalizado: custo.custoEfetivo || insumo.preco_normalizado }, quantidade, unidade);
  const unidadesDisponiveis = unidadesIngredientePorDepartamento(insumo.departamento);

  return (
    <div className="min-w-[156px]">
      <div className="flex h-8 overflow-hidden rounded-md border border-line bg-card focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100">
        <input
          aria-label={`Quantidade de ${insumo.nome}`}
          inputMode="decimal"
          value={quantidade}
          placeholder="0"
          onChange={event => {
            const valor = event.target.value;
            if (valor.startsWith("-")) return;
            onChange({ quantidade: valor, unidade });
          }}
          className="w-[68px] min-w-0 px-2 text-xs font-bold text-fg-soft outline-none"
        />
        <select
          aria-label={`Unidade para ${insumo.nome}`}
          value={unidade}
          onChange={event => onChange({ quantidade, unidade: event.target.value })}
          className="min-w-[54px] flex-1 border-l border-line bg-white px-1 text-2xs font-bold text-slate-900 outline-none"
        >
          {unidadesDisponiveis.map(item => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
        {quantidade !== "" && (
          <button
            type="button"
            aria-label="Limpar cálculo"
            title="Limpar cálculo"
            onClick={() => onChange({ quantidade: "", unidade })}
            className="border-l border-line px-2 text-subtle hover:bg-white hover:text-fg-soft"
          >
            <X size={13} />
          </button>
        )}
      </div>
      {resultado.erro ? (
        <p className="mt-1 max-w-[190px] text-3xs font-semibold leading-tight text-amber-700">{resultado.erro}</p>
      ) : (
        <p className="mt-0.5 text-2xs font-bold text-fg">
          {resultado.valor === null ? "Informe uma quantidade" : `= ${fmtBRL(resultado.valor)}${comPerda ? (insumo.empanado ? " (pronto)" : " (limpo)") : ""}`}
        </p>
      )}
    </div>
  );
}

function VariacaoPreco({ insumo }) {
  const variacao = Number(insumo.variacao_preco_pct);
  if (!Number.isFinite(variacao)) {
    return (
      <div className="min-w-[98px] text-xs">
        <p className="font-bold text-fg">Primeiro valor</p>
        <p className="mt-1 text-3xs text-subtle">Sem comparação</p>
      </div>
    );
  }
  const subiu = variacao > 0;
  const caiu = variacao < 0;
  return (
    <div className="min-w-[98px] text-xs">
      <p className={`flex items-center gap-1 font-black ${subiu ? "text-red-600" : caiu ? "text-success" : "text-fg"}`}>
        {subiu ? <ArrowUp size={12} /> : caiu ? <ArrowDown size={12} /> : null}
        {variacao > 0 ? "+" : ""}{variacao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
      </p>
      <p className="mt-1 text-3xs text-subtle">Preço normalizado</p>
    </div>
  );
}

function IngredientesRunner() {
  const searchParams = useSearchParams();
  // O cartão "Abaixo do mínimo" leva ao estoque; sem isto o clique dava erro.
  const router = useRouter();
  const deptUrl = searchParams.get("dept");
  const { abrirMenu, unidadeAtiva, sessao } = useERP();
  const ehBar = deptUrl === "bar";
  // Embalagens: cadastro próprio, separado da cozinha e do bar (dono, 28/11/2026).
  const ehEmb = deptUrl === "embalagens";
  const rotuloItem = ehBar ? "produto" : ehEmb ? "embalagem" : "ingrediente";
  const rotuloItens = ehBar ? "produtos" : ehEmb ? "embalagens" : "ingredientes";

  const [insumos, setInsumos] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("Todas");
  const [ordenacao, setOrdenacao] = useState("nome-asc");
  const [pagina, setPagina] = useState(1);
  const [calculos, setCalculos] = useState({});
  const [form, setForm] = useState(() => novoFormulario(deptUrl || "cozinha"));
  const [modalCadastro, setModalCadastro] = useState(false);
  const [linhaAberta, setLinhaAberta] = useState("");
  // Recarregou no meio do cadastro? Volta nele (dono, 24/11/2026).
  const rascunhoIng = useRascunho({
    chave: unidadeAtiva ? `ingrediente:${unidadeAtiva}:${deptUrl || "cozinha"}` : "",
    pronto: !!unidadeAtiva, ativo: modalCadastro, unidadeId: unidadeAtiva, estado: form,
    aplicar: (d) => { if (d && typeof d === "object") { setForm(d); setModalCadastro(true); } },
  });
  const [modalHistorico, setModalHistorico] = useState(null);
  const [historico, setHistorico] = useState([]);
  const [historicoLoading, setHistoricoLoading] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [precosForn, setPrecosForn] = useState([]);   // preço por fornecedor do insumo em edição
  const [precoFornMsg, setPrecoFornMsg] = useState(""); // aviso quando a migração não rodou
  const [toast, setToast] = useState(null);

  // Estados da migração por print/imagem (suporta múltiplas fotos) ou texto
  const [modalMigrar, setModalMigrar] = useState(false);
  const [migrarTexto, setMigrarTexto] = useState("");
  const [migrarArquivos, setMigrarArquivos] = useState([]);
  const [migrarProcessando, setMigrarProcessando] = useState(false);
  const [migrarSalvando, setMigrarSalvando] = useState(false);
  const [itensMigracao, setItensMigracao] = useState([]);
  const [ouvindoIngredientes, setOuvindoIngredientes] = useState(false);
  const [respostaVozIngredientes, setRespostaVozIngredientes] = useState("");
  const [origemMigracaoVoz, setOrigemMigracaoVoz] = useState(false);
  const escutaIngredientesRef = useRef(null);

  const mostrarToast = (mensagem, tipo = "ok") => {
    setToast({ mensagem, tipo });
    setTimeout(() => setToast(null), 3000);
  };

  const iniciarCadastroPorVoz = (reiniciar = true) => {
    setModalMigrar(true);
    if (reiniciar) {
      setItensMigracao([]);
      setMigrarArquivos([]);
      setMigrarTexto("");
    }
    setOrigemMigracaoVoz(true);
    if (!vozDisponivel()) {
      setRespostaVozIngredientes("Este navegador nao reconhece voz. Use o Chrome no Android ou o Safari no iPhone e autorize o microfone.");
      return;
    }
    escutaIngredientesRef.current?.parar?.();
    setOuvindoIngredientes(true);
    setRespostaVozIngredientes("Ouvindo. Diga os ingredientes, quantidades, unidades e valores.");
    const sessaoVoz = criarEscuta({
      onParcial: parcial => setMigrarTexto(parcial),
      onFinal: final => {
        const comando = normalizarBusca(final);
        const confirmouCadastro = /\b(?:confirmar|confirme|confirmo)\b.*\b(?:cadastro|ingredientes?|itens?|lista)\b|\b(?:pode salvar|salvar agora)\b/.test(comando);
        if (confirmouCadastro) {
          if (!itensMigracao.length) {
            setRespostaVozIngredientes("Ainda não há ingredientes analisados para confirmar.");
            return;
          }
          if (migrarSalvando) {
            setRespostaVozIngredientes("Os ingredientes já estão sendo salvos.");
            return;
          }
          setRespostaVozIngredientes("Confirmação por voz recebida. Salvando os ingredientes.");
          confirmarSalvarMigracao(final);
          return;
        }
        setMigrarTexto(final);
        setRespostaVozIngredientes("Comando transcrito. Confira o texto e toque em Analisar com IA.");
      },
      onErro: erro => { setOuvindoIngredientes(false); setRespostaVozIngredientes(erro); },
      onFim: () => setOuvindoIngredientes(false),
    });
    escutaIngredientesRef.current = sessaoVoz;
    if (!sessaoVoz) {
      setOuvindoIngredientes(false);
      setRespostaVozIngredientes("Nao consegui acessar o microfone neste aparelho.");
      return;
    }
    sessaoVoz.iniciar();
  };

  useEffect(() => () => escutaIngredientesRef.current?.parar?.(), []);
  useEffect(() => {
    if (!modalMigrar) {
      escutaIngredientesRef.current?.parar?.();
      setOuvindoIngredientes(false);
    }
  }, [modalMigrar]);

  const carregar = async () => {
    if (!unidadeAtiva) return;
    setLoading(true);
    const [resInsumos, resFornecedores] = await Promise.all([
      fetchInsumos(unidadeAtiva, deptUrl, { excluirPrePreparos: true }),
      fetchFornecedores(unidadeAtiva),
    ]);
    setInsumos((resInsumos.data || []).map(item => (
      ehBar ? { ...item, categoria: categoriaDoProdutoBar(item) } : item
    )));
    setFornecedores(resFornecedores.data || []);
    setLoading(false);
  };

  useEffect(() => {
    carregar();
  }, [unidadeAtiva, deptUrl]);

  const categorias = useMemo(() => {
    if (deptUrl) {
      return [...new Set([
        ...obterTodasCategoriasInsumo(deptUrl),
        ...insumos.map(item => item.categoria).filter(Boolean)
      ])].sort((a, b) => a.localeCompare(b, "pt-BR"));
    }
    return [...new Set([
      ...obterTodasCategoriasInsumo("cozinha"),
      ...obterTodasCategoriasInsumo("bar"),
      ...insumos.map(item => item.categoria).filter(Boolean),
    ])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [deptUrl, insumos]);

  const processarMigracaoIA = async () => {
    if (!migrarArquivos.length && !migrarTexto.trim()) return alert("Selecione pelo menos uma imagem/print ou digite um texto.");
    setMigrarProcessando(true);
    try {
      const imagens = await Promise.all(
        migrarArquivos.map(async file => {
          const b64 = await comprimirFotoParaIA(file, 1000, 0.70);
          return { base64: b64, media_type: file.type || "image/jpeg" };
        })
      );

      const res = await fetchComSessao("/api/ia-insumos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texto: migrarTexto,
          imagens,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        alert(data.error || "Não foi possível extrair a lista das fotos.");
        setMigrarProcessando(false);
        return;
      }

      setItensMigracao(data.itens || []);
      if (origemMigracaoVoz) setRespostaVozIngredientes("Confira os itens. Para concluir, toque no microfone e diga: confirmar cadastro.");
    } catch (e) {
      alert("Erro ao processar: " + (e.message || "Tente novamente."));
    } finally {
      setMigrarProcessando(false);
    }
  };

  const atualizarItemMigracao = (idx, campo, valor) => {
    setItensMigracao(prev => {
      const copia = [...prev];
      copia[idx] = { ...copia[idx], [campo]: valor };
      return copia;
    });
  };

  const removerItemMigracao = idx => {
    setItensMigracao(prev => prev.filter((_, i) => i !== idx));
  };

  const confirmarSalvarMigracao = async (comandoConfirmacao = "") => {
    if (!itensMigracao.length) return;
    setMigrarSalvando(true);
    let salvos = 0;

    for (const item of itensMigracao) {
      const nome = String(item.nome || "").trim();
      if (!nome) continue;
      const dept = item.departamento || deptUrl || "cozinha";
      const qtd = parseNumeroBR(item.quantidade) || 1;
      const valor = parseNumeroBR(item.valor_total) || 0;
      const unidade = item.unidade || "kg";
      const marca = item.marca || null;
      const categoria = item.categoria || adivinharCategoria(nome, dept, marca) || "Outros";

      const existente = insumos.find(i => 
        insumoEstaNoSetor(i, dept) && 
        i.nome.toLowerCase().trim() === nome.toLowerCase().trim()
      );

      let valorFinal = valor;
      let qtdFinal = qtd;
      let targetId = null;

      if (existente) {
        targetId = existente.id;
        const valorExistente = Number(existente.custo_compra || existente.custo_unitario) || 0;
        if (valorExistente > valor) {
          valorFinal = valorExistente;
          qtdFinal = Number(existente.tamanho_embalagem) || qtd;
        }
      }

      const precoNorm = calcularPrecoNormalizado(qtdFinal, unidade, valorFinal);

      await salvarInsumo({
        id: targetId,
        unidade_id: unidadeAtiva,
        departamento: dept,
        nome,
        marca: marca || existente?.marca || null,
        categoria,
        tamanho_embalagem: qtdFinal,
        unidade_medida: unidade,
        custo_compra: valorFinal,
        custo_unitario: valorFinal / qtdFinal,
        preco_normalizado: precoNorm,
      }, { origem: "Migração por Print / Lista" });

      if (categoria) {
        salvarNovaCategoriaCustom(categoria, dept);
      }
      salvos++;
    }

    setMigrarSalvando(false);
    await registrarAuditoria({
      unidadeId: unidadeAtiva,
      usuarioId: sessao?.user?.id || sessao?.id || null,
      usuarioNome: sessao?.nome || sessao?.user?.email || "",
      comando: origemMigracaoVoz
        ? `${migrarTexto}${comandoConfirmacao ? `; Confirmação por voz: ${comandoConfirmacao}` : ""}`
        : "Importacao de ingredientes por lista ou imagem",
      intencao: { origem: origemMigracaoVoz ? "voz" : "lista", itens: itensMigracao.map(item => ({ nome: item.nome, quantidade: item.quantidade, unidade: item.unidade, valor_total: item.valor_total, departamento: item.departamento })) },
      acao: origemMigracaoVoz ? "inventory.ingredients.voice_batch" : "inventory.ingredients.import_batch",
      modulo: "inventory",
      valorAnterior: insumos.length,
      valorNovo: insumos.length + salvos,
      resultado: "sucesso",
      exigiuConfirmacao: true,
    });
    setModalMigrar(false);
    await carregar();
    mostrarToast(`${salvos} ingrediente(s) migrado(s) com sucesso! Duplicados mantidos pelo maior valor.`);
  };

  const filtrados = useMemo(() => {
    const termo = normalizarBusca(busca);
    const lista = insumos.filter(insumo => {
      const correspondeBusca = !termo || casaBusca(camposPesquisaveis(insumo), busca) || textoPesquisavel(insumo).includes(termo);
      const correspondeCategoria = categoria === "Todas" || (insumo.categoria || "Outros") === categoria;
      return correspondeBusca && correspondeCategoria;
    });
    return ordenarIngredientes(lista, ordenacao);
  }, [insumos, busca, categoria, ordenacao]);

  useEffect(() => {
    setPagina(1);
  }, [busca, categoria, ordenacao, deptUrl]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / PAGE_SIZE));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const paginados = filtrados.slice((paginaAtual - 1) * PAGE_SIZE, paginaAtual * PAGE_SIZE);

  const estatisticas = useMemo(() => {
    const limiteRecente = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return {
      total: insumos.length,
      semPreco: insumos.filter(item => !item.preco_atualizado_em || new Date(item.preco_atualizado_em).getTime() < limiteRecente).length,
      semFornecedor: insumos.filter(item => !item.fornecedor && !item.fornecedores_vinculados?.length).length,
      abaixoMinimo: insumos.filter(item => {
        const min = Number(item.estoque_minimo);
        return Number.isFinite(min) && min > 0 && (Number(item.quantidade_atual) || 0) < min;
      }).length,
    };
  }, [insumos]);

  const abrirNovo = () => {
    setForm(novoFormulario(deptUrl || "cozinha"));
    setPrecosForn([]); setPrecoFornMsg("");
    setModalCadastro(true);
  };

  const abrirEditar = insumo => {
    const dep = setorDoFormulario({ ...insumo, departamento: insumo.departamento || deptUrl || "cozinha" });
    const unidadesDisponiveis = unidadesIngredientePorDepartamento(dep);
    let un = insumo.unidade_medida || (dep === "bar" ? "ml" : "kg");
    if (!unidadesDisponiveis.some(item => item.value === un)) un = dep === "bar" ? "ml" : "kg";
    setForm({
      id: insumo.id,
      departamento: dep,
      departamento_principal: insumo.departamento || "cozinha",
      departamentos_original: Array.isArray(insumo.departamentos) ? insumo.departamentos : null,
      nome: insumo.nome || "",
      nome_interno: insumo.nome_interno || "",
      marca: insumo.marca || "",
      categoria: insumo.categoria || "",
      codigo_interno: insumo.codigo_interno || "",
      tamanho_embalagem: String(insumo.tamanho_embalagem || 1),
      unidade_medida: un,
      unidade_comercial: insumo.unidade_comercial || "",
      valor_embalagem: String(Number(insumo.custo_compra) > 0 ? insumo.custo_compra : (insumo.custo_unitario || "")),
      fornecedor_atual_id: insumo.fornecedor_atual_id || "",
      fornecedor_ids: (insumo.fornecedores_vinculados || []).map(item => item.id).filter(Boolean),
      densidade_g_ml: insumo.densidade_g_ml ? String(insumo.densidade_g_ml) : "",
      peso_bruto_g: insumo.peso_bruto_padrao != null ? String(insumo.peso_bruto_padrao) : "",
      perda_g: insumo.perda_g != null ? String(insumo.perda_g) : "",
      // Peso de 1 unidade: o cadastro antigo guardou só em peso_medio_g; sem
      // isto o campo abria vazio e, ao salvar, apagava o peso (02/12/2026).
      peso_peca_g: insumo.peso_peca_g != null ? String(insumo.peso_peca_g) : insumo.peso_medio_g != null ? String(insumo.peso_medio_g) : "",
      pecas_por_kg: insumo.pecas_por_kg != null ? String(insumo.pecas_por_kg) : "",
      // Unidades no pacote e porção: derivados do peso da unidade e da medida padrão.
      unidades_pacote: (() => { const g = gramasDoPacote(insumo.tamanho_embalagem, insumo.unidade_medida); const pu = Number(insumo.peso_peca_g || insumo.peso_medio_g); return g > 0 && pu > 0 ? String(Math.round(g / pu)) : ""; })(),
      porcao_g: (() => { const p = pesosDoInsumo(insumo).porcaoG; return p ? String(Math.round(p * 10) / 10).replace(".", ",") : ""; })(),
      empanado: !!insumo.empanado,
      ganho_pct: insumo.ganho_pct != null ? String(insumo.ganho_pct) : "",
      custo_empanado_kg: insumo.custo_empanado_kg != null ? String(insumo.custo_empanado_kg) : "",
      empanamento_itens: (Array.isArray(insumo.empanamento_itens) ? insumo.empanamento_itens : [])
        .map(it => ({ insumo_id: it.insumo_id, quantidade: it.quantidade != null ? String(it.quantidade) : "", unidade: it.unidade || "g" })),
      empanamento_peso_g: insumo.empanamento_peso_g != null ? String(insumo.empanamento_peso_g) : "",
    });
    setPrecosForn([]); setPrecoFornMsg("");
    fetchPrecosDoInsumo(insumo.id).then(r => {
      if (r.error === "sem_migracao") { setPrecoFornMsg("Rode db/migracao_insumo_fornecedor_precos.sql no Supabase para ativar preço por fornecedor."); return; }
      setPrecosForn((r.data || []).map(x => ({
        id: x.id, fornecedor_id: x.fornecedor_id,
        preco: x.preco != null ? String(x.preco) : "",
        tamanho: x.tamanho_embalagem != null ? String(x.tamanho_embalagem) : String(insumo.tamanho_embalagem || 1),
        unidade: x.unidade_embalagem || un,
      })));
    });
    setModalCadastro(true);
  };

  const precoDe = fid => precosForn.find(p => p.fornecedor_id === fid);
  const setPrecoDe = (fid, patch) => setPrecosForn(prev => {
    const i = prev.findIndex(p => p.fornecedor_id === fid);
    if (i === -1) return [...prev, { fornecedor_id: fid, preco: "", tamanho: form.tamanho_embalagem, unidade: form.unidade_medida, ...patch }];
    const c = [...prev]; c[i] = { ...c[i], ...patch }; return c;
  });
  const usarPrecoFornecedor = fid => {
    const p = precoDe(fid);
    setForm(a => ({
      ...a,
      fornecedor_atual_id: fid,
      fornecedor_ids: [...new Set([...a.fornecedor_ids, fid])],
      valor_embalagem: p?.preco ? String(p.preco) : a.valor_embalagem,
      tamanho_embalagem: p?.tamanho ? String(p.tamanho) : a.tamanho_embalagem,
      unidade_medida: p?.unidade || a.unidade_medida,
    }));
  };

  const selecionarFornecedorAtual = fornecedorId => {
    setForm(atual => ({
      ...atual,
      fornecedor_atual_id: fornecedorId,
      fornecedor_ids: fornecedorId
        ? [...new Set([...atual.fornecedor_ids, fornecedorId])]
        : atual.fornecedor_ids,
    }));
  };

  const alternarFornecedor = fornecedorId => {
    setForm(atual => {
      const marcado = atual.fornecedor_ids.includes(fornecedorId);
      if (marcado && atual.fornecedor_atual_id === fornecedorId) return atual;
      return {
        ...atual,
        fornecedor_ids: marcado
          ? atual.fornecedor_ids.filter(id => id !== fornecedorId)
          : [...atual.fornecedor_ids, fornecedorId],
      };
    });
  };

  const handleSalvar = async () => {
    const nome = form.nome.trim();
    const quantidade = parseNumeroBR(form.tamanho_embalagem);
    const valor = parseNumeroBR(form.valor_embalagem);
    const densidade = form.densidade_g_ml ? parseNumeroBR(form.densidade_g_ml) : null;
    if (!nome) return alert(ehEmb ? "Informe o nome da embalagem." : `Informe o nome original/oficial do ${rotuloItem}.`);
    if (!Number.isFinite(quantidade) || quantidade <= 0) return alert("A quantidade da embalagem deve ser maior que zero.");
    if (!Number.isFinite(valor) || valor <= 0) return alert("O valor da embalagem deve ser maior que zero.");
    if (densidade !== null && (!Number.isFinite(densidade) || densidade <= 0)) {
      return alert("A densidade precisa ser maior que zero.");
    }

    const fornecedorAtual = fornecedores.find(item => item.id === form.fornecedor_atual_id);
    const precoNormalizado = calcularPrecoNormalizado(quantidade, form.unidade_medida, valor);
    const pesoBruto = form.peso_bruto_g ? parseNumeroBR(form.peso_bruto_g) : null;
    const perdaG = form.perda_g ? parseNumeroBR(form.perda_g) : null;
    if (Number.isFinite(perdaG) && perdaG > 0 && !(Number.isFinite(pesoBruto) && pesoBruto > 0)) {
      return alert("Informe o peso bruto para calcular a perda (ex.: 1000 g bruto, 150 g de perda).");
    }
    if (Number.isFinite(pesoBruto) && Number.isFinite(perdaG) && perdaG >= pesoBruto) {
      return alert("A perda precisa ser menor que o peso bruto.");
    }
    const perdaPct = (Number.isFinite(pesoBruto) && pesoBruto > 0 && Number.isFinite(perdaG)) ? (perdaG / pesoBruto) * 100 : null;
    const composicao = form.empanado ? composicaoParaGravar(form) : null;
    let ganhoPct = form.empanado && form.ganho_pct ? parseNumeroBR(form.ganho_pct) : null;
    let custoEmpanadoKg = form.empanado && form.custo_empanado_kg ? parseNumeroBR(form.custo_empanado_kg) : null;
    if (composicao) {
      const r = empanamentoDaComposicao(insumoDoFormulario(form, composicao), insumos);
      if (r?.erro) return alert(`Empanamento: ${r.erro}`);
      ganhoPct = Math.round(r.ganho_pct * 1000) / 1000;
      custoEmpanadoKg = Math.round(r.custo_empanado_kg * 10000) / 10000;
    }
    // cozinha, bar ou os dois; a coluna departamentos só vai quando é dos dois
    // ou quando deixa de ser (sem ela no banco, o resto grava igual)
    {
      // Sem dois ingredientes com o mesmo nome na unidade (dono, 24/11/2026)
      const original = form.id ? insumos.find((i) => i.id === form.id)?.nome : null;
      const igual = nomeRepetido(form.nome, insumos.filter((i) => !i.unido_a), { idAtual: form.id || null, nomeOriginal: original });
      if (igual) return alert(`Já existe "${igual.nome}" no cadastro. Use outro nome ou edite o que já existe.`);
    }
    const setor = setorParaGravar(form.departamento, form.departamento_principal || (deptUrl === "bar" ? "bar" : "cozinha"));
    const camposSetor = setor.departamentos || form.departamentos_original ? setor : { departamento: setor.departamento };
    setSalvando(true);
    const resultado = await salvarInsumo({
      id: form.id,
      unidade_id: unidadeAtiva,
      ...camposSetor,
      nome,
      nome_interno: form.nome_interno.trim() || null,
      marca: form.marca.trim() || null,
      categoria: form.categoria || adivinharCategoria(nome, setor.departamento, form.marca) || "Outros",
      codigo_interno: form.codigo_interno.trim() || null,
      tamanho_embalagem: quantidade,
      unidade_medida: form.unidade_medida,
      // Bar: garrafa ou lata (é o que o estoque conta). Só vai quando escolhido.
      ...(form.unidade_comercial ? { unidade_comercial: form.unidade_comercial } : {}),
      custo_compra: valor,
      custo_unitario: valor / quantidade,
      preco_normalizado: precoNormalizado,
      fornecedor_atual_id: form.fornecedor_atual_id || null,
      fornecedor: fornecedorAtual?.nome || null,
      fornecedor_ids: form.fornecedor_ids,
      densidade_g_ml: densidade,
      peso_bruto_padrao: Number.isFinite(pesoBruto) ? pesoBruto : null,
      perda_g: Number.isFinite(perdaG) ? perdaG : null,
      perda_pct: perdaPct != null ? Number(perdaPct.toFixed(3)) : null,
      // Unidades no pacote vence: o peso da unidade é o do pacote ÷ unidades.
      ...(() => {
        const n = parseNumeroBR(form.unidades_pacote); const g = gramasDoPacote(parseNumeroBR(form.tamanho_embalagem), form.unidade_medida);
        const pu = n > 0 && g > 0 ? Math.round((g / n) * 10) / 10 : (form.peso_peca_g ? parseNumeroBR(form.peso_peca_g) : null);
        return { peso_peca_g: pu, pecas_por_kg: pu > 0 ? Math.round((1000 / pu) * 100) / 100 : (form.pecas_por_kg ? parseNumeroBR(form.pecas_por_kg) : null), peso_medio_g: pu };
      })(),
      // A ficha técnica lê o peso da unidade em peso_medio_g e a porção em medida_padrao (na unidade-base).
      ...(form.porcao_g !== "" && parseNumeroBR(form.porcao_g) > 0 && GRAMAS_POR_BASE_UI[String(form.unidade_medida || "").toLowerCase()]
        ? { medida_padrao: parseNumeroBR(form.porcao_g) / GRAMAS_POR_BASE_UI[String(form.unidade_medida).toLowerCase()] } : {}),
      empanado: !!form.empanado,
      ganho_pct: ganhoPct,
      custo_empanado_kg: custoEmpanadoKg,
      empanamento_itens: composicao,
      empanamento_peso_g: composicao && form.empanamento_peso_g !== "" && Number.isFinite(parseNumeroBR(form.empanamento_peso_g)) ? parseNumeroBR(form.empanamento_peso_g) : null,
    }, { origem: form.id ? "Edição manual do ingrediente" : "Cadastro manual do ingrediente" });
    setSalvando(false);

    if (resultado.error) return alert(`Erro ao salvar ingrediente: ${resultado.error}`);
    if (resultado.colunasIgnoradas?.length) {
      const ignoradas = resultado.colunasIgnoradas;
      const arquivos = [
        ignoradas.some(c => c.startsWith("empanamento_")) && "db/migracao_insumo_empanamento.sql",
        ignoradas.includes("departamentos") && "db/INSUMOS_COZINHA_E_BAR.sql",
        ignoradas.some(c => !c.startsWith("empanamento_") && c !== "departamentos") && "db/migracao_insumos_porcionamento.sql",
      ].filter(Boolean).join(" e ");
      alert(`Salvo, mas estes campos NÃO foram gravados porque o banco ainda não tem a coluna: ${ignoradas.join(", ")}. Peça ao administrador para aplicar ${arquivos}.${ignoradas.some(c => c.startsWith("empanamento_")) ? " O custo do empanamento calculado pela composição foi gravado; a lista de ingredientes dela, não." : ""}`);
    }

    // Preço por fornecedor: grava o do fornecedor ativo (= valor principal) e os
    // demais informados. Silencioso se a migração ainda não rodou.
    const insumoId = form.id || resultado.id;
    if (insumoId) {
      const vistos = new Set();
      const jobs = [];
      if (form.fornecedor_atual_id) {
        vistos.add(form.fornecedor_atual_id);
        jobs.push(salvarPrecoFornecedor({ unidadeId: unidadeAtiva, insumoId, insumoNome: nome, fornecedorId: form.fornecedor_atual_id, fornecedorNome: fornecedorAtual?.nome, preco: valor, tamanho: quantidade, unidade: form.unidade_medida }));
      }
      for (const p of precosForn) {
        if (vistos.has(p.fornecedor_id)) continue;
        const pv = parseNumeroBR(p.preco);
        if (!Number.isFinite(pv) || pv <= 0) continue;
        const forn = fornecedores.find(f => f.id === p.fornecedor_id);
        jobs.push(salvarPrecoFornecedor({ unidadeId: unidadeAtiva, insumoId, insumoNome: nome, fornecedorId: p.fornecedor_id, fornecedorNome: forn?.nome, preco: pv, tamanho: parseNumeroBR(p.tamanho) || quantidade, unidade: p.unidade || form.unidade_medida }));
      }
      if (jobs.length) await Promise.all(jobs).catch(() => {});
    }

    setModalCadastro(false);
    rascunhoIng.descartar();
    await carregar();
    const fichasTxt = (resultado.fichasAtualizadas > 0 ? ` Perda aplicada em ${resultado.fichasAtualizadas} linha(s) de ficha técnica.` : "")
      + (resultado.empanadosAtualizados > 0 ? ` Custo recalculado em ${resultado.empanadosAtualizados} empanado(s) que usam este ingrediente.` : "");
    { const R = ehBar ? "Produto" : ehEmb ? "Embalagem" : "Ingrediente"; mostrarToast((form.id ? `${R} ${ehEmb ? "atualizada" : "atualizado"}.` : `${R} ${ehEmb ? "cadastrada" : "cadastrado"}.`) + fichasTxt); }
    if (resultado.aviso) alert(resultado.aviso);
  };

  // Em uso nas fichas: pergunta se tira de todas ou troca por outro (dono, 24/11/2026)
  const [emUso, setEmUso] = useState(null);
  const handleRemover = async (insumo, jaConferido = false) => {
    if (!jaConferido) {
      const { porId, error: erroUso } = await usosEmFichas("insumo_id", [insumo.id]);
      if (!erroUso && (porId[insumo.id] || []).length) { setEmUso({ insumo, usos: porId }); return; }
      if (!confirm(`Remover o ${rotuloItem} "${insumo.nome}" do catálogo?`)) return;
    }
    const { error } = await removerInsumo(insumo.id);
    if (error) {
      mostrarToast(error, "erro");
      return;
    }
    await carregar();
    mostrarToast(`${ehBar ? "Produto removido" : ehEmb ? "Embalagem removida" : "Ingrediente removido"} com sucesso.`);
  };

  const abrirHistorico = async insumo => {
    setModalHistorico(insumo);
    setHistorico([]);
    setHistoricoLoading(true);
    const resposta = await fetchHistoricoPrecos(unidadeAtiva, insumo.id);
    let linhas = resposta.data || [];
    if (insumo.fornecedor_id) linhas = linhas.filter(r => r.fornecedor_id === insumo.fornecedor_id);
    setHistorico(linhas);
    setHistoricoLoading(false);
  };

  if (!unidadeAtiva) {
    return <div className="min-h-screen bg-hf-bg p-12 text-center font-bold text-fg">Selecione uma unidade para consultar os ingredientes.</div>;
  }

  return (
    <div className="min-h-screen bg-hf-bg pb-20 text-slate-800">
      {emUso && (
        <ExcluirEmUso
          itens={[{ id: emUso.insumo.id, nome: emUso.insumo.nome }]}
          usos={emUso.usos}
          rotulo="ingrediente"
          opcoesTroca={insumos.filter((i) => i.id !== emUso.insumo.id).map((i) => ({ id: i.id, nome: i.nome, detalhe: i.unidade_medida || "" }))}
          onFechar={() => setEmUso(null)}
          onExcluir={async () => {
            const r = await tirarDasFichas("insumo_id", [emUso.insumo.id]);
            if (r.error) return r;
            const alvo = emUso.insumo; setEmUso(null);
            await handleRemover(alvo, true);
            return null;
          }}
          onTrocar={async (paraId) => {
            const r = await trocarNasFichas("insumo_id", emUso.insumo.id, paraId);
            if (r.error) return r;
            const alvo = emUso.insumo; setEmUso(null);
            await handleRemover(alvo, true);
            return null;
          }}
        />
      )}
      <header className="border-b border-hf-border">
        <div className="mx-auto max-w-[1480px]">
          <CabecalhoTela
            titulo={ehBar ? "Produtos cadastrados" : ehEmb ? "Embalagens cadastradas" : "Ingredientes cadastrados"}
            subtitulo={ehBar ? "Catálogo de produtos do Bar e histórico de preços" : ehEmb ? "Potes, tampas, sacos, talheres, guardanapos, adesivos e sachês, com o preço de cada um" : "Catálogo de ingredientes e histórico de preços"}
          />
        </div>
        <div className="mx-auto flex max-w-[1480px] flex-col gap-3 px-4 pb-4 sm:px-6 lg:px-8">
          {/* Celular: só a busca e o Novo (dono, 28/11/2026: "Tire isso tudo", como nas fichas). */}
          <div className="erp-busca-fixa flex flex-row gap-2 sm:gap-3">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4 transition-all focus-within:border-hf-accent focus-within:ring-4 focus-within:ring-hf-accent/20 sm:w-[500px] sm:flex-none">
              <Search size={19} className="shrink-0 text-fg-soft font-bold" />
              <input
                value={busca}
                onChange={event => setBusca(event.target.value)}
                placeholder={`Buscar ${rotuloItem}`}
                className="h-11 min-w-0 flex-1 bg-transparent text-sm font-bold text-fg outline-none placeholder:font-medium placeholder:text-subtle"
              />
              {busca && (
                <button onClick={() => setBusca("")} className="text-subtle hover:text-fg-soft" title="Limpar busca">
                  <X size={16} />
                </button>
              )}
            </label>
            {/* Ação principal primeiro; importar e voz lado a lado, menores (dono, 24/11/2026: "como as marmitas") */}
            <button
              onClick={abrirNovo}
              className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-hf-accent px-4 text-sm font-semibold text-hf-accent-fg shadow-none transition sm:px-5"
            >
              <Plus size={18} /> Novo<span className="hidden sm:inline"> {rotuloItem}</span>
            </button>
            <div className="hidden gap-2 lg:flex">
              <button
                onClick={() => { setModalMigrar(true); setItensMigracao([]); setMigrarTexto(""); setMigrarArquivos([]); setOrigemMigracaoVoz(false); setRespostaVozIngredientes(""); }}
                className="flex h-11 items-center justify-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4 text-sm font-semibold text-hf-text shadow-none transition hover:bg-hf-elevated"
              >
                <Camera size={17} /> Print ou lista
              </button>
              <button
                onClick={() => iniciarCadastroPorVoz(true)}
                className="flex h-11 items-center justify-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4 text-sm font-semibold text-hf-text shadow-none transition hover:bg-hf-elevated"
              >
                <Mic size={17} /> Por voz
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1480px] px-4 py-4 sm:px-6 lg:px-8">
        <section className="hidden grid-cols-2 gap-3 lg:grid lg:grid-cols-4">
          {[
            { id: "todos", icon: Package, label: `Total de ${rotuloItens}`, value: estatisticas.total, note: "Clique p/ ver todos", color: "emerald", action: () => setBusca("") },
            { id: "semPreco", icon: Clock3, label: "Sem preço recente", value: estatisticas.semPreco, note: "> 30 dias sem atualizar", color: "amber", action: () => setOrdenacao("recentes") },
            { id: "semFornecedor", icon: Users, label: "Sem fornecedor", value: estatisticas.semFornecedor, note: "Sem vínculo cadastrado", color: "violet", action: () => setBusca("Sem vínculo") },
            { id: "abaixoMinimo", icon: AlertTriangle, label: "Abaixo do mínimo", value: estatisticas.abaixoMinimo, note: "Necessita reposição", color: "red", action: () => router.push(ehEmb ? "/dashboard/operacao/estoque?area=embalagens" : `/dashboard/operacao/estoque?dept=${deptUrl || "cozinha"}`) },
          ].map(card => {
            const cores = {
              emerald: "bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white",
              amber: "bg-amber-50 text-amber-600 group-hover:bg-amber-600 group-hover:text-white",
              violet: "bg-zinc-100 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white",
              red: "bg-red-50 text-red-600 group-hover:bg-red-600 group-hover:text-white",
            };
            return (
              <button
                key={card.label}
                type="button"
                onClick={card.action}
                className="group flex items-center gap-3 rounded-2xl border border-line bg-card p-3.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-emerald-500/50 hover:shadow-md active:scale-95 cursor-pointer"
              >
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${cores[card.color]}`}>
                  <card.icon size={20} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-fg">{card.label}</p>
                  <p className="text-xl font-black leading-tight text-fg">{card.value}</p>
                  <p className="hidden text-2xs font-semibold text-success sm:block">{card.note}</p>
                </div>
              </button>
            );
          })}
        </section>

        <section className="flex gap-2 rounded-xl lg:mt-3 lg:flex-row lg:items-center lg:justify-between lg:border lg:border-line lg:bg-card lg:p-2 lg:shadow-sm">
          {/* Celular: categoria num seletor, sem a grade de botões. */}
          <select
            value={categoria}
            onChange={event => setCategoria(event.target.value)}
            className="h-11 min-w-0 flex-1 rounded-xl border border-hf-border bg-hf-surface px-3 text-sm font-semibold text-hf-text lg:hidden"
            aria-label="Categoria"
          >
            {["Todas", ...categorias].map(item => <option key={item} value={item}>{item === "Todas" ? "Categoria: todas" : item}</option>)}
          </select>
          <div className="hidden flex-wrap gap-2 lg:flex">
            {["Todas", ...categorias].map(item => (
              <button
                key={item}
                onClick={() => setCategoria(item)}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-2xs font-bold transition ${
                  categoria === item ? "bg-slate-900 text-white" : "bg-white text-fg hover:bg-card"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          <select
            value={ordenacao}
            onChange={event => setOrdenacao(event.target.value)}
            className="h-11 min-w-0 flex-1 rounded-xl border border-hf-border bg-hf-surface px-3 text-sm font-semibold text-hf-text outline-none focus:border-hf-accent lg:h-9 lg:flex-none lg:rounded-lg lg:text-xs lg:font-bold"
            aria-label={`Ordenação dos ${rotuloItens}`}
          >
            {ORDENACOES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </section>

        <section className="mt-3 hidden overflow-x-auto rounded-xl border border-line bg-card shadow-sm lg:block">
          <table className="w-full min-w-[1050px] table-fixed text-left">
            <thead>
              <tr className="border-b border-line bg-white text-2xs font-bold uppercase tracking-wide text-fg">
                <th className="w-[190px] px-4 py-3">{ehBar ? "Produto" : ehEmb ? "Embalagem" : "Ingrediente"}</th>
                <th className="w-[85px] px-2.5 py-3">Marca</th>
                <th className="w-[80px] px-2.5 py-3">Embalagem</th>
                <th className="w-[125px] px-2.5 py-3">Fornecedor</th>
                <th className="w-[110px] px-2.5 py-3">Valor atual</th>
                <th className="w-[170px] px-2.5 py-3">Calcular quantidade</th>
                <th className="w-[95px] px-2.5 py-3">Variação</th>
                <th className="w-[95px] px-2.5 py-3">Histórico</th>
                <th className="sticky right-0 z-[6] w-[85px] bg-white px-2.5 py-3 text-right shadow-[-8px_0_14px_-12px_rgba(15,23,42,0.45)]">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="py-16 text-center text-sm font-bold text-subtle">Carregando {rotuloItens}...</td></tr>
              ) : paginados.length === 0 ? (
                <tr><td colSpan={9} className="py-16 text-center text-sm font-bold text-subtle">Nenhum {rotuloItem} encontrado.</td></tr>
              ) : paginados.map(insumo => {
                const vinculados = insumo.fornecedores_vinculados || [];
                const outros = Math.max(0, vinculados.length - 1);
                const normalizado = precoNormalizadoDoInsumo(insumo);
                return (
                  <tr key={insumo.id} className="align-middle transition hover:bg-emerald-50/30">
                    <td className="px-4 py-2">
                      <p className="truncate text-sm font-black text-fg">{insumo.nome}{ehCozinhaEBar(insumo) && <span className="ml-1.5 rounded bg-zinc-100 px-1.5 py-0.5 align-middle text-3xs font-black uppercase text-zinc-800">cozinha e bar</span>}</p>
                      <p className="mt-0.5 truncate text-2xs text-fg">
                        {insumo.codigo_interno || "Sem código"}
                        {insumo.nome_interno ? ` · ${insumo.nome_interno}` : ""}
                        {insumo.categoria ? ` · ${insumo.categoria}` : ""}
                      </p>
                    </td>
                    <td className="px-2.5 py-2 text-xs font-bold text-slate-900">{insumo.marca || "Sem marca"}</td>
                    <td className="px-2.5 py-2 text-xs font-bold text-fg-soft">
                      {fmtQuantidade(insumo.tamanho_embalagem || 1)} {unidadeLabel(insumo.unidade_medida)}
                    </td>
                    <td className="px-2.5 py-2">
                      <p className="truncate text-xs font-bold text-fg-soft">{nomeFornecedorAtual(insumo)}</p>
                      {outros > 0 && <p className="mt-1 text-2xs font-bold text-success">+{outros} fornecedor{outros > 1 ? "es" : ""}</p>}
                    </td>
                    <td className="px-2.5 py-2">
                      <p className="text-sm font-black text-fg">{fmtBRL(insumo.custo_compra ?? 0)}</p>
                      <p className="mt-0.5 text-2xs font-medium text-fg">
                        {fmtBRL(normalizado)}/{unidadeNormalizada(insumo.unidade_medida)}
                      </p>
                      <CustoEfetivoLinha insumo={insumo} />
                      {(() => {
                        const pG = Number(insumo.peso_peca_g);
                        const pK = Number(insumo.pecas_por_kg);
                        if (normalizado > 0 && (pG > 0 || pK > 0)) {
                          const custoPeca = pG > 0 ? normalizado * (pG / 1000) : normalizado / pK;
                          const pesoF = pG || (1000 / pK);
                          return (
                            <span className="mt-1 inline-block rounded bg-accent-soft px-1.5 py-0.5 text-3xs font-bold text-accent-strong border border-emerald-200">
                              ~{fmtBRL(custoPeca)}/un ({pesoF.toFixed(0)}g)
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </td>
                    <td className="px-2.5 py-2">
                      <CalculadoraRapida
                        insumo={insumo}
                        estado={calculos[insumo.id]}
                        onChange={estado => setCalculos(atual => ({ ...atual, [insumo.id]: estado }))}
                      />
                    </td>
                    <td className="px-2.5 py-2"><VariacaoPreco insumo={insumo} /></td>
                    <td className="px-2.5 py-2">
                      <button
                        onClick={() => abrirHistorico(insumo)}
                        className="rounded-lg border border-line px-2.5 py-1.5 text-2xs font-bold text-slate-900 hover:border-emerald-200 hover:bg-accent-soft hover:text-accent-strong"
                      >
                        Ver histórico
                      </button>
                    </td>
                    <td className="sticky right-0 z-[3] bg-card px-2.5 py-2 shadow-[-8px_0_14px_-12px_rgba(15,23,42,0.45)]">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => abrirEditar(insumo)} title="Editar" className="rounded-lg border border-line p-1.5 text-fg hover:bg-zinc-100 hover:text-emerald-700">
                          <Edit3 size={14} />
                        </button>
                        <button onClick={() => handleRemover(insumo)} title="Remover" className="rounded-lg border border-line p-1.5 text-fg hover:bg-red-50 hover:text-red-600">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Lista compacta, como a das marmitas: nome, categoria e preço numa linha; toca para abrir */}
        <section className="mt-3 lg:hidden">
          {loading ? (
            <div className="rounded-2xl border border-line bg-card p-10 text-center text-sm font-bold text-subtle">Carregando {rotuloItens}...</div>
          ) : paginados.length === 0 ? (
            <div className="rounded-2xl border border-line bg-card p-10 text-center text-sm font-bold text-subtle">Nenhum {rotuloItem} encontrado.</div>
          ) : (
            <ul className="divide-y divide-hf-border overflow-hidden rounded-3xl border border-hf-border bg-hf-surface">
              {paginados.map(insumo => {
                const normalizado = precoNormalizadoDoInsumo(insumo);
                const aberto = linhaAberta === insumo.id;
                return (
                  <li key={insumo.id}>
                    <button type="button" onClick={() => setLinhaAberta(aberto ? "" : insumo.id)} aria-expanded={aberto}
                      className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-bold text-hf-text">{insumo.nome}{insumo.marca ? <span className="font-medium text-hf-text-2"> · {insumo.marca}</span> : null}</span>
                        <span className="block truncate text-[13px] text-hf-muted">{insumo.categoria || "Sem categoria"}{ehCozinhaEBar(insumo) ? " · cozinha e bar" : ""} · {fmtQuantidade(insumo.tamanho_embalagem || 1)} {unidadeLabel(insumo.unidade_medida)}</span>
                      </span>
                      <span className={`shrink-0 text-right text-[15px] font-black tabular-nums ${normalizado > 0 ? "text-hf-text" : "text-hf-warning"}`}>
                        {normalizado > 0 ? <>{fmtBRL(normalizado)}<span className="text-[12px] font-semibold text-hf-muted">/{unidadeNormalizada(insumo.unidade_medida)}</span></> : "Sem preço"}
                      </span>
                      <ChevronDown size={18} className={`shrink-0 text-hf-muted transition ${aberto ? "rotate-180" : ""}`} />
                    </button>
                    {aberto && (
                      <div className="space-y-3 bg-hf-elevated/60 px-4 pb-4 pt-1">
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div><p className="text-[12px] text-hf-muted">Compra</p><p className="font-bold text-hf-text">{fmtBRL(insumo.custo_compra ?? 0)}</p><CustoEfetivoLinha insumo={insumo} /></div>
                          <div><p className="text-[12px] text-hf-muted">Fornecedor</p><p className="truncate font-bold text-hf-text">{nomeFornecedorAtual(insumo)}</p></div>
                          <div><p className="text-[12px] text-hf-muted">Variação</p><VariacaoPreco insumo={insumo} /></div>
                        </div>
                        <div>
                          <p className="mb-1 text-[12px] text-hf-muted">Quanto custa se eu usar</p>
                          <CalculadoraRapida insumo={insumo} estado={calculos[insumo.id]} onChange={estado => setCalculos(atual => ({ ...atual, [insumo.id]: estado }))} />
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => abrirEditar(insumo)} className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-hf-menu text-sm font-bold text-white"><Edit3 size={16} /> Alterar</button>
                          <button onClick={() => abrirHistorico(insumo)} className="min-h-[44px] rounded-full border border-hf-border px-4 text-sm font-bold text-hf-text">Histórico</button>
                          <button onClick={() => handleRemover(insumo)} aria-label={`Excluir ${insumo.nome}`} className="grid h-11 w-11 place-items-center rounded-full border border-hf-border text-hf-text-2"><Trash2 size={16} /></button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {!loading && filtrados.length > 0 && (
          <footer className="mt-4 flex flex-col items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 sm:flex-row">
            <p className="text-xs font-medium text-fg">
              Mostrando {(paginaAtual - 1) * PAGE_SIZE + 1} a {Math.min(paginaAtual * PAGE_SIZE, filtrados.length)} de {filtrados.length} {rotuloItens}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPagina(valor => Math.max(1, valor - 1))}
                disabled={paginaAtual === 1}
                className="rounded-lg border border-line p-2 text-fg disabled:opacity-30"
                aria-label="Página anterior"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="px-2 text-xs font-bold text-slate-900">{paginaAtual} / {totalPaginas}</span>
              <button
                onClick={() => setPagina(valor => Math.min(totalPaginas, valor + 1))}
                disabled={paginaAtual === totalPaginas}
                className="rounded-lg border border-line p-2 text-fg disabled:opacity-30"
                aria-label="Próxima página"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </footer>
        )}
      </main>

      {modalCadastro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm">
          <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-card shadow-2xl">
            <div className="flex items-start justify-between border-b border-line-soft px-5 py-5 sm:px-7">
              <div>
                <h2 className="text-xl font-black text-fg">{form.id ? `Editar ${rotuloItem}` : ehEmb ? "Nova embalagem" : `Novo ${rotuloItem}`}</h2>
                <p className="mt-1 text-xs font-medium text-fg">Cadastre a identificação, a embalagem e o preço atual.</p>
              </div>
              <button onClick={() => { rascunhoIng.descartar(); setModalCadastro(false); }} aria-label="Fechar" className="rounded-full bg-card p-2 text-fg hover:bg-slate-200"><X size={18} /></button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-7">
              <section>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-subtle">Identificação</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="sm:col-span-2">
                    <span className="text-xs font-bold text-slate-900">{ehEmb ? "Nome da embalagem" : `Nome original/oficial do ${rotuloItem}`} *</span>
                    <input
                      value={form.nome}
                      onChange={event => {
                        const nome = event.target.value;
                        setForm(atual => ({
                          ...atual,
                          nome,
                          categoria: atual.categoria || adivinharCategoria(nome, atual.departamento, atual.marca) || "",
                        }));
                      }}
                      placeholder={ehEmb ? "Ex.: Saco kraft médio" : "Ex.: Açafrão-da-terra"}
                      maxLength={100}
                      className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-bold outline-none focus:border-emerald-500"
                    />
                  </label>
                  <label>
                    <span className="text-xs font-bold text-slate-900">Marca</span>
                    <input value={form.marca} onChange={event => setForm({ ...form, marca: event.target.value })} placeholder="Deixe vazio para Sem marca" className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 outline-none focus:border-emerald-500" />
                  </label>
                  <label>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">Categoria</span>
                      <button
                        type="button"
                        onClick={() => {
                          const nova = prompt("Digite o nome da nova categoria:");
                          if (nova && nova.trim()) {
                            const cat = nova.trim();
                            salvarNovaCategoriaCustom(cat, setorPrincipal(form));
                            setForm({ ...form, categoria: cat });
                          }
                        }}
                        className="text-3xs font-bold text-success hover:underline"
                      >
                        + Nova categoria
                      </button>
                    </div>
                    <select value={form.categoria} onChange={event => setForm({ ...form, categoria: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-bold outline-none focus:border-emerald-500">
                      <option value="">Selecione...</option>
                      {[...new Set([...obterTodasCategoriasInsumo(setorPrincipal(form)), ...insumos.map(i => i.categoria).filter(Boolean), form.categoria].filter(c => c && c !== "Outros"))].sort((x, y) => x.localeCompare(y, "pt-BR")).map(item => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                  {!ehEmb && <label>
                    <span className="text-xs font-bold text-slate-900">Onde é usado</span>
                    <select value={form.departamento} onChange={event => {
                      const departamento = event.target.value;
                      const unidades = unidadesIngredientePorDepartamento(departamento);
                      setForm({
                        ...form,
                        departamento,
                        // dos dois: fica principal o setor de onde veio (categoria continua valendo)
                        departamento_principal: departamento === "ambos" ? (form.departamento === "bar" ? "bar" : form.departamento_principal || "cozinha") : departamento,
                        categoria: departamento === "ambos" ? form.categoria : "",
                        unidade_medida: unidades.some(item => item.value === form.unidade_medida)
                          ? form.unidade_medida
                          : (departamento === "bar" ? "ml" : "kg"),
                      });
                    }} className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-bold outline-none focus:border-emerald-500">
                      <option value="cozinha">Cozinha</option>
                      <option value="bar">Bar</option>
                      <option value="ambos">Cozinha e bar</option>
                    </select>
                    {form.departamento === "ambos" && <span className="mt-1 block text-3xs font-semibold text-fg">Um cadastro só, nas listas e fichas da cozinha e do bar. O estoque continua separado por local.</span>}
                  </label>}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-subtle">Embalagem e valor</h3>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <label>
                    <span className="text-xs font-bold text-slate-900">Quantidade *</span>
                    <input inputMode="decimal" value={form.tamanho_embalagem} onChange={event => !event.target.value.startsWith("-") && setForm({ ...form, tamanho_embalagem: event.target.value })} placeholder="500" className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-bold outline-none focus:border-emerald-500" />
                  </label>
                  <label>
                    <span className="text-xs font-bold text-slate-900">Unidade *</span>
                    {(() => {
                      const lista = unidadesIngredientePorDepartamento(form.departamento);
                      return (
                        <select value={form.unidade_medida} onChange={event => setForm({ ...form, unidade_medida: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3 font-bold outline-none focus:border-emerald-500">
                          {lista.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                        </select>
                      );
                    })()}
                  </label>
                  <label className="col-span-2">
                    <span className="text-xs font-bold text-slate-900">Valor da embalagem *</span>
                    <div className="mt-1.5 flex h-11 items-center rounded-xl border border-line bg-white px-3.5 focus-within:border-emerald-500">
                      <span className="mr-2 text-sm font-bold text-subtle">R$</span>
                      <CampoDecimal value={form.valor_embalagem} onChange={event => !event.target.value.startsWith("-") && setForm({ ...form, valor_embalagem: event.target.value })} placeholder="0,00" className="min-w-0 flex-1 bg-transparent font-black text-accent outline-none" />
                    </div>
                  </label>
                </div>
                {/* Peso de 1 unidade, logo abaixo do valor (dono, 02/12/2026: "uma
                    unidade do produto pesa tantas gramas, que seria opcional").
                    Com ele a ficha lança em unidade ou em gramas e o rendimento
                    soma o peso. Mesmo campo do bloco "Unidade e porção". */}
                {!ehEmb && (() => {
                  const pesoUn = parseNumeroBR(form.peso_peca_g);
                  const un = String(form.unidade_medida || "").toLowerCase();
                  const tam = parseNumeroBR(form.tamanho_embalagem); const val = parseNumeroBR(form.valor_embalagem);
                  let dica = "";
                  if (pesoUn > 0 && tam > 0 && val > 0) {
                    const precoUn = un === "un" ? val / tam : GRAMAS_POR_BASE_UI[un] ? (val / (tam * GRAMAS_POR_BASE_UI[un])) * pesoUn : null;
                    if (precoUn) dica = `Cada unidade: ${pesoUn.toLocaleString("pt-BR")} g · custa ${fmtBRL(precoUn)}`;
                  }
                  return (
                    <label className="mt-3 block">
                      <span className="text-xs font-bold text-slate-900">Peso de 1 unidade ou fatia (g) <span className="font-semibold text-subtle">— opcional</span></span>
                      <input inputMode="decimal" value={form.peso_peca_g} placeholder="Ex.: 120"
                        onChange={e => {
                          const val = e.target.value; const numG = parseNumeroBR(val);
                          const pecas = Number.isFinite(numG) && numG > 0 ? (1000 / numG).toFixed(2).replace(".", ",") : "";
                          const g = gramasDoPacote(parseNumeroBR(form.tamanho_embalagem), form.unidade_medida);
                          setForm({ ...form, peso_peca_g: val, pecas_por_kg: pecas, unidades_pacote: numG > 0 && g > 0 ? String(Math.round(g / numG)) : form.unidades_pacote });
                        }}
                        className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-bold outline-none focus:border-emerald-500" />
                      <span className="mt-1 block text-3xs font-semibold text-fg">{dica || "Quanto pesa cada unidade (fatia de queijo, peça, caranguejo). Na ficha técnica você lança em unidades (ex.: 2 fatias) e o sistema faz a conta do peso e do custo."}</span>
                    </label>
                  );
                })()}
                {/* Cozinha: como vem? (pedido do dono, 28/10/2026: "na cozinha também por
                    pacote"). O estoque conta nessa embalagem; a granel segue na balança. */}
                {(form.departamento === "cozinha" || (form.departamento === "ambos" && (form.departamento_principal || "cozinha") === "cozinha")) && ["kg", "g", "l", "ml"].includes(String(form.unidade_medida).toLowerCase()) && (() => {
                  const granel = ehAGranel(form);
                  const atual = granel ? "granel" : nomeEmbalagemDaCozinha(form);
                  const un = String(form.unidade_medida).toLowerCase() === "l" ? "L" : form.unidade_medida;
                  return (
                    <div className="mt-3">
                      <span className="text-xs font-bold text-slate-900">Como vem?</span>
                      <div role="radiogroup" aria-label="Como vem?" className="mt-1.5 flex flex-wrap gap-2">
                        {[...OPCOES_EMBALAGEM_COZINHA.map((v) => [v, v[0].toUpperCase() + v.slice(1)]), ["granel", "A granel (balança)"]].map(([v, rot]) => (
                          <button key={v} type="button" role="radio" aria-checked={atual === v} onClick={() => setForm({ ...form, unidade_comercial: v === "granel" ? form.unidade_medida : v })}
                            className={`h-11 rounded-xl border px-4 text-sm font-black ${atual === v ? "border-emerald-600 bg-emerald-600 text-white" : "border-line bg-white text-slate-900"}`}>{rot}</button>
                        ))}
                      </div>
                      <span className="mt-1 block text-3xs font-semibold text-fg">{granel ? `No estoque o saldo aparece em ${un}.` : `No estoque o saldo aparece em ${atual}s de ${form.tamanho_embalagem || "?"} ${un}.`}</span>
                    </div>
                  );
                })()}
                {/* Bar: é garrafa ou lata? (pedido do dono, 28/10/2026) — o estoque do bar conta assim. */}
                {(form.departamento === "bar" || form.departamento === "ambos") && ["ml", "l"].includes(String(form.unidade_medida).toLowerCase()) && (
                  <div className="mt-3">
                    <span className="text-xs font-bold text-slate-900">É garrafa ou lata?</span>
                    <div role="radiogroup" aria-label="É garrafa ou lata?" className="mt-1.5 flex flex-wrap gap-2">
                      {[["garrafa", "Garrafa"], ["lata", "Lata"], ["long neck", "Long neck"]].map(([v, rot]) => (
                        <button key={v} type="button" role="radio" aria-checked={nomeEmbalagemDoBar(form) === v} onClick={() => setForm({ ...form, unidade_comercial: v })}
                          className={`h-11 rounded-xl border px-4 text-sm font-black ${nomeEmbalagemDoBar(form) === v ? "border-emerald-600 bg-emerald-600 text-white" : "border-line bg-white text-slate-900"}`}>{rot}</button>
                      ))}
                    </div>
                    <span className="mt-1 block text-3xs font-semibold text-fg">No estoque do bar o saldo aparece em {nomeEmbalagemDoBar(form) === "lata" ? "latas" : nomeEmbalagemDoBar(form) === "long neck" ? "long necks" : "garrafas"} de {form.tamanho_embalagem || "?"} {String(form.unidade_medida).toLowerCase() === "l" ? "L" : form.unidade_medida}.</span>
                  </div>
                )}
                {Number.isFinite(parseNumeroBR(form.tamanho_embalagem)) && Number.isFinite(parseNumeroBR(form.valor_embalagem)) && (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3">
                    <span className="text-xs font-bold text-emerald-800">Preço normalizado calculado</span>
                    <span className="text-sm font-black text-accent">
                      {fmtBRL(calcularPrecoNormalizado(parseNumeroBR(form.tamanho_embalagem), form.unidade_medida, parseNumeroBR(form.valor_embalagem)))}/{unidadeNormalizada(form.unidade_medida)}
                    </span>
                  </div>
                )}

                {/* Porcionamento & Custo por Peça (Ex: R$ 90/kg, 150g/peça -> R$ 13,50/un) */}
                {!ehEmb && <div className="mt-4 border-t border-line-soft pt-3 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-fg flex items-center gap-1.5">
                    <Calculator size={14} className="text-success" />
                    Unidade e porção (opcional)
                  </h4>
                  <p className="text-xs font-semibold text-fg">Ex.: bolinho de carne em pacote de 12 unidades, 300 g por R$ 12: o kg sai R$ 40, cada unidade pesa 25 g e custa R$ 1,00. Na ficha técnica (restaurante, evento ou marmita) dá para lançar em kg, g, unidade ou porção.</p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <label>
                      <span className="text-xs font-bold text-slate-900">Unidades no pacote</span>
                      <input inputMode="numeric" value={form.unidades_pacote} placeholder="Ex.: 12"
                        onChange={e => {
                          const val = e.target.value; const n = parseNumeroBR(val);
                          const g = gramasDoPacote(parseNumeroBR(form.tamanho_embalagem), form.unidade_medida);
                          const pu = n > 0 && g > 0 ? Math.round((g / n) * 10) / 10 : null;
                          setForm({ ...form, unidades_pacote: val, ...(pu ? { peso_peca_g: String(pu).replace(".", ","), pecas_por_kg: (1000 / pu).toFixed(2).replace(".", ",") } : {}) });
                        }}
                        className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none focus:border-emerald-500 text-slate-800" />
                    </label>
                    <label>
                      <span className="text-xs font-bold text-slate-900">Unidades por kg</span>
                      <input
                        inputMode="decimal"
                        value={form.pecas_por_kg}
                        onChange={e => {
                          const val = e.target.value;
                          const numPec = parseNumeroBR(val);
                          const peso = Number.isFinite(numPec) && numPec > 0 ? (1000 / numPec).toFixed(1).replace('.', ',') : "";
                          setForm({ ...form, pecas_por_kg: val, peso_peca_g: peso });
                        }}
                        placeholder="Ex.: 40"
                        className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none focus:border-emerald-500 text-slate-800"
                      />
                    </label>
                    <label>
                      <span className="text-xs font-bold text-slate-900">Porção (g)</span>
                      <input inputMode="decimal" value={form.porcao_g} onChange={e => setForm({ ...form, porcao_g: e.target.value })} placeholder="Ex.: 100"
                        className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none focus:border-emerald-500 text-slate-800" />
                    </label>
                  </div>

                  {(() => {
                    // Comprado por unidade (caranguejo a R$ 10, 120 g cada): o
                    // peso do "pacote" é a quantidade × o peso de 1 unidade.
                    const porUnidade = String(form.unidade_medida || "").toLowerCase() === "un";
                    const c = contaDoPacote({
                      pesoPacoteG: porUnidade ? (parseNumeroBR(form.tamanho_embalagem) || 0) * (parseNumeroBR(form.peso_peca_g) || 0) : gramasDoPacote(parseNumeroBR(form.tamanho_embalagem), form.unidade_medida),
                      precoPacote: parseNumeroBR(form.valor_embalagem),
                      unidadesNoPacote: porUnidade ? parseNumeroBR(form.tamanho_embalagem) : parseNumeroBR(form.unidades_pacote),
                      unidadeG: parseNumeroBR(form.peso_peca_g),
                      porcaoG: parseNumeroBR(form.porcao_g),
                    });
                    if (!c) return <p className="text-xs font-semibold text-fg">{porUnidade ? "Comprado por unidade: preencha o peso de 1 unidade (g) para a ficha técnica poder lançar em gramas." : "Preencha o tamanho e o valor da embalagem em gramas ou kg para ver o preço do kg, da unidade e da porção."}</p>;
                    return (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                          <p className="text-3xs font-black uppercase tracking-wider text-emerald-800">1 kg</p>
                          <p className="text-lg font-black text-accent">{fmtBRL(c.precoKg)}</p>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                          <p className="text-3xs font-black uppercase tracking-wider text-emerald-800">1 unidade</p>
                          {c.unidade ? <><p className="text-lg font-black text-accent">{fmtBRL(c.unidade.preco)}</p><p className="text-xs font-semibold text-emerald-900">{c.unidade.pesoG.toLocaleString("pt-BR")} g · {c.unidade.porPacote.toLocaleString("pt-BR")} no pacote</p></> : <p className="text-xs font-semibold text-emerald-900">Informe unidades no pacote ou o peso de 1 unidade.</p>}
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                          <p className="text-3xs font-black uppercase tracking-wider text-emerald-800">1 porção</p>
                          {c.porcao ? <><p className="text-lg font-black text-accent">{fmtBRL(c.porcao.preco)}</p><p className="text-xs font-semibold text-emerald-900">{c.porcao.pesoG.toLocaleString("pt-BR")} g · {c.porcao.porPacote.toLocaleString("pt-BR")} por pacote</p></> : <p className="text-xs font-semibold text-emerald-900">Informe o peso da porção.</p>}
                        </div>
                      </div>
                    );
                  })()}
                </div>}
              </section>

              {!ehBar && !ehEmb && (
                <section>
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-subtle">Perda e rendimento</h3>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                    <label>
                      <span className="text-xs font-bold text-slate-900">Peso bruto (g)</span>
                      <input inputMode="decimal" value={form.peso_bruto_g} onChange={e => !e.target.value.startsWith("-") && setForm({ ...form, peso_bruto_g: e.target.value })} placeholder="Ex.: 1000" className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 outline-none focus:border-emerald-500" />
                    </label>
                    <label>
                      <span className="text-xs font-bold text-slate-900">Perda (g)</span>
                      <input inputMode="decimal" value={form.perda_g} onChange={e => !e.target.value.startsWith("-") && setForm({ ...form, perda_g: e.target.value })} placeholder="Ex.: 200" className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 outline-none focus:border-emerald-500" />
                    </label>
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-slate-900">Perda calculada</span>
                      <div className="mt-1.5 flex h-11 items-center rounded-xl border border-emerald-100 bg-accent-soft px-3.5 font-black text-accent-strong">
                        {(() => { const b = parseNumeroBR(form.peso_bruto_g), p = parseNumeroBR(form.perda_g); return (Number.isFinite(b) && b > 0 && Number.isFinite(p)) ? ((p / b) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%" : "—"; })()}
                      </div>
                    </div>
                  </div>
                  <PainelCustoEfetivo form={form} componentes={insumos} />
                  <label className="mt-4 flex items-center gap-2">
                    <input type="checkbox" checked={form.empanado} onChange={e => setForm({ ...form, empanado: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
                    <span className="text-xs font-bold text-slate-900">Produto empanado (ganha peso e tem custo do empanamento)</span>
                  </label>
                  {form.empanado && (
                    <EditorComposicao form={form} setForm={setForm} insumos={insumos} />
                  )}
                  {form.empanado && !composicaoParaGravar(form) && (
                    <div className="mt-3 grid grid-cols-2 gap-4">
                      <label>
                        <span className="text-xs font-bold text-slate-900">Peso ganho no empanamento (% sobre o peso limpo)</span>
                        <input inputMode="decimal" value={form.ganho_pct} onChange={e => !e.target.value.startsWith("-") && setForm({ ...form, ganho_pct: e.target.value })} placeholder="Ex.: 30" className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 outline-none focus:border-emerald-500" />
                      </label>
                      <label>
                        <span className="text-xs font-bold text-slate-900">Custo do empanamento (R$ por kg final)</span>
                        <CampoDecimal value={form.custo_empanado_kg} onChange={e => !e.target.value.startsWith("-") && setForm({ ...form, custo_empanado_kg: e.target.value })} placeholder="Ex.: 8,00" className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 outline-none focus:border-emerald-500" />
                      </label>
                    </div>
                  )}
                  <p className="mt-2 text-2xs font-medium text-subtle">Salvar a perda não mexe no estoque: é só configuração de custo. A baixa do peso bruto acontece quando a produção é registrada. Empanado: primeiro sai a perda, depois entra o empanamento — no peso e no custo.</p>
                </section>
              )}

              <section>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-subtle">Fornecedores</h3>
                <label>
                  <span className="text-xs font-bold text-slate-900">Fornecedor do valor atual</span>
                  <select value={form.fornecedor_atual_id} onChange={event => selecionarFornecedorAtual(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-bold outline-none focus:border-emerald-500">
                    <option value="">Não informado</option>
                    {fornecedores.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
                  </select>
                </label>
                {precoFornMsg && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">{precoFornMsg}</p>}
                {form.id && form.fornecedor_ids.length > 0 && !precoFornMsg && (
                  <div className="mt-4">
                    <p className="mb-2 text-xs font-bold text-slate-900">Preço por fornecedor</p>
                    <div className="space-y-2">
                      {form.fornecedor_ids.map(fid => {
                        const forn = fornecedores.find(f => f.id === fid);
                        if (!forn) return null;
                        const p = precoDe(fid);
                        const atual = form.fornecedor_atual_id === fid;
                        return (
                          <div key={fid} className={`flex flex-wrap items-center gap-2 rounded-xl border p-2.5 ${atual ? "border-emerald-300 bg-emerald-50" : "border-line bg-card"}`}>
                            <span className="flex min-w-0 flex-1 items-center gap-2 truncate text-sm font-bold text-fg-soft">{forn.nome}{atual && <span className="rounded-full bg-accent px-2 py-0.5 text-3xs font-bold uppercase tracking-wider text-accent-fg">Em uso</span>}</span>
                            <div className="flex h-9 items-center rounded-lg border border-line bg-white px-2">
                              <span className="mr-1 text-xs font-bold text-subtle">R$</span>
                              <CampoDecimal value={p?.preco ?? ""} onChange={e => setPrecoDe(fid, { preco: e.target.value })} placeholder="0,00" className="w-20 bg-transparent text-sm font-black text-accent outline-none" />
                            </div>
                            {!atual && <button type="button" onClick={() => usarPrecoFornecedor(fid)} className="h-9 rounded-lg border border-emerald-200 bg-card px-3 text-xs font-bold text-accent-strong hover:bg-accent-soft">Usar</button>}
                            <button type="button" onClick={() => abrirHistorico({ id: form.id, nome: form.nome, fornecedor_id: fid })} className="h-9 rounded-lg border border-line bg-card px-3 text-xs font-bold text-slate-900 hover:bg-white">Histórico</button>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-2xs font-medium text-subtle">O preço do fornecedor "Em uso" vira o custo do ingrediente nas fichas. Salve para guardar os preços e o histórico.</p>
                  </div>
                )}
                {fornecedores.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-2 text-xs font-bold text-slate-900">Outros fornecedores vinculados</p>
                    <div className="grid max-h-40 gap-2 overflow-y-auto rounded-xl border border-line p-3 sm:grid-cols-2">
                      {fornecedores.map(item => (
                        <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white">
                          <input
                            type="checkbox"
                            checked={form.fornecedor_ids.includes(item.id)}
                            disabled={form.fornecedor_atual_id === item.id}
                            onChange={() => alternarFornecedor(item.id)}
                            className="h-4 w-4 accent-emerald-600"
                          />
                          <span className="truncate text-xs font-semibold text-slate-900">{item.nome}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>

            <div className="flex gap-3 border-t border-line-soft bg-white px-5 py-4 sm:px-7">
              <button onClick={() => { rascunhoIng.descartar(); setModalCadastro(false); }} className="flex-1 rounded-xl border border-line bg-card py-3 text-sm font-bold text-slate-900 hover:bg-card">Cancelar</button>
              <button disabled={salvando} onClick={handleSalvar} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent py-3 text-sm font-black text-accent-fg hover:bg-accent disabled:opacity-50">
                {salvando ? "Salvando..." : `Salvar ${rotuloItem}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalHistorico && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" onClick={() => setModalHistorico(null)}>
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-card shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-line-soft px-5 py-5 sm:px-7">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-black text-fg"><History size={20} className="text-success" /> Histórico de preços</h2>
                <p className="mt-1 text-sm font-bold text-fg">{modalHistorico.nome}</p>
              </div>
              <button onClick={() => setModalHistorico(null)} className="rounded-full bg-card p-2 text-fg"><X size={18} /></button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-5 sm:px-7">
              {historicoLoading ? (
                <p className="py-12 text-center text-sm font-bold text-subtle">Carregando histórico...</p>
              ) : historico.length === 0 ? (
                <p className="py-12 text-center text-sm font-bold text-subtle">Nenhuma alteração de preço registrada.</p>
              ) : historico.map(registro => {
                const normalizadoAnterior = registro.preco_normalizado_anterior ?? registro.custo_anterior;
                const normalizadoNovo = registro.preco_normalizado_novo ?? registro.custo_novo;
                const percentual = registro.diferenca_percentual ?? (
                  Number(normalizadoAnterior) > 0
                    ? ((Number(normalizadoNovo) - Number(normalizadoAnterior)) / Number(normalizadoAnterior)) * 100
                    : null
                );
                const subiu = Number(percentual) > 0;
                return (
                  <article key={registro.id} className="rounded-2xl border border-line p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-black text-slate-800">{registro.fornecedor_nome || "Fornecedor não informado"}</p>
                        <p className="mt-1 text-xs text-fg">{fmtDataHoraBR(registro.created_at)} · {registro.usuario_nome || "Usuário do sistema"}</p>
                      </div>
                      {percentual !== null && (
                        <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${subiu ? "bg-red-50 text-red-600" : "bg-accent-soft text-accent-strong"}`}>
                          {Number(percentual) > 0 ? "+" : ""}{Number(percentual).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
                        </span>
                      )}
                    </div>
                    <div className="mt-4 grid gap-3 rounded-xl bg-white p-3 sm:grid-cols-2">
                      <div>
                        <p className="text-3xs font-bold uppercase tracking-wide text-subtle">Embalagem anterior</p>
                        <p className="mt-1 text-xs font-bold text-slate-900">
                          {registro.embalagem_quantidade_anterior
                            ? `${fmtQuantidade(registro.embalagem_quantidade_anterior)} ${unidadeLabel(registro.embalagem_unidade_anterior)} por ${fmtBRL(registro.valor_anterior)}`
                            : "Cadastro inicial"}
                        </p>
                        {normalizadoAnterior !== null && <p className="mt-1 text-xs text-fg">{fmtBRL(normalizadoAnterior)}/{unidadeNormalizada(registro.embalagem_unidade_anterior || modalHistorico.unidade_medida)}</p>}
                      </div>
                      <div>
                        <p className="text-3xs font-bold uppercase tracking-wide text-subtle">Nova embalagem</p>
                        <p className="mt-1 text-xs font-bold text-fg-soft">
                          {fmtQuantidade(registro.embalagem_quantidade_nova || modalHistorico.tamanho_embalagem)} {unidadeLabel(registro.embalagem_unidade_nova || modalHistorico.unidade_medida)} por {fmtBRL(registro.valor_novo ?? modalHistorico.custo_compra)}
                        </p>
                        <p className="mt-1 text-xs font-bold text-accent">{fmtBRL(normalizadoNovo)}/{unidadeNormalizada(registro.embalagem_unidade_nova || modalHistorico.unidade_medida)}</p>
                      </div>
                    </div>
                    {registro.diferenca_valor !== null && registro.diferenca_valor !== undefined && (
                      <p className="mt-3 text-xs font-semibold text-fg">
                        Diferença normalizada: {Number(registro.diferenca_valor) > 0 ? "+" : ""}{fmtBRL(registro.diferenca_valor)}
                      </p>
                    )}
                    <p className="mt-2 text-3xs font-medium text-subtle">Origem: {registro.origem || "Cadastro de ingredientes"}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {modalMigrar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" onClick={() => setModalMigrar(false)}>
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-card shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line-soft px-6 py-5">
              <div>
                <h2 className="flex items-center gap-2.5 text-xl font-black text-fg">
                  <Sparkles className="text-success" size={22} /> Migração Inteligente por Print / Lista
                </h2>
                <p className="mt-1 text-xs font-semibold text-fg">
                  Envie o print da lista de ingredientes ou cole o texto. O sistema separa Bar e Cozinha e consolida duplicados mantendo o <strong>maior valor</strong>.
                </p>
              </div>
              <button onClick={() => setModalMigrar(false)} className="rounded-full bg-card p-2 text-fg hover:bg-slate-200">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col justify-between rounded-2xl border-2 border-dashed border-line bg-white/50 p-5 text-center">
                  <div>
                    <Camera size={32} className="mx-auto text-success mb-2" />
                    <p className="text-sm font-bold text-fg-soft">Print / Foto da Lista</p>
                    <p className="text-xs text-subtle mt-1">Selecione uma imagem (PNG, JPG, WEBP) do celular ou computador.</p>
                  </div>
                  <div className="mt-4">
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      id="file-print-upload"
                      className="hidden"
                      onChange={e => {
                        const files = Array.from(e.target.files || []);
                        if (files.length) {
                          setMigrarArquivos(prev => [...prev, ...files]);
                        }
                      }}
                    />
                    <label htmlFor="file-print-upload" className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-card border border-line px-4 py-2.5 text-xs font-bold text-fg-soft shadow-sm hover:bg-card">
                      <Upload size={15} /> Adicionar Fotos / Prints
                    </label>
                    {migrarArquivos.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 justify-center">
                        {migrarArquivos.map((file, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-2xs font-bold text-emerald-800">
                            <Camera size={12} /> {file.name}
                            <button
                              type="button"
                              onClick={() => setMigrarArquivos(prev => prev.filter((_, i) => i !== idx))}
                              className="ml-1 text-success hover:text-emerald-950"
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col rounded-2xl border border-line bg-card p-4">
                  <label className="text-xs font-bold text-slate-900 mb-1.5 flex items-center justify-between">
                    <span>Texto / Lista Copiada</span>
                    <span className="text-3xs text-subtle">Opcional</span>
                  </label>
                  <textarea
                    rows={4}
                    value={migrarTexto}
                    onChange={e => setMigrarTexto(e.target.value)}
                    placeholder="Cole aqui nomes, valores, quantidades de produtos..."
                    className="w-full flex-1 rounded-xl border border-line bg-white p-3 text-xs font-medium text-slate-800 outline-none focus:border-emerald-500"
                  />
                  {origemMigracaoVoz && <div className="mt-2"><p className="rounded-lg bg-zinc-100 px-3 py-2 text-2xs font-bold text-zinc-700">{respostaVozIngredientes || "Use o microfone para ditar a lista."}</p><button type="button" onClick={ouvindoIngredientes ? () => escutaIngredientesRef.current?.parar?.() : () => iniciarCadastroPorVoz(false)} className={`mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg text-xs font-bold text-white ${ouvindoIngredientes ? "bg-rose-600" : "bg-emerald-700"}`}>{ouvindoIngredientes ? <><MicOff size={16}/> Parar de ouvir</> : <><Mic size={16}/> Falar ou confirmar por voz</>}</button></div>}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  disabled={migrarProcessando || (!migrarArquivos.length && !migrarTexto.trim())}
                  onClick={processarMigracaoIA}
                  className="flex items-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-black text-accent-fg shadow-lg shadow-emerald-600/20 hover:bg-accent disabled:opacity-50"
                >
                  {migrarProcessando ? (
                    <>Lendo {migrarArquivos.length} foto(s) e consolidando...</>
                  ) : (
                    <><Sparkles size={18} /> Analisar lista com IA</>
                  )}
                </button>
              </div>

              {itensMigracao.length > 0 && (
                <div className="rounded-2xl border border-line bg-card p-4">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-black text-slate-800">
                      Itens Extraídos ({itensMigracao.length})
                    </h3>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-2xs font-bold text-emerald-800">
                      Duplicados consolidados pelo maior valor
                    </span>
                  </div>

                  <div className="max-h-[320px] overflow-y-auto rounded-xl border border-line-soft">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-card font-bold text-slate-900">
                        <tr>
                          <th className="p-3">Nome</th>
                          <th className="p-3">Marca</th>
                          <th className="p-3">Setor</th>
                          <th className="p-3">Qtd</th>
                          <th className="p-3">Unidade</th>
                          <th className="p-3">Valor Total (R$)</th>
                          <th className="p-3">Categoria</th>
                          <th className="p-3 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-semibold text-fg-soft">
                        {itensMigracao.map((item, idx) => (
                          <tr key={idx} className="hover:bg-white/80">
                            <td className="p-2">
                              <input
                                value={item.nome}
                                onChange={e => atualizarItemMigracao(idx, "nome", e.target.value)}
                                className="w-full rounded-lg border border-line px-2 py-1 font-bold text-slate-800"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                value={item.marca || ""}
                                onChange={e => atualizarItemMigracao(idx, "marca", e.target.value)}
                                placeholder="Marca"
                                className="w-full rounded-lg border border-line px-2 py-1"
                              />
                            </td>
                            <td className="p-2">
                              <select
                                value={item.departamento || "cozinha"}
                                onChange={e => {
                                  const departamento = e.target.value;
                                  const unidades = unidadesIngredientePorDepartamento(departamento);
                                  setItensMigracao(prev => prev.map((atual, i) => i === idx ? {
                                    ...atual,
                                    departamento,
                                    unidade: unidades.some(unidade => unidade.value === atual.unidade)
                                      ? atual.unidade
                                      : (departamento === "bar" ? "ml" : "kg"),
                                  } : atual));
                                }}
                                className="rounded-lg border border-line px-2 py-1 font-bold text-fg-soft"
                              >
                                <option value="cozinha">Cozinha</option>
                                <option value="bar">Bar</option>
                              </select>
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                step="any"
                                value={item.quantidade}
                                onChange={e => atualizarItemMigracao(idx, "quantidade", e.target.value)}
                                className="w-16 rounded-lg border border-line px-2 py-1 text-center font-bold"
                              />
                            </td>
                            <td className="p-2">
                              <select
                                value={item.unidade}
                                onChange={e => atualizarItemMigracao(idx, "unidade", e.target.value)}
                                className="rounded-lg border border-line px-1 py-1 font-bold"
                              >
                                {unidadesIngredientePorDepartamento(item.departamento).map(u => <option key={u.value} value={u.value}>{u.label}</option>)}
                              </select>
                            </td>
                            <td className="p-2">
                              <CampoDecimal
                                value={item.valor_total}
                                onChange={e => atualizarItemMigracao(idx, "valor_total", e.target.value)}
                                className="w-24 rounded-lg border border-line px-2 py-1 text-right font-black text-accent"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                value={item.categoria || ""}
                                onChange={e => atualizarItemMigracao(idx, "categoria", e.target.value)}
                                placeholder="Categoria"
                                className="w-full rounded-lg border border-line px-2 py-1"
                              />
                            </td>
                            <td className="p-2 text-center">
                              <button
                                onClick={() => removerItemMigracao(idx)}
                                className="text-subtle hover:text-red-600"
                                title="Remover item"
                              >
                                <Trash2 size={16} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-3 border-t border-line-soft bg-white px-6 py-4">
              <button
                onClick={() => setModalMigrar(false)}
                className="flex-1 rounded-xl border border-line bg-card py-3 text-sm font-bold text-slate-900 hover:bg-card"
              >
                Cancelar
              </button>
              <button
                disabled={itensMigracao.length === 0 || migrarSalvando}
                onClick={() => confirmarSalvarMigracao()}
                className="flex-1 rounded-xl bg-accent py-3 text-sm font-black text-accent-fg hover:bg-accent disabled:opacity-50"
              >
                {migrarSalvando ? "Salvando ingredientes..." : `Salvar e Migrar ${itensMigracao.length} Ingrediente(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-accent-fg shadow-2xl ${toast.tipo === "erro" ? "bg-red-600" : "bg-accent"}`}>
          {toast.tipo === "erro" ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />}
          {toast.mensagem}
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-hf-bg p-12 text-center font-bold text-subtle">Carregando ingredientes...</div>}>
      <IngredientesRunner />
    </Suspense>
  );
}
