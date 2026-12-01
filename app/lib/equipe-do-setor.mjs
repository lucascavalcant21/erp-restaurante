// Quem aparece em "Quem está preparando?" na produção (dono, 01/12/2026: "só
// para aparecer quem é da cozinha"). Vai pelo cargo do cadastro do RH. Extra
// não entra (o cargo dele é só "Extra"). Sem ninguém do setor, mostra todos
// para não travar o registro.
const sem = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const DO_SETOR = {
  cozinha: /cozinh|cozinheir|chef(?! de garcom)|confeit|churrasq|chapeir|pizzai|padeir|sushim|salgadeir|copeir/,
  bar: /bartender|barman|barist|\bbar\b|drinks?/,
};

export function daEquipeDoSetor(colaborador, setor = "cozinha") {
  const re = DO_SETOR[setor === "bar" ? "bar" : "cozinha"];
  return re.test(sem(colaborador?.cargo));
}

/**
 * Fixo da casa (dono, 01/12/2026, tablet do Nico: "só pessoas que são fixas
 * da cozinha, contratadas, não extras"). Freelancer, extra, diarista e
 * intermitente ficam de fora; cargo "Extra" também.
 */
export function ehFixo(colaborador) {
  const contrato = sem(colaborador?.tipo_contrato);
  if (/freelanc|extra|diar|avuls|intermit|temporar/.test(contrato)) return false;
  return !/^extra\b/.test(sem(colaborador?.cargo));
}

export function equipeDoSetor(colaboradores = [], setor = "cozinha", { soFixos = false } = {}) {
  const lista = (colaboradores || []).filter((c) => daEquipeDoSetor(c, setor) && (!soFixos || ehFixo(c)));
  if (lista.length) return lista;
  if (soFixos) return (colaboradores || []).filter((c) => daEquipeDoSetor(c, setor));
  return colaboradores || [];
}
