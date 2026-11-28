"use client";

// PARCERIAS (pedido do dono, 28/11/2026): pessoas e empresas que trazem
// clientes. Cadastro, código e QR Code, como a parceria funciona, agendamentos
// (previsto × quem veio), visitas com a venda gerada e o que o parceiro ganha
// no dia, semana, mês e ano. Contas em app/lib/parcerias.mjs (testado).
// Login do parceiro: fase 2, com aprovação própria.

import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, ChevronRight, Loader2, Search, UserPlus, X } from "lucide-react";
import CabecalhoTela from "../../components/ui/CabecalhoTela";
import CampoDecimal from "../../components/CampoDecimal";
import { useERP } from "../../context/ERPContext";
import { hasPermission } from "../../lib/permissions-catalog.mjs";
import { CATEGORIAS_PADRAO, MODALIDADES, ONDE, ROTULO_SITUACAO, TIPOS, gerarCodigo, ganhoDaIndicacao, resumoDoParceiro, rotuloModalidade, situacaoDoAgendamento, validarParceria } from "../../lib/parcerias.mjs";
import { agendar, cancelarVisita, conferirAgendamento, fetchParcerias, marcarVisitaPaga, registrarVisita, salvarParceria } from "../../lib/parcerias-dados";

const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hojeIso = () => new Date().toLocaleDateString("sv-SE");
const dataBR = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "—");
const input = "min-h-[48px] w-full rounded-xl border border-hf-border bg-hf-bg px-3 text-base text-hf-text outline-none focus:border-hf-accent";

function Campo({ rotulo, erro, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-hf-text-2">{rotulo}</span>
      <div className="mt-1">{children}</div>
      {erro ? <span className="mt-1 block text-xs font-semibold text-hf-danger">{erro}</span> : null}
    </label>
  );
}

function Folha({ titulo, onFechar, children, rodape }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4" onClick={onFechar}>
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-hf-surface shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-hf-border p-4">
          <h2 className="text-lg font-bold text-hf-text">{titulo}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-11 w-11 place-items-center rounded-full text-hf-text-2"><X size={20} /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">{children}</div>
        {rodape ? <div className="border-t border-hf-border p-4">{rodape}</div> : null}
      </div>
    </div>
  );
}

const vazio = { tipo: "pessoa", categoria: "Pessoas", nome: "", codigo: "", modalidade: "percentual", percentual: "10", valor_por_pessoa: "", beneficio: "", onde: "todos",
  contato_nome: "", telefone: "", email: "", documento: "", chave_pix: "", endereco: "", observacoes: "", ativo: true };

