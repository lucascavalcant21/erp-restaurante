// Espelhos de ponto de todos os fixos num PDF só (dono, 02/12/2026: "todo
// primeiro dia do mês eu mando os pontos dos fixos para o RH… eu escolho o mês
// e já envio, direto no WhatsApp dela"). Funções puras; a tela monta o PDF.
import { ehFixo } from "./equipe-do-setor.mjs";

/** Mês anterior ao de referência (AAAA-MM): é o que se manda no dia 1º. */
export function mesAnterior(hoje = new Date()) {
  const d = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth(), 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

/** Fixos ativos em ordem de nome. `fora`: ids que o dono tirou do envio. */
export function fixosParaEspelho(colaboradores = [], fora = []) {
  const tirados = new Set((fora || []).map(String));
  return (colaboradores || [])
    .filter((c) => c && c.id && !tirados.has(String(c.id)) && ehFixo(c) && c.ativo !== false && !["inativo", "desligado"].includes(String(c.status || "").toLowerCase()))
    .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));
}

export function nomeDoArquivoLote(mes, unidadeNome = "") {
  const [ano, m] = String(mes).split("-");
  const casa = String(unidadeNome || "").trim();
  return `Espelhos de ponto${casa ? ` - ${casa}` : ""} - ${m}-${ano}.pdf`;
}

/** Medidas para pôr uma imagem (px) numa folha A4 (mm) sem distorcer. */
export function encaixarNaFolha(larguraPx, alturaPx, { folhaL = 210, folhaA = 297, margem = 5 } = {}) {
  const maxL = folhaL - margem * 2; const maxA = folhaA - margem * 2;
  if (!(larguraPx > 0) || !(alturaPx > 0)) return null;
  const escala = Math.min(maxL / larguraPx, maxA / alturaPx);
  const l = larguraPx * escala; const a = alturaPx * escala;
  return { x: (folhaL - l) / 2, y: margem, largura: l, altura: a };
}
