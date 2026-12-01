"use client";

// Tablet do Nico: o único jeito de sair é pelo logo (dono, 01/12/2026: "no
// lugar do botão do som, um logo; aperto nele, aparece sair; depois a
// mensagem 'sair com certeza?' ou cancelar").
// O aviso vai para o body: o topo tem desfoque, que prende o "fixed" nele.

import { useState } from "react";
import { createPortal } from "react-dom";
import { LogOut } from "lucide-react";
import LogoHefisto from "../../layout/LogoHefisto";
import { sairDoSistema } from "../../../lib/auth";

export default function SairDoTablet() {
  const [menu, setMenu] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [saindo, setSaindo] = useState(false);

  const sair = async () => {
    setSaindo(true);
    try { await sairDoSistema(); } catch { /* segue para o login */ }
    window.location.replace("/login");
  };

  return (
    <div className="relative shrink-0">
      <button type="button" onClick={() => setMenu((v) => !v)} aria-label="Opções do tablet" aria-expanded={menu}
        className="grid h-11 w-11 place-items-center rounded-full active:bg-black/5">
        <LogoHefisto className="h-9 w-9" />
      </button>
      {menu && (
        <div role="menu" className="absolute right-0 top-12 z-30 w-44 overflow-hidden rounded-2xl border border-[#E9EDEF] bg-white shadow-lg">
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setConfirmar(true); }}
            className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[16px] text-[#111B21]">
            <LogOut size={19} /> Sair
          </button>
        </div>
      )}
      {confirmar && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Sair do tablet" className="fixed inset-0 z-[300] grid place-items-center bg-black/40 p-6" onClick={() => !saindo && setConfirmar(false)}>
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <p className="text-[20px] font-semibold text-[#111B21]">Sair mesmo?</p>
            <p className="mt-1 text-[15px] text-[#667781]">O tablet volta para a tela de login.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" disabled={saindo} onClick={() => setConfirmar(false)} className="min-h-[52px] rounded-full border border-[#E9EDEF] text-[16px] font-medium text-[#111B21]">Cancelar</button>
              <button type="button" disabled={saindo} onClick={sair} className="min-h-[52px] rounded-full bg-[#111B21] text-[16px] font-semibold text-white disabled:opacity-60">{saindo ? "Saindo…" : "Sair"}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
