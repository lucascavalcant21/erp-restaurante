"use client";

// Ficha de montagem em A4 (dono, 01/12/2026). Para cozinha, bar, delivery
// (marmitaria) e evento: escolhe o prato do cardápio, a folha já vem com o
// nome e os itens da ficha técnica; edita título (tamanho, sublinhado,
// marca-texto), itens e passos; imprime uma ficha na folha inteira ou duas
// por folha com linha de corte. Só texto: nenhum custo aparece aqui.
// Modelo e impressão: app/lib/folha-montagem.mjs. Guarda em
// montagem.estrutura_ia.folha (sem migração).

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, ImageIcon, Loader2, Minus, Plus, Printer, Save, Search, Trash2, Underline, X } from "lucide-react";
import { useERP } from "../../../../context/ERPContext";
import CabecalhoTela from "../../../../components/ui/CabecalhoTela";
import { fetchFichas } from "../../../../lib/operacao";
import { fetchMontagens, inserirMontagem, atualizarMontagem, removerMontagem, uploadFotoMontagem, chaveNomeMontagem } from "../../../../lib/montagem";
import { hasPermission, permissionKey } from "../../../../lib/permissions-catalog.mjs";
import { CSS_FOLHA, FONTES, MARCAS, TIPOS_BLOCO, folhaDaFicha, htmlDaFicha, htmlDaFolhaA4, normalizarBloco, normalizarFolha } from "../../../../lib/folha-montagem.mjs";

const SETORES = [["cozinha", "Cozinha"], ["bar", "Bar"], ["marmitaria", "Delivery"], ["evento", "Evento"]];

export default function Page() {
  return <Suspense fallback={<p className="p-8 text-center font-bold text-hf-text-2">Carregando…</p>}><FolhaDeMontagem /></Suspense>;
}

function Previa({ folha, foto }) {
  const caixa = useRef(null);
  const [escala, setEscala] = useState(0.5);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return undefined;
    const medir = () => setEscala(el.clientWidth / 733);
    medir();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  return (
    <div ref={caixa} className="relative w-full overflow-hidden rounded-xl border border-hf-border bg-white shadow-sm" style={{ height: 510 * escala }}>
      <style>{CSS_FOLHA}</style>
      <div style={{ width: 733, height: 510, padding: 14, boxSizing: "border-box", transform: `scale(${escala})`, transformOrigin: "top left" }}
        dangerouslySetInnerHTML={{ __html: htmlDaFicha(folha, foto) }} />
    </div>
  );
}

function BarraDeEstilo({ e, mudar, comAlinhar = true }) {
  const btn = (on) => `grid h-9 min-w-[36px] place-items-center rounded-lg border px-1.5 text-sm font-bold ${on ? "border-hf-menu bg-hf-menu text-white" : "border-hf-border bg-hf-surface text-hf-text"}`;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" aria-label="Diminuir letra" onClick={() => mudar({ tamanho: Math.max(10, e.tamanho - 2) })} className={btn(false)}><Minus size={14} /></button>
      <span className="w-9 text-center text-xs font-bold tabular-nums text-hf-text-2">{e.tamanho}</span>
      <button type="button" aria-label="Aumentar letra" onClick={() => mudar({ tamanho: Math.min(96, e.tamanho + 2) })} className={btn(false)}><Plus size={14} /></button>
      <button type="button" aria-label="Negrito" aria-pressed={e.negrito} onClick={() => mudar({ negrito: !e.negrito })} className={btn(e.negrito)}><Bold size={15} /></button>
      <button type="button" aria-label="Sublinhado" aria-pressed={e.sublinhado} onClick={() => mudar({ sublinhado: !e.sublinhado })} className={btn(e.sublinhado)}><Underline size={15} /></button>
      {comAlinhar && [["esquerda", AlignLeft], ["centro", AlignCenter], ["direita", AlignRight]].map(([id, Ic]) => (
        <button key={id} type="button" aria-label={`Alinhar ${id}`} aria-pressed={e.alinhar === id} onClick={() => mudar({ alinhar: id })} className={btn(e.alinhar === id)}><Ic size={15} /></button>
      ))}
      <span className="ml-1 flex items-center gap-1" role="radiogroup" aria-label="Marca-texto">
        {MARCAS.map((m) => (
          <button key={m.id || "nenhuma"} type="button" role="radio" aria-checked={e.marca === m.id} aria-label={`Marca-texto ${m.rotulo}`} title={m.rotulo}
            onClick={() => mudar({ marca: m.id })}
            className={`h-8 w-8 rounded-full border-2 ${e.marca === m.id ? "border-hf-text" : "border-hf-border"}`}
            style={{ background: m.cor || "repeating-linear-gradient(45deg,#fff 0 4px,#e5e7eb 4px 8px)" }} />
        ))}
      </span>
    </div>
  );
}

