"use client";

// Etapas 3 a 5: equipe, aluguel/decoração/música/outros e dados do cliente.

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, ChevronUp, Search, History } from "lucide-react";
import { AREAS_EQUIPE, CATEGORIAS_EXTRAS, FORMAS_PAGAMENTO, TIPOS_ESPACO, tipoDoEspaco, rotuloDaCategoria, novoId, custoDaPessoa } from "../../../../../lib/evento-orcamento.mjs";
import { rotuloEtapa, normalizarEtapa } from "../../../../../lib/evento-financeiro.mjs";
import { CATEGORIAS_EVENTO } from "../../../../../lib/evento-calendario.mjs";
import { fmtReais } from "../../../../../lib/valor-percentual.mjs";
import { parseNumero } from "../../../../../lib/ficha-calculos.mjs";
import { mascaraTelefone } from "../../../../../lib/mascaras.mjs";
import { supabase } from "../../../../../lib/supabase";
import { Cartao, Acordeao, Campo, Texto, Numero, Selecao, BotaoRemover, BotaoAdicionar, LinhaValor } from "./ui";

const n = (v) => Math.max(0, parseNumero(v));
const qtdDe = (p) => (p.quantidade === "" || p.quantidade === undefined ? 1 : n(p.quantidade));
const inputData = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500";