function FormParceiro({ inicial, codigos, categorias, onSalvar, onFechar }) {
  const [f, setF] = useState(() => ({ ...vazio, ...inicial, percentual: inicial?.percentual ?? vazio.percentual, valor_por_pessoa: inicial?.valor_por_pessoa ?? "" }));
  const [erros, setErros] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [novaCat, setNovaCat] = useState(false);
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const codigoAuto = !inicial?.id;
  useEffect(() => { if (codigoAuto) setF((x) => ({ ...x, codigo: gerarCodigo(x.nome, codigos) })); }, [f.nome, codigoAuto]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = async () => {
    const dados = { ...f, codigo: String(f.codigo || "").toUpperCase(), percentual: f.percentual === "" ? null : Number(f.percentual), valor_por_pessoa: f.valor_por_pessoa === "" ? null : Number(f.valor_por_pessoa) };
    const e = validarParceria(dados);
    setErros(e);
    if (Object.keys(e).length) return;
    setSalvando(true);
    const r = await onSalvar(dados);
    setSalvando(false);
    if (r?.error) setErros({ geral: r.error });
  };
  const comPct = ["percentual", "refeicao_percentual"].includes(f.modalidade);
  return (
    <Folha titulo={inicial?.id ? "Editar parceiro" : "Novo parceiro"} onFechar={onFechar}
      rodape={<button type="button" onClick={salvar} disabled={salvando} className="min-h-[48px] w-full rounded-xl bg-hf-menu font-bold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Salvar parceiro"}</button>}>
      {erros.geral && <p className="rounded-xl bg-hf-danger/10 p-3 text-sm text-hf-danger">{erros.geral}</p>}
      <div className="grid grid-cols-2 gap-2">
        {TIPOS.map((t) => (
          <button key={t.id} type="button" onClick={() => setF((x) => ({ ...x, tipo: t.id, categoria: t.id === "empresa" && x.categoria === "Pessoas" ? "Pousadas" : x.categoria }))}
            className={`min-h-[48px] rounded-xl border font-semibold ${f.tipo === t.id ? "border-transparent bg-hf-menu text-white" : "border-hf-border text-hf-text"}`}>{t.rotulo}</button>
        ))}
      </div>
      <Campo rotulo={f.tipo === "empresa" ? "Nome da empresa" : "Nome completo"} erro={erros.nome}><input className={input} value={f.nome} onChange={muda("nome")} placeholder={f.tipo === "empresa" ? "Ex.: Pousada Sol" : "Ex.: João da Silva"} /></Campo>
      <Campo rotulo="Categoria">
        {novaCat ? (
          <input autoFocus className={input} value={f.categoria} onChange={muda("categoria")} placeholder="Nome da nova categoria" />
        ) : (
          <select className={input} value={f.categoria} onChange={(e) => (e.target.value === "__nova" ? (setNovaCat(true), setF((x) => ({ ...x, categoria: "" }))) : muda("categoria")(e))}>
            {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value="__nova">+ Nova categoria</option>
          </select>
        )}
      </Campo>
      <Campo rotulo="Como a parceria funciona" erro={erros.modalidade}>
        <select className={input} value={f.modalidade} onChange={muda("modalidade")}>{MODALIDADES.map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}</select>
        <span className="mt-1 block text-xs text-hf-muted">{MODALIDADES.find((m) => m.id === f.modalidade)?.ajuda}</span>
      </Campo>
      {comPct && <Campo rotulo="Porcentagem das vendas (%)" erro={erros.percentual}><CampoDecimal className={input} value={f.percentual} onChange={muda("percentual")} placeholder="10" /></Campo>}
      {f.modalidade === "por_pessoa" && <Campo rotulo="Valor por pessoa (R$)" erro={erros.valor_por_pessoa}><CampoDecimal className={input} value={f.valor_por_pessoa} onChange={muda("valor_por_pessoa")} placeholder="20,00" /></Campo>}
      {["beneficio_cliente", "refeicao", "refeicao_percentual"].includes(f.modalidade) && (
        <Campo rotulo={f.modalidade === "beneficio_cliente" ? "O que o cliente ganha" : "Refeição combinada"}><input className={input} value={f.beneficio || ""} onChange={muda("beneficio")} placeholder={f.modalidade === "beneficio_cliente" ? "Ex.: sobremesa" : "Ex.: prato executivo"} /></Campo>
      )}
      <Campo rotulo="Vale para"><select className={input} value={f.onde} onChange={muda("onde")}>{ONDE.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}</select></Campo>
      <Campo rotulo="Código" erro={erros.codigo}><input className={`${input} uppercase`} value={f.codigo} onChange={(e) => setF((x) => ({ ...x, codigo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16) }))} /></Campo>
      <details className="rounded-xl border border-hf-border p-3">
        <summary className="cursor-pointer text-sm font-semibold text-hf-text">Dados de contato e pagamento</summary>
        <div className="mt-3 space-y-3">
          {f.tipo === "empresa" && <Campo rotulo="Pessoa de contato"><input className={input} value={f.contato_nome || ""} onChange={muda("contato_nome")} /></Campo>}
          <Campo rotulo="Telefone / WhatsApp"><input className={input} inputMode="tel" value={f.telefone || ""} onChange={muda("telefone")} /></Campo>
          <Campo rotulo="E-mail"><input className={input} inputMode="email" value={f.email || ""} onChange={muda("email")} /></Campo>
          <Campo rotulo={f.tipo === "empresa" ? "CNPJ" : "CPF"}><input className={input} inputMode="numeric" value={f.documento || ""} onChange={muda("documento")} /></Campo>
          <Campo rotulo="Chave Pix"><input className={input} value={f.chave_pix || ""} onChange={muda("chave_pix")} /></Campo>
          <Campo rotulo="Endereço"><input className={input} value={f.endereco || ""} onChange={muda("endereco")} /></Campo>
          <Campo rotulo="Observações"><textarea className={`${input} min-h-[88px] py-2`} value={f.observacoes || ""} onChange={muda("observacoes")} placeholder="Ex.: deixamos panfletos na recepção" /></Campo>
        </div>
      </details>
      {inicial?.id && (
        <label className="flex min-h-[44px] items-center gap-3 text-sm text-hf-text"><input type="checkbox" className="h-5 w-5" checked={f.ativo !== false} onChange={(e) => setF((x) => ({ ...x, ativo: e.target.checked }))} /> Parceria ativa</label>
      )}
    </Folha>
  );
}

