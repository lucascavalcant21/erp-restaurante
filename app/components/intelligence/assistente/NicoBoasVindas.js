"use client";

// Abertura do Nico (dono, 01/12/2026): "deixe só 'Olá, sou o Nico, seu
// assistente do restaurante', fundo branco. Aí você clica se é da cozinha ou
// do bar, seleciona quem é você e começa a perguntar." Sem frases prontas,
// sem cartões de salão/estoque e sem áudio.

import { useEffect, useState } from "react";
import { ChefHat, Clock, Loader2, Martini, UserRound } from "lucide-react";
import { fetchColaboradores } from "../../../lib/rh";
import { equipeDoSetor } from "../../../lib/equipe-do-setor.mjs";

const AREAS = [
  { id: "cozinha", rotulo: "Cozinha", Icone: ChefHat },
  { id: "bar", rotulo: "Bar", Icone: Martini },
];

const chave = (u) => `hefisto:nico:quem:${u || "-"}`;
/** Quem está usando o tablet agora (fica até trocar ou fechar o navegador). */
export function lerQuemUsa(unidadeId) {
  try { const x = JSON.parse(window.sessionStorage.getItem(chave(unidadeId)) || "null"); return x?.area ? x : null; } catch { return null; }
}
export function gravarQuemUsa(unidadeId, quem) {
  try { if (quem) window.sessionStorage.setItem(chave(unidadeId), JSON.stringify(quem)); else window.sessionStorage.removeItem(chave(unidadeId)); } catch { /* sem storage */ }
}

export default function NicoBoasVindas({ unidadeId, quem, onEscolher, bateponto = false, onPonto }) {
  const [area, setArea] = useState(null);
  const [equipe, setEquipe] = useState(null);

  useEffect(() => {
    if (!area) return undefined;
    let vivo = true;
    setEquipe(null);
    fetchColaboradores(unidadeId).then((r) => {
      if (!vivo) return;
      const ativos = (r.data || []).filter((c) => c.status !== "inativo" && c.ativo !== false && !c.data_desligamento);
      setEquipe(equipeDoSetor(ativos, area, { soFixos: true }));
    });
    return () => { vivo = false; };
  }, [area, unidadeId]);

  if (quem) {
    return (
      <div className="px-4 pt-6 text-center">
        <p className="text-[22px] font-semibold text-[#111B21]">Oi{quem.nome ? `, ${quem.nome.split(" ")[0]}` : ""}! Pode perguntar.</p>
        <p className="mt-1 text-[15px] text-[#667781]">Escreva aqui embaixo o que você precisa.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-8">
      <h1 className="text-center text-[28px] font-semibold leading-tight text-[#111B21]">Olá, sou o Nico</h1>
      <p className="mt-1 text-center text-[17px] text-[#667781]">seu assistente do restaurante</p>

      {!area ? (
        <>
          <p className="mt-8 text-center text-[16px] font-medium text-[#111B21]">Você é de onde?</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {AREAS.map(({ id, rotulo, Icone }) => (
              <button key={id} type="button" onClick={() => setArea(id)}
                className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-3xl border border-[#E9EDEF] bg-white text-[20px] font-semibold text-[#111B21] shadow-sm active:scale-[0.98]">
                <Icone size={34} strokeWidth={1.8} /> {rotulo}
              </button>
            ))}
          </div>
          {bateponto && (
            <button type="button" onClick={onPonto} className="mx-auto mt-6 flex min-h-[48px] items-center gap-2 rounded-full border border-[#E9EDEF] px-5 text-[15px] font-medium text-[#111B21]">
              <Clock size={18} /> Bater o ponto
            </button>
          )}
        </>
      ) : (
        <>
          <p className="mt-8 text-center text-[16px] font-medium text-[#111B21]">Quem é você?</p>
          {equipe === null ? (
            <p className="mt-4 flex items-center justify-center gap-2 text-[15px] text-[#667781]"><Loader2 size={18} className="animate-spin" /> Carregando a equipe…</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {equipe.map((c) => (
                <button key={c.id} type="button" onClick={() => onEscolher({ area, id: c.id, nome: c.nome })}
                  className="flex min-h-[64px] items-center gap-2 rounded-2xl border border-[#E9EDEF] bg-white px-3 text-left text-[16px] font-medium text-[#111B21] active:scale-[0.98]">
                  <UserRound size={20} className="shrink-0 text-[#667781]" /> <span className="min-w-0 line-clamp-2 leading-tight">{c.nome}</span>
                </button>
              ))}
              <button type="button" onClick={() => onEscolher({ area, id: null, nome: "" })}
                className="flex min-h-[64px] items-center justify-center rounded-2xl border border-dashed border-[#D1D7DB] px-3 text-[15px] text-[#667781]">
                {equipe.length ? "Não achei meu nome" : "Continuar"}
              </button>
            </div>
          )}
          <button type="button" onClick={() => setArea(null)} className="mx-auto mt-5 block min-h-[44px] px-4 text-[15px] text-[#667781] underline">Voltar para Cozinha ou Bar</button>
        </>
      )}
    </div>
  );
}
