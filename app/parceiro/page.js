"use client";

// Aplicativo do parceiro (dono, 28/11/2026): login e senha gerados no cadastro
// da parceria. O parceiro vê o próprio código e QR Code, reserva vagas ("tenho
// 20 vagas… eles vão apertando quantas querem e já vai diminuindo… não temos
// mais reservas para hoje") e acompanha quanto trouxe e quanto ganhou no dia,
// semana, mês e ano. Tudo passa pelas funções parc_portal_* (PARC-2): ele nunca
// lê as tabelas do restaurante direto. A conta do ganho é a mesma da equipe
// (resumoDoParceiro, testada).

import { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Minus, Plus } from "lucide-react";
import { supabase, isSupabaseReady } from "../lib/supabase";
import LogoHefisto from "../components/layout/LogoHefisto";
import { HORARIOS, resumoDoParceiro, rotuloDe, rotuloModalidade, situacaoDaVaga } from "../lib/parcerias.mjs";

const DOMINIO = "parceiros.hefisto.app";
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hojeBR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const somar = (dia, n) => { const [a, m, d] = dia.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };
const diaLongo = (d, hoje) => (d === hoje ? "Hoje" : d === somar(hoje, 1) ? "Amanhã" : new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }));
const input = "w-full min-h-[48px] rounded-xl border border-hf-border bg-hf-surface px-3 text-base text-hf-text outline-none focus:border-hf-accent";
const botao = "min-h-[48px] rounded-xl bg-hf-menu px-4 text-base font-bold text-white disabled:opacity-50";
const erroAmigavel = (m) => String(m || "").slice(0, 160) || "Não deu certo. Tente de novo.";

function Entrar({ onEntrou }) {
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function entrar(e) {
    e.preventDefault(); setErro(""); setOcupado(true);
    const l = login.trim().toLowerCase().replace(/\s/g, "");
    const { error } = await supabase.auth.signInWithPassword({ email: l.includes("@") ? l : `${l}@${DOMINIO}`, password: senha });
    setOcupado(false);
    if (error) return setErro("Login ou senha incorretos.");
    onEntrou();
  }
  return (
    <form onSubmit={entrar} className="mx-auto w-full max-w-sm space-y-4 rounded-2xl border border-hf-border bg-hf-surface p-5">
      <div><h1 className="text-xl font-bold">Parceiros</h1><p className="text-sm text-hf-text-2">Entre com o login e a senha que o restaurante enviou.</p></div>
      <label className="block text-sm font-medium text-hf-text-2">Login<input className={`${input} mt-1`} value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" /></label>
      <label className="block text-sm font-medium text-hf-text-2">Senha<input className={`${input} mt-1`} type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" /></label>
      {erro && <p className="text-sm font-semibold text-hf-danger">{erro}</p>}
      <button type="submit" disabled={ocupado} className={`${botao} w-full`}>{ocupado ? "Entrando…" : "Entrar"}</button>
      <p className="text-xs text-hf-muted">Esqueceu a senha? Peça uma nova ao restaurante.</p>
    </form>
  );
}

