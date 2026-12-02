// Cálculos da ficha técnica — funções puras, sem Supabase e sem React, para
// poderem ser testadas isoladamente (ficha-calculos.test.mjs).
//
// As fórmulas seguem a especificação do Livro de Receitas:
//   FC              = peso bruto / peso líquido           (1 kg → 800 g = 1,25)
//   custo do item   = custo unitário × quantidade × FC
//   custo subficha  = (custo total da subficha / rendimento) × quantidade × FC
//   perda %         = (bruto − final) / bruto × 100
//   CMV %           = custo por porção / preço de venda × 100
//   margem bruta    = preço de venda − custo por porção
//   markup          = preço de venda / custo por porção
//   preço sugerido  = custo por porção / (CMV desejado / 100)

import { unidadeNormalizada as unidadeBaseDoInsumo } from "./ingredientes-utils.mjs";
import { custoUnitarioParaFicha, fatorCorrecaoDoItem } from "./custo-rendimento.mjs";

// ─── Números e unidades ─────────────────────────────────────────────────────

// Aceita "1.234,56", "1234.56", 12 e devolve número (0 quando não dá pra ler).
export function parseNumero(valor) {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : 0;
  if (valor === null || valor === undefined) return 0;
  const texto = String(valor).trim();
  if (!texto) return 0;
  // "1.234,56" → tira o ponto de milhar e troca a vírgula decimal por ponto.
  const normalizado = texto.includes(",")
    ? texto.replace(/\./g, "").replace(",", ".")
    : texto;
  const n = Number(normalizado.replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

const FATORES_BASE = {
  kg: { base: "kg", fator: 1 },
  g: { base: "kg", fator: 0.001 },
  mg: { base: "kg", fator: 0.000001 },
  l: { base: "l", fator: 1 },
  ml: { base: "l", fator: 0.001 },
  un: { base: "un", fator: 1 },
  unidade: { base: "un", fator: 1 },
  pacote: { base: "un", fator: 1 },
  caixa: { base: "un", fator: 1 },
  cx: { base: "un", fator: 1 },
  garrafa: { base: "un", fator: 1 },
  lata: { base: "un", fator: 1 },
  bandeja: { base: "un", fator: 1 },
  saco: { base: "un", fator: 1 },
};

export function unidadeNormalizada(unidade) {
  return String(unidade || "").trim().toLowerCase().replace(/\.$/, "");
}

// Grandeza da unidade: 'kg' (peso), 'l' (volume) ou 'un' (contagem).
export function grandezaDaUnidade(unidade) {
  return FATORES_BASE[unidadeNormalizada(unidade)]?.base || null;
}

// Converte uma quantidade para a unidade-base do insumo. Devolve null quando as
// unidades são de grandezas diferentes (kg × L) — quem chama decide o que fazer,
// em vez de receber um número silenciosamente errado.
export function converterUnidade(quantidade, de, para) {
  const q = parseNumero(quantidade);
  const origem = FATORES_BASE[unidadeNormalizada(de)];
  const destino = FATORES_BASE[unidadeNormalizada(para)];
  if (!origem || !destino) return null;
  if (origem.base !== destino.base) return null;
  return (q * origem.fator) / destino.fator;
}

// ─── Fator de correção (peso bruto × peso líquido) ──────────────────────────

// FC = PB / PL. Ex.: 1 kg de bruto que rende 800 g limpos → 1,25.
// Devolve 1 quando não dá para calcular (evita zerar ou inflar custo à toa).
export function fatorCorrecao(pesoBruto, pesoLiquido) {
  const pb = parseNumero(pesoBruto);
  const pl = parseNumero(pesoLiquido);
  if (pb <= 0 || pl <= 0) return 1;
  return pb / pl;
}

// Caminho inverso: sabendo o FC, quanto sobra de um peso bruto.
export function pesoLiquidoPorFator(pesoBruto, fc) {
  const pb = parseNumero(pesoBruto);
  const f = parseNumero(fc);
  if (pb <= 0 || f <= 0) return 0;
  return pb / f;
}

// IMPORTANTE — semântica de `fichas_ingredientes.fator_correcao`.
//
// No banco esse campo é um PERCENTUAL ACRESCIDO, não um fator: 20 significa
// "+20% de quantidade bruta", e o custo é quantidade × 1,20. É assim que a tela
// de edição das fichas grava (updateFator) e calcula (custoTotalDaFicha), e é
// assim que os custos atuais das receitas foram formados.
//
// Esta função existe para que a ficha nova leia o campo EXATAMENTE como a tela
// antiga — a mesma receita não pode mostrar dois custos diferentes.
//
// Para o caso em que o usuário informa peso bruto e peso líquido, use
// `fatorCorrecao(pb, pl)`, que devolve o fator clássico PB/PL (1 kg → 800 g =
// 1,25) e é outra conta, de propósito.
export function fatorDeCorrecaoNormalizado(percentualAcrescido) {
  const v = parseNumero(percentualAcrescido);
  if (v <= 0) return 1;
  return 1 + v / 100;
}

// Converte o fator clássico PB/PL para o percentual acrescido que o banco usa,
// para quem preenche por pesos e quer gravar no mesmo campo. 1,25 → 25.
export function fatorParaPercentualAcrescido(fator) {
  const f = parseNumero(fator);
  if (f <= 1) return 0;
  return (f - 1) * 100;
}

// ─── Custo de compra → custo por unidade-base ───────────────────────────────

// R$ 40,00 pago por 1 kg → R$ 40,00/kg → R$ 0,04/g.
// `unidadeDestino` é opcional: sem ela devolve o custo na unidade de compra.
export function custoUnitarioDeCompra(precoCompra, quantidadeCompra, unidadeCompra, unidadeDestino) {
  const preco = parseNumero(precoCompra);
  const qtd = parseNumero(quantidadeCompra);
  if (preco <= 0 || qtd <= 0) return 0;
  const custoNaUnidadeDeCompra = preco / qtd;
  if (!unidadeDestino) return custoNaUnidadeDeCompra;
  // Quanto vale 1 unidade de destino na unidade de compra.
  const umDestinoEmCompra = converterUnidade(1, unidadeDestino, unidadeCompra);
  if (umDestinoEmCompra === null) return custoNaUnidadeDeCompra;
  return custoNaUnidadeDeCompra * umDestinoEmCompra;
}

// ─── Custo dos itens da ficha ───────────────────────────────────────────────

// Custo de um ingrediente na receita, já com o fator de correção aplicado.
// `fatorCorrecao` é o PERCENTUAL acrescido gravado no banco (20 = +20%), então
// o padrão é 0 — sem acréscimo.
export function custoIngrediente({ custoUnitario, quantidade, fatorCorrecao: fc = 0 }) {
  const custo = parseNumero(custoUnitario);
  const qtd = parseNumero(quantidade);
  const fator = fatorDeCorrecaoNormalizado(fc);
  if (custo <= 0 || qtd <= 0) return 0;
  return custo * qtd * fator;
}

// Custo de uma subreceita usada como ingrediente. O custo total da subficha é
// rateado pelo rendimento dela e multiplicado pela quantidade utilizada.
export function custoSubreceita({ custoTotalSubficha, rendimentoSubficha, quantidade, fatorCorrecao: fc = 0 }) {
  const total = parseNumero(custoTotalSubficha);
  const rend = parseNumero(rendimentoSubficha);
  const qtd = parseNumero(quantidade);
  const fator = fatorDeCorrecaoNormalizado(fc);
  if (total <= 0 || qtd <= 0 || rend <= 0) return 0;
  return (total / rend) * qtd * fator;
}

// ─── Que tipo de ficha é esta ───────────────────────────────────────────────

// Três coisas diferentes moram na mesma tabela, e a ficha técnica de cada uma
// serve a um propósito distinto:
//
//   'prato'           o que é vendido. Importa preço, CMV, margem e montagem.
//   'preparo'         base (eh_base). NÃO é vendido: vira ingrediente
//                     de outras receitas. Importa custo por unidade de
//                     rendimento, tamanho do lote, validade e onde é usado.
//                     Preço e CMV aqui são ruído.
//   'produto_pronto'  comprado pronto (cerveja, refrigerante). Não tem receita.
export function tipoDaFicha(ficha) {
  if (!ficha) return "prato";
  if (ficha.tipo_base === "produto_pronto") return "produto_pronto";
  if (ficha.eh_base) return "preparo";
  return "prato";
}

export const ehPreparo = (ficha) => tipoDaFicha(ficha) === "preparo";
export const ehProdutoPronto = (ficha) => tipoDaFicha(ficha) === "produto_pronto";

// Custo de uma unidade do rendimento da base — é este número que entra
// nos pratos que o usam. Ex.: lote de R$ 20,00 que rende 1000 g → R$ 0,02/g.
export function custoPorUnidadeDeRendimento(custoTotal, rendimento) {
  const total = parseNumero(custoTotal);
  const rend = parseNumero(rendimento);
  if (total <= 0 || rend <= 0) return 0;
  return total / rend;
}

// Quais fichas usam esta como subreceita. Serve para avisar antes de mexer
// numa base: mudar o custo dele mexe no custo de todas elas.
export function fichasQueUsam(fichaId, todasFichas = []) {
  if (!fichaId) return [];
  return todasFichas.filter(f =>
    (f.fichas_ingredientes || []).some(fi => fi.subficha_id === fichaId)
  );
}

// ─── Custo efetivo do insumo (espelha a tela de edição de fichas) ──────────

// Conversão para a unidade-base do insumo, IGUAL à `converterParaBase` de
// dashboard/operacao/fichas/page.js. Está replicada aqui de propósito: as duas
// telas têm de dar o mesmo número, e a da listagem é a referência.
export function converterParaBaseDoInsumo(quantidade, unidadeLida, unidadeBase) {
  const q = parseNumero(quantidade);
  const de = String(unidadeLida ?? "").toLowerCase();
  const para = String(unidadeBase ?? "").toLowerCase();
  if (de === para) return q;
  if (de === "g" && para === "kg") return q / 1000;
  if (de === "ml" && para === "l") return q / 1000;
  if (de === "kg" && para === "g") return q * 1000;
  if (de === "l" && para === "ml") return q * 1000;
  return q; // unidades incompatíveis — usa como veio, revisável na tela
}

// Custo por unidade-base do insumo (R$/kg, R$/L) que a ficha multiplica pela
// quantidade. A conta mora em custo-rendimento.mjs (fonte única): custo de
// compra para ingrediente comum — a perda entra pelo fator da linha — e custo
// por kg final para empanado.
export function custoUnitarioEfetivoInsumo(insumo) {
  return custoUnitarioParaFicha(insumo);
}

// Custo de produzir uma ficha inteira, resolvendo subfichas em cascata.
// `guard` impede laço infinito se alguém criar referência circular.
//
// Espelha `custoTotalDaFicha` da tela de edição, incluindo o
// `custo_embalagens_total` somado no fim.
export function custoDeProduzirFicha(ficha, todasFichas = [], guard = new Set()) {
  if (!ficha || guard.has(ficha.id)) return 0;
  guard = new Set(guard);
  guard.add(ficha.id);

  let total = 0;
  for (const fi of ficha.fichas_ingredientes || []) {
    const fc = fi.fator_correcao;
    if (fi.insumos) {
      // A perda do cadastro do ingrediente manda (ao vivo); o FC gravado na
      // linha só vale para ingrediente sem perda cadastrada.
      // O custo do insumo é por unidade-base (R$/kg, R$/L), então a quantidade
      // da receita precisa vir para a mesma base antes de multiplicar.
      const unBase = unidadeBaseDoInsumo(fi.insumos.unidade_medida)
        || String(fi.insumos.unidade_medida || "un").toLowerCase();
      total += custoIngrediente({
        custoUnitario: custoUnitarioEfetivoInsumo(fi.insumos),
        quantidade: converterParaBaseDoInsumo(fi.quantidade, fi.unidade || fi.insumos.unidade_medida, unBase),
        fatorCorrecao: fatorCorrecaoDoItem(fi.insumos, fc),
      });
    } else if (fi.subficha_id) {
      const base = todasFichas.find(x => x.id === fi.subficha_id);
      if (!base) continue;
      total += custoSubreceita({
        custoTotalSubficha: custoDeProduzirFicha(base, todasFichas, guard),
        rendimentoSubficha: base.rendimento_porcoes,
        quantidade: fi.quantidade,
        fatorCorrecao: fc,
      });
    }
  }
  return total + parseNumero(ficha.custo_embalagens_total);
}

// Mapa `ficha id → ids das subfichas`, para a checagem de ciclo.
export function arestasDeSubfichas(fichas = []) {
  const mapa = new Map();
  for (const f of fichas) {
    mapa.set(
      f.id,
      (f.fichas_ingredientes || []).map(fi => fi.subficha_id).filter(Boolean)
    );
  }
  return mapa;
}

// ─── Subreceitas: detecção de ciclo ─────────────────────────────────────────

// `arestas` é um Map/objeto: id da ficha → array de ids de subfichas.
// Responde se incluir `subfichaId` dentro de `fichaId` fecharia um ciclo —
// inclusive o caso trivial de uma ficha apontar para ela mesma.
export function criariaCiclo(fichaId, subfichaId, arestas) {
  if (!fichaId || !subfichaId) return false;
  if (fichaId === subfichaId) return true;
  const vizinhos = (id) => {
    if (arestas instanceof Map) return arestas.get(id) || [];
    return (arestas && arestas[id]) || [];
  };
  // Se, partindo da subficha, chegarmos de volta na ficha, há ciclo.
  const visitados = new Set();
  const pilha = [subfichaId];
  while (pilha.length) {
    const atual = pilha.pop();
    if (atual === fichaId) return true;
    if (visitados.has(atual)) continue;
    visitados.add(atual);
    for (const proximo of vizinhos(atual)) pilha.push(proximo);
  }
  return false;
}

// ─── Custo total da receita ─────────────────────────────────────────────────

// Soma ingredientes + subreceitas + embalagem e aplica os custos indiretos.
// `indiretos` = { tipo: 'percentual' | 'fixo', valor: number }.
export function custoTotalReceita({
  custoIngredientes = 0,
  custoSubreceitas = 0,
  custoEmbalagem = 0,
  indiretos = null,
} = {}) {
  const ingredientes = Math.max(parseNumero(custoIngredientes), 0);
  const subreceitas = Math.max(parseNumero(custoSubreceitas), 0);
  const embalagem = Math.max(parseNumero(custoEmbalagem), 0);
  const direto = ingredientes + subreceitas + embalagem;

  let custoIndireto = 0;
  if (indiretos) {
    const valor = Math.max(parseNumero(indiretos.valor), 0);
    custoIndireto = indiretos.tipo === "fixo" ? valor : direto * (valor / 100);
  }

  return {
    custoIngredientes: ingredientes,
    custoSubreceitas: subreceitas,
    custoEmbalagem: embalagem,
    custoDireto: direto,
    custoIndireto,
    custoTotal: direto + custoIndireto,
  };
}

export function custoPorPorcao(custoTotal, porcoes) {
  const total = parseNumero(custoTotal);
  const n = parseNumero(porcoes);
  if (total <= 0 || n <= 0) return 0;
  return total / n;
}

// ─── Rendimento e perdas ────────────────────────────────────────────────────

export function perdaPeso(pesoBruto, pesoFinal) {
  const pb = parseNumero(pesoBruto);
  const pf = parseNumero(pesoFinal);
  if (pb <= 0 || pf <= 0) return 0;
  return Math.max(pb - pf, 0);
}

export function perdaPercentual(pesoBruto, pesoFinal) {
  const pb = parseNumero(pesoBruto);
  if (pb <= 0) return 0;
  return (perdaPeso(pb, pesoFinal) / pb) * 100;
}

export function pesoPorPorcao(pesoFinal, porcoes) {
  const pf = parseNumero(pesoFinal);
  const n = parseNumero(porcoes);
  if (pf <= 0 || n <= 0) return 0;
  return pf / n;
}

// Tempo total = preparo + cocção. Aceita número ou texto ("15 minutos").
export function tempoTotal(tempoPreparo, tempoCoccao) {
  return Math.max(parseNumero(tempoPreparo), 0) + Math.max(parseNumero(tempoCoccao), 0);
}

// ─── Precificação ───────────────────────────────────────────────────────────

export function cmvPercentual(custoPorcao, precoVenda) {
  const custo = parseNumero(custoPorcao);
  const preco = parseNumero(precoVenda);
  if (preco <= 0 || custo <= 0) return 0;
  return (custo / preco) * 100;
}

export function margemBruta(custoPorcao, precoVenda) {
  return parseNumero(precoVenda) - parseNumero(custoPorcao);
}

export function margemBrutaPercentual(custoPorcao, precoVenda) {
  const preco = parseNumero(precoVenda);
  if (preco <= 0) return 0;
  return (margemBruta(custoPorcao, preco) / preco) * 100;
}

export function markup(custoPorcao, precoVenda) {
  const custo = parseNumero(custoPorcao);
  if (custo <= 0) return 0;
  return parseNumero(precoVenda) / custo;
}

// Simulador de CMV: com que preço eu chego no CMV desejado.
export function precoSugerido(custoPorcao, cmvDesejadoPct) {
  const custo = parseNumero(custoPorcao);
  const cmv = parseNumero(cmvDesejadoPct);
  if (custo <= 0 || cmv <= 0 || cmv >= 100) return 0;
  return custo / (cmv / 100);
}

// ─── Código da ficha ────────────────────────────────────────────────────────

// FT-0001. `numero` é o próximo sequencial da unidade.
export function formatarCodigoFicha(numero, prefixo = "FT") {
  const n = Math.max(Math.trunc(parseNumero(numero)), 1);
  return `${prefixo}-${String(n).padStart(4, "0")}`;
}

// Próximo código livre a partir dos que já existem (ignora os fora do padrão).
export function proximoCodigoFicha(codigosExistentes = [], prefixo = "FT") {
  const padrao = new RegExp(`^${prefixo}-(\\d+)$`, "i");
  let maior = 0;
  for (const codigo of codigosExistentes) {
    const m = padrao.exec(String(codigo || "").trim());
    if (m) maior = Math.max(maior, Number(m[1]) || 0);
  }
  return formatarCodigoFicha(maior + 1, prefixo);
}

// ─── Versionamento ──────────────────────────────────────────────────────────

// "1.0" → "1.1"; "1.9" → "1.10". `maior` sobe a casa inteira: "1.4" → "2.0".
export function proximaVersao(versaoAtual, maior = false) {
  const texto = String(versaoAtual || "1.0").trim();
  const m = /^(\d+)\.(\d+)$/.exec(texto);
  if (!m) return maior ? "2.0" : "1.1";
  const principal = Number(m[1]);
  const secundaria = Number(m[2]);
  return maior ? `${principal + 1}.0` : `${principal}.${secundaria + 1}`;
}

// ─── Validações (seção 31 da especificação) ─────────────────────────────────

// Devolve a lista de problemas da ficha. Vazia = pode salvar.
export function validarFicha(ficha = {}, ingredientes = []) {
  const erros = [];
  if (!String(ficha.nome_receita || "").trim()) erros.push("A receita precisa de um nome.");

  const rendimento = parseNumero(ficha.rendimento_porcoes);
  if (rendimento <= 0) erros.push("O rendimento precisa ser maior que zero.");

  if (parseNumero(ficha.peso_bruto_g) < 0) erros.push("O peso bruto não pode ser negativo.");
  if (parseNumero(ficha.peso_final_g) < 0) erros.push("O peso final não pode ser negativo.");
  if (parseNumero(ficha.custo_indireto_valor) < 0) erros.push("O custo indireto não pode ser negativo.");

  const pb = parseNumero(ficha.peso_bruto_g);
  const pf = parseNumero(ficha.peso_final_g);
  if (pb > 0 && pf > 0 && pf > pb) {
    erros.push("O peso final não pode ser maior que o peso bruto.");
  }

  const cmvMeta = parseNumero(ficha.cmv_meta);
  if (ficha.cmv_meta !== undefined && ficha.cmv_meta !== null && ficha.cmv_meta !== "" &&
      (cmvMeta <= 0 || cmvMeta >= 100)) {
    erros.push("O CMV precisa ficar entre 0% e 100%.");
  }

  ingredientes.forEach((ing, i) => {
    const linha = ing?.nome || `Item ${i + 1}`;
    if (parseNumero(ing?.quantidade) <= 0) erros.push(`${linha}: a quantidade precisa ser maior que zero.`);
    if (!ing?.subficha_id && !String(ing?.unidade || "").trim()) erros.push(`${linha}: falta a unidade.`);
    if (parseNumero(ing?.custo_unitario) < 0) erros.push(`${linha}: o custo não pode ser negativo.`);
  });

  return erros;
}

// ── Rendimento: quanto a ficha produz ────────────────────────────────────
// Estas quatro moravam dentro de app/dashboard/operacao/fichas/page.js, e o
// peso total tinha ainda uma TERCEIRA cópia em pizza-do-prato.mjs. São conta,
// não tela: o lugar delas é aqui, onde há teste.

// Peso total produzido, em gramas, a partir do rendimento declarado.
// Uma ficha pode render "2 kg", "500 g" ou "8 porções" — só no último caso o
// peso depende de quanto pesa cada porção.
export function pesoTotalDaFicha(rendimento, unidade, pesoPorcaoG) {
  const un = String(unidade || "porcao").toLowerCase();
  const rend = parseNumero(rendimento);
  if (un === "kg" || un === "l") return rend * 1000;
  if (un === "g" || un === "ml") return rend;
  const peso = parseNumero(pesoPorcaoG);
  return peso > 0 ? rend * peso : 0; // porções ou unidades
}

// Em quantas porções o custo da ficha se divide. REGRA ÚNICA — card, editor,
// pizza do prato, CMV, produtos e orçamento leem daqui.
//
//   rendimento em porções/unidades ........ o próprio rendimento
//   rendimento em peso + peso da porção ... peso total ÷ peso da porção
//   BASE sem peso da porção ........ o rendimento (custo por kg/L/un
//                                            do lote, que é o que entra nos pratos)
//   PRATO sem peso da porção .............. 1 — a receita inteira é a porção
//
// O último caso é o que as telas divergiam: no prato, `rendimento_porcoes` é
// a SOMA DO PESO dos ingredientes (1,34 kg de um açaí), não porções. Dividir
// por ele dava "custo por kg" com nome de custo por porção — e num hambúrguer
// de 350 g triplicava o custo. `definidas` = false avisa a tela que o número
// depende de a ficha dizer o peso da porção.
export function porcoesParaCusto(ficha = {}) {
  const rend = parseNumero(ficha?.rendimento_porcoes);
  const un = String(ficha?.rendimento_unidade || "porcao").toLowerCase();
  const pesoPorcao = parseNumero(ficha?.peso_porcao_g);
  if (un === "porcao" || un === "un") {
    return rend > 0 ? { porcoes: rend, definidas: true } : { porcoes: 1, definidas: false };
  }
  const pesoTotal = pesoTotalDaFicha(rend, un, pesoPorcao);
  if (pesoPorcao > 0 && pesoTotal > 0) return { porcoes: pesoTotal / pesoPorcao, definidas: true };
  if (ficha?.eh_base || ficha?.tipo_base === "pre") {
    return rend > 0 ? { porcoes: rend, definidas: true } : { porcoes: 1, definidas: false };
  }
  return { porcoes: 1, definidas: false };
}

// A cozinha pensa em quilo, o bar em litro. É só isso.
export function unidadePadraoDepartamento(departamento) {
  return String(departamento || "").toLowerCase() === "bar" ? "l" : "kg";
}

// O rendimento levado para a unidade padrão do setor, para que duas fichas
// possam ser comparadas sem que uma esteja em gramas e a outra em porções.
export function rendimentoPadronizado(ficha) {
  const unidade = unidadePadraoDepartamento(ficha?.departamento);
  const rendimento = parseNumero(ficha?.rendimento_porcoes);
  const pesoTotal = pesoTotalDaFicha(rendimento, ficha?.rendimento_unidade, parseNumero(ficha?.peso_porcao_g));
  return { unidade, valor: pesoTotal > 0 ? pesoTotal / 1000 : rendimento, totalBase: pesoTotal };
}

// Rendimento ESTIMADO pela soma dos ingredientes, para quando o rendimento não
// foi declarado. Sólidos e líquidos somam juntos de propósito: 800 g de carne
// com 200 ml de caldo rendem 1 kg de molho, e é esse número que interessa.
// Ingrediente em "un" sem peso médio cadastrado fica de fora — entrar com 0
// seria pior que não entrar, porque some sem avisar.
export function rendimentoPelosIngredientes(ingLista, departamento = "cozinha") {
  let solidosG = 0, liquidosMl = 0;
  for (const ing of ingLista || []) {
    const u = String(ing?.unidade || "").toLowerCase();
    const q = parseNumero(ing?.quantidade);
    const pm = parseNumero(ing?.peso_medio_g); // peso de 1 unidade, se conhecido
    if (u === "kg") solidosG += q * 1000;
    else if (u === "g") solidosG += q;
    else if (u === "l") liquidosMl += q * 1000;
    else if (u === "ml") liquidosMl += q;
    else if ((u === "un" || u === "unidade" || u === "porcao") && pm > 0) solidosG += q * pm;
  }
  const total = solidosG + liquidosMl;
  if (total <= 0) return null;
  return {
    totalG: total,
    unidade: unidadePadraoDepartamento(departamento),
    valor: Math.round((total / 1000) * 1000) / 1000,
    solidosG, liquidosMl,
  };
}

// ─── Função Única de Cálculo Financeiro (Card e Modal) ──────────────────────
// Recebe os parâmetros financeiros e calcula todos os indicadores derivados
// com precisão de moeda de 2 casas decimais e arredondamento financeiro consistente.
export function calculateFichaFinanceiro({
  custoTotalIngredientes = 0,
  rendimentoPorcoes = 1,
  custoEmbalagemPorPorcao = 0,
  precoVenda = 0,
  taxaMaquininhaPct = 2.5,
  impostoPct = 4.0,
}) {
  const rend = Math.max(1, parseNumero(rendimentoPorcoes) || 1);
  const totalIng = Math.max(0, parseNumero(custoTotalIngredientes));
  const custoIngredPorPorcao = totalIng / rend;
  const embPorPorcao = Math.max(0, parseNumero(custoEmbalagemPorPorcao));
  const preco = Math.max(0, parseNumero(precoVenda));
  const taxaMaq = Math.max(0, parseNumero(taxaMaquininhaPct));
  const imp = Math.max(0, parseNumero(impostoPct));

  // Arredondamento dos componentes para manter coerência matemática na exibição (R$)
  const valorMaquininha = preco > 0 ? Math.round(preco * (taxaMaq / 100) * 100) / 100 : 0;
  const valorImposto = preco > 0 ? Math.round(preco * (imp / 100) * 100) / 100 : 0;

  // Custo por porção do produto (ingredientes rateados pelo rendimento + embalagem)
  const custoProdutoPorPorcao = custoIngredPorPorcao + embPorPorcao;

  // Custo total por porção incluindo taxas percentuais da venda
  const custoTotal = custoProdutoPorPorcao + valorMaquininha + valorImposto;

  const lucroPorPorcao = preco > 0 ? Math.round((preco - custoTotal) * 100) / 100 : null;

  // CMV: (custoProdutoPorPorcao / precoVenda) * 100
  const cmv = preco > 0 ? (custoProdutoPorPorcao / preco) * 100 : null;

  // Margem líquida: (lucroPorPorcao / precoVenda) * 100
  const margem = preco > 0 && lucroPorPorcao !== null ? (lucroPorPorcao / preco) * 100 : null;

  return {
    custoTotalIngredientes: totalIng,
    rendimentoPorcoes: rend,
    custoIngredientesPorPorcao: Math.round(custoIngredPorPorcao * 100) / 100,
    custoEmbalagemPorPorcao: Math.round(embPorPorcao * 100) / 100,
    custoProdutoPorPorcao: Math.round(custoProdutoPorPorcao * 100) / 100,
    taxaMaquininhaPct: taxaMaq,
    valorMaquininha,
    impostoPct: imp,
    valorImposto,
    custoTotal: Math.round(custoTotal * 100) / 100,
    precoVenda: preco,
    lucroPorPorcao,
    cmv,
    margem,
  };
}

// ─── Entradas financeiras da ficha (card, editor e modal antigo) ────────────
//
// O card sabia montar esses números e o editor não — era essa a origem de
// "o card mostra R$ 55,00 e o Editar abre vazio". Agora a ordem de precedência
// mora aqui, uma vez só, e os três lugares leem daqui.
//
// Preço: o Cardápio manda (é onde a venda é definida); a coluna da ficha é o
// espelho, usada quando o produto ainda não existe.
// O produto do Cardápio de uma ficha: pelo vínculo (ficha_id) ou, nos
// produtos antigos sem vínculo, pelo nome.
export function produtoDaFicha(ficha = {}, produtos = []) {
  const nome = String(ficha?.nome_receita || "").toLowerCase();
  return (produtos || []).find(p => p.ficha_id === ficha?.id)
    || (nome ? (produtos || []).find(p => String(p.nome_produto || "").toLowerCase() === nome) : null)
    || null;
}

export function precoVendaEfetivo(ficha = {}, produto = null) {
  const doProduto = parseNumero(produto?.preco_venda);
  if (doProduto > 0) return doProduto;
  const daFicha = parseNumero(ficha?.preco_venda);
  return daFicha > 0 ? daFicha : 0;
}

// `??` de propósito, não `||`: 0% de imposto é uma escolha válida e não pode
// cair no padrão de 4%.
const primeiroDefinido = (...valores) => valores.find(v => v !== null && v !== undefined);

export function entradasFinanceirasDaFicha(ficha = {}, { produto = null, params = null } = {}) {
  const ehBase = !!ficha?.eh_base;
  const custoEmbalagem = ficha?.custo_embalagem !== null && ficha?.custo_embalagem !== undefined
    ? parseNumero(ficha.custo_embalagem)
    : (Array.isArray(ficha?.embalagens) ? ficha.embalagens : []).reduce(
      (total, item) => total + (parseNumero(item?.custo) || parseNumero(item?.preco_unitario)) * (parseNumero(item?.qtd) || 1), 0);

  // Em Financeiro → Pizza do prato a taxa da casa é gravada como
  // `taxa_cartao_pct`; os nomes antigos ficam para quem ainda os passa.
  // Sem esse nome a taxa configurada era ignorada e valia sempre 2,5%.
  const taxa = primeiroDefinido(ficha?.taxa_maquininha, produto?.taxa_cartao,
    params?.taxaMaquininha, params?.taxa_maquininha, params?.taxa_cartao_pct, 2.5);
  const imposto = primeiroDefinido(ficha?.imposto_pct, produto?.aliquota_imposto,
    params?.impostoPct, params?.imposto_pct, 4.0);

  return {
    custoEmbalagemPorPorcao: custoEmbalagem,
    precoVenda: precoVendaEfetivo(ficha, produto),
    // Base não é vendido: não paga maquininha nem imposto.
    taxaMaquininhaPct: ehBase ? 0 : parseNumero(taxa),
    impostoPct: ehBase ? 0 : parseNumero(imposto),
    cmvMeta: parseNumero(ficha?.cmv_meta) || 30,
  };
}

// O mesmo, já no formato do editor (strings), para hidratar o formulário.
//
// Taxa e imposto ficam VAZIOS quando a ficha não tem valor próprio: vazio
// significa "herdar do produto/parâmetro", e é assim que o campo continua
// herdando em vez de congelar o padrão no primeiro salvamento.
export function entradasFinanceirasParaEditor(ficha = {}, produto = null) {
  const texto = (v) => (v === null || v === undefined || v === "" ? "" : String(v));
  return {
    preco_venda: precoVendaEfetivo(ficha, produto) > 0 ? String(precoVendaEfetivo(ficha, produto)) : "",
    custo_embalagem: texto(ficha?.custo_embalagem),
    taxa_maquininha: texto(ficha?.taxa_maquininha),
    imposto_pct: texto(ficha?.imposto_pct),
    cmv_meta: ficha?.cmv_meta === null || ficha?.cmv_meta === undefined ? "30" : String(ficha.cmv_meta),
    eh_base: !!ficha?.eh_base,
  };
}

// ─── Lançar por unidade ou por porção (pedido do dono, 30/10/2026) ──────────
// "Bolinho de carne vem em pacote de 12 unidades, 300 g por R$ 12: o kg é X,
// cada unidade pesa Y e custa Z; na ficha eu uso a unidade ou a porção."
// A ficha grava SEMPRE na unidade-base do insumo (kg, L, g, ml); aqui só a
// forma de digitar: kg, g, unidade (peso de 1 unidade) ou porção (peso da porção).

const GRAMAS_POR_BASE = { kg: 1000, g: 1, l: 1000, ml: 1 };

/** Peso de 1 unidade (g) e da porção (g) do insumo, se cadastrados. */
export function pesosDoInsumo(insumo = {}) {
  const base = String(insumo.unidade_medida || "").toLowerCase();
  const gpb = GRAMAS_POR_BASE[base] || null;
  const unidadeG = parseNumero(insumo.peso_peca_g) > 0 ? parseNumero(insumo.peso_peca_g) : parseNumero(insumo.peso_medio_g) > 0 ? parseNumero(insumo.peso_medio_g) : null;
  const porcaoG = gpb && parseNumero(insumo.medida_padrao) > 0 ? parseNumero(insumo.medida_padrao) * gpb : null;
  return { unidadeG, porcaoG, gramasPorBase: gpb };
}

/**
 * Formas de digitar a quantidade de um ingrediente na ficha. `fator` converte
 * a quantidade-base gravada no número mostrado (mostrado = base × fator).
 */
export function modosDeLancamento({ unidade, unidadeG = null, porcaoG = null } = {}) {
  const u = String(unidade || "").toLowerCase();
  const gpb = GRAMAS_POR_BASE[u];
  const modos = [{ id: "base", rotulo: u === "l" ? "L" : u || "un", fator: 1 }];
  if (u === "kg") modos.push({ id: "sub", rotulo: "g", fator: 1000 });
  if (u === "l") modos.push({ id: "sub", rotulo: "ml", fator: 1000 });
  if (gpb && unidadeG > 0) modos.push({ id: "un", rotulo: "un", fator: gpb / unidadeG, detalhe: `1 un = ${unidadeG.toLocaleString("pt-BR")} g` });
  if (gpb && porcaoG > 0) modos.push({ id: "porcao", rotulo: "porção", fator: gpb / porcaoG, detalhe: `1 porção = ${porcaoG.toLocaleString("pt-BR")} g` });
  // Comprado por unidade com peso médio (dono, 02/12/2026: caranguejo a R$ 10
  // a unidade, cada um com 120 g): na ficha dá para lançar em gramas também.
  // Grava em unidades (1 un = peso médio).
  if ((u === "un" || u === "unidade") && unidadeG > 0) modos.push({ id: "g", rotulo: "g", fator: unidadeG, detalhe: `1 un = ${unidadeG.toLocaleString("pt-BR")} g` });
  return modos;
}

/** Ao reabrir a ficha: unidade quando a quantidade dá um número redondo de unidades. */
export function modoInicial(quantidadeBase, modos = []) {
  const q = parseNumero(quantidadeBase);
  const un = modos.find((m) => m.id === "un");
  if (un && q > 0) { const n = q * un.fator; if (n >= 1 && Math.abs(n - Math.round(n)) < 0.01) return "un"; }
  return modos.some((m) => m.id === "sub") && q > 0 && q < 1 ? "sub" : "base";
}

/**
 * Conta do pacote para o cadastro: preço do kg, peso e preço de 1 unidade e
 * da porção. Ex.: 300 g por R$ 12, 12 unidades → R$ 40/kg, 25 g e R$ 1,00 a unidade.
 */
export function contaDoPacote({ pesoPacoteG, precoPacote, unidadesNoPacote = null, unidadeG = null, porcaoG = null } = {}) {
  const peso = parseNumero(pesoPacoteG); const preco = parseNumero(precoPacote);
  if (!(peso > 0) || !(preco > 0)) return null;
  const precoKg = Math.round((preco / peso) * 1000 * 100) / 100;
  const n = parseNumero(unidadesNoPacote);
  const pesoUn = n > 0 ? peso / n : parseNumero(unidadeG) > 0 ? parseNumero(unidadeG) : null;
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    precoKg,
    unidade: pesoUn ? { pesoG: Math.round(pesoUn * 10) / 10, preco: r2((preco / peso) * pesoUn), porPacote: n > 0 ? n : Math.round((peso / pesoUn) * 10) / 10 } : null,
    porcao: parseNumero(porcaoG) > 0 ? { pesoG: parseNumero(porcaoG), preco: r2((preco / peso) * parseNumero(porcaoG)), porPacote: Math.round((peso / parseNumero(porcaoG)) * 10) / 10 } : null,
  };
}

// No bar, ficha com UM item só é produto individual (água com gás, refrigerante);
// com mais de um, é drink (dono, 28/11/2026: "se eu puser mais de um item na
// ficha do bar é receita; se eu puser só 1 item é um produto individual").
export function tipoNoBar(ficha) {
  if (!ficha || ficha.eh_base || ficha.tipo_base === "produto_pronto") return null;
  if (String(ficha.departamento || "").toLowerCase() !== "bar") return null;
  return (ficha.fichas_ingredientes || []).length === 1 ? "produto" : "drink";
}
export const ROTULO_NO_BAR = { produto: "Produto", drink: "Drink" };

/* Ficha só com o nome (dono, 30/11/2026: "criar somente os nomes sem pôr a
 * receita e pôr a receita quando eu quiser, como se fosse um cardápio").
 * Sem ingrediente e sem ser produto pronto: a receita está pendente. Custo
 * dela é DADOS INSUFICIENTES, nunca R$ 0,00. */
export function fichaSemReceita(ficha) {
  if (!ficha) return false;
  if (ficha.tipo_base === "produto_pronto" || ficha.revenda) return false;
  const ing = ficha.fichas_ingredientes ?? ficha.ingredientes ?? ficha.itens;
  return !Array.isArray(ing) || ing.length === 0;
}
