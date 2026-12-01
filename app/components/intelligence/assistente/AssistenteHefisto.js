"use client";

// ASSISTENTE HÉFISTO — a conversa da Inteligência com cara de WhatsApp (pedido
// do dono, 06/11/2026): papel de parede bege, balões verde-claro (você) e
// brancos (assistente) com "rabinho", hora e ✓✓, botão redondo que vira
// microfone quando o campo está vazio, e responder a uma pergunta direto no
// campo de mensagem (com a citação em cima, como no WhatsApp).
//
// Por baixo é o MESMO caminho da Central: /api/intelligence/ask (Command Bus),
// confirmação no servidor e auditoria. A voz só troca a ENTRADA (fala → texto).
// As cores do WhatsApp ficam presas a esta tela (variáveis --wa-*), como
// exceção pedida pelo dono ao padrão hf-* (decisão registrada em docs/brain).

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useERP } from "../../../context/ERPContext";
import { assistenteDaSessao, ehTabletDoNico } from "../../../lib/assistentes.mjs";
import { canAccessRoute } from "../../../lib/permissions-catalog.mjs";
import { ChevronLeft, ChevronRight, Mic, Send, Square, Volume2, VolumeX, X, Bot, CheckCheck, Check, AlertTriangle, ShieldAlert, ExternalLink, Camera, Plus, Receipt, Smartphone, Store, ChefHat, Martini, UtensilsCrossed, Package, SprayCan, Wallet, Users, TrendingUp, Rocket, Clock, History, ShieldCheck, Sparkles } from "lucide-react";
import NicoBoasVindas, { gravarQuemUsa, lerQuemUsa } from "./NicoBoasVindas";
import SairDoTablet from "./SairDoTablet";
import { perguntarAoHefisto, confirmarAcao, cancelarAcao, novaChaveDeEnvio } from "../../../lib/intelligence/client/api";
import { provedorDeVoz } from "../../../lib/intelligence/voice/voice-provider";
import { fetchComSessao } from "../../../lib/api-sessao";
import { MAX_XML_BYTES, notaDoOcr, notaDoXml, reduzirImagem } from "./nota.mjs";
import { MAX_PRINTS, cardapioDoOcr } from "../../../lib/marmitaria/concorrentes.mjs";
import FolhaFicha from "../FolhaFicha";
import ReceitaRapida from "../ReceitaRapida";
import JantaRapida from "../JantaRapida";
import PosicionamentoRapido from "../PosicionamentoRapido";
import FormulaRapida from "../FormulaRapida";
import EtiquetaGuiada from "../EtiquetaGuiada";
import EquipamentoGuiado, { pedidoDeEquipamento } from "../EquipamentoGuiado";
import { ehPedidoDeEtiquetaSimples } from "../../../lib/etiquetas-pedido.mjs";
import { PREFIXO as PREFIXO_RECEITA, respostaLocal } from "../../../lib/intelligence/local/receitas-locais.mjs";
import { atualizarReceitas, lerReceitasGuardadas, precisaAtualizar } from "../../../lib/intelligence/local/receitas-cache";
import ListaEtiquetas from "./ListaEtiquetas";
import PlanoDeHoje from "./PlanoDeHoje";
import ListaDeCompras from "./ListaDeCompras";
import PassosProcedimento from "../PassosProcedimento";

// Nome padrão. Na tela, o nome vem de quem está logado (app/lib/assistentes.mjs):
// Jhon para o dono, Nico para a equipe (decisão do dono, 14/11/2026).
export const NOME_ASSISTENTE = "Nico";

export const SUGESTOES_ASSISTENTE = Object.freeze([
  "Adicione 3 kg de picanha, 4 litros de xarope de guaraná",
  "Quanto tenho no estoque de óleo?",
  "Meus funcionários chegaram no horário?",
  "Chegou 3 kg de picanha, só que era para pedir 2",
  "Quero lançar uma nota pela foto",
  "Vamos montar uma receita. O nome vai ser molho de tomate, e vai tomate, sal, alho, pimenta do reino",
  "Como foi minha empresa hoje?",
]);

// Tema escuro do WhatsApp (pedido do dono, 14/11/2026: "deixe a tela
// completa e ponha um fundo escuro nessa página"). Os blocos que usam os
// tokens hf-* (fichas, procedimentos, listas) ficam escuros pela classe
// .wa-escuro do globals.css, sem editar componente por componente.
// Contraste: texto #E9EDEF sobre #0B141A 16:1; sobre #202C33 12:1; #8696A0
// sobre #202C33 4,6:1; branco sobre #005C4B 7,6:1.
const CORES = {
  "--wa-fundo": "#0B141A",
  "--wa-topo": "#202C33",
  "--wa-eu": "#005C4B",
  "--wa-ele": "#202C33",
  "--wa-texto": "#E9EDEF",
  "--wa-meta": "#8696A0",
  "--wa-verde": "#00A884",
  "--wa-verde-escuro": "#00A884",
  "--wa-lido": "#53BDEB",
  "--wa-aviso": "#182229",
  "--wa-barra": "rgba(32,44,51,0.97)",
  "--wa-linha": "#2A3942",
};

// Nico em fundo branco (dono, 01/12/2026): "o fundo branco, com letras".
const CORES_CLARO = {
  "--wa-fundo": "#FFFFFF",
  "--wa-topo": "#FFFFFF",
  "--wa-eu": "#D9FDD3",
  "--wa-ele": "#F0F2F5",
  "--wa-texto": "#111B21",
  "--wa-meta": "#667781",
  "--wa-verde": "#00A884",
  "--wa-verde-escuro": "#008069",
  "--wa-lido": "#53BDEB",
  "--wa-aviso": "#FFF5C4",
  "--wa-barra": "rgba(255,255,255,0.97)",
  "--wa-linha": "#E9EDEF",
};