function FormVisita({ parceiro, pendentes, onSalvar, onFechar }) {
  const [v, setV] = useState({ data: hojeIso(), pessoas: "", valor_vendas: "", valor_refeicao: "", negocio: parceiro.onde && parceiro.onde !== "todos" ? parceiro.onde : "restaurante", agendamento_id: "", pago: false });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const g = ganhoDaIndicacao(parceiro, v);
  const comRefeicao = ["refeicao", "refeicao_percentual"].includes(parceiro.modalidade);
  const salvar = async () => {
    if (!(Number(v.pessoas) > 0)) { setErro("Informe quantas pessoas vieram."); return; }
    setSalvando(true);
    const r = await onSalvar(v);
    setSalvando(false);
    if (r?.error) setErro(r.error);
  };
  return (
    <Folha titulo={`Visita · ${parceiro.nome}`} onFechar={onFechar}
      rodape={<button type="button" onClick={salvar} disabled={salvando} className="min-h-[48px] w-full rounded-xl bg-hf-menu font-bold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Registrar visita"}</button>}>
      {erro && <p className="rounded-xl bg-hf-danger/10 p-3 text-sm text-hf-danger">{erro}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Campo rotulo="Data"><input type="date" className={input} value={v.data} onChange={(e) => setV({ ...v, data: e.target.value })} /></Campo>
        <Campo rotulo="Pessoas que vieram"><input inputMode="numeric" className={input} value={v.pessoas} onChange={(e) => setV({ ...v, pessoas: e.target.value.replace(/\D/g, "") })} placeholder="0" /></Campo>
      </div>
      <Campo rotulo="Quanto elas consumiram (R$)"><CampoDecimal className={input} value={v.valor_vendas} onChange={(e) => setV({ ...v, valor_vendas: e.target.value })} placeholder="0,00" /></Campo>
      {comRefeicao && <Campo rotulo="Custo da refeição dada ao parceiro (R$)"><CampoDecimal className={input} value={v.valor_refeicao} onChange={(e) => setV({ ...v, valor_refeicao: e.target.value })} placeholder="0,00" /></Campo>}
      <Campo rotulo="Onde"><select className={input} value={v.negocio} onChange={(e) => setV({ ...v, negocio: e.target.value })}>{ONDE.filter((o) => o.id !== "todos").map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}</select></Campo>
      {pendentes.length > 0 && (
        <Campo rotulo="Era de um agendamento?">
          <select className={input} value={v.agendamento_id} onChange={(e) => setV({ ...v, agendamento_id: e.target.value })}>
            <option value="">Não</option>
            {pendentes.map((a) => <option key={a.id} value={a.id}>{dataBR(a.data)} · {a.pessoas_previstas} pessoas</option>)}
          </select>
        </Campo>
      )}
      <div className="rounded-xl bg-hf-elevated p-3 text-sm text-hf-text">
        {g.dinheiro > 0 ? <>O parceiro ganha <b>{brl(g.dinheiro)}</b>.</> : "Nesta parceria o parceiro não recebe dinheiro."}
        {g.refeicao > 0 ? <> A refeição custa {brl(g.refeicao)} para a casa.</> : null}
      </div>
      {g.dinheiro > 0 && <label className="flex min-h-[44px] items-center gap-3 text-sm text-hf-text"><input type="checkbox" className="h-5 w-5" checked={v.pago} onChange={(e) => setV({ ...v, pago: e.target.checked })} /> Já paguei o parceiro</label>}
    </Folha>
  );
}

