"use client";

// LISTA DE COMPRAS — montar e salvar (dono, 01/12/2026): "você entra no
// compras, seleciona todos os produtos — cozinha da cozinha, bar do bar,
// eventos dos eventos e delivery do delivery —, coloca a quantidade (X caixas
// de leite, 3 kg de limão) e salva a lista. Ela fica no histórico e vai para
// 'O que comprar'." Regras em lista-compras-salva.mjs; banco em
// lista-compras-salva-dados.js (tabela listas_compras).

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, Loader2, Minus, Plus, RotateCcw, Search, ShoppingCart } from "lucide-react";
import { useERP } from "../../../context/ERPContext";
import CabecalhoTela from "../../../components/ui/CabecalhoTela";
import { fetchInsumos } from "../../../lib/operacao";
import { casaBusca } from "../../../lib/busca.mjs";
import { dataSP } from "../../../lib/avisos-do-jhon.mjs";
import { SETORES, comoComprar, itemDaLista, itensParaSalvar, produtosDoSetor, qtdTxt, repetirLista, unidadeDoSetor } from "../../../lib/lista-compras-salva.mjs";
import { criarListaCompras, fetchListasCompras } from "../../../lib/lista-compras-salva-dados";

const chaveRascunho = (u, s) => `hefisto:lista-compras:rascunho:${u}:${s}`;
const lerNumero = (t) => { const n = Number(String(t ?? "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const arred = (n) => Math.round(n * 1000) / 1000;

function Conteudo() {
  const params = useSearchParams();
  const { unidades, unidadeAtiva, sessao } = useERP();
  const setoresDisponiveis = useMemo(() => SETORES.filter((s) => unidadeDoSetor(s.id, unidades, unidadeAtiva)), [unidades, unidadeAtiva]);
  const [setor, setSetor] = useState(params.get("setor") || "cozinha");
  const unidadeId = unidadeDoSetor(setor, unidades, unidadeAtiva);

  const [insumos, setInsumos] = useState([]);
  const [ultima, setUltima] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [qtds, setQtds] = useState({}); // { insumoId: "3" }
  const [salvando, setSalvando] = useState(false);
  const [salva, setSalva] = useState(null);

  useEffect(() => {
    if (setoresDisponiveis.length && !setoresDisponiveis.some((s) => s.id === setor)) setSetor(setoresDisponiveis[0].id);
  }, [setoresDisponiveis, setor]);

  useEffect(() => {
    if (!unidadeId) return undefined;
    let vivo = true;
    setCarregando(true); setErro(""); setSalva(null);
    try { setQtds(JSON.parse(localStorage.getItem(chaveRascunho(unidadeId, setor)) || "{}") || {}); } catch { setQtds({}); }
    Promise.all([fetchInsumos(unidadeId), fetchListasCompras([unidadeId], { limite: 30 })]).then(([ri, rl]) => {
      if (!vivo) return;
      setInsumos(produtosDoSetor(ri.data || [], setor));
      setUltima((rl.data || []).find((l) => l.setor === setor) || null);
      setErro([ri.error, rl.error].filter(Boolean).join(" · "));
      setCarregando(false);
    });
    return () => { vivo = false; };
  }, [unidadeId, setor]);

  const mudarQtd = (id, valor) => setQtds((q) => {
    const novo = { ...q, [id]: valor };
    if (!valor || lerNumero(valor) <= 0) delete novo[id];
    try { localStorage.setItem(chaveRascunho(unidadeId, setor), JSON.stringify(novo)); } catch { /* sem storage */ }
    return novo;
  });
  const passo = (ins, sinal) => {
    const c = comoComprar(ins);
    const atual = lerNumero(qtds[ins.id]);
    // primeiro toque põe 1 (1 kg, 1 caixa); depois anda de meio em meio no peso
    const n = atual === 0 && sinal > 0 ? 1 : Math.max(0, arred(atual + sinal * c.passo));
    mudarQtd(ins.id, n ? String(n).replace(".", ",") : "");
  };

  const porId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const escolhidos = Object.entries(qtds).filter(([id, v]) => porId.has(id) && lerNumero(v) > 0);
  const visiveis = useMemo(() => {
    const lista = insumos.filter((i) => !busca || casaBusca(i.nome, busca));
    // escolhidos primeiro, depois por categoria e nome
    return lista.sort((a, b) => (lerNumero(qtds[b.id]) > 0) - (lerNumero(qtds[a.id]) > 0)
      || String(a.categoria || "Outros").localeCompare(String(b.categoria || "Outros"), "pt-BR")
      || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  }, [insumos, busca, qtds]);

  const repetir = () => {
    if (!ultima) return;
    const novo = {};
    for (const i of repetirLista(ultima.itens)) if (porId.has(i.insumo_id)) novo[i.insumo_id] = String(i.qtd).replace(".", ",");
    setQtds(novo);
    try { localStorage.setItem(chaveRascunho(unidadeId, setor), JSON.stringify(novo)); } catch { /* sem storage */ }
  };

  const salvar = async () => {
    const itens = itensParaSalvar(escolhidos.map(([id, v]) => itemDaLista(porId.get(id), lerNumero(v))));
    if (!itens.length) return;
    setSalvando(true); setErro("");
    const r = await criarListaCompras({ unidadeId, setor, data: dataSP(new Date()), itens, criadoPorNome: sessao?.nome || "" });
    setSalvando(false);
    if (r.error) { setErro(`Não salvou: ${r.error}`); return; }
    setSalva(r.data);
    setQtds({});
    try { localStorage.removeItem(chaveRascunho(unidadeId, setor)); } catch { /* sem storage */ }
  };

  let categoriaAnterior = null;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-2">
      <CabecalhoTela titulo="Lista de compras" subtitulo="Escolha os produtos e quanto comprar" embutido>
        <Link href={`/dashboard/operacao/o-que-comprar?setor=${setor}`} className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4 text-[14px] font-semibold text-hf-text">
          <ShoppingCart size={17} /> O que comprar
        </Link>
      </CabecalhoTela>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {setoresDisponiveis.map((s) => (
          <button key={s.id} type="button" onClick={() => setSetor(s.id)} aria-pressed={setor === s.id}
            className={`min-h-[44px] shrink-0 rounded-full px-5 text-[15px] font-semibold ${setor === s.id ? "bg-hf-menu text-white" : "border border-hf-border bg-hf-surface text-hf-text"}`}>
            {s.rotulo}
          </button>
        ))}
      </div>

      {salva && (
        <div className="mb-3 rounded-2xl border border-hf-success/40 bg-hf-success/10 p-4">
          <p className="flex items-center gap-2 text-[16px] font-semibold text-hf-text"><Check size={18} className="text-hf-success" /> Lista salva com {salva.itens?.length || 0} itens.</p>
          <Link href={`/dashboard/operacao/o-que-comprar?setor=${setor}`} className="mt-2 inline-flex min-h-[44px] items-center rounded-full bg-hf-menu px-5 text-[15px] font-semibold text-white">Abrir O que comprar</Link>
        </div>
      )}
      {erro && <p role="alert" className="mb-3 rounded-2xl bg-hf-danger/10 px-4 py-3 text-[14px] text-hf-danger">{erro}</p>}
      {!unidadeId && <p className="rounded-2xl border border-hf-border p-4 text-[15px] text-hf-muted">Sem acesso a este negócio.</p>}

      {unidadeId && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4">
              <Search size={17} className="text-hf-muted" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar produto" aria-label="Procurar produto" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
            </label>
            {ultima && !escolhidos.length && (
              <button type="button" onClick={repetir} className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-hf-border bg-hf-surface px-4 text-[14px] font-semibold text-hf-text">
                <RotateCcw size={16} /> Repetir a última
              </button>
            )}
          </div>

          {carregando ? (
            <p className="flex items-center gap-2 py-6 text-[15px] text-hf-muted"><Loader2 size={18} className="animate-spin" /> Carregando os produtos…</p>
          ) : !visiveis.length ? (
            <p className="rounded-2xl border border-hf-border p-4 text-[15px] text-hf-muted">{busca ? "Nenhum produto com esse nome." : "Nenhum produto cadastrado neste setor."}</p>
          ) : (
            <ul className="overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
              {visiveis.map((ins) => {
                const c = comoComprar(ins);
                const v = qtds[ins.id] || "";
                const marcado = lerNumero(v) > 0;
                const cat = marcado ? "Na lista" : (ins.categoria || "Outros");
                const cabeca = cat !== categoriaAnterior;
                categoriaAnterior = cat;
                return (
                  <li key={ins.id}>
                    {cabeca && <p className="border-y border-hf-border bg-hf-elevated px-4 py-1.5 text-[12px] font-semibold uppercase tracking-wide text-hf-muted first:border-t-0">{cat}</p>}
                    <div className={`flex min-h-[60px] items-center gap-3 px-4 py-2 ${marcado ? "bg-hf-success/5" : ""}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-semibold text-hf-text">{ins.nome}</span>
                        <span className="block text-[13px] text-hf-muted">em {c.rotulo}</span>
                      </span>
                      {marcado ? (
                        <span className="flex shrink-0 items-center gap-1">
                          <button type="button" onClick={() => passo(ins, -1)} aria-label={`Menos ${ins.nome}`} className="grid h-11 w-11 place-items-center rounded-full border border-hf-border"><Minus size={18} /></button>
                          <input value={v} onChange={(e) => mudarQtd(ins.id, e.target.value.replace(/[^\d,.]/g, ""))} inputMode="decimal" aria-label={`Quantidade de ${ins.nome} em ${c.rotulo}`}
                            className="h-11 w-16 rounded-xl border border-hf-border text-center text-[17px] font-bold tabular-nums" />
                          <button type="button" onClick={() => passo(ins, 1)} aria-label={`Mais ${ins.nome}`} className="grid h-11 w-11 place-items-center rounded-full border border-hf-border"><Plus size={18} /></button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => passo(ins, 1)} aria-label={`Pôr ${ins.nome} na lista`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-hf-menu text-white"><Plus size={20} /></button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {escolhidos.length > 0 && (
        <div className="sticky bottom-3 z-30 mt-4 rounded-2xl border border-hf-border bg-hf-surface p-3 shadow-lg">
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-[14px] text-hf-text-2">
              <b className="text-hf-text">{escolhidos.length} {escolhidos.length === 1 ? "item" : "itens"}</b>
              <span className="block truncate">{escolhidos.slice(0, 3).map(([id, v]) => `${porId.get(id).nome} ${qtdTxt(lerNumero(v), comoComprar(porId.get(id)).rotulo)}`).join(" · ")}{escolhidos.length > 3 ? "…" : ""}</span>
            </p>
            <button type="button" onClick={salvar} disabled={salvando} className="inline-flex min-h-[52px] shrink-0 items-center gap-2 rounded-full bg-hf-menu px-6 text-[16px] font-semibold text-white disabled:opacity-60">
              {salvando ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Salvar lista
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ListasDeComprasPage() {
  return <Suspense fallback={null}><Conteudo /></Suspense>;
}
