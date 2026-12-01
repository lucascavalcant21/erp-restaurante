"use client";

// Planejamento da semana (dono, 01/12/2026): "essa semana a gente tem isso,
// isso" — eventos, reuniões, conversas com alguém e tarefas. Os lembretes
// saem a 7, 5, 3, 1 dia e no dia (também na página inicial).
// Guardado em config_sistema.params.planejamento_semanal (sem migração).

import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, Check, ChevronLeft, ChevronRight, Clock, Loader2, Plus, Trash2, User, X } from "lucide-react";
import { useERP } from "../../context/ERPContext";
import CabecalhoTela from "../../components/ui/CabecalhoTela";
import { COR_NIVEL } from "../../components/planejamento/LembretesDaSemana";
import { fetchPlanejamentoSemanal, alterarPlanejamentoSemanal } from "../../lib/parametros";
import { hasPermission, permissionKey } from "../../lib/permissions-catalog.mjs";
import { dataSP } from "../../lib/avisos-do-jhon.mjs";
import {
  DIAS_CURTOS, MARCOS_PADRAO, TIPOS, avisosDeHoje, inicioDaSemana, limparAntigos,
  normalizarCompromisso, semana, somarDias,
} from "../../lib/planejamento-semana.mjs";

const DIAS_LONGOS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const rotuloMarco = (n) => (n === 0 ? "No dia" : n === 1 ? "1 dia antes" : n === 7 ? "1 semana" : `${n} dias`);
const rotuloTipo = (id) => TIPOS.find((t) => t.id === id)?.rotulo || "Tarefa";

