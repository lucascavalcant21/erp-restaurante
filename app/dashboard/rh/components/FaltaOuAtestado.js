"use client";

// FALTA OU ATESTADO DO DIA (dono, 01–02/12/2026: "colocar falta", "cadê a
// opção do atestado médico"). Usado na tela Corrigir ponto. Falta vira
// registro na ficha do funcionário (rh_registros_colab); atestado vai para
// rh_atestados, como nas Ações rápidas. Nenhum dos dois desconta salário.

import { useEffect, useState } from "react";
import { supabase, isSupabaseReady } from "../../../lib/supabase";
import { montarRegistro, TITULOS_RAPIDOS } from "../../../lib/ficha-funcionario.mjs";
import { registrarNaFicha, anularRegistro } from "../../../lib/ficha-funcionario-dados";
import { salvarAtestado, anexarArquivoAtestado } from "../../../lib/rh";
import { somarDias } from "../../../lib/rh-rapido.mjs";

const TIPOS = [["falta_injustificada", "Falta sem justificativa"], ["falta_justificada", "Falta justificada"], ["atestado", "Atestado médico"]];

/** autorizar(): devolve a mensagem de erro do PIN, ou null se pode seguir. */
export default function FaltaOuAtestado({ colaborador, dataReferencia, unidadeId, registroPonto = null, autor = "Gerência", autorizar = () => null, onSalvo }) {
  const [tipo, setTipo] = useState("atestado");
  const [motivo, setMotivo] = useState("");
  const [dias, setDias] = useState("1");
  const [parcial, setParcial] = useState(false);
  const [foto, setFoto] = useState(null);
  const [falta, setFalta] = useState(null);
  const [atestado, setAtestado] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState(null); // { erro, texto }

  const carregar = async () => {
    if (!isSupabaseReady() || !colaborador?.id || !dataReferencia) return;
    const [rf, ra] = await Promise.all([
      supabase.from("rh_registros_colab").select("id, tipo, data, titulo, anulado_em").eq("colaborador_id", colaborador.id)
        .in("tipo", ["falta_justificada", "falta_injustificada"]).eq("data", dataReferencia).is("anulado_em", null).limit(1),
      supabase.from("rh_atestados").select("id, data_inicio, data_fim, parcial").eq("colaborador_id", colaborador.id)
        .lte("data_inicio", dataReferencia).gte("data_fim", dataReferencia).limit(1),
    ]);
    setFalta(rf.data?.[0] || null);
    setAtestado(ra.data?.[0] || null);
  };
  useEffect(() => { setMsg(null); setMotivo(""); setDias("1"); setParcial(false); setFoto(null); carregar(); }, [colaborador?.id, dataReferencia]); // eslint-disable-line react-hooks/exhaustive-deps

  const temBatida = Boolean(registroPonto && (registroPonto.hora_entrada || registroPonto.hora_saida));
  const fim = async (texto) => { setMsg({ erro: false, texto }); await carregar(); onSalvo?.(); };

  const lancar = async () => {
    setMsg(null);
    const erroPin = autorizar();
    if (erroPin) return setMsg({ erro: true, texto: erroPin });
    if (!colaborador?.id) return setMsg({ erro: true, texto: "Escolha o funcionário." });
    if (tipo === "atestado") {
      const n = Math.max(1, Math.min(60, parseInt(dias, 10) || 1));
      if (temBatida && !parcial && !window.confirm("Este dia tem batidas de ponto. Lançar atestado do dia inteiro mesmo assim?")) return;
      setSalvando(true);
      let arquivo_url = null;
      if (foto) {
        const envio = await anexarArquivoAtestado(colaborador.id, foto);
        if (envio.error) { setSalvando(false); return setMsg({ erro: true, texto: `Não anexou a foto: ${envio.error}` }); }
        arquivo_url = envio.url;
      }
      const { error } = await salvarAtestado({ unidade_id: unidadeId || colaborador.unidade_id, colaborador_id: colaborador.id, data_inicio: dataReferencia, data_fim: somarDias(dataReferencia, n - 1), parcial, arquivo_url });
      setSalvando(false);
      if (error) return setMsg({ erro: true, texto: `Atestado não lançado: ${error}` });
      setFoto(null);
      return fim(`Atestado médico lançado: ${n} dia(s). Não conta como falta.`);
    }
    if (temBatida && !window.confirm("Este dia tem batidas de ponto. Marcar falta mesmo assim?")) return;
    const m = montarRegistro({ tipo, titulo: motivo, data: dataReferencia }, { colaboradorId: colaborador.id, registradoPor: autor });
    if (m.erros) return setMsg({ erro: true, texto: m.erros.titulo ? "Diga o motivo da falta (toque numa opção ou escreva)." : Object.values(m.erros)[0] });
    setSalvando(true);
    const r = await registrarNaFicha(m.registro);
    setSalvando(false);
    if (r.error) return setMsg({ erro: true, texto: `Falta não lançada: ${r.error}` });
    setMotivo("");
    return fim("Falta lançada. Aparece no espelho e na ficha do funcionário.");
  };

  const anularFalta = async () => {
    const erroPin = autorizar();
    if (erroPin) return setMsg({ erro: true, texto: erroPin });
    const porque = window.prompt("Por que anular esta falta?", "Lançada por engano");
    if (!porque || porque.trim().length < 3) return;
    setSalvando(true);
    const r = await anularRegistro(falta.id, porque);
    setSalvando(false);
    if (r.error) return setMsg({ erro: true, texto: `Não anulou: ${r.error}` });
    return fim("Falta anulada. O registro continua na ficha como anulado.");
  };

  const dm = (iso) => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`;
  return (
    <section className="space-y-3 rounded-2xl border-2 border-rose-200 bg-card p-4 shadow-sm sm:p-6">
      <h2 className="text-base font-black text-slate-800 sm:text-lg">Falta ou atestado médico</h2>
      {atestado && <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">Atestado médico já lançado: {dm(atestado.data_inicio)}{atestado.data_fim !== atestado.data_inicio ? ` a ${dm(atestado.data_fim)}` : ""}{atestado.parcial ? " (meio período)" : ""}. Para mudar, use Equipe → Ações rápidas.</p>}
      {falta && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2">
          <p className="text-xs font-bold text-slate-800">{falta.tipo === "falta_justificada" ? "Falta justificada" : "Falta sem justificativa"} lançada: {falta.titulo}</p>
          <button type="button" onClick={anularFalta} disabled={salvando} className="min-h-[40px] rounded-xl border border-rose-300 bg-card px-3 text-xs font-bold text-rose-700">Anular falta</button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {TIPOS.map(([id, rot]) => (
          <button key={id} type="button" onClick={() => { setTipo(id); setMotivo(""); setMsg(null); }} aria-pressed={tipo === id}
            className={`min-h-[44px] rounded-xl border px-3 text-sm font-bold ${tipo === id ? "border-rose-600 bg-rose-600 text-white" : "border-line bg-card text-slate-700"}`}>{rot}</button>
        ))}
      </div>
      {tipo === "atestado" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block min-w-0">
              <span className="text-2xs font-black uppercase tracking-wider text-fg">Quantos dias</span>
              <input value={dias} inputMode="numeric" onChange={(e) => setDias(e.target.value.replace(/\D/g, "").slice(0, 2))}
                className="mt-1.5 h-12 w-full min-w-0 rounded-xl border border-line bg-card px-3.5 font-bold text-slate-800 outline-none focus:border-rose-500" />
              <span className="mt-1 block text-3xs text-subtle">a partir de {dm(dataReferencia)}</span>
            </label>
            <label className="flex items-center gap-2 pt-5 text-sm font-bold text-slate-700">
              <input type="checkbox" checked={parcial} onChange={(e) => setParcial(e.target.checked)} className="h-5 w-5" /> Só meio período
            </label>
          </div>
          <label className="block">
            <span className="text-2xs font-black uppercase tracking-wider text-fg">Foto do atestado (opcional)</span>
            <input type="file" accept="image/*,application/pdf" onChange={(e) => setFoto(e.target.files?.[0] || null)}
              className="mt-1.5 block w-full text-xs text-slate-700 file:mr-2 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-bold" />
          </label>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {(TITULOS_RAPIDOS[tipo] || []).map((m) => (
              <button key={m} type="button" onClick={() => setMotivo(m)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${motivo === m ? "border-rose-500 bg-rose-50 text-rose-800" : "border-line bg-card text-subtle"}`}>{m}</button>
            ))}
          </div>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo da falta"
            className="h-12 w-full rounded-xl border border-line bg-card px-3.5 text-sm font-semibold text-slate-800 outline-none focus:border-rose-500" />
        </div>
      )}
      {msg && <p role={msg.erro ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-sm font-bold ${msg.erro ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{msg.texto}</p>}
      <button type="button" onClick={lancar} disabled={salvando || !colaborador?.id}
        className="min-h-[52px] w-full rounded-2xl bg-rose-600 text-base font-black text-white disabled:opacity-50">
        {salvando ? "Salvando…" : tipo === "atestado" ? "Lançar atestado médico" : "Marcar falta neste dia"}
      </button>
      <p className="text-3xs text-subtle">{tipo === "atestado" ? "No espelho o dia sai como “Atestado médico — ausência abonada” e não conta como falta." : "Fica na ficha do funcionário e no espelho. Não desconta do salário sozinho: o desconto é com o contador."} Use o PIN do gerente lá embaixo.</p>
    </section>
  );
}
