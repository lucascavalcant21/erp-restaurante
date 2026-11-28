"use client";

// Combos, um módulo só (dono, 28/11/2026: "deixe em um módulo separado"):
// sugestões, meus combos com o lucro em cada plataforma, descontos.
// Combos e descontos (dono, 17/11/2026): marmita + bebida, marmita + sobremesa,
// marmita + bebida + sobremesa, e descontos, vendo o lucro antes. Fica sob
// /marmitas para herdar a mesma permissão de rota.

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMarmitaria } from "../../../../components/marmitaria/contexto";
import CombosPromocoes from "../../../../components/marmitaria/CombosPromocoes";
import { Cartao } from "../../../../components/marmitaria/ui";

function Conteudo() {
  const { base, carregando } = useMarmitaria();
  const router = useRouter();
  const params = useSearchParams();
  if (!base) return carregando ? <Cartao><p className="text-sm text-hf-muted">Carregando combos…</p></Cartao> : null;
  return <CombosPromocoes modo="combos" abaInicial={params.get("aba") || "sugestoes"} onEditar={(m) => router.push(`/dashboard/marmitaria/marmitas?editar=${encodeURIComponent(m.id)}`)} />;
}

export default function CombosPage() {
  return <Suspense fallback={null}><Conteudo /></Suspense>;
}