function Editor({ inicial, podeEditar, onFechar, onSalvar, onExcluir, salvando }) {
  const [c, setC] = useState(inicial);
  const mudar = (m) => setC((v) => ({ ...v, ...m }));
  const alternarMarco = (n) => mudar({ avisar: c.avisar.includes(n) ? c.avisar.filter((x) => x !== n) : [...c.avisar, n] });
  const novo = !inicial.titulo;

  return (
    <div role="dialog" aria-modal="true" aria-label={novo ? "Novo compromisso" : "Editar compromisso"}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onFechar}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-hf-surface p-5 sm:rounded-[24px]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[20px] font-semibold tracking-tight text-hf-text">{novo ? "Novo compromisso" : "Compromisso"}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full text-hf-muted"><X size={22} /></button>
        </div>

        <fieldset disabled={!podeEditar} className="space-y-4">
          <label className="block text-[13px] font-medium text-hf-muted">O quê
            <input autoFocus={novo} value={c.titulo} onChange={(e) => mudar({ titulo: e.target.value })} placeholder="Ex.: Festa de 50 pessoas, reunião com o contador"
              className="mt-1 block min-h-[48px] w-full rounded-[12px] border border-hf-border bg-white px-3 text-[17px] text-hf-text" />
          </label>

          <div>
            <p className="text-[13px] font-medium text-hf-muted">Tipo</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {TIPOS.map((t) => (
                <button key={t.id} type="button" onClick={() => mudar({ tipo: t.id })} aria-pressed={c.tipo === t.id}
                  className={`min-h-[44px] rounded-full px-4 text-[15px] font-medium ${c.tipo === t.id ? "bg-hf-menu text-white" : "border border-hf-border bg-white text-hf-text"}`}>
                  {t.rotulo}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-[13px] font-medium text-hf-muted">Dia
              <input type="date" value={c.data} onChange={(e) => mudar({ data: e.target.value })}
                className="mt-1 block min-h-[48px] w-full rounded-[12px] border border-hf-border bg-white px-3 text-[16px] text-hf-text" />
            </label>
            <label className="block text-[13px] font-medium text-hf-muted">Hora (opcional)
              <input type="time" value={c.hora} onChange={(e) => mudar({ hora: e.target.value })}
                className="mt-1 block min-h-[48px] w-full rounded-[12px] border border-hf-border bg-white px-3 text-[16px] text-hf-text" />
            </label>
          </div>

          <label className="block text-[13px] font-medium text-hf-muted">Com quem (opcional)
            <input value={c.pessoa} onChange={(e) => mudar({ pessoa: e.target.value })} placeholder="Ex.: Ana, fornecedor de carnes"
              className="mt-1 block min-h-[48px] w-full rounded-[12px] border border-hf-border bg-white px-3 text-[16px] text-hf-text" />
          </label>

          <label className="block text-[13px] font-medium text-hf-muted">Anotações
            <textarea rows={3} value={c.notas} onChange={(e) => mudar({ notas: e.target.value })} placeholder="O que falar, o que levar, o que preparar"
              className="mt-1 block w-full rounded-[12px] border border-hf-border bg-white px-3 py-2 text-[16px] text-hf-text" />
          </label>

          <div>
            <p className="text-[13px] font-medium text-hf-muted">Avisar</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {MARCOS_PADRAO.map((n) => (
                <button key={n} type="button" onClick={() => alternarMarco(n)} aria-pressed={c.avisar.includes(n)}
                  className={`min-h-[44px] rounded-full px-4 text-[15px] font-medium ${c.avisar.includes(n) ? "bg-hf-menu text-white" : "border border-hf-border bg-white text-hf-text"}`}>
                  {rotuloMarco(n)}
                </button>
              ))}
            </div>
          </div>
        </fieldset>

        {podeEditar && (
          <div className="mt-5 flex gap-2">
            {!novo && (
              <button type="button" onClick={() => onExcluir(c)} aria-label="Excluir compromisso"
                className="flex min-h-[48px] w-14 items-center justify-center rounded-full border border-hf-border text-hf-danger"><Trash2 size={20} /></button>
            )}
            <button type="button" disabled={salvando || !c.titulo.trim() || !c.data} onClick={() => onSalvar(c)}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-hf-menu text-[16px] font-semibold text-white disabled:opacity-50">
              {salvando ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Salvar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PlanejamentoSemanaPage() {
  const { unidadeAtiva, sessao } = useERP();
  const hoje = dataSP(new Date());
  const [segunda, setSegunda] = useState(() => inicioDaSemana(hoje));
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState(null);
  const [salvando, setSalvando] = useState(false);

  const podeEditar = hasPermission(sessao, permissionKey("tarefas", "weekly_plan", "edit"))
    || hasPermission(sessao, permissionKey("tarefas", "weekly_plan", "create"));

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCarregando(true); setErro("");
      const r = await fetchPlanejamentoSemanal(unidadeAtiva);
      if (!vivo) return;
      if (r.error) setErro(r.error);
      setLista(r.data || []);
      setCarregando(false);
    })();
    return () => { vivo = false; };
  }, [unidadeAtiva]);

  const dias = useMemo(() => semana(lista, segunda), [lista, segunda]);
  const avisos = useMemo(() => avisosDeHoje(lista, hoje), [lista, hoje]);
  const naSemana = dias.reduce((s, d) => s + d.itens.length, 0);

  async function gravar(alterar) {
    setSalvando(true); setErro("");
    const r = await alterarPlanejamentoSemanal(unidadeAtiva, (atual) => limparAntigos(alterar(atual), hoje));
    setSalvando(false);
    if (r.error) { setErro(`Não salvou: ${r.error}`); return false; }
    setLista(r.data);
    return true;
  }

  const salvar = async (c) => {
    const limpo = normalizarCompromisso(c);
    if (await gravar((atual) => (atual.some((x) => x.id === limpo.id) ? atual.map((x) => (x.id === limpo.id ? { ...x, ...limpo } : x)) : [...atual, limpo]))) {
      setAberto(null);
      if (limpo.data < segunda || limpo.data > somarDias(segunda, 6)) setSegunda(inicioDaSemana(limpo.data));
    }
  };
  const excluir = async (c) => {
    if (!window.confirm(`Excluir "${c.titulo}"?`)) return;
    if (await gravar((atual) => atual.filter((x) => x.id !== c.id))) setAberto(null);
  };
  const marcarFeito = (c) => gravar((atual) => atual.map((x) => (x.id === c.id ? { ...x, feito: !x.feito, feito_em: x.feito ? null : new Date().toISOString() } : x)));

  const novo = (data = hoje) => setAberto(normalizarCompromisso({ titulo: "", data }));

  if (!unidadeAtiva || unidadeAtiva === "todas") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-4">
        <CabecalhoTela titulo="Planejamento da semana" subtitulo="Escolha uma unidade para ver o planejamento." embutido />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-28 pt-4">
      <CabecalhoTela titulo="Planejamento da semana" subtitulo="Eventos, reuniões e conversas, com aviso a 1 semana, 5, 3 e 1 dia e no dia" embutido>
        {podeEditar && (
          <button type="button" onClick={() => novo()} className="flex min-h-[44px] items-center gap-2 rounded-full bg-hf-menu px-4 text-[15px] font-semibold text-white">
            <Plus size={18} /> Novo
          </button>
        )}
      </CabecalhoTela>

      {erro && <p className="rounded-[14px] bg-hf-danger/10 px-4 py-3 text-[15px] text-hf-danger">{erro}</p>}

      {carregando ? (
        <p className="flex items-center gap-2 text-[15px] text-hf-muted"><Loader2 size={18} className="animate-spin" /> Carregando…</p>
      ) : (
        <>
          {avisos.length > 0 && (
            <section className="rounded-[20px] border border-hf-border bg-hf-surface p-4">
              <p className="mb-2 text-[13px] font-medium text-hf-muted">Lembretes de hoje</p>
              <ul className="space-y-2">
                {avisos.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => setAberto(normalizarCompromisso(lista.find((x) => x.id === a.id)))}
                      className={`w-full border-l-4 pl-3 text-left text-[15px] text-hf-text ${COR_NIVEL[a.nivel]}`}>{a.texto}</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex items-center gap-2">
            <button type="button" aria-label="Semana anterior" onClick={() => setSegunda(somarDias(segunda, -7))}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-hf-border bg-hf-surface"><ChevronLeft size={20} /></button>
            <div className="flex-1 text-center">
              <p className="text-[17px] font-semibold text-hf-text">{ddmm(segunda)} a {ddmm(somarDias(segunda, 6))}</p>
              <p className="text-[13px] text-hf-muted">{naSemana === 0 ? "Nada planejado" : `${naSemana} compromisso${naSemana > 1 ? "s" : ""}`}</p>
            </div>
            <button type="button" aria-label="Próxima semana" onClick={() => setSegunda(somarDias(segunda, 7))}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-hf-border bg-hf-surface"><ChevronRight size={20} /></button>
          </div>
          {segunda !== inicioDaSemana(hoje) && (
            <button type="button" onClick={() => setSegunda(inicioDaSemana(hoje))} className="mx-auto block min-h-[44px] rounded-full px-4 text-[14px] font-semibold text-hf-text underline">
              Voltar para esta semana
            </button>
          )}

          <ul className="space-y-3">
            {dias.map((d) => {
              const ehHoje = d.data === hoje;
              const passou = d.data < hoje;
              return (
                <li key={d.data} className={`rounded-[20px] border bg-hf-surface p-4 ${ehHoje ? "border-hf-menu" : "border-hf-border"} ${passou && d.itens.length === 0 ? "opacity-60" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[16px] font-semibold text-hf-text">
                      {DIAS_LONGOS[d.diaSemana]} <span className="font-normal text-hf-muted">{ddmm(d.data)}</span>
                      {ehHoje && <span className="ml-2 rounded-full bg-hf-menu px-2 py-0.5 text-[12px] font-semibold text-white">Hoje</span>}
                    </p>
                    {podeEditar && (
                      <button type="button" onClick={() => novo(d.data)} aria-label={`Adicionar em ${DIAS_CURTOS[d.diaSemana]} ${ddmm(d.data)}`}
                        className="flex h-11 w-11 items-center justify-center rounded-full text-hf-muted"><Plus size={20} /></button>
                    )}
                  </div>
                  {d.itens.length > 0 && (
                    <ul className="mt-2 space-y-2">
                      {d.itens.map((c) => (
                        <li key={c.id} className="flex items-start gap-3 rounded-[14px] bg-hf-elevated p-3">
                          <button type="button" disabled={!podeEditar || salvando} onClick={() => marcarFeito(c)}
                            aria-label={c.feito ? `Desmarcar ${c.titulo}` : `Marcar ${c.titulo} como feito`} aria-pressed={c.feito}
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${c.feito ? "border-hf-success bg-hf-success text-white" : "border-hf-border bg-white"}`}>
                            {c.feito && <Check size={16} />}
                          </button>
                          <button type="button" onClick={() => setAberto(c)} className="min-w-0 flex-1 text-left">
                            <p className={`text-[16px] font-medium ${c.feito ? "text-hf-muted line-through" : "text-hf-text"}`}>{c.titulo}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-hf-muted">
                              <span className="rounded-full border border-hf-border px-2 py-0.5">{rotuloTipo(c.tipo)}</span>
                              {c.hora && <span className="flex items-center gap-1"><Clock size={13} /> {c.hora}</span>}
                              {c.pessoa && <span className="flex items-center gap-1"><User size={13} /> {c.pessoa}</span>}
                            </p>
                            {c.notas && <p className="mt-1 line-clamp-2 text-[14px] text-hf-muted">{c.notas}</p>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>

          {lista.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-6 text-center text-[15px] text-hf-muted">
              <CalendarCheck size={28} />
              Coloque aqui o que a semana tem: um evento, uma reunião, uma conversa com alguém. Os lembretes aparecem aqui e na página inicial.
            </div>
          )}
        </>
      )}

      {aberto && (
        <Editor key={aberto.id} inicial={aberto} podeEditar={podeEditar} salvando={salvando}
          onFechar={() => setAberto(null)} onSalvar={salvar} onExcluir={excluir} />
      )}
    </div>
  );
}