function Reservar({ hoje, onReservou }) {
  const [vagas, setVagas] = useState(null);
  const [qtd, setQtd] = useState({});
  const [msg, setMsg] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc("parc_portal_vagas", { p_de: hoje, p_ate: somar(hoje, 14) });
    setVagas(error ? [] : data || []);
  }, [hoje]);
  useEffect(() => { carregar(); }, [carregar]);
  const porDia = useMemo(() => {
    const m = new Map();
    for (const v of vagas || []) { if (!m.has(v.data)) m.set(v.data, []); m.get(v.data).push(v); }
    return [...m.entries()];
  }, [vagas]);
  async function reservar(v) {
    const n = v.n || qtd[v.id] || 1;
    setOcupado(v.id); setMsg(null);
    const { error } = await supabase.rpc("parc_portal_reservar", { p_vaga_id: v.id, p_pessoas: n, p_observacao: null });
    setOcupado(null);
    if (error) { setMsg({ erro: true, texto: erroAmigavel(error.message) }); carregar(); return; }
    setMsg({ texto: `Reserva feita: ${n} ${n === 1 ? "pessoa" : "pessoas"} · ${diaLongo(v.data, hoje)} · ${rotuloDe(HORARIOS, v.refeicao)}.` });
    setQtd((q) => ({ ...q, [v.id]: 1 }));
    carregar(); onReservou();
  }
  if (vagas === null) return <p className="text-sm text-hf-muted">Carregando vagas…</p>;
  if (!porDia.length) return <p className="rounded-2xl border border-hf-border bg-hf-surface p-4 text-sm text-hf-text-2">Nenhuma vaga aberta nos próximos dias. O restaurante abre as vagas e elas aparecem aqui.</p>;
  return (
    <section className="space-y-3">
      {msg && <p className={`rounded-xl p-3 text-sm font-semibold ${msg.erro ? "bg-hf-danger/10 text-hf-danger" : "bg-hf-success/10 text-hf-success"}`}>{msg.texto}</p>}
      {porDia.map(([d, lista]) => (
        <div key={d} className="rounded-2xl border border-hf-border bg-hf-surface p-4">
          <p className="text-base font-bold capitalize">{diaLongo(d, hoje)}</p>
          <ul className="mt-2 space-y-3">
            {lista.map((v) => {
              const sit = situacaoDaVaga(v);
              const n = Math.min(qtd[v.id] || 1, Math.max(1, sit.restantes));
              return (
                <li key={v.id} className="rounded-xl bg-hf-elevated p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{rotuloDe(HORARIOS, v.refeicao)}</span>
                    <span className={`text-sm font-bold ${sit.esgotada ? "text-hf-danger" : "text-hf-text"}`}>{sit.texto}</span>
                  </div>
                  {sit.total > 0 && <div className="mt-2 h-2 overflow-hidden rounded-full bg-hf-border"><div className={`h-full ${sit.esgotada ? "bg-hf-danger" : "bg-hf-menu"}`} style={{ width: `${Math.round((sit.reservadas / sit.total) * 100)}%` }} /></div>}
                  {!sit.esgotada && (
                    <div className="mt-3 flex items-center gap-2">
                      <button type="button" aria-label="Menos" onClick={() => setQtd((q) => ({ ...q, [v.id]: Math.max(1, n - 1) }))} className="grid h-12 w-12 place-items-center rounded-xl border border-hf-border bg-hf-surface"><Minus size={18} /></button>
                      <span className="w-12 text-center text-xl font-black tabular-nums" aria-live="polite">{n}</span>
                      <button type="button" aria-label="Mais" onClick={() => setQtd((q) => ({ ...q, [v.id]: Math.min(sit.restantes, n + 1) }))} className="grid h-12 w-12 place-items-center rounded-xl border border-hf-border bg-hf-surface"><Plus size={18} /></button>
                      <button type="button" disabled={ocupado === v.id} onClick={() => reservar({ ...v, n })} className={`${botao} flex-1`}>{ocupado === v.id ? "Reservando…" : "Reservar"}</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Periodo({ rotulo, p }) {
  return (
    <div className="rounded-xl border border-hf-border bg-hf-surface p-3">
      <p className="text-xs font-semibold text-hf-muted">{rotulo}</p>
      <p className="text-lg font-black tabular-nums">{brl(p.ganho)}</p>
      <p className="text-xs text-hf-text-2">{p.pessoas} pessoas trazidas</p>
    </div>
  );
}

function Portal({ eu, onSair }) {
  const hoje = hojeBR();
  const [aba, setAba] = useState("reservar");
  const [visitas, setVisitas] = useState(null);
  const [reservas, setReservas] = useState(null);
  const [msg, setMsg] = useState(null);
  const carregar = useCallback(async () => {
    const [v, a] = await Promise.all([supabase.rpc("parc_portal_visitas"), supabase.rpc("parc_portal_agendamentos")]);
    setVisitas(v.data || []); setReservas(a.data || []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const resumo = useMemo(() => resumoDoParceiro({ parceria: eu, indicacoes: visitas || [], agendamentos: reservas || [], hoje }), [eu, visitas, reservas, hoje]);
  const proximas = (reservas || []).filter((r) => r.data >= hoje && r.status !== "cancelado").sort((a, b) => a.data.localeCompare(b.data));
  async function cancelar(r) {
    if (!window.confirm(`Cancelar a reserva de ${r.pessoas_previstas} pessoas (${diaLongo(r.data, hoje)})?`)) return;
    const { error } = await supabase.rpc("parc_portal_cancelar", { p_agendamento_id: r.id });
    setMsg(error ? erroAmigavel(error.message) : "Reserva cancelada.");
    carregar();
  }
  const ganha = ["percentual", "refeicao_percentual", "por_pessoa"].includes(eu.modalidade);
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-hf-border bg-hf-surface p-4">
        <div className="shrink-0 rounded-xl border border-hf-border bg-white p-2"><QRCodeSVG value={eu.codigo} size={84} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold">Olá, {eu.apelido || eu.nome}</p>
          <p className="text-sm text-hf-text-2">Seu código: <b className="tracking-wider text-hf-text">{eu.codigo}</b></p>
          <p className="text-xs text-hf-muted">{eu.modalidade === "por_pessoa" && eu.valor_por_pessoa != null ? `${brl(eu.valor_por_pessoa)} por pessoa` : `${rotuloModalidade(eu.modalidade)}${["percentual", "refeicao_percentual"].includes(eu.modalidade) && eu.percentual != null ? ` · ${Number(eu.percentual).toLocaleString("pt-BR")}%` : ""}`}</p>
        </div>
        <button type="button" onClick={onSair} className="min-h-[44px] shrink-0 px-2 text-sm font-semibold text-hf-text-2 underline">Sair</button>
      </div>
      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-hf-elevated p-1" aria-label="Áreas">
        {[["reservar", "Reservar"], ["reservas", "Minhas reservas"], ["ganhos", ganha ? "Meus ganhos" : "Meu histórico"], ["conta", "Conta"]].map(([id, r]) => (
          <button key={id} type="button" onClick={() => setAba(id)} aria-current={aba === id ? "page" : undefined} className={`min-h-[44px] flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${aba === id ? "bg-hf-surface shadow-sm" : "text-hf-text-2"}`}>{r}</button>
        ))}
      </nav>
      {msg && <p className="rounded-xl bg-hf-elevated p-3 text-sm">{msg}</p>}
      {aba === "reservar" && <Reservar hoje={hoje} onReservou={carregar} />}
      {aba === "reservas" && (
        <section className="space-y-3">
          {reservas === null ? <p className="text-sm text-hf-muted">Carregando…</p> : !proximas.length ? <p className="text-sm text-hf-text-2">Nenhuma reserva marcada.</p> : proximas.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-2xl border border-hf-border bg-hf-surface p-4">
              <div className="min-w-0 flex-1">
                <p className="text-base font-bold capitalize">{diaLongo(r.data, hoje)}{r.refeicao ? ` · ${rotuloDe(HORARIOS, r.refeicao)}` : ""}</p>
                <p className="text-sm text-hf-text-2">{r.pessoas_previstas} pessoas</p>
              </div>
              {r.pessoas_vieram == null && <button type="button" onClick={() => cancelar(r)} className="min-h-[48px] rounded-xl border border-hf-border px-4 text-sm font-semibold">Cancelar</button>}
            </div>))}
          {resumo.agendamentos.conferidos > 0 && <p className="text-sm text-hf-text-2">Você reservou para {resumo.agendamentos.previstas} pessoas e vieram {resumo.agendamentos.vieram}.</p>}
        </section>
      )}
      {aba === "ganhos" && (
        <section className="space-y-3">
          {visitas === null ? <p className="text-sm text-hf-muted">Carregando…</p> : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Periodo rotulo="Hoje" p={resumo.periodos.hoje} /><Periodo rotulo="Semana" p={resumo.periodos.semana} />
                <Periodo rotulo="Mês" p={resumo.periodos.mes} /><Periodo rotulo="Ano" p={resumo.periodos.ano} />
              </div>
              {ganha && <div className="flex items-center justify-between rounded-xl bg-hf-elevated p-3 text-sm"><span className="text-hf-text-2">A receber</span><b className="tabular-nums">{brl(resumo.aPagar)}</b></div>}
              <div className="rounded-2xl border border-hf-border bg-hf-surface p-4">
                <h2 className="text-sm font-bold">Histórico</h2>
                {resumo.historico.length ? (
                  <ul className="mt-1 divide-y divide-hf-border text-sm">
                    {resumo.historico.slice(0, 60).map((h) => (
                      <li key={h.id} className="flex items-center justify-between gap-2 py-2">
                        <span>{new Date(`${h.data}T12:00:00`).toLocaleDateString("pt-BR")} · {h.pessoas} pessoas</span>
                        <span className="text-right">{h.ganho > 0 ? <><b>{brl(h.ganho)}</b><span className="block text-xs text-hf-muted">{h.pago ? "Pago" : "A receber"}</span></> : <span className="text-hf-muted">—</span>}</span>
                      </li>))}
                  </ul>
                ) : <p className="mt-1 text-sm text-hf-text-2">Ainda não há visitas lançadas pelo restaurante.</p>}
              </div>
              <p className="text-xs text-hf-muted">Valores lançados pelo restaurante quando seus clientes vêm.</p>
            </>
          )}
        </section>
      )}
      {aba === "conta" && <Conta />}
    </div>
  );
}

function Conta() {
  const [s1, setS1] = useState(""); const [s2, setS2] = useState(""); const [msg, setMsg] = useState(null);
  async function trocar() {
    if (s1.length < 8) return setMsg("A senha precisa ter pelo menos 8 caracteres.");
    if (s1 !== s2) return setMsg("As duas senhas não são iguais.");
    const { error } = await supabase.auth.updateUser({ password: s1 });
    setMsg(error ? "Não consegui trocar a senha." : "Senha trocada."); if (!error) { setS1(""); setS2(""); }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-hf-border bg-hf-surface p-4">
      <label className="block text-sm font-medium text-hf-text-2">Nova senha<input className={`${input} mt-1`} type="password" value={s1} onChange={(e) => setS1(e.target.value)} autoComplete="new-password" /></label>
      <label className="block text-sm font-medium text-hf-text-2">Repita a nova senha<input className={`${input} mt-1`} type="password" value={s2} onChange={(e) => setS2(e.target.value)} autoComplete="new-password" /></label>
      {msg && <p className="text-sm font-semibold">{msg}</p>}
      <button type="button" onClick={trocar} className={botao}>Trocar senha</button>
    </section>
  );
}

export default function AplicativoDoParceiro() {
  const [estado, setEstado] = useState({ carregando: true, eu: null });
  const verificar = useCallback(async () => {
    if (!isSupabaseReady()) return setEstado({ carregando: false, eu: null });
    const { data: s } = await supabase.auth.getSession();
    if (!s?.session) return setEstado({ carregando: false, eu: null });
    const { data } = await supabase.rpc("parc_portal_eu");
    setEstado({ carregando: false, eu: data || null, outroLogin: !data });
  }, []);
  useEffect(() => { verificar(); }, [verificar]);
  const sair = async () => { await supabase.auth.signOut(); setEstado({ carregando: false, eu: null }); };
  return (
    <main className="min-h-screen bg-hf-bg px-4 py-6 text-hf-text">
      <div className="mx-auto mb-5 flex w-full max-w-2xl items-center gap-2"><LogoHefisto className="h-8 w-8" /><span className="text-sm font-semibold text-hf-text-2">Parceiros</span></div>
      {estado.carregando ? <p className="text-center text-sm text-hf-muted">Abrindo…</p>
        : estado.eu ? <Portal eu={estado.eu} onSair={sair} />
        : <>
            {estado.outroLogin && <p className="mx-auto mb-3 max-w-sm rounded-xl bg-hf-elevated p-3 text-sm">Este login não é de parceiro. <button type="button" onClick={sair} className="font-semibold underline">Sair e entrar como parceiro</button></p>}
            <Entrar onEntrou={verificar} />
          </>}
    </main>
  );
}