function FolhaDeMontagem() {
  const params = useSearchParams();
  const router = useRouter();
  const { unidadeAtiva, sessao } = useERP();
  const deptInicial = SETORES.some(([id]) => id === params.get("dept")) ? params.get("dept") : "cozinha";
  const [dept, setDept] = useState(deptInicial);
  const [fichas, setFichas] = useState([]);
  const [todas, setTodas] = useState([]); // com as bases, para o nome dos itens
  const [montagens, setMontagens] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState(null); // { id?, nome, folha, foto, estrutura }
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const [imprimir, setImprimir] = useState(false);
  const [segunda, setSegunda] = useState("");
  const arquivo = useRef(null);

  const podeEditar = hasPermission(sessao, permissionKey(dept === "bar" ? "bar" : "cozinha", "assembly", "edit"))
    || hasPermission(sessao, permissionKey("fichas", "assembly", "edit"));

  const carregar = async () => {
    if (!unidadeAtiva || unidadeAtiva === "todas") return;
    setCarregando(true); setErro("");
    const deptFichas = dept === "evento" ? "cozinha" : dept;
    const [rF, rM] = await Promise.all([fetchFichas(unidadeAtiva, deptFichas), fetchMontagens(unidadeAtiva, dept)]);
    if (rF.error || rM.error) setErro(rF.error || rM.error);
    setTodas(rF.data || []);
    setFichas((rF.data || []).filter((f) => !f.eh_base));
    setMontagens(rM.data || []);
    setCarregando(false);
  };
  useEffect(() => { carregar(); }, [unidadeAtiva, dept]); // eslint-disable-line react-hooks/exhaustive-deps

  const montagemPorNome = useMemo(() => new Map(montagens.map((m) => [chaveNomeMontagem(m.nome), m])), [montagens]);
  const q = chaveNomeMontagem(busca);
  const salvas = montagens.filter((m) => !q || chaveNomeMontagem(m.nome).includes(q));
  const semFolha = fichas.filter((f) => !montagemPorNome.has(chaveNomeMontagem(f.nome_receita)) && (!q || chaveNomeMontagem(f.nome_receita).includes(q)));

  const abrirMontagem = (m) => {
    const ficha = fichas.find((f) => chaveNomeMontagem(f.nome_receita) === chaveNomeMontagem(m.nome));
    const folha = m.estrutura_ia?.folha ? normalizarFolha(m.estrutura_ia.folha) : ficha ? folhaDaFicha(ficha, todas) : normalizarFolha({ titulo: { texto: m.nome } });
    setAberta({ id: m.id, nome: m.nome, folha, foto: m.foto_url || "", estrutura: m.estrutura_ia || {} });
    setMsg("");
  };
  const abrirFicha = (f) => { setAberta({ nome: f.nome_receita, folha: folhaDaFicha(f, todas), foto: f.imagem && String(f.imagem).startsWith("http") ? f.imagem : "", estrutura: {} }); setMsg(""); };
  const abrirEmBranco = () => { setAberta({ nome: "", folha: normalizarFolha({ titulo: { texto: "" }, blocos: [{ tipo: "item", texto: "" }] }), foto: "", estrutura: {} }); setMsg(""); };

  const mudarFolha = (fn) => setAberta((a) => ({ ...a, folha: normalizarFolha(fn(structuredClone(a.folha))) }));
  const mudarBloco = (i, m) => mudarFolha((f) => { f.blocos[i] = { ...f.blocos[i], ...m }; return f; });
  const moverBloco = (i, d) => mudarFolha((f) => { const j = i + d; if (j < 0 || j >= f.blocos.length) return f; [f.blocos[i], f.blocos[j]] = [f.blocos[j], f.blocos[i]]; return f; });
  const novoBloco = (tipo) => mudarFolha((f) => { f.blocos.push(normalizarBloco({ tipo, texto: "" })); return f; });

  const salvar = async () => {
    if (!aberta) return null;
    const nome = (aberta.folha.titulo.texto || aberta.nome || "").trim();
    if (!nome) { setMsg("Ponha o nome do prato no título."); return null; }
    setSalvando(true); setMsg("");
    const estrutura = { ...(aberta.estrutura || {}), folha: aberta.folha };
    const r = aberta.id
      ? await atualizarMontagem(aberta.id, { nome, foto_url: aberta.foto || null, estrutura_ia: estrutura })
      : await inserirMontagem({ nome, tipo: dept === "bar" ? "drink" : "prato", departamento: dept, descritivo: "", foto_url: aberta.foto || null, estrutura_ia: estrutura }, unidadeAtiva);
    setSalvando(false);
    if (r.error) { setMsg(`Não salvou: ${r.error}`); return null; }
    const id = aberta.id || r.data?.id;
    setAberta((a) => ({ ...a, id, nome, estrutura }));
    setMsg("Salvo");
    carregar();
    return id;
  };

  const enviarFoto = async (file) => {
    if (!file) return;
    setMsg("Enviando foto…");
    const r = await uploadFotoMontagem(file, aberta?.folha?.titulo?.texto || "montagem");
    if (r.error) { setMsg(`A foto não subiu: ${r.error}`); return; }
    setAberta((a) => ({ ...a, foto: r.url, folha: { ...a.folha, comImagem: true } }));
    setMsg("Foto pronta. Lembre de salvar.");
  };

  const imprimirAgora = () => {
    const outra = montagens.find((m) => m.id === segunda);
    const lista = [{ folha: aberta.folha, foto: aberta.foto }];
    if (outra) {
      const ficha = fichas.find((f) => chaveNomeMontagem(f.nome_receita) === chaveNomeMontagem(outra.nome));
      lista.push({ folha: outra.estrutura_ia?.folha || (ficha ? folhaDaFicha(ficha, todas) : { titulo: { texto: outra.nome } }), foto: outra.foto_url || "" });
    }
    const w = window.open("", "_blank");
    if (!w) { setMsg("O navegador bloqueou a janela de impressão. Permita pop-ups para este site."); return; }
    w.document.open(); w.document.write(htmlDaFolhaA4(lista, { titulo: `Montagem · ${aberta.folha.titulo.texto}` })); w.document.close();
    setImprimir(false);
  };

  if (!unidadeAtiva || unidadeAtiva === "todas") return <p className="p-8 text-center font-bold text-hf-text-2">Selecione uma unidade.</p>;

  // ── Editor ────────────────────────────────────────────────────────────────
  if (aberta) {
    const f = aberta.folha;
    return (
      <div className="min-h-screen bg-hf-bg pb-28">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-hf-border bg-hf-bg/95 px-4 py-2 backdrop-blur">
          <button type="button" onClick={() => { if (msg !== "Salvo" && !window.confirm("Sair sem salvar?")) return; setAberta(null); }} aria-label="Voltar" className="grid h-11 w-11 place-items-center rounded-full border border-hf-border"><X size={18} /></button>
          <p className="min-w-0 flex-1 truncate font-bold text-hf-text">{f.titulo.texto || "Nova ficha de montagem"}</p>
          <button type="button" onClick={() => setImprimir(true)} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-hf-border px-3 text-sm font-bold text-hf-text"><Printer size={16} /> Imprimir</button>
          {podeEditar && <button type="button" onClick={salvar} disabled={salvando} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-hf-menu px-4 text-sm font-bold text-white">{salvando ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Salvar</button>}
        </div>
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 lg:sticky lg:top-20 lg:self-start">
            <p className="mb-1 text-xs font-bold text-hf-muted">Como sai na folha (meia A4)</p>
            <Previa folha={f} foto={aberta.foto} />
            {msg && <p role="status" className={`mt-2 text-sm font-bold ${msg === "Salvo" ? "text-hf-success" : "text-hf-text-2"}`}>{msg}</p>}
          </div>

          <div className="min-w-0 space-y-3">
            <section className="rounded-2xl border border-hf-border bg-hf-surface p-3">
              <p className="text-xs font-bold uppercase tracking-wider text-hf-muted">Título</p>
              <input value={f.titulo.texto} onChange={(e) => mudarFolha((x) => { x.titulo.texto = e.target.value; return x; })} placeholder="Nome do prato" aria-label="Título"
                className="mt-1 h-12 w-full rounded-xl border border-hf-border bg-hf-bg px-3 text-lg font-black text-hf-text" />
              <div className="mt-2"><BarraDeEstilo e={f.titulo} mudar={(m) => mudarFolha((x) => { x.titulo = { ...x.titulo, ...m }; return x; })} /></div>
              <input value={f.subtitulo} onChange={(e) => mudarFolha((x) => { x.subtitulo = e.target.value; return x; })} placeholder="Linha embaixo do título (opcional): prato, louça, guarnição…" aria-label="Subtítulo"
                className="mt-2 h-11 w-full rounded-xl border border-hf-border bg-hf-bg px-3 text-sm text-hf-text" />
            </section>

            <section className="rounded-2xl border border-hf-border bg-hf-surface p-3">
              <p className="text-xs font-bold uppercase tracking-wider text-hf-muted">Letra e imagem</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FONTES.map((x) => (
                  <button key={x.id} type="button" aria-pressed={f.fonte === x.id} onClick={() => mudarFolha((y) => { y.fonte = x.id; return y; })}
                    className={`h-10 rounded-xl border px-3 text-sm ${f.fonte === x.id ? "border-hf-menu bg-hf-menu text-white" : "border-hf-border text-hf-text"}`} style={{ fontFamily: x.css }}>{x.rotulo}</button>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" aria-pressed={f.comImagem} onClick={() => mudarFolha((y) => { y.comImagem = !y.comImagem; return y; })}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-bold ${f.comImagem ? "border-hf-menu bg-hf-menu text-white" : "border-hf-border text-hf-text"}`}><ImageIcon size={15} /> {f.comImagem ? "Com imagem" : "Só texto"}</button>
                {f.comImagem && <>
                  <input ref={arquivo} type="file" accept="image/*" className="hidden" onChange={(e) => { enviarFoto(e.target.files?.[0]); e.target.value = ""; }} />
                  <button type="button" onClick={() => arquivo.current?.click()} className="h-10 rounded-xl border border-hf-border px-3 text-sm font-bold text-hf-text">{aberta.foto ? "Trocar foto" : "Pôr foto"}</button>
                  <button type="button" onClick={() => mudarFolha((y) => { y.imagemLado = y.imagemLado === "direita" ? "esquerda" : "direita"; return y; })} className="h-10 rounded-xl border border-hf-border px-3 text-sm font-bold text-hf-text">Foto à {f.imagemLado === "direita" ? "direita" : "esquerda"}</button>
                </>}
                <button type="button" aria-pressed={f.numerarPassos} onClick={() => mudarFolha((y) => { y.numerarPassos = !y.numerarPassos; return y; })}
                  className={`h-10 rounded-xl border px-3 text-sm font-bold ${f.numerarPassos ? "border-hf-menu bg-hf-menu text-white" : "border-hf-border text-hf-text"}`}>Passos numerados</button>
              </div>
            </section>

            <section className="space-y-2">
              {f.blocos.map((b, i) => (
                <div key={b.id} className="rounded-2xl border border-hf-border bg-hf-surface p-3">
                  <div className="flex items-center gap-1.5">
                    <select value={b.tipo} onChange={(e) => mudarBloco(i, normalizarBloco({ ...b, tipo: e.target.value }))} aria-label="Tipo da linha"
                      className="h-9 rounded-lg border border-hf-border bg-hf-bg px-2 text-xs font-bold text-hf-text">
                      {TIPOS_BLOCO.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
                    </select>
                    <span className="flex-1" />
                    <button type="button" aria-label="Subir" onClick={() => moverBloco(i, -1)} className="grid h-9 w-9 place-items-center rounded-lg border border-hf-border"><ArrowUp size={15} /></button>
                    <button type="button" aria-label="Descer" onClick={() => moverBloco(i, 1)} className="grid h-9 w-9 place-items-center rounded-lg border border-hf-border"><ArrowDown size={15} /></button>
                    <button type="button" aria-label="Apagar linha" onClick={() => mudarFolha((x) => { x.blocos.splice(i, 1); return x; })} className="grid h-9 w-9 place-items-center rounded-lg border border-hf-border text-hf-danger"><Trash2 size={15} /></button>
                  </div>
                  <input value={b.texto} onChange={(e) => mudarBloco(i, { texto: e.target.value })} aria-label={`Texto da linha ${i + 1}`}
                    placeholder={b.tipo === "item" ? "Ex.: 150 g · Blend bovino" : b.tipo === "passo" ? "Ex.: Pão tostado embaixo" : "Texto"}
                    className="mt-2 h-11 w-full rounded-xl border border-hf-border bg-hf-bg px-3 text-base font-semibold text-hf-text" />
                  <div className="mt-2"><BarraDeEstilo e={b} mudar={(m) => mudarBloco(i, m)} /></div>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {TIPOS_BLOCO.map((t) => (
                  <button key={t.id} type="button" onClick={() => novoBloco(t.id)} className="flex h-11 items-center justify-center gap-1 rounded-xl border-2 border-dashed border-hf-border text-sm font-bold text-hf-text-2"><Plus size={15} /> {t.rotulo}</button>
                ))}
              </div>
            </section>

            {aberta.id && podeEditar && (
              <button type="button" onClick={async () => { if (!window.confirm(`Apagar a ficha de montagem "${aberta.nome}"?`)) return; const r = await removerMontagem(aberta.id); if (r.error) { setMsg(r.error); return; } setAberta(null); carregar(); }}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-hf-danger"><Trash2 size={15} /> Apagar esta ficha de montagem</button>
            )}
          </div>
        </div>

        {imprimir && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setImprimir(false)}>
            <div className="w-full max-w-md rounded-t-3xl bg-hf-surface p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-lg font-black text-hf-text">Imprimir em A4</h2>
              <p className="mt-1 text-sm text-hf-text-2">Sozinha, ela ocupa a folha inteira. Com outra, as duas dividem a folha com uma linha de corte.</p>
              <select value={segunda} onChange={(e) => setSegunda(e.target.value)} aria-label="Segunda ficha na folha"
                className="mt-3 h-12 w-full rounded-xl border border-hf-border bg-hf-bg px-3 text-sm font-bold text-hf-text">
                <option value="">Só esta ficha na folha</option>
                {montagens.filter((m) => m.id !== aberta.id).map((m) => <option key={m.id} value={m.id}>+ {m.nome}</option>)}
              </select>
              {!aberta.id && <p className="mt-2 text-xs text-hf-warning">Esta ficha ainda não foi salva: imprime como está na tela.</p>}
              <button type="button" onClick={imprimirAgora} className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-hf-menu text-base font-black text-white"><Printer size={18} /> Imprimir</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Lista ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-hf-bg pb-24">
      <CabecalhoTela titulo="Fichas de montagem" subtitulo="Para imprimir em A4 e deixar na praça">
        <button type="button" onClick={() => router.push(`/dashboard/operacao/montagem?dept=${dept === "evento" ? "cozinha" : dept === "marmitaria" ? "cozinha" : dept}`)} className="hidden h-11 items-center rounded-full border border-hf-border px-4 text-sm font-semibold text-hf-text-2 sm:inline-flex">Guia antigo</button>
      </CabecalhoTela>
      <div className="mx-auto max-w-5xl space-y-3 px-4">
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-hf-elevated p-1">
          {SETORES.map(([id, rot]) => (
            <button key={id} type="button" aria-pressed={dept === id} onClick={() => setDept(id)}
              className={`min-h-[40px] rounded-xl text-sm font-bold ${dept === id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>{rot}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-hf-muted" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar prato…" aria-label="Buscar prato"
              className="h-11 w-full rounded-xl border border-hf-border bg-hf-surface pl-10 pr-3 text-base text-hf-text" />
          </div>
          {podeEditar && <button type="button" onClick={abrirEmBranco} className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl bg-hf-menu px-3 text-sm font-bold text-white"><Plus size={16} /> Em branco</button>}
        </div>
        {erro && <p className="rounded-xl bg-hf-elevated p-3 text-sm font-semibold text-hf-danger">{erro}</p>}
        {carregando ? <p className="py-8 text-center text-hf-muted"><Loader2 className="mx-auto animate-spin" /></p> : <>
          {salvas.length > 0 && (
            <section>
              <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-hf-muted">Prontas ({salvas.length})</h2>
              <ul className="divide-y divide-hf-border overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
                {salvas.map((m) => (
                  <li key={m.id}><button type="button" onClick={() => abrirMontagem(m)} className="flex min-h-[56px] w-full items-center gap-3 px-4 text-left">
                    <span className="min-w-0 flex-1 truncate text-base font-bold text-hf-text">{m.nome}</span>
                    <span className="shrink-0 text-xs text-hf-muted">{m.estrutura_ia?.folha ? "folha A4" : "do guia antigo"}</span>
                  </button></li>
                ))}
              </ul>
            </section>
          )}
          {podeEditar && semFolha.length > 0 && (
            <section>
              <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-hf-muted">Do cardápio, sem ficha de montagem ({semFolha.length})</h2>
              <ul className="divide-y divide-hf-border overflow-hidden rounded-2xl border border-hf-border bg-hf-surface">
                {semFolha.map((ficha) => (
                  <li key={ficha.id}><button type="button" onClick={() => abrirFicha(ficha)} className="flex min-h-[56px] w-full items-center gap-3 px-4 text-left">
                    <span className="min-w-0 flex-1 truncate text-base font-semibold text-hf-text">{ficha.nome_receita}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-hf-text-2"><Plus size={15} /> Criar</span>
                  </button></li>
                ))}
              </ul>
            </section>
          )}
          {!salvas.length && !semFolha.length && <p className="py-8 text-center text-sm text-hf-muted">Nada encontrado.</p>}
        </>}
      </div>
    </div>
  );
}