// Papel de parede: rabiscos leves repetidos (SVG inline, sem imagem externa).
const PAPEL = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><g fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" opacity="0.045"><circle cx="18" cy="20" r="7"/><path d="M48 14l8 8M56 14l-8 8"/><path d="M84 18c6-6 14 2 8 8s-14-2-8-8z"/><rect x="12" y="52" width="14" height="10" rx="3"/><path d="M50 58c4-8 12-8 16 0"/><circle cx="94" cy="58" r="3"/><path d="M20 96l6-8 6 8z"/><path d="M52 92h16M60 84v16"/><path d="M88 92c0-6 10-6 10 0s-10 6-10 0z"/></g></svg>')}")`;

const FMT_HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const hora = (t) => FMT_HORA.format(new Date(t || Date.now()));
let seq = 0;
const novoId = () => `e${Date.now().toString(36)}${++seq}`;
const MAX_MENSAGENS = 120;
const chaveSessao = (u) => `hefisto:assistente:${u || "-"}`;

function lerSalvas(unidadeId) {
  try {
    const x = JSON.parse(window.sessionStorage.getItem(chaveSessao(unidadeId)) || "null");
    return Array.isArray(x?.mensagens) ? x : null;
  } catch { return null; }
}
function salvar(unidadeId, dados) {
  try { window.sessionStorage.setItem(chaveSessao(unidadeId), JSON.stringify(dados)); } catch { /* sem armazenamento: segue só em memória */ }
}

/** A pergunta aberta que o campo de mensagem pode responder (texto livre). */
function perguntaRespondivel(r) {
  const p = r?.pergunta;
  if (!p) return null;
  if (p.acaoId && !p.opcoes?.length) return p;
  if (p.comandoBase && !p.opcoes?.length) return p;
  return null;
}

// ─── balões ───────────────────────────────────────────────────────────────────
// Balão no jeito do WhatsApp do iPhone: cantos bem redondos e o "rabinho" EMBAIXO,
// só no último balão de uma sequência do mesmo lado.
function Balao({ lado, children, hora: h, lido, cauda = true, largo = false }) {
  const eu = lado === "eu";
  const cor = eu ? "var(--wa-eu)" : "var(--wa-ele)";
  return (
    <div className={`flex ${eu ? "justify-end" : "justify-start"} px-3 sm:px-[6%] ${cauda ? "mb-1.5" : ""}`}>
      <div
        className={`relative ${largo ? "w-full max-w-[92%] sm:max-w-[520px]" : "max-w-[82%] sm:max-w-[520px]"} rounded-[18px] px-3 pb-1.5 pt-[7px] text-[17.5px] leading-[23px] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${eu && cauda ? "rounded-br-[5px]" : ""} ${!eu && cauda ? "rounded-bl-[5px]" : ""}`}
        style={{ background: cor, color: "var(--wa-texto)" }}
      >
        {cauda && (
          <svg viewBox="0 0 12 17" width="12" height="17" className={`absolute bottom-0 ${eu ? "-right-[6px]" : "-left-[6px] -scale-x-100"}`} aria-hidden="true">
            <path d="M0 0C0.6 9.5 4 14.5 12 17H0Z" fill={cor} />
          </svg>
        )}
        {children}
        <span className="float-right ml-2.5 mt-2 inline-flex translate-y-0.5 items-center gap-0.5 text-[12.5px] leading-none" style={{ color: "var(--wa-meta)" }}>
          {hora(h)}
          {eu && (lido ? <CheckCheck size={15} style={{ color: "var(--wa-lido)" }} /> : <Check size={15} />)}
        </span>
      </div>
    </div>
  );
}

// Lista longa (receitas, drinks): campo de busca e rolagem, para escolher com um toque.
const semAcento = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Tela inicial (dono, 17/11/2026: "muito feia, nada profissional; letras brancas;
// o card ocupa a tela toda"): ícones de linha em quadrado colorido, texto branco,
// cartões na largura toda. O Jhon (dono) vê a gestão; o Nico, as áreas da operação.
const AREAS_OPERACAO = [
  { rotulo: "Cozinha", detalhe: "Preparo, fichas e etiquetas", Icone: ChefHat, cor: "#E8590C", comando: "Atalhos da cozinha" },
  { rotulo: "Bar", detalhe: "Drinks e reposição", Icone: Martini, cor: "#C2255C", comando: "Atalhos do bar" },
  { rotulo: "Salão", detalhe: "Atendimento e mesas", Icone: UtensilsCrossed, cor: "#1971C2", comando: "Atalhos do salão" },
  { rotulo: "Estoque", detalhe: "Saldo, perdas e validade", Icone: Package, cor: "#2F9E44", comando: "Atalhos do estoque" },
  { rotulo: "Limpeza e equipamentos", detalhe: "Rotinas e manutenção", Icone: SprayCan, cor: "#0C8599", comando: "Atalhos de limpeza e equipamentos" },
];
const AREAS_GESTAO = [
  { rotulo: "Montar o delivery", detalhe: "Apps, custos, equipe e marmitas, passo a passo", Icone: Rocket, cor: "#3E7DD6", comando: "Vamos montar o delivery", largo: true },
  { rotulo: "Marmitas", detalhe: "Montar, preço e lucro", Icone: Store, cor: "#0E9680", comando: "Marmita" },
  { rotulo: "Plataformas", detalhe: "Apps, taxas e vitrine", Icone: Smartphone, cor: "#7048E8", comando: "plataformas" },
  { rotulo: "Custos", detalhe: "Fixos e compras", Icone: Wallet, cor: "#E8590C", comando: "custos" },
  { rotulo: "Equipe", detalhe: "Cadastro e horários", Icone: Users, cor: "#C2255C", comando: "equipe" },
  { rotulo: "Estoque", detalhe: "Saldo, perdas e validade", Icone: Package, cor: "#2F9E44", comando: "Atalhos do estoque" },
  { rotulo: "Vendas e resultado", detalhe: "Faturamento e lucro", Icone: TrendingUp, cor: "#1971C2", comando: "vendas" },
];

function CartaoArea({ a, onClick, desabilitado }) {
  const { Icone } = a;
  return (
    <button type="button" disabled={desabilitado} onClick={onClick}
      className={`${a.largo ? "col-span-2 " : ""}flex min-h-[64px] w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left text-white transition active:scale-[0.99] disabled:opacity-50`}
      style={{ background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)" }}>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ background: a.cor }}><Icone size={22} strokeWidth={1.9} color="#fff" /></span>
      <span className="min-w-0">
        <span className="block text-[15.5px] font-semibold leading-tight text-white">{a.rotulo}</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-white/65">{a.detalhe}</span>
      </span>
    </button>
  );
}

// O Nico (equipe) começa por perguntas da operação; as de gestão são do Jhon (14/11/2026).
const SUGESTOES_NICO = Object.freeze([
  "Como faz o prato do dia?",
  "Quero imprimir etiquetas",
  "Porcionamento",
  "Fritadeira",
  "Salmoura",
  "Aconteceu um problema no salão, como resolvo?",
]);

const BotoesRapidos = memo(function BotoesRapidos({ opcoes, onEscolher, desabilitado }) {
  const [filtro, setFiltro] = useState("");
  if (!opcoes?.length) return null;
  const longa = opcoes.length > 8;
  const visiveis = longa && filtro.trim() ? opcoes.filter((o) => semAcento(o.rotulo).includes(semAcento(filtro.trim()))) : opcoes;
  return (
    <div className="flex justify-start px-3 pb-1.5 sm:px-[6%]">
      <div className="grid w-full gap-1.5 sm:max-w-[640px]">
        {longa && (
          <input type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder={`Procurar entre ${opcoes.length}…`} aria-label="Procurar na lista"
            className="min-h-[46px] rounded-[14px] border-0 px-3 text-[16px] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] outline-none" style={{ background: "var(--wa-ele)" }} />
        )}
        <div className={longa ? "grid max-h-[46vh] gap-1 overflow-y-auto overscroll-contain pr-0.5" : "contents"}>
        {longa && !visiveis.length && <p className="px-2 py-2 text-[14.5px]" style={{ color: "var(--wa-meta)" }}>Nada com esse nome.</p>}
        {visiveis.map((o, i) => (
          <button
            key={`${o.id || o.rotulo}-${i}`}
            type="button"
            disabled={desabilitado}
            onClick={() => onEscolher(o)}
            className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-left text-[15.5px] font-medium text-white transition active:scale-[0.99] disabled:opacity-50"
            style={{ background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)" }}
          >
            <span className="min-w-0">{o.rotulo}</span>
            {o.rota ? <ExternalLink size={15} className="shrink-0 text-white/60" /> : <ChevronRight size={17} className="shrink-0 text-white/40" />}
          </button>
        ))}
        </div>
      </div>
    </div>
  );
});

function Blocos({ blocos, onRota, onComando }) {
  if (!blocos?.length) return null;
  return (
    <div className="mt-1.5 space-y-2">
      {blocos.map((b, i) => {
        if (b.tipo === "lista" && !(b.itens || []).length) return null; // lista vazia: o texto já diz
        if (b.tipo === "lista") {
          return (
            <div key={i} className="rounded-md bg-black/[0.035] px-2 py-1.5">
              {b.titulo && <p className="mb-0.5 text-[14.5px] font-semibold">{b.titulo}</p>}
              <ul className="space-y-0.5">
                {(b.itens || []).slice(0, 14).map((it, j) => (
                  <li key={j} className="flex items-baseline justify-between gap-3 text-[14.5px]">
                    <span className="min-w-0">
                      {it.rotulo}
                      {it.detalhe ? <span className="block text-[13px]" style={{ color: "var(--wa-meta)" }}>{it.detalhe}</span> : null}
                    </span>
                    {it.valor ? <span className="shrink-0 font-semibold tabular-nums">{it.valor}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          );
        }
        if (b.tipo === "receita_rapida" && b.ficha) return <ReceitaRapida key={i} ficha={b.ficha} pedido={b.pedido} />;
        if (b.tipo === "janta" && b.janta) return <JantaRapida key={i} janta={b.janta} dia={b.dia} fichas={b.fichas} />;
        if (b.tipo === "posicionamento" && b.itens?.length) return <PosicionamentoRapido key={i} itens={b.itens} />;
        if (b.tipo === "formula" && b.formula) return <FormulaRapida key={i} formula={b.formula} kg={b.kg} />;
        if (b.tipo === "etiqueta_guiada") return <EtiquetaGuiada key={i} />;
        if (b.tipo === "equipamento_guiado") return <EquipamentoGuiado key={i} filtro={b.filtro} />;
        if (b.tipo === "folha") return <FolhaFicha key={i} folha={b.folha} onComando={onComando} />;
        if (b.tipo === "passos") return <PassosProcedimento key={i} bloco={b} onComando={onComando} />;
        if (b.tipo === "lista_compras" || b.tipo === "lista_compras_conferencia") return <ListaDeCompras key={i} bloco={b} />;
        if (b.tipo === "etiquetas") return <ListaEtiquetas key={i} bloco={b} onRota={onRota} />;
        if (b.tipo === "texto") return <p key={i} className="text-[14px]" style={{ color: "var(--wa-meta)" }}>{b.qualificador ? <strong>{b.qualificador}: </strong> : null}{b.texto}</p>;
        if (b.tipo === "insight" && b.insight?.titulo) return <p key={i} className="text-[14.5px]">• {b.insight.titulo}</p>;
        return null; // métrica: o texto da resposta já traz a frase
      })}
    </div>
  );
}

function Rodape({ r }) {
  const fontes = r?.fontesConsultadas || [];
  if (!fontes.length) return null;
  // muitas fontes (resumo do dia, agente geral): as 4 primeiras e quantas mais
  const resto = fontes.length - 4;
  return <p className="mt-1 text-[12.5px]" style={{ color: "var(--wa-meta)" }}>Fontes: {fontes.slice(0, 4).join(" · ")}{resto > 0 ? ` · e mais ${resto}` : ""}</p>;
}

const CartaoConfirmacao = memo(function CartaoConfirmacao({ c, resolvida, ocupado, onConfirmar, onCancelar }) {
  const [texto, setTexto] = useState("");
  return (
    <>
      <p className="font-semibold">{c.titulo}</p>
      <dl className="mt-1 space-y-0.5 text-[15px]">
        {(c.linhas || []).map((l, i) => (
          <div key={i} className="flex items-baseline justify-between gap-3">
            <dt style={{ color: "var(--wa-meta)" }}>{l.rotulo}</dt>
            <dd className="text-right font-medium tabular-nums">{l.valor}</dd>
          </div>
        ))}
      </dl>
      {c.confirmacaoExplicita && !resolvida && (
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Digite CONFIRMAR" className="mt-2 h-11 w-full rounded-md border border-black/10 bg-white px-2 text-[16px] outline-none" />
      )}
      {resolvida ? (
        <p className="mt-1.5 text-[14px] italic" style={{ color: "var(--wa-meta)" }}>{resolvida === "confirmada" ? "Confirmado." : "Cancelado."}</p>
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-black/5 pt-1.5">
          <button type="button" disabled={ocupado} onClick={onCancelar} className="min-h-[46px] rounded-md text-[16px] font-medium disabled:opacity-50" style={{ color: "var(--wa-meta)" }}>Cancelar</button>
          <button type="button" disabled={ocupado || (c.confirmacaoExplicita && texto !== "CONFIRMAR")} onClick={() => onConfirmar(c.confirmacaoExplicita ? texto : null)} className="min-h-[46px] rounded-md text-[16px] font-semibold text-white disabled:opacity-75" style={{ background: "var(--wa-verde-escuro)" }}>Confirmar</button>
        </div>
      )}
      {!resolvida && <p className="mt-1 text-[12.5px]" style={{ color: "var(--wa-meta)" }}>Nada é gravado antes de confirmar.</p>}
    </>
  );
});

/** Uma resposta do assistente: um ou mais balões (lote = um balão por item). */
const RespostaAssistente = memo(function RespostaAssistente({ m, ultima, cauda: caudaGrupo = true, ocupado, resolvidas, onComando, onRota, onContinuar, onConfirmar, onCancelar, onConfirmarTodos }) {
  const r = m.resposta || {};
  const conteudo = (x, chave, primeiro, cauda) => {
    const erro = x.tipo === "erro_acao" || x.tipo === "bloqueado";
    const resolvida = x.confirmacao ? resolvidas[x.confirmacao.acaoId] : null;
    // escolhas e sugestões só valem na última mensagem (como os botões de resposta do WhatsApp);
    // links para telas continuam em todas
    const opcoes = ultima && x.pergunta?.opcoes?.length && !(x.pergunta.acaoId && resolvidas[x.pergunta.acaoId])
      ? x.pergunta.opcoes.map((o) => ({ ...o, _pergunta: x.pergunta })) : [];
    const temEtiquetas = (x.blocos || []).some((b) => b.tipo === "etiquetas");
    const rapidos = [
      ...opcoes,
      ...(ultima ? x.sugestoes || [] : []).map((s) => ({ id: s, rotulo: s, comando: s })),
      // com a lista de etiquetas, o botão Imprimir da lista substitui o link da fila
      ...(x.acoes || []).filter((a) => !(temEtiquetas && String(a.rota || "").includes("?lote="))).map((a, i) => ({ id: `a${i}`, rotulo: a.rotulo, comando: a.comando, rota: a.rota })),
    ];
    // com a folha do prato/drink, o cartaz já diz tudo: o texto longo fica só para a leitura em voz alta
    // idem para o procedimento da casa (os passos numerados já estão no bloco)
    const temFolha = (x.blocos || []).some((b) => (b.tipo === "receita_rapida" && b.ficha) || (b.tipo === "janta" && b.janta) || (b.tipo === "posicionamento" && b.itens?.length) || (b.tipo === "formula" && b.formula) || b.tipo === "etiqueta_guiada" || b.tipo === "equipamento_guiado" || (b.tipo === "folha" && b.folha?.nome) || (b.tipo === "passos" && b.passos?.length));
    return (
      <div key={chave} className="space-y-1">
        <Balao lado="ele" hora={m.em} cauda={cauda} largo={!!x.confirmacao || temFolha || temEtiquetas}>
          {x.item && !x.confirmacao && <p className="text-[13.5px] font-semibold" style={{ color: "var(--wa-verde-escuro)" }}>{x.item}</p>}
          {x.confirmacao ? (
            <CartaoConfirmacao c={x.confirmacao} resolvida={resolvida} ocupado={ocupado} onConfirmar={(t) => onConfirmar(x.confirmacao.acaoId, t)} onCancelar={() => onCancelar(x.confirmacao.acaoId)} />
          ) : x.tipo === "resultado_acao" ? (
            <>
              <p className="font-semibold">✅ {x.texto}</p>
              <dl className="mt-1 space-y-0.5 text-[15px]">
                {(x.resultado?.linhas || []).map((l, i) => (
                  <div key={i} className="flex items-baseline justify-between gap-3"><dt style={{ color: "var(--wa-meta)" }}>{l.rotulo}</dt><dd className="text-right font-medium tabular-nums">{l.valor}</dd></div>
                ))}
              </dl>
              {x.repetido && <p className="mt-1 text-[13.5px]" style={{ color: "var(--wa-meta)" }}>Já tinha sido feito — nada foi duplicado.</p>}
            </>
          ) : temFolha ? null : (
            <p className="whitespace-pre-line">
              {x.tipo === "bloqueado" && <ShieldAlert size={15} className="mr-1 inline -translate-y-px text-amber-600" />}
              {erro && x.tipo !== "bloqueado" && <AlertTriangle size={15} className="mr-1 inline -translate-y-px text-amber-600" />}
              {x.texto}
              {x.pergunta?.texto && !String(x.texto || "").includes(x.pergunta.texto) ? `\n${x.pergunta.texto}` : ""}
            </p>
          )}
          <Blocos blocos={x.blocos} onRota={onRota} onComando={onComando} />
          {primeiro && <Rodape r={r} />}
        </Balao>
        <BotoesRapidos
          opcoes={rapidos}
          desabilitado={ocupado}
          onEscolher={(o) => (o._pergunta?.acaoId && !o.comando ? onContinuar(o._pergunta, o.id, o.rotulo) : o.rota ? onRota(o.rota) : onComando(o.comando || o.rotulo, { exibir: o._pergunta ? o.rotulo : null }))}
        />
      </div>
    );
  };
  if (r.tipo === "lote" && Array.isArray(r.itens)) {
    const pendentes = r.itens.filter((x) => x.confirmacao && !resolvidas[x.confirmacao.acaoId]);
    return (
      <div className="space-y-1">
        <Balao lado="ele" hora={m.em} cauda={false}><p>{r.texto}</p></Balao>
        {r.itens.map((x, i) => conteudo(x, `${m.id}-${i}`, false, caudaGrupo && i === r.itens.length - 1))}
        {pendentes.length > 1 && (
          <BotoesRapidos opcoes={[{ id: "todos", rotulo: `Confirmar todos (${pendentes.length})` }]} desabilitado={ocupado} onEscolher={() => onConfirmarTodos(pendentes.map((x) => x.confirmacao.acaoId))} />
        )}
      </div>
    );
  }
  return conteudo(r, m.id, true, caudaGrupo);
});

const MensagemMinha = memo(function MensagemMinha({ m, cauda = true, nome = NOME_ASSISTENTE }) {
  return (
    <Balao lado="eu" hora={m.em} lido={m.lido} cauda={cauda}>
      {m.citacao && (
        <span className="mb-1 block rounded-md border-l-4 bg-black/5 px-2 py-1 text-[14px]" style={{ borderColor: "var(--wa-verde)" }}>
          <span className="block font-semibold" style={{ color: "var(--wa-verde-escuro)" }}>{nome}</span>
          <span className="line-clamp-2" style={{ color: "var(--wa-meta)" }}>{m.citacao}</span>
        </span>
      )}
      {m.imagem && (
        // miniatura da foto enviada (a foto inteira não fica guardada no navegador)
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.imagem} alt="Foto da nota enviada" className="mb-1 block max-h-56 w-auto rounded-md object-cover" />
      )}
      {m.canal === "voz" && (
        <span className="mb-0.5 flex items-center gap-2" aria-label="Mensagem de voz">
          <span className="grid h-7 w-7 place-items-center rounded-full text-white" style={{ background: "var(--wa-verde)" }}><Mic size={14} /></span>
          <span className="flex h-5 items-end gap-[2px]" aria-hidden="true">
            {[6, 10, 14, 8, 16, 12, 7, 15, 9, 13, 6, 11, 16, 8, 12, 5].map((h, i) => <span key={i} className="w-[3px] rounded-full" style={{ height: h, background: "var(--wa-meta)", opacity: 0.6 }} />)}
          </span>
        </span>
      )}
      <span className={`whitespace-pre-line ${m.canal === "voz" ? "text-[15px] italic" : ""}`}>{m.texto}</span>
    </Balao>
  );
});

function Digitando() {
  return (
    <div className="flex justify-start px-2 sm:px-[6%]" role="status" aria-label="Assistente digitando">
      <div className="relative rounded-[18px] rounded-bl-[5px] px-3.5 py-3 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]" style={{ background: "var(--wa-ele)" }}>
        <span className="flex gap-1">
          {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full" style={{ background: "var(--wa-meta)", animationDelay: `${i * 0.15}s` }} />)}
        </span>
      </div>
    </div>
  );
}

// ─── tela ─────────────────────────────────────────────────────────────────────
const AssistenteHefisto = forwardRef(function AssistenteHefisto({ unidadeId, unidadeNome = "", perguntaInicial = null, tela = null, rotuloOrigem = null, onVoltar, onPerguntaInicialEnviada = null }, ref) {
  const { sessao } = useERP() || {};
  const nomeAssistente = assistenteDaSessao(sessao).nome;
  const ehNico = nomeAssistente !== "Jhon";
  // Tablet do Nico: tela fixa, sem voltar; sai só pelo logo (dono, 01/12/2026).
  const tablet = ehTabletDoNico(sessao);
  // Quem está usando o Nico agora (escolhe Cozinha/Bar e o nome antes de perguntar).
  const [quem, setQuem] = useState(null);
  useEffect(() => { setQuem(ehNico ? lerQuemUsa(unidadeId) : null); }, [unidadeId, ehNico]);
  // Tablet do Nico + ponto: o ponto é um botão do Nico (decisão do dono, 14/11/2026).
  const bateponto = !!sessao && canAccessRoute(sessao, "/dashboard/rh/ponto", "");
  // tela de origem (atalho Alt+H de outra página): rota e registro aberto viram contexto da conversa
  const TELA = tela || TELA_PADRAO;
  const router = useRouter();
  const [mensagens, setMensagens] = useState([]);
  const [resolvidas, setResolvidas] = useState({});
  const [ocupado, setOcupado] = useState(false);
  const [texto, setTexto] = useState("");
  const [respondendo, setRespondendo] = useState(null);
  const [ouvindo, setOuvindo] = useState(false);
  const [parcial, setParcial] = useState("");
  const [lerEmVoz, setLerEmVoz] = useState(false);
  const [vozOk, setVozOk] = useState(false);
  // iPhone: grava e o servidor transcreve; Android/Chrome: reconhecimento do navegador.
  // Se o do navegador falhar, passa a gravar (forcarGravada).
  const unidadeRef = useRef(unidadeId);
  unidadeRef.current = unidadeId;
  const [forcarGravada, setForcarGravada] = useState(false);
  const [transcrevendo, setTranscrevendo] = useState(false);
  const voz = useMemo(() => provedorDeVoz({ unidadeAtual: () => unidadeRef.current, forcarGravada }), [forcarGravada]);
  const referenciaRef = useRef(null);
  const ocupadoRef = useRef(false);
  const escutaRef = useRef(null);
  const fimRef = useRef(null);
  const campoRef = useRef(null);
  const iniciou = useRef(false);
  const carregou = useRef(false);

  useEffect(() => { setVozOk(voz.disponivel()); }, [voz]);

  // Receita rápida (dono, 22/11/2026): as fichas ficam no aparelho e as
  // perguntas de receita são respondidas aqui, na hora e sem internet.
  const receitasRef = useRef(null);
  useEffect(() => {
    let vivo = true;
    receitasRef.current = lerReceitasGuardadas(unidadeId);
    if (precisaAtualizar(receitasRef.current)) {
      atualizarReceitas(unidadeId).then((c) => { if (vivo && c) receitasRef.current = c; });
    }
    return () => { vivo = false; };
  }, [unidadeId]);
  useEffect(() => () => { escutaRef.current?.parar(); voz.calar(); }, [voz]);

  // conversa da sessão do navegador (volta ao reabrir a tela)
  useEffect(() => {
    carregou.current = false;
    const s = typeof window !== "undefined" ? lerSalvas(unidadeId) : null;
    setMensagens(s?.mensagens || []);
    setResolvidas(s?.resolvidas || {});
    referenciaRef.current = s?.referencia || null;
    setRespondendo(null);
    carregou.current = true;
  }, [unidadeId]);
  useEffect(() => {
    if (!carregou.current) return;
    salvar(unidadeId, { mensagens: mensagens.slice(-MAX_MENSAGENS), resolvidas, referencia: referenciaRef.current });
  }, [mensagens, resolvidas, unidadeId]);
  useEffect(() => { fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [mensagens, ocupado]);

  const adicionar = useCallback((m) => setMensagens((xs) => [...xs, { id: novoId(), em: Date.now(), ...m }].slice(-MAX_MENSAGENS)), []);
  const marcarLidas = useCallback(() => setMensagens((xs) => xs.map((x) => (x.de === "eu" && !x.lido ? { ...x, lido: true } : x))), []);

  const tratar = useCallback((dados, { canal } = {}) => {
    marcarLidas();
    adicionar({ de: "assistente", resposta: dados });
    if (dados?.referencia) referenciaRef.current = dados.referencia;
    const aberta = perguntaRespondivel(dados);
    setRespondendo(aberta ? { pergunta: aberta, texto: aberta.texto || dados.texto } : null);
    if (canal === "voz" && lerEmVoz && dados?.texto) voz.falar(dados.texto);
    if (dados?.tipo === "navegacao" && dados.rota) setTimeout(() => router.push(dados.rota), 350);
  }, [adicionar, marcarLidas, lerEmVoz, voz, router]);

  const executar = useCallback(async (chamada, falha, { canal } = {}) => {
    ocupadoRef.current = true;
    setOcupado(true);
    try {
      const r = await chamada();
      if (r?.ok) tratar(r.dados, { canal });
      else tratar({ tipo: "erro_acao", texto: r?.dados?.erro || falha }, { canal });
      return r;
    } catch {
      tratar({ tipo: "erro_acao", texto: "Falha de conexão. Verifique a internet e tente de novo." }, { canal });
      return null;
    } finally {
      ocupadoRef.current = false;
      setOcupado(false);
    }
  }, [tratar]);

  const enviarComando = useCallback(async (t, { canal = "texto", exibir = null } = {}) => {
    const limpo = String(t || "").trim();
    if (!limpo || ocupadoRef.current) return;
    // escolha de um botão aparece como o botão ("Recebimento"), não como o comando montado
    adicionar({ de: "eu", texto: exibir || limpo, canal });
    setRespondendo(null);
    // "etiqueta": o passo a passo por toque, no aparelho (dono, 24/11/2026)
    if (ehPedidoDeEtiquetaSimples(limpo)) { tratar({ tipo: "local", local: true, texto: "Etiqueta", blocos: [{ tipo: "etiqueta_guiada" }] }, { canal }); return; }
    // "fritadeira" / "coifa": abastecer, filtrar, limpar com o passo a passo (dono, 24/11/2026)
    const equip = pedidoDeEquipamento(limpo);
    if (equip) { tratar({ tipo: "local", local: true, texto: equip.filtro === "coifa" ? "Coifa" : "Fritadeira", blocos: [{ tipo: "equipamento_guiado", filtro: equip.filtro }] }, { canal }); return; }
    const local = respostaLocal(limpo, receitasRef.current);
    if (local) {
      tratar(local, { canal });
      // posicionamento: responde do aparelho e já busca a versão mais nova para a próxima pergunta
      if (local.atualizar) atualizarReceitas(unidadeId).then((c) => { if (c) receitasRef.current = c; });
      return;
    }
    if (limpo.startsWith(PREFIXO_RECEITA)) {
      tratar({ tipo: "erro_acao", texto: "As receitas deste aparelho estão sendo atualizadas. Toque de novo em alguns segundos." }, { canal });
      atualizarReceitas(unidadeId).then((c) => { if (c) receitasRef.current = c; });
      return;
    }
    await executar(() => perguntarAoHefisto(unidadeId, { texto: limpo, chave: novaChaveDeEnvio(), canal, tela: TELA, conversa: referenciaRef.current }), "Não consegui responder agora.", { canal });
  }, [adicionar, executar, tratar, unidadeId, TELA]);

  const continuar = useCallback(async (pergunta, valor, rotulo = null, { canal = "texto" } = {}) => {
    if (ocupadoRef.current) return;
    adicionar({ de: "eu", texto: rotulo || String(valor), canal, citacao: pergunta.texto || null });
    setRespondendo(null);
    const bruto = String(valor).trim();
    const numero = pergunta.campo === "quantidade" ? Number(bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto) : null;
    await executar(() => perguntarAoHefisto(unidadeId, {
      continuar: { acaoId: pergunta.acaoId, campo: pergunta.campo, valor: numero == null || !Number.isFinite(numero) ? bruto.slice(0, 120) : null, valorNumero: Number.isFinite(numero) ? numero : null },
      tela: TELA,
    }), "Não consegui continuar.", { canal });
  }, [adicionar, executar, unidadeId, TELA]);

  /** Mensagem do campo: responde a pergunta aberta ou vira pedido novo. */
  const enviar = useCallback((t, { canal = "texto" } = {}) => {
    const limpo = String(t || "").trim();
    if (!limpo) return;
    const p = respondendo?.pergunta;
    if (p?.acaoId) return continuar(p, limpo, null, { canal });
    if (p?.comandoBase) {
      adicionar({ de: "eu", texto: limpo, canal, citacao: p.texto || null });
      setRespondendo(null);
      const comando = p.comandoBase.includes("{valor}") ? p.comandoBase.replace("{valor}", limpo) : `${p.comandoBase} ${limpo}`;
      return executar(() => perguntarAoHefisto(unidadeId, { texto: comando.slice(0, 500), chave: novaChaveDeEnvio(), canal, tela: TELA, conversa: referenciaRef.current }), "Não consegui responder agora.", { canal });
    }
    return enviarComando(limpo, { canal });
  }, [respondendo, continuar, enviarComando, adicionar, executar, unidadeId, TELA]);

  useImperativeHandle(ref, () => ({ enviar: enviarComando }), [enviarComando]);

  // Alt+H / busca com pergunta enquanto já se está aqui: a pergunta entra nesta conversa
  useEffect(() => {
    const aoPerguntar = (e) => { const t = e?.detail?.texto; if (t) enviarComando(t); else campoRef.current?.focus(); };
    window.addEventListener("hefisto:perguntar", aoPerguntar);
    return () => window.removeEventListener("hefisto:perguntar", aoPerguntar);
  }, [enviarComando]);

  // pergunta vinda da Central ou do atalho (?q=): manda uma vez só. A função mais nova vem
  // por ref, porque um re-render no meio cancelaria o envio (e o ref "iniciou" já marcado
  // impediria tentar de novo).
  const enviarRef = useRef(enviarComando);
  enviarRef.current = enviarComando;
  useEffect(() => {
    if (!perguntaInicial || iniciou.current || !unidadeId) return;
    iniciou.current = true;
    setTimeout(() => { enviarRef.current(perguntaInicial); onPerguntaInicialEnviada?.(); }, 150);
  }, [perguntaInicial, unidadeId, onPerguntaInicialEnviada]);

  const resolver = useCallback((acaoId, estado) => setResolvidas((x) => ({ ...x, [acaoId]: estado })), []);
  const confirmar = useCallback(async (acaoId, t) => {
    if (ocupadoRef.current) return;
    const r = await executar(() => confirmarAcao(unidadeId, acaoId, t), "Não consegui confirmar.");
    if (r?.ok && r.dados?.tipo !== "erro_acao") resolver(acaoId, "confirmada");
  }, [executar, unidadeId, resolver]);
  const cancelar = useCallback(async (acaoId) => {
    if (ocupadoRef.current) return;
    const r = await executar(() => cancelarAcao(unidadeId, acaoId), "Não consegui cancelar.");
    if (r?.ok) resolver(acaoId, "cancelada");
  }, [executar, unidadeId, resolver]);
  const confirmarTodos = useCallback(async (ids) => {
    for (const id of ids) {
      // um por vez: cada confirmação é auditada e executada no servidor
      // eslint-disable-next-line no-await-in-loop
      await confirmar(id, null);
    }
  }, [confirmar]);

  // ─── foto da nota (DANFE) ───
  const fotoRef = useRef(null);
  const cameraRef = useRef(null);
  const [lendoNota, setLendoNota] = useState(false);
  const enviarFoto = useCallback(async (arquivo) => {
    if (!arquivo || ocupadoRef.current) return;
    // XML da NF-e: dado exato do fornecedor, sem leitura de foto
    if (/\.xml$/i.test(arquivo.name || "") || /xml/i.test(arquivo.type || "")) {
      adicionar({ de: "eu", texto: `XML da nota${arquivo.name ? ` (${arquivo.name.slice(0, 60)})` : ""}` });
      setRespondendo(null);
      if (arquivo.size > MAX_XML_BYTES) { adicionar({ de: "assistente", resposta: { tipo: "erro_acao", texto: "Esse arquivo é grande demais para ser o XML de uma nota." } }); return; }
      let lido;
      try { lido = notaDoXml(await arquivo.text()); } catch { lido = { nota: null, erro: "Não consegui abrir esse arquivo." }; }
      if (!lido.nota) { adicionar({ de: "assistente", resposta: { tipo: "erro_acao", texto: lido.erro } }); return; }
      await executar(() => perguntarAoHefisto(unidadeId, { nota: lido.nota, chave: novaChaveDeEnvio(), tela: TELA, conversa: referenciaRef.current }), "Não consegui lançar a nota.");
      return;
    }
    let foto;
    try {
      foto = await reduzirImagem(arquivo);
    } catch {
      adicionar({ de: "assistente", resposta: { tipo: "erro_acao", texto: "Não consegui abrir essa foto. Tente tirar de novo." } });
      return;
    }
    adicionar({ de: "eu", texto: "Foto da nota", imagem: foto.miniatura });
    setRespondendo(null);
    setLendoNota(true);
    await executar(async () => {
      const r = await fetchComSessao("/api/ocr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imageBase64: foto.dataUrl }) });
      const lido = await r.json().catch(() => null);
      if (!r.ok) return { ok: false, dados: { erro: "Não consegui ler a foto agora. Tente de novo em instantes." } };
      const nota = notaDoOcr(lido);
      if (!nota) return { ok: false, dados: { erro: "Não encontrei os itens da nota nessa foto. Tire de novo com a nota inteira, reta e com boa luz." } };
      setLendoNota(false);
      return perguntarAoHefisto(unidadeId, { nota, chave: novaChaveDeEnvio(), tela: TELA, conversa: referenciaRef.current });
    }, "Não consegui lançar a nota.");
    setLendoNota(false);
  }, [adicionar, executar, unidadeId, TELA]);

  // ─── cardápio de concorrente (prints do app de delivery, até 6) ───
  const cardapioRef = useRef(null);
  const telaRef = useRef(null);
  const cameraCardapioRef = useRef(null);
  const [lendoCardapio, setLendoCardapio] = useState(false);
  const [menuAnexo, setMenuAnexo] = useState(false);
  // depois de "vou mandar o cardápio do concorrente", a câmera fotografa o cardápio (não a nota)
  const esperandoCardapio = () => referenciaRef.current?.intencao === "marmitaria.concorrente_ler";
  const enviarCardapio = useCallback(async (lista, destino = "concorrente") => {
    const vitrine = destino === "vitrine";
    const arquivos = [...(lista || [])].filter((f) => /^image\//.test(f.type || "") || /\.(jpe?g|png|webp)$/i.test(f.name || ""));
    if (!arquivos.length || ocupadoRef.current) return;
    if (arquivos.length > MAX_PRINTS) {
      adicionar({ de: "assistente", resposta: { tipo: "erro_acao", texto: `Mande até ${MAX_PRINTS} prints de cada vez. Se o cardápio for maior, mande o resto depois: cada envio fica guardado com a data.` } });
      return;
    }
    let fotos;
    try {
      fotos = await Promise.all(arquivos.map((a) => reduzirImagem(a)));
      // juntos, os prints precisam caber no envio: reduz mais se passar
      if (fotos.reduce((t, f) => t + f.dataUrl.length, 0) > 4_000_000) fotos = await Promise.all(arquivos.map((a) => reduzirImagem(a, { lado: 1280, qualidade: 0.7 })));
    } catch {
      adicionar({ de: "assistente", resposta: { tipo: "erro_acao", texto: "Não consegui abrir algum dos prints. Tente de novo." } });
      return;
    }
    adicionar({ de: "eu", texto: `${vitrine ? "Tela da plataforma" : "Cardápio de concorrente"} (${fotos.length} ${fotos.length === 1 ? "print" : "prints"})`, imagem: fotos[0].miniatura });
    setRespondendo(null);
    setLendoCardapio(true);
    await executar(async () => {
      const r = await fetchComSessao("/api/ocr/cardapio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagens: fotos.map((f) => f.dataUrl) }) });
      const lido = await r.json().catch(() => null);
      if (!r.ok) return { ok: false, dados: { erro: r.status === 400 && lido?.error ? lido.error : "Não consegui ler os prints agora. Tente de novo em instantes." } };
      const cardapio = cardapioDoOcr(lido);
      if (!cardapio) return { ok: false, dados: { erro: "Não encontrei pratos com preço nesses prints. Mande prints em que apareçam o nome e o preço de cada prato." } };
      setLendoCardapio(false);
      return perguntarAoHefisto(unidadeId, { cardapio, ...(vitrine ? { destino: "vitrine" } : {}), chave: novaChaveDeEnvio(), tela: TELA, conversa: referenciaRef.current });
    }, vitrine ? "Não consegui montar a vitrine." : "Não consegui guardar o cardápio.");
    setLendoCardapio(false);
  }, [adicionar, executar, unidadeId, TELA]);

  // ─── voz ───
  const alternarMicrofone = useCallback(() => {
    if (ouvindo) {
      // gravação: parar = enviar o áudio para transcrever (como soltar o botão no WhatsApp)
      if (voz.nome === "gravada") setTranscrevendo(true);
      escutaRef.current?.parar();
      setOuvindo(false);
      return;
    }
    voz.calar();
    setParcial("");
    setOuvindo(true);
    escutaRef.current = voz.ouvir({
      onParcial: (t) => setParcial(t),
      onFinal: (t) => { setOuvindo(false); setTranscrevendo(false); setParcial(""); enviar(t, { canal: "voz" }); },
      onErro: (msg) => {
        setOuvindo(false);
        setTranscrevendo(false);
        // o reconhecimento do navegador falhou: daqui em diante grava e transcreve no servidor
        const trocou = voz.nome !== "gravada" && !forcarGravada && provedorDeVoz({ forcarGravada: true }).nome === "gravada";
        if (trocou) setForcarGravada(true);
        const texto = trocou ? `${msg} Mudei para gravar o áudio: toque no microfone de novo, fale e toque no quadrado para enviar.` : msg;
        adicionar({ de: "assistente", resposta: { tipo: "erro_acao", texto, sugestoes: SUGESTOES_ASSISTENTE.slice(0, 3) } });
      },
      onFim: () => { setOuvindo(false); setTranscrevendo(false); },
    });
  }, [ouvindo, voz, enviar, adicionar, forcarGravada]);

  const submeter = (e) => {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || ocupado) return;
    setTexto("");
    enviar(t);
  };

  useEffect(() => {
    const el = campoRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [texto]);

  const vazio = mensagens.length === 0;
  const status = ouvindo ? (voz.nome === "gravada" ? "gravando áudio…" : "ouvindo…") : transcrevendo ? "transcrevendo áudio…" : lendoNota ? "lendo a nota…" : lendoCardapio ? "lendo o cardápio…" : ocupado ? "digitando…" : "online";

  return (
    <div className={`${ehNico ? "" : "wa-escuro "}flex h-full min-h-0 flex-col`} style={{ ...(ehNico ? CORES_CLARO : CORES), background: "var(--wa-fundo)", color: "var(--wa-texto)" }}>
      {/* topo */}
      <header className="flex min-h-[58px] shrink-0 items-center gap-2.5 border-b px-2.5 backdrop-blur-md" style={{ background: "var(--wa-barra)", borderColor: "var(--wa-linha)", color: "var(--wa-texto)", paddingTop: "var(--erp-safe-top, env(safe-area-inset-top, 0px))" }}>
        {!tablet && (
        <button type="button" onClick={onVoltar || (() => router.back())} aria-label="Voltar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)] active:bg-black/5">
          <ChevronLeft size={26} strokeWidth={2.2} />
        </button>
        )}
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white" style={{ background: "var(--wa-verde)" }}><Bot size={22} /></span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[18px] font-semibold">{nomeAssistente}</p>
          <p className="truncate text-[14.5px]" style={{ color: "var(--wa-meta)" }} aria-live="polite">{status}{ehNico && quem ? ` · ${quem.nome ? quem.nome.split(" ")[0] : quem.area === "bar" ? "Bar" : "Cozinha"}` : unidadeNome ? ` · ${unidadeNome}` : ""}</p>
        </div>
        {ehNico && quem && (
          <button type="button" onClick={() => { gravarQuemUsa(unidadeId, null); setQuem(null); setMensagens([]); setResolvidas({}); referenciaRef.current = null; }}
            className="min-h-[40px] shrink-0 rounded-full border px-3 text-[14px] font-medium" style={{ borderColor: "var(--wa-linha)", color: "var(--wa-texto)" }}>
            Trocar pessoa
          </button>
        )}
        {/* histórico das conversas (dono, 17/11/2026: "nenhuma é apagada, vejo tudo como histórico") */}
        {!tablet && (
        <button type="button" onClick={() => router.push("/dashboard/inteligencia/historico")} aria-label="Histórico das conversas"
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${ehNico ? "text-[#54656F] active:bg-black/5" : "text-white/85 active:bg-white/10"}`}>
          <History size={21} />
        </button>
        )}
        {tablet && <SairDoTablet />}
        {!ehNico && vozOk && voz.sinteseDisponivel?.() && (
          <button type="button" onClick={() => { setLerEmVoz((v) => !v); voz.calar(); }} aria-label={lerEmVoz ? "Parar de ler as respostas em voz alta" : "Ler as respostas de voz em voz alta"} className="grid h-10 w-12 shrink-0 place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)] active:bg-black/5">
            {lerEmVoz ? <Volume2 size={21} /> : <VolumeX size={21} />}
          </button>
        )}
      </header>

      {/* conversa */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2" style={{ backgroundImage: ehNico ? "none" : PAPEL }} aria-live="polite">
        <div className="mx-auto w-full max-w-4xl space-y-1.5">
          <div className={`justify-center pt-1 ${ehNico && vazio ? "hidden" : "flex"}`}>
            <span className="rounded-full px-3 py-1 text-[14px] font-medium shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]" style={{ background: "var(--wa-ele)", color: "var(--wa-meta)" }}>Hoje</span>
          </div>
          {rotuloOrigem && (
            <div className="flex justify-center px-4">
              <span className="max-w-full truncate rounded-[7.5px] px-3 py-1 text-[13.5px] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]" style={{ background: "var(--wa-ele)", color: "var(--wa-meta)" }}>Vindo de: {rotuloOrigem}</span>
            </div>
          )}

          {vazio && ehNico && (
            <NicoBoasVindas unidadeId={unidadeId} quem={quem} bateponto={bateponto} onPonto={() => router.push("/dashboard/rh/ponto")}
              onEscolher={(q) => { gravarQuemUsa(unidadeId, q); setQuem(q); }} />
          )}
          {vazio && !ehNico && (
            <div className="space-y-2 px-3 pt-1 sm:px-[6%]">
              <section className="w-full rounded-3xl border p-4 text-white sm:max-w-[640px]" style={{ background: "linear-gradient(160deg, rgba(62,125,214,0.22), rgba(11,36,86,0.35))", borderColor: "rgba(255,255,255,0.10)" }}>
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" style={{ background: "#3E7DD6" }}><Sparkles size={22} color="#fff" /></span>
                  <div className="min-w-0">
                    <p className="text-[18px] font-semibold leading-tight text-white">{ehNico ? `Olá! Sou o ${nomeAssistente}.` : `Olá! Sou o ${nomeAssistente}, seu assistente de gestão.`}</p>
                    <p className="mt-0.5 text-[13.5px] leading-snug text-white/70">{ehNico ? "Toque na sua área, escreva ou mande um áudio." : "Toque num assunto, escreva ou mande um áudio. Eu monto, cadastro e calculo com você."}</p>
                  </div>
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-[12px] text-white/55"><ShieldCheck size={13} /> Só os dados da sua unidade. Nada é gravado sem você confirmar.</p>
              </section>
              {/* Plano do dia aprovado pelo dono (Jhon + Nico, 14/11/2026): "cheguei, o que eu faço agora?" */}
              <PlanoDeHoje unidadeId={unidadeId} onComando={(c) => enviarComando(c)} desabilitado={ocupado} />
              <div className="grid w-full grid-cols-2 gap-2 sm:max-w-[640px]">
                {(ehNico ? AREAS_OPERACAO : AREAS_GESTAO).map((a, idx, lista) => (
                  <CartaoArea key={a.comando} a={{ ...a, largo: a.largo || (idx === lista.length - 1 && lista.filter((x) => !x.largo).length % 2 === 1) }} desabilitado={ocupado} onClick={() => enviarComando(a.comando)} />
                ))}
                {bateponto && ehNico && (
                  <CartaoArea a={{ rotulo: "Bater o ponto", detalhe: "Entrada, intervalo e saída", Icone: Clock, cor: "#3E7DD6", largo: true }} onClick={() => router.push("/dashboard/rh/ponto")} />
                )}
              </div>
              {!ehNico && (
                <>
                  <p className="pt-1 text-[12.5px] font-medium uppercase tracking-wide text-white/50">Na operação</p>
                  <div className="grid w-full grid-cols-2 gap-2 sm:max-w-[640px]">
                    {AREAS_OPERACAO.filter((a) => a.rotulo !== "Estoque").map((a) => (
                      <CartaoArea key={a.comando} a={a} desabilitado={ocupado} onClick={() => enviarComando(a.comando)} />
                    ))}
                  </div>
                </>
              )}
              {ehNico && <div className="-mx-3 sm:-mx-[6%]"><BotoesRapidos opcoes={SUGESTOES_NICO.map((s) => ({ id: s, rotulo: s, comando: s }))} desabilitado={ocupado} onEscolher={(o) => enviarComando(o.comando)} /></div>}
            </div>
          )}

          {mensagens.map((m, i) => (m.de === "eu" ? <MensagemMinha key={m.id} m={m} cauda={mensagens[i + 1]?.de !== "eu"} nome={nomeAssistente} /> : (
            <RespostaAssistente key={m.id} m={m} ultima={i === mensagens.length - 1} cauda={mensagens[i + 1]?.de !== m.de || i === mensagens.length - 1} ocupado={ocupado} resolvidas={resolvidas}
              onComando={enviarComando} onRota={(r) => router.push(r)} onContinuar={continuar}
              onConfirmar={confirmar} onCancelar={cancelar} onConfirmarTodos={confirmarTodos} />
          )))}
          {(ocupado || transcrevendo) && <Digitando />}
          <div ref={fimRef} className="h-1" />
        </div>
      </div>

      {/* campo de mensagem (no Nico, só depois de escolher a área e o nome) */}
      <div className={`${ehNico && !quem ? "hidden " : ""}shrink-0 border-t px-2 pt-1.5 backdrop-blur-md`} style={{ background: "var(--wa-barra)", borderColor: "var(--wa-linha)", paddingBottom: "max(8px, env(safe-area-inset-bottom, 0px))" }}>
        <div className="mx-auto w-full max-w-4xl">
          {respondendo && (
            <div className="mx-1 mb-1 flex items-start gap-2 rounded-lg border-l-4 bg-white px-2.5 py-1.5" style={{ borderColor: "var(--wa-verde)" }}>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold" style={{ color: "var(--wa-verde-escuro)" }}>Respondendo a {nomeAssistente}</p>
                <p className="line-clamp-2 text-[14px]" style={{ color: "var(--wa-meta)" }}>{respondendo.texto}</p>
              </div>
              <button type="button" onClick={() => setRespondendo(null)} aria-label="Não responder a esta pergunta" className="grid h-8 w-8 place-items-center rounded-full" style={{ color: "var(--wa-meta)" }}><X size={16} /></button>
            </div>
          )}
          {ouvindo ? (
            <div className="flex items-center gap-2 pb-1">
              <div className="flex min-h-[46px] min-w-0 flex-1 items-center gap-2 rounded-3xl bg-white px-4 text-[16px]">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                <span className="min-w-0 flex-1 truncate" style={{ color: parcial ? "var(--wa-texto)" : "var(--wa-meta)" }}>{parcial || (voz.nome === "gravada" ? "Preparando o microfone…" : "Ouvindo… pode falar")}</span>
              </div>
              <button type="button" onClick={alternarMicrofone} aria-label="Parar e enviar" className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-white shadow" style={{ background: "var(--wa-verde)" }}><Square size={18} fill="currentColor" /></button>
            </div>
          ) : (
            <form onSubmit={submeter} className="flex items-end gap-1 pb-0.5">
              {/* + abre o menu (nota fiscal ou cardápio de concorrente); a câmera abre direto a câmera traseira */}
              <input ref={fotoRef} type="file" accept="image/*,.xml,text/xml,application/xml" className="hidden" aria-hidden="true" tabIndex={-1}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) enviarFoto(f); }} />
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden="true" tabIndex={-1}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) enviarFoto(f); }} />
              <input ref={cardapioRef} type="file" accept="image/*" multiple className="hidden" aria-hidden="true" tabIndex={-1}
                onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; if (fs.length) enviarCardapio(fs); }} />
              <input ref={telaRef} type="file" accept="image/*" multiple className="hidden" aria-hidden="true" tabIndex={-1}
                onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; if (fs.length) enviarCardapio(fs, "vitrine"); }} />
              <input ref={cameraCardapioRef} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden="true" tabIndex={-1}
                onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; if (fs.length) enviarCardapio(fs); }} />
              {!ehNico && (
              <div className="relative shrink-0" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenuAnexo(false); }}
                onKeyDown={(e) => { if (e.key === "Escape") setMenuAnexo(false); }}>
                <button type="button" onClick={() => setMenuAnexo((v) => !v)} disabled={ocupado} aria-label="Anexar nota fiscal ou cardápio de concorrente" aria-expanded={menuAnexo}
                  className="grid h-11 w-10 place-items-center rounded-full disabled:opacity-50" style={{ color: "var(--wa-texto)" }}>
                  <Plus size={28} strokeWidth={1.8} />
                </button>
                {menuAnexo && (
                  <div role="menu" className="absolute bottom-12 left-0 z-20 w-64 overflow-hidden rounded-2xl border bg-white shadow-lg" style={{ borderColor: "var(--wa-linha)" }}>
                    <button type="button" role="menuitem" onClick={() => { setMenuAnexo(false); fotoRef.current?.click(); }}
                      className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-[15px]" style={{ color: "var(--wa-texto)" }}>
                      <Receipt size={20} /> <span>Nota fiscal <span className="block text-[12px]" style={{ color: "var(--wa-meta)" }}>foto da DANFE ou XML</span></span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setMenuAnexo(false); cardapioRef.current?.click(); }}
                      className="flex min-h-[48px] w-full items-center gap-3 border-t px-4 text-left text-[15px]" style={{ color: "var(--wa-texto)", borderColor: "var(--wa-linha)" }}>
                      <Store size={20} /> <span>Cardápio de concorrente <span className="block text-[12px]" style={{ color: "var(--wa-meta)" }}>até {MAX_PRINTS} prints do app</span></span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setMenuAnexo(false); telaRef.current?.click(); }}
                      className="flex min-h-[48px] w-full items-center gap-3 border-t px-4 text-left text-[15px]" style={{ color: "var(--wa-texto)", borderColor: "var(--wa-linha)" }}>
                      <Smartphone size={20} /> <span>Tela da plataforma <span className="block text-[12px]" style={{ color: "var(--wa-meta)" }}>a nossa vitrine no app</span></span>
                    </button>
                  </div>
                )}
              </div>
              )}
              <textarea
                ref={campoRef}
                rows={1}
                value={texto}
                maxLength={500}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submeter(); } }}
                placeholder={respondendo ? "Sua resposta" : ehNico ? "Escreva sua pergunta" : ""}
                aria-label={`Mensagem para o ${nomeAssistente}`}
                className="mb-[3px] block min-h-[38px] min-w-0 flex-1 resize-none rounded-[20px] border bg-white px-3.5 py-[8px] text-[17px] leading-5 outline-none"
                style={{ color: "var(--wa-texto)", borderColor: "var(--wa-linha)" }}
              />
              {texto.trim() || !vozOk || ehNico ? (
                <button type="submit" disabled={!texto.trim() || ocupado} aria-label="Enviar" className="mb-[1px] grid h-11 w-11 shrink-0 place-items-center rounded-full text-white transition active:scale-95 disabled:opacity-60" style={{ background: "var(--wa-verde)" }}>
                  <Send size={19} className="translate-x-px" />
                </button>
              ) : (
                <>
                  {/* o Nico só transmite: foto de nota ou cardápio (que gravam) é do Jhon */}
                  {!ehNico && (
                    <button type="button" onClick={() => (esperandoCardapio() ? cameraCardapioRef : cameraRef).current?.click()} disabled={ocupado} aria-label="Tirar foto da nota fiscal ou do cardápio"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:opacity-50" style={{ color: "var(--wa-texto)" }}>
                      <Camera size={25} strokeWidth={1.8} />
                    </button>
                  )}
                  <button type="button" onClick={alternarMicrofone} disabled={ocupado || transcrevendo} aria-label="Gravar áudio" className="mb-[1px] grid h-11 w-11 shrink-0 place-items-center rounded-full text-white transition active:scale-95 disabled:opacity-60" style={{ background: "var(--wa-verde)" }}>
                    <Mic size={21} />
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
});

const TELA_PADRAO = Object.freeze({ rota: "/dashboard/inteligencia/assistente" });

export default AssistenteHefisto;