function FormAgendamento({ parceiro, onSalvar, onFechar }) {
  const [a, setA] = useState({ data: hojeIso(), pessoas_previstas: "", observacao: "" });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const salvar = async () => {
    if (!(Number(a.pessoas_previstas) > 0)) { setErro("Informe quantas pessoas ele vai trazer."); return; }
    setSalvando(true);
    const r = await onSalvar(a);
    setSalvando(false);
    if (r?.error) setErro(r.error);
  };
  return (
    <Folha titulo={`Agendar · ${parceiro.nome}`} onFechar={onFechar}
      rodape={<button type="button" onClick={salvar} disabled={salvando} className="min-h-[48px] w-full rounded-xl bg-hf-menu font-bold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Agendar"}</button>}>
      {erro && <p className="rounded-xl bg-hf-danger/10 p-3 text-sm text-hf-danger">{erro}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Campo rotulo="Dia"><input type="date" className={input} value={a.data} onChange={(e) => setA({ ...a, data: e.target.value })} /></Campo>
        <Campo rotulo="Pessoas"><input inputMode="numeric" className={input} value={a.pessoas_previstas} onChange={(e) => setA({ ...a, pessoas_previstas: e.target.value.replace(/\D/g, "") })} placeholder="30" /></Campo>
      </div>
      <Campo rotulo="Observação"><input className={input} value={a.observacao} onChange={(e) => setA({ ...a, observacao: e.target.value })} placeholder="Ex.: grupo da excursão" /></Campo>
    </Folha>
  );
}

function Periodo({ rotulo, p }) {
  return (
    <div className="rounded-xl border border-hf-border bg-hf-surface p-2">
      <p className="text-[11px] font-semibold text-hf-muted">{rotulo}</p>
      <p className="text-sm font-black tabular-nums text-hf-text">{brl(p.ganho)}</p>
      <p className="text-[11px] text-hf-text-2">{p.pessoas} pessoas · {brl(p.vendas)}</p>
    </div>
  );
}

