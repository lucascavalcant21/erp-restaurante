"use client";

// Cartão da página inicial: o que o planejamento da semana tem para lembrar
// hoje (falta 1 semana, 5 dias, 3 dias, amanhã, hoje, atrasado).

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronRight, Loader2 } from "lucide-react";
import { useERP } from "../../context/ERPContext";
import { fetchPlanejamentoSemanal } from "../../lib/parametros";
import { avisosDeHoje } from "../../lib/planejamento-semana.mjs";
import { dataSP } from "../../lib/avisos-do-jhon.mjs";
import { RotuloSecao } from "../ui/Medway";

export const COR_NIVEL = {
  atrasado: "border-l-hf-danger",
  hoje: "border-l-hf-warning",
  perto: "border-l-mw-azul",
  aviso: "border-l-mw-borda",
};

export default function LembretesDaSemana() {
  const { unidadeAtiva } = useERP();
  const [avisos, setAvisos] = useState(undefined);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const r = await fetchPlanejamentoSemanal(unidadeAtiva);
      if (vivo) setAvisos(r.error ? null : avisosDeHoje(r.data, dataSP(new Date())));
    })();
    return () => { vivo = false; };
  }, [unidadeAtiva]);

  if (!unidadeAtiva || unidadeAtiva === "todas") return null;

  return (
    <section className="space-y-3">
      <RotuloSecao>Lembretes da semana</RotuloSecao>
      {avisos === undefined ? (
        <p className="flex items-center gap-2 text-[15px] text-mw-sec"><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Conferindo a agenda…</p>
      ) : avisos === null ? (
        <p className="rounded-[20px] border border-mw-borda bg-mw-card p-4 text-[15px] text-mw-sec">Não deu para ler o planejamento agora.</p>
      ) : (
        <Link href="/dashboard/planejamento" className="block rounded-[20px] border border-mw-borda bg-mw-card p-4">
          {avisos.length === 0 ? (
            <span className="flex items-center gap-3 text-[15px] text-mw-texto">
              <CalendarCheck size={20} className="shrink-0 text-mw-azul" aria-hidden="true" />
              <span className="flex-1">Nada para lembrar hoje. Toque para ver ou planejar a semana.</span>
              <ChevronRight size={18} className="text-mw-sec" aria-hidden="true" />
            </span>
          ) : (
            <>
              <ul className="space-y-2">
                {avisos.slice(0, 5).map((a) => (
                  <li key={a.id} className={`border-l-4 pl-3 text-[15px] text-mw-texto ${COR_NIVEL[a.nivel]}`}>{a.texto}</li>
                ))}
              </ul>
              <span className="mt-3 flex items-center gap-1 text-[14px] font-semibold text-mw-marinho">
                {avisos.length > 5 ? `Ver os ${avisos.length} lembretes` : "Abrir o planejamento"} <ChevronRight size={16} aria-hidden="true" />
              </span>
            </>
          )}
        </Link>
      )}
    </section>
  );
}
