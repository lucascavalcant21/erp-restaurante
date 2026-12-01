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

export function equipeDoSetor(colaboradores = [], setor = "cozinha") {
  const lista = (colaboradores || []).filter((c) => daEquipeDoSetor(c, setor));
  return lista.length ? lista : (colaboradores || []);
}
