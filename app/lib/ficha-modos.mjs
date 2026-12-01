// Tipos de ficha por setor (dono, 01/12/2026): "as bases passam a se chamar
// Receitas; os pratos, Pratos (no bar, Drinks); e uma categoria nova, Porções.
// Bar: Receitas e Drinks (sem porções). Cozinha: Receitas, Pratos e Porções.
// Eventos: Receitas, Pratos, Porções e Drinks. Delivery: Receitas, Pratos e
// Porções (sem drinks)."
//
// No banco: Receita = eh_base; Porção = tipo_base "porcao" (vendida, conta
// como prato no custo e na precificação); o resto é prato/drink.

export const MODOS = Object.freeze({
  preparos: { id: "preparos", sentinela: "Bases", titulo: "Receitas", singular: "receita" },
  principais: { id: "principais", sentinela: "Pratos principais", titulo: "Pratos", singular: "prato" },
  porcoes: { id: "porcoes", sentinela: "Porções", titulo: "Porções", singular: "porção" },
  drinks: { id: "principais", sentinela: "Pratos principais", titulo: "Drinks", singular: "drink" },
});

/** Abas de cada setor, na ordem do dono. */
export function modosDoSetor(setor) {
  const s = String(setor || "cozinha").toLowerCase();
  if (s === "bar") return [MODOS.preparos, MODOS.drinks];
  if (s === "evento" || s === "eventos") return [MODOS.preparos, MODOS.principais, MODOS.porcoes, MODOS.drinks];
  return [MODOS.preparos, MODOS.principais, MODOS.porcoes]; // cozinha e delivery
}

export const ehPorcao = (f) => !f?.eh_base && f?.tipo_base === "porcao";

/** A ficha pertence à aba? (produto pronto do bar fica fora das três). */
export function fichaDoModo(f, modo) {
  if (!f) return false;
  if (modo === "preparos") return !!f.eh_base;
  if (modo === "porcoes") return ehPorcao(f);
  return !f.eh_base && f.tipo_base !== "produto_pronto" && f.tipo_base !== "porcao";
}

export const sentinelaDoModo = (modo) => (modo === "preparos" ? "Bases" : modo === "porcoes" ? "Porções" : "Pratos principais");

/** tipo_base a gravar a partir do formulário. */
export const tipoBaseDoForm = (form) => (form?.produto_pronto ? "produto_pronto" : form?.eh_base ? "pre" : form?.porcao ? "porcao" : null);