export function EtapaEquipe({ orc, setOrc, resumo, sugestoesEquipe = [], conflitos = [] }) {
  const mudar = (id, m) => setOrc((o) => ({ ...o, equipe: o.equipe.map((p) => (p.id === id ? { ...p, ...m } : p)) }));
  // Nome digitado igual a alguém de eventos anteriores: completa área, função e valor vazios.
  const mudarNome = (p, nome) => {
    const s = sugestoesEquipe.find((x) => x.nome.toLowerCase() === nome.trim().toLowerCase());
    if (!s) return mudar(p.id, { nome });
    mudar(p.id, { nome: s.nome, funcao: p.funcao || s.funcao, area: p.funcao || p.valor ? p.area : s.area || p.area, modo: p.valor ? p.modo : s.modo, valor: p.valor || s.valor, horas: p.horas || s.horas });
  };
  const porArea = AREAS_EQUIPE.map((a) => {
    const lista = orc.equipe.filter((p) => (p.area || "Outros") === a);
    return { area: a, pessoas: lista.reduce((t, p) => t + qtdDe(p), 0), total: lista.reduce((t, p) => t + custoDaPessoa(p), 0) };
  }).filter((x) => x.pessoas > 0);
  const [aberto, setAberto] = useState(null);
  const adicionar = (area, funcao) => {
    const id = novoId();
    setOrc((o) => ({ ...o, equipe: [...o.equipe, { id, area, funcao, nome: "", quantidade: "1", modo: "diaria", horas: "", valor: "" }] }));
    setAberto(id);
  };
  return (
    <div className="space-y-3">
      {/* Uma coisa por tela (dono, 28/11/2026): total no alto, pessoas em
          linhas curtas; toque na linha para editar. */}
      <section className="grid grid-cols-3 gap-2 text-center">
        {[["Pessoas", String(resumo.pessoasEquipe || 0)], ["Custo", fmtReais(resumo.equipe)], ["Por convidado", resumo.convidados > 0 ? fmtReais(resumo.equipe / resumo.convidados) : "—"]].map(([rot, val]) => (
          <div key={rot} className="min-w-0 rounded-xl border border-hf-border bg-hf-surface p-2"><p className="text-[11px] font-semibold text-hf-muted">{rot}</p><p className="truncate text-sm font-black tabular-nums text-hf-text">{val}</p></div>
        ))}
      </section>
      {conflitos.length > 0 && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>Já escalado(a) em outro evento no mesmo dia: {conflitos.map((c, i) => (
            <span key={i}>{i > 0 ? ", " : ""}<strong>{c.nome}</strong> (<Link href={`/dashboard/reservas-eventos/eventos/${c.eventoId}`} className="underline">{c.evento}</Link>)</span>
          ))}.</span>
        </div>
      )}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {FUNCOES_RAPIDAS.map(([area, funcao]) => (
          <button key={funcao} type="button" onClick={() => adicionar(area, funcao)}
            className="min-h-[40px] shrink-0 rounded-full border border-hf-border bg-hf-surface px-3 text-sm font-semibold text-hf-text">+ {funcao}</button>
        ))}
      </div>
      <datalist id="sugestoes-equipe">{sugestoesEquipe.map((s) => <option key={s.nome} value={s.nome}>{[s.area, s.funcao].filter(Boolean).join(" · ")}</option>)}</datalist>
      {orc.equipe.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-hf-border bg-hf-surface/60 p-4 text-center text-sm text-hf-text-2">Ninguém escalado. Toque numa função acima.</p>
      ) : (
        <ul className="divide-y divide-hf-border rounded-2xl border border-hf-border bg-hf-surface">
          {orc.equipe.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setAberto(aberto === p.id ? null : p.id)} aria-expanded={aberto === p.id} className="flex min-h-[56px] w-full items-center gap-3 px-3 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-hf-text">{qtdDe(p) > 1 ? `${qtdDe(p)} × ` : ""}{p.funcao || "Função"}{p.nome ? ` · ${p.nome}` : ""}</span>
                  <span className={`block truncate text-xs ${parseNumero(p.valor) > 0 ? "text-hf-text-2" : "font-semibold text-hf-warning"}`}>{parseNumero(p.valor) > 0 ? `${p.area || "Outros"} · ${fmtReais(parseNumero(p.valor))} por ${p.modo === "hora" ? `hora × ${p.horas || 0} h` : "diária"}` : "Falta o valor"}</span>
                </span>
                <span className="shrink-0 text-sm font-bold tabular-nums text-hf-text">{fmtReais(custoDaPessoa(p))}</span>
                {aberto === p.id ? <ChevronUp size={16} className="shrink-0 text-hf-muted" /> : <ChevronDown size={16} className="shrink-0 text-hf-muted" />}
              </button>
              {aberto === p.id && (
                <div className="grid grid-cols-2 gap-2 bg-hf-elevated p-3 sm:grid-cols-4">
                  <Campo rotulo="Função"><Texto valor={p.funcao} onChange={(v) => mudar(p.id, { funcao: v })} placeholder="Garçom" /></Campo>
                  <Campo rotulo="Área"><Selecao valor={p.area} onChange={(v) => mudar(p.id, { area: v })} opcoes={AREAS_EQUIPE} /></Campo>
                  <Campo rotulo="Nome" className="col-span-2"><Texto valor={p.nome} onChange={(v) => mudarNome(p, v)} placeholder="Opcional" list="sugestoes-equipe" autoComplete="off" /></Campo>
                  <Campo rotulo="Quantidade"><Numero valor={p.quantidade} onChange={(v) => mudar(p.id, { quantidade: v })} /></Campo>
                  <Campo rotulo="Pago por"><Selecao valor={p.modo || "diaria"} onChange={(v) => mudar(p.id, { modo: v })} opcoes={[["diaria", "Diária"], ["hora", "Hora"]]} /></Campo>
                  {p.modo === "hora" && <Campo rotulo="Horas"><Numero valor={p.horas} onChange={(v) => mudar(p.id, { horas: v })} sufixo="h" /></Campo>}
                  <Campo rotulo={p.modo === "hora" ? "Valor da hora" : "Valor da diária"}><Numero valor={p.valor} onChange={(v) => mudar(p.id, { valor: v })} prefixo="R$" placeholder="0,00" /></Campo>
                  <div className="col-span-2 flex justify-end sm:col-span-4">
                    <BotaoRemover rotulo={`Remover ${p.nome || p.funcao || "pessoa"}`} onClick={() => { setOrc((o) => ({ ...o, equipe: o.equipe.filter((x) => x.id !== p.id) })); setAberto(null); }} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <BotaoAdicionar onClick={() => adicionar("Salão", "")}>Outra função</BotaoAdicionar>
      {porArea.length > 1 && (
        <p className="px-1 text-xs text-hf-text-2">{porArea.map((a) => `${a.area} ${a.pessoas} · ${fmtReais(a.total)}`).join("  |  ")}</p>
      )}
      <ObservacoesEquipe orc={orc} setOrc={setOrc} />
    </div>
  );
}

const FUNCOES_RAPIDAS = [["Salão", "Garçom"], ["Cozinha", "Cozinheiro"], ["Cozinha", "Auxiliar de cozinha"], ["Bar", "Bartender"], ["Salão", "Copeiro"], ["Recepção", "Recepcionista"], ["Limpeza", "Limpeza"], ["Segurança", "Segurança"], ["Coordenação", "Coordenador"]];
const UNIFORMES = ["Preto", "Branco", "Camisa da casa", "Avental", "Social"];
const LEVAR = ["Rechaud", "Louça", "Talheres", "Taças", "Toalhas", "Bandejas", "Gelo", "Caixas térmicas", "Guardanapos", "Extensão"];

/* Observações para a equipe organizadas (pedido do dono, 28/10/2026): chegada,
 * uniforme e o que levar em toques; o resto em texto livre. Tudo fica em
 * orc.obs_equipe_detalhe; obs_equipe continua sendo o texto livre. */
function ObservacoesEquipe({ orc, setOrc }) {
  const d = orc.obs_equipe_detalhe || {};
  const mudar = (m) => setOrc((o) => ({ ...o, obs_equipe_detalhe: { ...(o.obs_equipe_detalhe || {}), ...m } }));
  const alternar = (campo, v) => { const l = d[campo] || []; mudar({ [campo]: l.includes(v) ? l.filter((x) => x !== v) : [...l, v] }); };
  const chip = (ativo) => `h-10 rounded-xl border px-3 text-sm font-bold ${ativo ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"}`;
  return (
    <Acordeao titulo="Observações para a equipe" valor={[d.chegada, (d.uniforme || []).length ? `${(d.uniforme || []).length} uniforme` : null].filter(Boolean).join(" · ") || null}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Chegada da equipe"><input type="time" value={d.chegada || ""} onChange={(e) => mudar({ chegada: e.target.value })} className={inputData} /></Campo>
          <Campo rotulo="Montagem pronta até"><input type="time" value={d.montagem || ""} onChange={(e) => mudar({ montagem: e.target.value })} className={inputData} /></Campo>
          <Campo rotulo="Responsável no local"><Texto valor={d.responsavel || ""} onChange={(v) => mudar({ responsavel: v })} placeholder="Nome e telefone" /></Campo>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-bold text-slate-600">Uniforme</p>
          <div className="flex flex-wrap gap-2">{UNIFORMES.map((u) => <button key={u} type="button" aria-pressed={(d.uniforme || []).includes(u)} onClick={() => alternar("uniforme", u)} className={chip((d.uniforme || []).includes(u))}>{u}</button>)}</div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-bold text-slate-600">Levar para o evento</p>
          <div className="flex flex-wrap gap-2">{LEVAR.map((u) => <button key={u} type="button" aria-pressed={(d.levar || []).includes(u)} onClick={() => alternar("levar", u)} className={chip((d.levar || []).includes(u))}>{u}</button>)}</div>
        </div>
        <Campo rotulo="Outras observações">
          <textarea value={orc.obs_equipe || ""} onChange={(e) => setOrc((o) => ({ ...o, obs_equipe: e.target.value }))} rows={3} placeholder="Ex.: estacionar nos fundos, cliente alérgico a camarão, servir o bolo às 17h."
            className="w-full rounded-xl border border-slate-300 p-3 text-sm font-medium text-slate-900 outline-none focus:border-emerald-500" />
        </Campo>
      </div>
    </Acordeao>
  );
}

export function EtapaExtras({ orc, setOrc, resumo }) {
  const mudar = (id, m) => setOrc((o) => ({ ...o, extras: o.extras.map((x) => (x.id === id ? { ...x, ...m } : x)) }));
  const adicionar = (categoria) => setOrc((o) => ({ ...o, extras: [...o.extras, { id: novoId(), categoria, descricao: "", valor: "" }] }));
  const tipo = tipoDoEspaco(orc);
  const mudarEspaco = (m) => setOrc((o) => ({ ...o, espaco: { tipo: tipoDoEspaco(o), ...(o.espaco || {}), ...m } }));
  const descricoes = {
    aluguel: tipo === "proprio" ? "O que eu gasto com o meu espaço neste evento: limpeza, energia, manutenção. Não aparece para o cliente."
      : tipo === "cliente" ? "Mesas, cadeiras, louça, tendas que eu alugo para levar."
      : "Aluguel do local, mesas, cadeiras, louça, tendas.",
    decoracao: "Flores, painel, arranjos, toalhas, balões, iluminação, montagem.",
    musica: "DJ, banda, som, iluminação de pista.",
    outros: "Fretes, limpeza extra, gelo, brindes, qualquer outro custo.",
  };
  const atual = TIPOS_ESPACO.find((t) => t.id === tipo);
  // Uma coisa por tela (dono, 28/11/2026): onde é o evento, o total e cada
  // tipo de gasto recolhido com o valor ao lado.
  return (
    <div className="space-y-3">
      <section className="grid grid-cols-3 gap-2 text-center">
        {[["Gastos", fmtReais(resumo.extras)], ["Por convidado", resumo.convidados > 0 ? fmtReais(resumo.extras / resumo.convidados) : "—"], ["Aluguel cobrado", resumo.aluguelCobrado > 0 ? fmtReais(resumo.aluguelCobrado) : "—"]].map(([rot, val]) => (
          <div key={rot} className="min-w-0 rounded-xl border border-hf-border bg-hf-surface p-2"><p className="truncate text-[11px] font-semibold text-hf-muted">{rot}</p><p className="truncate text-sm font-black tabular-nums text-hf-text">{val}</p></div>
        ))}
      </section>
      <section className="rounded-2xl border border-hf-border bg-hf-surface p-3">
        <p className="mb-2 text-[15px] font-bold text-hf-text">Onde vai ser?</p>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-hf-elevated p-1" role="radiogroup" aria-label="Onde vai ser o evento">
          {TIPOS_ESPACO.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={tipo === t.id} onClick={() => mudarEspaco({ tipo: t.id })}
              className={`min-h-[44px] rounded-lg px-1 text-[13px] font-semibold leading-tight ${tipo === t.id ? "bg-hf-menu text-white" : "text-hf-text-2"}`}>{t.rotulo}</button>
          ))}
        </div>
        {atual?.ajuda && <p className="mt-2 text-xs text-hf-text-2">{atual.ajuda}</p>}
        {tipo === "proprio" && (
          <div className="mt-3">
            <Campo rotulo="Cobrar do cliente pelo espaço" ajuda="Vazio = já incluso no valor por pessoa.">
              <Numero valor={orc.espaco?.valor_cobrado ?? ""} onChange={(v) => mudarEspaco({ valor_cobrado: v })} prefixo="R$" placeholder="0,00" />
            </Campo>
          </div>
        )}
      </section>
      {CATEGORIAS_EXTRAS.map((c) => {
        const itens = orc.extras.filter((x) => (x.categoria || "outros") === c.id);
        const total = resumo.extrasPorCategoria.find((x) => x.id === c.id)?.valor || 0;
        return (
          <Acordeao key={c.id} titulo={rotuloDaCategoria(c, orc)} valor={total > 0 ? fmtReais(total) : itens.length ? "R$ 0,00" : "—"} aberto={itens.length > 0 && !(total > 0)}>
            <p className="mb-2 text-xs text-hf-text-2">{descricoes[c.id]}</p>
            <ul className="space-y-2">
              {itens.map((x) => (
                <li key={x.id} className="flex items-end gap-2">
                  <Campo rotulo="Descrição" className="min-w-0 flex-1"><Texto valor={x.descricao} onChange={(v) => mudar(x.id, { descricao: v })} placeholder={c.id === "decoracao" ? "Ex.: arranjos de mesa" : rotuloDaCategoria(c, orc)} /></Campo>
                  <Campo rotulo="Valor" className="w-32 shrink-0"><Numero valor={x.valor} onChange={(v) => mudar(x.id, { valor: v })} prefixo="R$" placeholder="0,00" /></Campo>
                  <BotaoRemover rotulo={`Remover ${x.descricao || c.rotulo}`} onClick={() => setOrc((o) => ({ ...o, extras: o.extras.filter((y) => y.id !== x.id) }))} />
                </li>
              ))}
            </ul>
            <div className={itens.length ? "mt-3" : ""}><BotaoAdicionar onClick={() => adicionar(c.id)}>{rotuloDaCategoria(c, orc)}</BotaoAdicionar></div>
          </Acordeao>
        );
      })}
    </div>
  );
}

