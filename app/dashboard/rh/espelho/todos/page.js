"use client";

// ESPELHOS DO MÊS EM UM PDF (dono, 02/12/2026): "todo primeiro dia do mês eu
// mando os pontos dos fixos para o RH… eu escolho o mês e já envio, direto no
// WhatsApp dela".
//
// Como funciona: abre o espelho de cada fixo (a mesma folha de sempre) numa
// moldura escondida, fotografa a folha e junta tudo num PDF A4, uma folha por
// funcionário. Depois o botão "Enviar" abre o compartilhar do aparelho
// (WhatsApp, e-mail…). Nada sai do aparelho sem o toque do dono.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download, FileText, Loader2, Send } from "lucide-react";
import { useERP } from "../../../../context/ERPContext";
import { fetchColaboradores } from "../../../../lib/rh";
import { fetchParams, salvarParams } from "../../../../lib/parametros";
import CabecalhoTela from "../../../../components/ui/CabecalhoTela";
import { mesAnterior, fixosParaEspelho, nomeDoArquivoLote, encaixarNaFolha } from "../../../../lib/espelhos-lote.mjs";

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// A foto tem que sair igual ao papel: copia as regras de impressão da folha
// (@media print) como regras normais dentro da moldura.
function comoNoPapel(doc) {
  if (!doc || doc.getElementById("como-no-papel")) return;
  let css = "";
  const coletar = (regras) => {
    for (const r of Array.from(regras || [])) {
      if (r.type === 4 /* MEDIA */ && /print/.test(r.media?.mediaText || "")) css += Array.from(r.cssRules).map((x) => x.cssText).join("\n");
      else if (r.cssRules && r.type !== 4) coletar(r.cssRules);
    }
  };
  for (const folha of Array.from(doc.styleSheets)) { try { coletar(folha.cssRules); } catch { /* folha de outro domínio */ } }
  const st = doc.createElement("style"); st.id = "como-no-papel";
  // A folha com a altura do papel (A4 menos as margens de 5 mm).
  st.textContent = `${css}\n.folha-espelho{width:200mm!important;max-width:none!important;height:auto!important;min-height:287mm!important;margin:0!important;padding:0 0 6mm!important;box-sizing:border-box;background:#fff;overflow:visible!important}\n.tabela-ponto th,.tabela-ponto td{line-height:1.25!important;padding-bottom:1px!important}\n.tabela-ponto thead th{height:auto!important;padding:2px 2px 3px!important}`;
  // No fim do corpo, para valer por cima das regras de tela da própria folha.
  doc.body.appendChild(st);
}

// Espera a folha do espelho ficar pronta dentro da moldura.
async function folhaPronta(frame, limiteMs = 45000) {
  const ini = Date.now();
  while (Date.now() - ini < limiteMs) {
    const doc = frame.contentDocument;
    const folha = doc?.querySelector(".folha-espelho");
    const carregando = doc?.body?.innerText?.includes("Carregando relatório");
    if (folha && !carregando && folha.querySelectorAll("tbody tr").length >= 28) {
      await esperar(1500); // faltas e convenção chegam logo depois
      return folha;
    }
    await esperar(400);
  }
  return null;
}