function DetalheParceiro({ parceiro, resumo, podeEditar, onEditar, onVisita, onAgendar, onPago, onConferir, onCancelarVisita, onFechar }) {
  const [conferindo, setConferindo] = useState({});
  const pendentes = resumo.agendamentos.proximos;
  return (
    <Folha titulo={parceiro.nome} onFechar={onFechar}>
      <div className="flex items-start gap-3">
        <div className="shrink-0 rounded-xl border border-hf-border bg-white p-2"><QRCodeSVG value={parceiro.codigo} size={96} /></div>
        <div className="min-w-0 text-sm">
          <p className="text-xs text-hf-muted">Código</p>
          <p className="text-xl font-black tracking-wider text-hf-text">{parceiro.codigo}</p>
          <p className="mt-1 text-hf-text-2">{parceiro.categoria} · {rotuloModalidade(parceiro.modalidade)}{["percentual", "refeicao_percentual"].includes(parceiro.modalidade) ? ` (${Number(parceiro.percentual).toLocaleString("pt-BR")}%)` : parceiro.modalidade === "por_pessoa" ? ` (${brl(parceiro.valor_por_pessoa)})` : ""}</p>
          {parceiro.beneficio && <p className="text-hf-text-2">{parceiro.beneficio}</p>}
          {!parceiro.ativo && <p className="font-semibold text-hf-warning">Parceria desativada</p>}
        </div>
      </div>
      {podeEditar && (
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={onVisita} className="min-h-[48px] rounded-xl bg-hf-menu text-sm font-bold text-white">Visita</button>
          <button type="button" onClick={onAgendar} className="min-h-[48px] rounded-xl border border-hf-border text-sm font-bold text-hf-text">Agendar</button>
          <button type="button" onClick={onEditar} className="min-h-[48px] rounded-xl border border-hf-border text-sm font-bold text-hf-text">Editar</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Periodo rotulo="Hoje" p={resumo.periodos.hoje} />
        <Periodo rotulo="Semana" p={resumo.periodos.semana} />
        <Periodo rotulo="Mês" p={resumo.periodos.mes} />
        <Periodo rotulo="Ano" p={resumo.periodos.ano} />
      </div>
      <div className="flex items-center justify-between rounded-xl bg-hf-elevated p-3 text-sm">
        <span className="text-hf-text-2">A pagar</span><b className="tabular-nums text-hf-text">{brl(resumo.aPagar)}</b>
      </div>
      {resumo.agendamentos.conferidos > 0 && (
        <p className="text-sm text-hf-text-2">Agendou {resumo.agendamentos.previstas} pessoas e trouxe {resumo.agendamentos.vieram} ({resumo.agendamentos.comparecimentoPct}% de comparecimento).</p>
      )}
      {pendentes.length > 0 && (
        <section>
          <h3 className="text-sm font-bold text-hf-text">Agendamentos</h3>
          <ul className="mt-1 divide-y divide-hf-border">
            {pendentes.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 text-hf-text">{dataBR(a.data)} · {a.pessoas_previstas} pessoas</span>
                {podeEditar && (conferindo[a.id] !== undefined ? (
                  <>
                    <input autoFocus inputMode="numeric" value={conferindo[a.id]} onChange={(e) => setConferindo((c) => ({ ...c, [a.id]: e.target.value.replace(/\D/g, "") }))} placeholder="vieram" className="h-10 w-20 rounded-lg border border-hf-border px-2 text-right text-[16px]" />
                    <button type="button" onClick={() => onConferir(a.id, conferindo[a.id])} className="grid h-10 w-10 place-items-center rounded-lg bg-hf-menu text-white" aria-label="Salvar"><Check size={16} /></button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => setConferindo((c) => ({ ...c, [a.id]: "" }))} className="min-h-[40px] rounded-lg border border-hf-border px-3 text-xs font-bold">Quantos vieram?</button>
                    <button type="button" onClick={() => onConferir(a.id, null, "cancelado")} className="min-h-[40px] px-2 text-xs font-semibold text-hf-text-2 underline">cancelar</button>
                  </>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="text-sm font-bold text-hf-text">Histórico</h3>
        {resumo.historico.length ? (
          <ul className="mt-1 divide-y divide-hf-border">
            {resumo.historico.slice(0, 30).map((h) => (
              <li key={h.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block text-hf-text">{dataBR(h.data)} · {h.pessoas} pessoas · {brl(h.valor_vendas)}</span>
                  <span className="block text-xs text-hf-muted">{h.negocio}{h.ganho > 0 ? ` · ganhou ${brl(h.ganho)}` : ""}{h.refeicao > 0 ? ` · refeição ${brl(h.refeicao)}` : ""}</span>
                </span>
                {h.ganho > 0 && podeEditar && (
                  <button type="button" onClick={() => onPago(h.id, !h.pago)} className={`min-h-[40px] shrink-0 rounded-lg px-3 text-xs font-bold ${h.pago ? "bg-hf-success/15 text-hf-success" : "border border-hf-border text-hf-text"}`}>{h.pago ? "Pago" : "Marcar pago"}</button>
                )}
                {podeEditar && <button type="button" onClick={() => onCancelarVisita(h.id)} aria-label="Cancelar visita" className="grid h-10 w-10 shrink-0 place-items-center text-hf-muted"><X size={16} /></button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-hf-muted">Nenhuma visita registrada.</p>}
      </section>
      {(parceiro.telefone || parceiro.email || parceiro.chave_pix) && (
        <section className="text-sm text-hf-text-2">
          {parceiro.telefone && <p>Telefone: {parceiro.telefone}</p>}
          {parceiro.email && <p>E-mail: {parceiro.email}</p>}
          {parceiro.chave_pix && <p>Pix: {parceiro.chave_pix}</p>}
        </section>
      )}
    </Folha>
  );
}

export default function ParceriasPage() {
  const { unidadeAtiva, sessao } = useERP();
  const pode = (acao) => !sessao?.gerenciado || hasPermission(sessao, `parcerias.partners.${acao}`);
  const podeEditar = pode("edit");
  const [dados, setDados] = useState(null);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("todas");
  const [aberto, setAberto] = useState(null); // id
  const [form, setForm] = useState(null); // { parceiro } | { novo: true }
  const [visitaDe, setVisitaDe] = useState(null);
  const [agendaDe, setAgendaDe] = useState(null);
  const [aviso, setAviso] = useState("");
  const hoje = hojeIso();

  const carregar = () => {
    if (!unidadeAtiva || unidadeAtiva === "todas") return;
    fetchParcerias(unidadeAtiva).then(setDados);
  };
  useEffect(carregar, [unidadeAtiva]); // eslint-disable-line react-hooks/exhaustive-deps

  const comResumo = useMemo(() => (dados?.parcerias || []).map((p) => ({
    p,
    resumo: resumoDoParceiro({ parceria: p, indicacoes: dados.visitas.filter((v) => v.parceria_id === p.id), agendamentos: dados.agendamentos.filter((a) => a.parceria_id === p.id), hoje }),
  })), [dados, hoje]);
  const categorias = useMemo(() => [...new Set([...CATEGORIAS_PADRAO, ...(dados?.parcerias || []).map((p) => p.categoria)])].sort((a, b) => a.localeCompare(b, "pt-BR")), [dados]);
  const usadas = useMemo(() => [...new Set((dados?.parcerias || []).map((p) => p.categoria))], [dados]);
  const lista = comResumo
    .filter(({ p }) => categoria === "todas" || p.categoria === categoria)
    .filter(({ p }) => !busca || `${p.nome} ${p.codigo}`.toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => (b.p.ativo - a.p.ativo) || b.resumo.periodos.mes.vendas - a.resumo.periodos.mes.vendas || a.p.nome.localeCompare(b.p.nome, "pt-BR"));
  const totalMes = comResumo.reduce((t, { resumo }) => ({ pessoas: t.pessoas + resumo.periodos.mes.pessoas, vendas: t.vendas + resumo.periodos.mes.vendas, aPagar: t.aPagar + resumo.aPagar }), { pessoas: 0, vendas: 0, aPagar: 0 });
  const proximos = (dados?.agendamentos || []).filter((a) => situacaoDoAgendamento(a) === "agendado" && a.data >= hoje).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 5);
  const nomeDe = (id) => dados?.parcerias.find((p) => p.id === id)?.nome || "Parceiro";
  const atual = comResumo.find(({ p }) => p.id === aberto);
  const depois = (r, msg) => { if (r?.error) return r; setAviso(msg); window.setTimeout(() => setAviso(""), 2500); carregar(); return r; };

  if (!unidadeAtiva || unidadeAtiva === "todas") return <div className="mx-auto max-w-3xl px-4 py-6"><CabecalhoTela titulo="Parcerias" subtitulo="Escolha uma unidade no topo." /></div>;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-28 pt-4 sm:px-6">
      <CabecalhoTela titulo="Parcerias" subtitulo="Pessoas e empresas que trazem clientes, e o que cada uma ganha.">
        {pode("create") && !dados?.faltaTabela && (
          <button type="button" onClick={() => setForm({ novo: true })} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-hf-menu px-4 text-sm font-bold text-white"><UserPlus size={16} /> Novo</button>
        )}
      </CabecalhoTela>
      {aviso && <p className="rounded-xl bg-hf-success/10 p-3 text-sm font-semibold text-hf-success">{aviso}</p>}

      {!dados ? (
        <div className="grid place-items-center py-16 text-hf-muted"><Loader2 className="animate-spin" size={24} /></div>
      ) : dados.faltaTabela ? (
        <p className="rounded-2xl border border-hf-warning/40 bg-hf-warning/10 p-4 text-sm text-hf-text">As parcerias ainda não foram ativadas no banco (migração PARC-1, aguarda a sua aprovação).</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-hf-border bg-hf-surface p-3"><p className="text-[11px] text-hf-muted">Pessoas no mês</p><p className="text-lg font-black tabular-nums text-hf-text">{totalMes.pessoas}</p></div>
            <div className="rounded-xl border border-hf-border bg-hf-surface p-3"><p className="text-[11px] text-hf-muted">Vendas no mês</p><p className="text-lg font-black tabular-nums text-hf-text">{brl(totalMes.vendas)}</p></div>
            <div className="rounded-xl border border-hf-border bg-hf-surface p-3"><p className="text-[11px] text-hf-muted">A pagar</p><p className="text-lg font-black tabular-nums text-hf-text">{brl(totalMes.aPagar)}</p></div>
          </div>

          {proximos.length > 0 && (
            <section className="rounded-2xl border border-hf-border bg-hf-surface p-3">
              <h2 className="text-sm font-bold text-hf-text">Próximos agendamentos</h2>
              <ul className="mt-1 divide-y divide-hf-border">
                {proximos.map((a) => (
                  <li key={a.id}><button type="button" onClick={() => setAberto(a.parceria_id)} className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-sm">
                    <span className="text-hf-text">{dataBR(a.data)} · {nomeDe(a.parceria_id)}</span><span className="text-hf-text-2">{a.pessoas_previstas} pessoas</span>
                  </button></li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex items-center gap-2 rounded-xl border border-hf-border bg-hf-surface px-3">
            <Search size={18} className="text-hf-muted" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou código" className="min-h-[48px] flex-1 bg-transparent text-base outline-none" />
          </div>
          {usadas.length > 1 && (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {["todas", ...usadas].map((c) => (
                <button key={c} type="button" onClick={() => setCategoria(c)} className={`min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold ${categoria === c ? "bg-hf-menu text-white" : "border border-hf-border bg-hf-surface text-hf-text"}`}>{c === "todas" ? "Todas" : c}</button>
              ))}
            </div>
          )}

          {lista.length ? (
            <ul className="space-y-2">
              {lista.map(({ p, resumo }) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setAberto(p.id)} className={`flex w-full items-center gap-3 rounded-2xl border border-hf-border bg-hf-surface p-3 text-left ${p.ativo ? "" : "opacity-60"}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold text-hf-text">{p.nome}</span>
                      <span className="block truncate text-xs text-hf-muted">{p.categoria} · {rotuloModalidade(p.modalidade)} · {p.codigo}</span>
                      <span className="mt-1 block text-xs text-hf-text-2">No mês: {resumo.periodos.mes.pessoas} pessoas · {brl(resumo.periodos.mes.vendas)}{resumo.aPagar > 0 ? ` · a pagar ${brl(resumo.aPagar)}` : ""}</span>
                    </span>
                    <ChevronRight size={18} className="shrink-0 text-hf-muted" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed border-hf-border p-6 text-center text-sm text-hf-text-2">
              {dados.parcerias.length ? "Nenhum parceiro com esse filtro." : "Nenhum parceiro cadastrado. Toque em Novo para cadastrar o primeiro."}
            </div>
          )}
          {dados.error && !dados.faltaTabela && <p className="text-sm text-hf-danger">{dados.error}</p>}
        </>
      )}

      {atual && !form && !visitaDe && !agendaDe && (
        <DetalheParceiro parceiro={atual.p} resumo={atual.resumo} podeEditar={podeEditar}
          onFechar={() => setAberto(null)} onEditar={() => setForm({ parceiro: atual.p })}
          onVisita={() => setVisitaDe(atual.p)} onAgendar={() => setAgendaDe(atual.p)}
          onPago={async (id, pago) => depois(await marcarVisitaPaga(id, pago), pago ? "Marcado como pago." : "Voltou para a pagar.")}
          onCancelarVisita={async (id) => { if (window.confirm("Cancelar esta visita? Ela sai das contas, mas fica registrada.")) depois(await cancelarVisita(id), "Visita cancelada."); }}
          onConferir={async (id, vieram, status = "agendado") => depois(await conferirAgendamento(id, { pessoas_vieram: vieram, status }), status === "cancelado" ? "Agendamento cancelado." : "Agendamento conferido.")} />
      )}
      {form && (
        <FormParceiro inicial={form.parceiro} codigos={(dados?.parcerias || []).filter((p) => p.id !== form.parceiro?.id).map((p) => p.codigo)} categorias={categorias}
          onFechar={() => setForm(null)}
          onSalvar={async (d) => { const r = await salvarParceria(unidadeAtiva, d); if (!r.error) { setForm(null); if (r.data?.id) setAberto(r.data.id); depois(r, "Parceiro salvo."); } return r; }} />
      )}
      {visitaDe && (
        <FormVisita parceiro={visitaDe} pendentes={(dados?.agendamentos || []).filter((a) => a.parceria_id === visitaDe.id && situacaoDoAgendamento(a) === "agendado")}
          onFechar={() => setVisitaDe(null)}
          onSalvar={async (v) => {
            const r = await registrarVisita(unidadeAtiva, { ...v, parceria_id: visitaDe.id });
            if (!r.error && v.agendamento_id) await conferirAgendamento(v.agendamento_id, { pessoas_vieram: v.pessoas });
            if (!r.error) { setVisitaDe(null); depois(r, "Visita registrada."); }
            return r;
          }} />
      )}
      {agendaDe && (
        <FormAgendamento parceiro={agendaDe} onFechar={() => setAgendaDe(null)}
          onSalvar={async (a) => { const r = await agendar(unidadeAtiva, { ...a, parceria_id: agendaDe.id }); if (!r.error) { setAgendaDe(null); depois(r, "Agendado."); } return r; }} />
      )}
    </div>
  );
}