// Busca no cadastro de clientes (CRM) pelo nome ou pelos últimos dígitos do telefone.
function BuscaCliente({ unidadeAtiva, onEscolher }) {
  const [termo, setTermo] = useState("");
  const [lista, setLista] = useState([]);
  useEffect(() => {
    const t = termo.trim();
    if (t.length < 2 || !unidadeAtiva) { setLista([]); return; }
    let ativo = true;
    const id = setTimeout(async () => {
      const digitos = t.replace(/\D/g, "");
      // No banco a coluna do telefone do cliente é `tel` (com `telefone` a busca falhava e a lista vinha sempre vazia).
      const filtro = digitos.length >= 4 ? `tel.ilike.%${digitos.slice(-4)}%,nome.ilike.%${t}%` : `nome.ilike.%${t}%`;
      const { data, error } = await supabase.from("clientes").select("id, nome, tel").eq("unidade_id", unidadeAtiva).or(filtro).limit(8);
      if (ativo) setLista(error ? [] : (data || []).map((c) => ({ ...c, telefone: c.tel || "" })));
    }, 300);
    return () => { ativo = false; clearTimeout(id); };
  }, [termo, unidadeAtiva]);
  return (
    <div className="relative">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input value={termo} onChange={(e) => setTermo(e.target.value.replace(/[,()%]/g, ""))} placeholder="Buscar no cadastro de clientes (nome ou telefone)"
        aria-label="Buscar no cadastro de clientes"
        className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500" />
      {lista.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          {lista.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => { onEscolher(c); setTermo(""); setLista([]); }} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-emerald-50">
                <span className="truncate text-sm font-bold text-slate-900">{c.nome}</span>
                <span className="shrink-0 text-xs font-semibold text-slate-500">{c.telefone}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EtapaCliente({ orc, setOrc, unidadeAtiva, historico = [] }) {
  const c = orc.cliente;
  const mudar = (m) => setOrc((o) => ({ ...o, cliente: { ...o.cliente, ...m } }));
  return (
    <div className="space-y-3">
      {/* Uma coisa por bloco (dono, 28/11/2026): quem, quando e quantos; o resto recolhido. */}
      <section className="space-y-3 rounded-2xl border border-hf-border bg-hf-surface p-3">
        <p className="text-[15px] font-bold text-hf-text">Cliente</p>
        <BuscaCliente unidadeAtiva={unidadeAtiva} onEscolher={(x) => mudar({ cliente_id: x.id, cliente_nome: x.nome || "", cliente_telefone: mascaraTelefone(x.telefone || "") })} />
        <Campo rotulo="Nome do cliente"><Texto valor={c.cliente_nome} onChange={(v) => mudar({ cliente_nome: v, cliente_id: null })} placeholder="Maria Souza" autoComplete="off" /></Campo>
        <Campo rotulo="WhatsApp (com DDD)"><Texto valor={c.cliente_telefone} onChange={(v) => mudar({ cliente_telefone: mascaraTelefone(v) })} placeholder="(81) 99999-9999" inputMode="tel" autoComplete="off" /></Campo>
        <Campo rotulo="Nome do evento"><Texto valor={c.nome_evento} onChange={(v) => mudar({ nome_evento: v })} placeholder="Aniversário de 30 anos" /></Campo>
      </section>
      <section className="space-y-3 rounded-2xl border border-hf-border bg-hf-surface p-3">
        <p className="text-[15px] font-bold text-hf-text">Quando e quantos</p>
        <Campo rotulo="Data"><input type="date" value={c.data_evento || ""} onChange={(e) => mudar({ data_evento: e.target.value })} className={`${inputData} min-w-0 appearance-none`} /></Campo>
        <div className="grid grid-cols-2 gap-2">
          <Campo rotulo="Pessoas"><Numero valor={c.convidados || ""} onChange={(v) => mudar({ convidados: v })} placeholder="100" /></Campo>
          <Campo rotulo="Destas, crianças"><Numero valor={c.criancas || ""} onChange={(v) => mudar({ criancas: v })} placeholder="0" /></Campo>
          <Campo rotulo="Início"><input type="time" value={c.hora_inicio || ""} onChange={(e) => mudar({ hora_inicio: e.target.value })} className={`${inputData} min-w-0 appearance-none`} /></Campo>
          <Campo rotulo="Término"><input type="time" value={c.hora_fim || ""} onChange={(e) => mudar({ hora_fim: e.target.value })} className={`${inputData} min-w-0 appearance-none`} /></Campo>
        </div>
      </section>
      <Acordeao titulo="Categoria, local e pagamento" valor={[c.categoria, c.forma_pagamento].filter(Boolean).join(" · ") || null}>
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-600">Categoria (uso interno)</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Categoria do evento">
              {CATEGORIAS_EVENTO.map((cat) => (
                <button key={cat} type="button" role="radio" aria-checked={c.categoria === cat} onClick={() => mudar({ categoria: c.categoria === cat ? "" : cat })}
                  className={`h-10 rounded-xl border px-3 text-sm font-bold ${c.categoria === cat ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"}`}>{cat}</button>
              ))}
            </div>
          </div>
          <Campo rotulo="Local"><Texto valor={c.local_evento} onChange={(v) => mudar({ local_evento: v })} placeholder="No restaurante, ou o endereço" /></Campo>
          <Campo rotulo="Forma de pagamento"><Selecao valor={c.forma_pagamento} onChange={(v) => mudar({ forma_pagamento: v })} opcoes={[["", "A combinar"], ...FORMAS_PAGAMENTO.map((f) => [f, f]), ["50% de sinal + 50% no dia", "50% de sinal + 50% no dia"]]} /></Campo>
        </div>
      </Acordeao>
      <Acordeao titulo="Observações para o cliente" valor={c.observacoes ? "preenchido" : null}>
        <textarea value={c.observacoes || ""} onChange={(e) => mudar({ observacoes: e.target.value })} rows={3} placeholder="Ex.: inclui louça e toalhas." aria-label="Observações para o cliente"
          className="w-full rounded-xl border border-slate-300 p-3 text-sm font-medium text-slate-900 outline-none focus:border-emerald-500" />
      </Acordeao>
      {historico.length > 0 && (
        <Cartao titulo={<span className="flex items-center gap-2"><History size={18} className="text-emerald-600" /> Outros eventos deste cliente</span>}>
          <ul className="divide-y divide-slate-100">
            {historico.map((h) => (
              <li key={h.id}>
                <Link href={`/dashboard/reservas-eventos/eventos/${h.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 hover:text-emerald-800">
                  <span className="text-sm font-bold text-slate-900">{h.data ? new Date(`${h.data}T12:00:00`).toLocaleDateString("pt-BR") : "sem data"}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700">{h.nome}</span>
                  <span className="text-xs font-semibold text-slate-500">{rotuloEtapa(normalizarEtapa(h.etapa))}{h.pessoas ? ` · ${h.pessoas} pessoas` : ""}</span>
                  <span className="whitespace-nowrap text-sm font-black tabular-nums text-slate-900">{h.valor > 0 ? fmtReais(h.valor) : "—"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </div>
  );
}