export default function EspelhosDoMesPage() {
  const { unidadeAtiva, unidades } = useERP();
  const [mes, setMes] = useState(() => mesAnterior());
  const [fixos, setFixos] = useState([]);
  // Quem não vai no envio (dono, 02/12/2026: "tira Selma, Sarah e Lucas").
  // Fica salvo para os próximos meses em params.espelhos_fora.
  const [todosFixos, setTodosFixos] = useState([]);
  const [fora, setFora] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [progresso, setProgresso] = useState(null); // { feito, total, nome }
  const [arquivo, setArquivo] = useState(null); // File
  const [falhas, setFalhas] = useState([]);
  const [erro, setErro] = useState("");
  const frameRef = useRef(null);
  const geracao = useRef(0);
  const unidadeNome = (unidades || []).find((u) => u.id === unidadeAtiva)?.nome || "";

  useEffect(() => {
    if (!unidadeAtiva || unidadeAtiva === "todas") { setCarregando(false); return; }
    setCarregando(true);
    Promise.all([fetchColaboradores(unidadeAtiva), fetchParams(unidadeAtiva)]).then(([r, p]) => {
      const tirados = Array.isArray(p?.data?.espelhos_fora) ? p.data.espelhos_fora.map(String) : [];
      const todos = fixosParaEspelho(r.data || []);
      setTodosFixos(todos); setFora(tirados);
      setFixos(fixosParaEspelho(r.data || [], tirados));
      setCarregando(false);
    });
  }, [unidadeAtiva]);

  const gerar = async (mesEscolhido = mes, lista = fixos) => {
    const minha = ++geracao.current;
    setArquivo(null); setFalhas([]); setErro("");
    if (!lista.length) return;
    const [{ jsPDF }, html2canvas] = await Promise.all([import("jspdf"), import("html2canvas").then((m) => m.default)]);
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    const ruins = [];
    let paginas = 0;
    for (let i = 0; i < lista.length; i++) {
      if (geracao.current !== minha) return; // trocou o mês no meio
      const c = lista[i];
      setProgresso({ feito: i, total: lista.length, nome: c.nome });
      const frame = frameRef.current;
      frame.src = `/dashboard/rh/espelho/${c.id}?mes=${mesEscolhido}&lote=1`;
      await new Promise((r) => { frame.onload = r; setTimeout(r, 20000); });
      const folha = await folhaPronta(frame);
      if (!folha) { ruins.push(c.nome); continue; }
      comoNoPapel(frame.contentDocument);
      await esperar(500);
      try {
        const canvas = await html2canvas(folha, {
          scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false,
          // Some com o que não sai no papel (lápis de ajuste, botões).
          ignoreElements: (el) => el.classList?.contains("print:hidden"),
          windowWidth: folha.scrollWidth,
        });
        const enc = encaixarNaFolha(canvas.width, canvas.height);
        if (!enc) { ruins.push(c.nome); continue; }
        if (paginas > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.85), "JPEG", enc.x, enc.y, enc.largura, enc.altura);
        paginas++;
      } catch { ruins.push(c.nome); }
    }
    if (geracao.current !== minha) return;
    frameRef.current.src = "about:blank";
    setProgresso(null);
    setFalhas(ruins);
    if (!paginas) { setErro("Não consegui montar nenhuma folha. Abra um espelho para ver se carrega."); return; }
    const blob = pdf.output("blob");
    setArquivo(new File([blob], nomeDoArquivoLote(mesEscolhido, unidadeNome), { type: "application/pdf" }));
  };

  // Escolheu o mês: já monta (dono: "eu escolho o mês e já envio").
  useEffect(() => { if (!carregando && fixos.length) gerar(mes, fixos); }, [mes, carregando, fixos]); // eslint-disable-line react-hooks/exhaustive-deps

  const alternarFora = async (id) => {
    const novo = fora.includes(String(id)) ? fora.filter((x) => x !== String(id)) : [...fora, String(id)];
    setFora(novo);
    setFixos(todosFixos.filter((c) => !novo.includes(String(c.id))));
    const r = await salvarParams(unidadeAtiva, { espelhos_fora: novo });
    if (r?.error) setErro(`Não salvou quem fica de fora: ${r.error}`);
  };

  const podeCompartilhar = typeof navigator !== "undefined" && !!arquivo && navigator.canShare?.({ files: [arquivo] });
  const [ano, m] = mes.split("-");
  const enviar = async () => {
    if (!arquivo) return;
    try {
      await navigator.share({ files: [arquivo], title: arquivo.name, text: `Espelhos de ponto de ${m}/${ano}${unidadeNome ? ` · ${unidadeNome}` : ""}` });
    } catch (e) {
      if (e?.name !== "AbortError") setErro("O aparelho não deixou compartilhar. Use Baixar PDF e mande pelo WhatsApp.");
    }
  };
  const baixar = () => {
    if (!arquivo) return;
    const url = URL.createObjectURL(arquivo);
    const a = document.createElement("a"); a.href = url; a.download = arquivo.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pb-24 pt-4">
      <CabecalhoTela titulo="Espelhos do mês" subtitulo="Os pontos de todos os fixos num PDF só, para mandar ao RH" />

      <label className="block rounded-2xl border border-hf-border bg-hf-surface p-4">
        <span className="text-[13px] font-medium text-hf-muted">Mês</span>
        <input type="month" value={mes} max={new Date().toISOString().slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)}
          className="mt-1 h-12 w-full rounded-xl border border-hf-border bg-hf-bg px-3 text-lg font-bold text-hf-text outline-none focus:border-hf-accent" />
      </label>

      <section className="rounded-2xl border border-hf-border bg-hf-surface p-4">
        {carregando ? (
          <p className="text-sm text-hf-muted"><Loader2 size={16} className="mr-1 inline animate-spin" /> Carregando a equipe…</p>
        ) : !fixos.length ? (
          <p className="text-sm text-hf-muted">Nenhum funcionário fixo ativo nesta unidade.</p>
        ) : progresso ? (
          <div>
            <p className="text-sm font-semibold text-hf-text"><Loader2 size={16} className="mr-1 inline animate-spin" /> Montando {progresso.feito + 1} de {progresso.total}: {progresso.nome}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-hf-elevated"><div className="h-full bg-hf-menu transition-all" style={{ width: `${(progresso.feito / progresso.total) * 100}%` }} /></div>
            <p className="mt-2 text-xs text-hf-muted">Deixe a tela aberta. Leva alguns segundos por funcionário.</p>
          </div>
        ) : arquivo ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-bold text-hf-text"><FileText size={18} /> {arquivo.name}</p>
            <p className="text-xs text-hf-muted">{fixos.length - falhas.length} de {fixos.length} funcionários · uma folha por pessoa</p>
            {podeCompartilhar && (
              <button type="button" onClick={enviar} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-hf-menu text-base font-black text-white">
                <Send size={18} /> Enviar (WhatsApp)
              </button>
            )}
            <button type="button" onClick={baixar} className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl font-bold ${podeCompartilhar ? "border border-hf-border bg-hf-bg text-hf-text" : "bg-hf-menu text-white"}`}>
              <Download size={18} /> Baixar PDF
            </button>
          </div>
        ) : null}
        {falhas.length > 0 && <p className="mt-3 rounded-xl bg-hf-elevated px-3 py-2 text-xs font-semibold text-hf-danger">Não entrou no PDF (abra o espelho para conferir): {falhas.join(", ")}</p>}
        {erro && <p role="alert" className="mt-3 rounded-xl bg-hf-elevated px-3 py-2 text-xs font-semibold text-hf-danger">{erro}</p>}
      </section>

      {todosFixos.length > 0 && (
        <details className="rounded-2xl border border-hf-border bg-hf-surface">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center px-4 text-sm font-semibold text-hf-text">Quem entra ({fixos.length} de {todosFixos.length} fixos)</summary>
          <ul className="divide-y divide-hf-border border-t border-hf-border">
            {todosFixos.map((c) => {
              const tirado = fora.includes(String(c.id));
              return (
                <li key={c.id} className="flex min-h-[52px] items-center justify-between gap-2 px-4 text-sm">
                  <span className={`min-w-0 truncate ${tirado ? "text-hf-muted line-through" : "text-hf-text"}`}>{c.nome}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {!tirado && <Link href={`/dashboard/rh/espelho/${c.id}?mes=${mes}`} className="text-xs font-semibold text-hf-text-2 underline">Ver</Link>}
                    <button type="button" onClick={() => alternarFora(c.id)} disabled={!!progresso}
                      className={`min-h-[36px] rounded-full px-3 text-xs font-bold ${tirado ? "border border-hf-border bg-hf-bg text-hf-text" : "bg-hf-elevated text-hf-text-2"}`}>{tirado ? "Pôr de volta" : "Tirar"}</button>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-hf-border px-4 py-2 text-xs text-hf-muted">Quem você tira fica de fora nos próximos meses também.</p>
        </details>
      )}

      {/* Moldura escondida (fora da tela) onde cada espelho é aberto para a foto. */}
      <iframe ref={frameRef} title="Espelho em preparo" aria-hidden="true" tabIndex={-1}
        style={{ position: "fixed", left: "-10000px", top: 0, width: "820px", height: "1400px", border: 0 }} />
    </div>
  );
}
