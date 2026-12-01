"use client";

// REGISTRAR PRODUÇÃO — o mesmo modal da Produção do dia, usado também no
// Estoque de bases (dono, 01/12/2026: "aqui eu vou produzindo e vou apertando
// que já foi produzido"). Grava a produção (producao_diaria) e põe o que foi
// feito no estoque das bases pelo motor do estoque.

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { equipeDoSetor } from "../../lib/equipe-do-setor.mjs";
import { registrarProducaoSimples } from "../../lib/estoque";
import { registrarMovimentoMulti } from "../../lib/estoques-multiplos";
import { nomeSemBase, producaoNoSaldo, textoSaldo } from "../../lib/estoque-bases.mjs";
import { unidadeProducao, previaProducaoSimples, registroDeProducao, producaoPeloIngrediente, emGramas } from "../../lib/producao-calculos.mjs";

// kg e L viram g e ml na lista do que vai consumir (dono, 01/12/2026).
function qtdEmGramas(n, un) {
  const v = Number(n) || 0; const u = String(un || "").toLowerCase();
  const [q, uu] = u === "kg" ? [v * 1000, "g"] : u === "l" ? [v * 1000, "ml"] : [v, u];
  return `${(+q.toFixed(u === "kg" || u === "l" ? 0 : 3)).toLocaleString("pt-BR")} ${uu}`;
}

/**
 * ficha: a receita; fichas: todas (para subfichas); colaboradores: ativos;
 * deptUrl: "cozinha" | "bar"; itensPreparo: itens do estoque das bases
 * ({ ficha_tecnica_id, estoque_id, insumo_id, unidade_medida });
 * qtdInicial e respNome: do plano; onFeito({ quantidade, quem, mensagem }).
 */
export default function RegistrarProducao({ ficha: fichaAtual, fichas, colaboradores, deptUrl, unidadeAtiva, sessao, itensPreparo = [], qtdInicial, respNome = "", onFechar, onFeito }) {
  const isBar = deptUrl === "bar";
  const [qtdProd, setQtdProd] = useState(() => String(Number(qtdInicial) || Number(fichaAtual?.rendimento_porcoes) || 1));
  const [colabSelecionado, setColabSelecionado] = useState(() => {
    const planejado = colaboradores.find(item => item.nome === respNome);
    let ultimo = "";
    try { ultimo = localStorage.getItem(`producao_responsavel_${unidadeAtiva}`) || ""; } catch {}
    return planejado?.id || colaboradores.find(item => String(item.id) === String(ultimo))?.id || "";
  });
  const [localArmazenamento, setLocalArmazenamento] = useState(isBar ? "Geladeira do Bar" : "Freezer 1");
  const [previa, setPrevia] = useState(null);
  const [erroPrevia, setErroPrevia] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [tenhoDe, setTenhoDe] = useState(null);
  const [tenhoValor, setTenhoValor] = useState("");
  const [baseDoCalculo, setBaseDoCalculo] = useState(null);
  const chaveProducao = useRef(typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const travaConfirmacao = useRef(false);
  const modalProduzir = true;
  const setModalProduzir = (v) => { if (!v) onFechar?.(); };

  // Prévia do consumo pela mesma conta das fichas (perda, subfichas).
  useEffect(() => {
    if (!fichaAtual || !(Number(String(qtdProd).replace(",", ".")) > 0)) { setPrevia(null); setErroPrevia(""); return; }
    const p = previaProducaoSimples(fichaAtual, qtdProd, fichas);
    setPrevia(p.erros.length ? null : p);
    setErroPrevia(p.erros.join(" "));
  }, [fichaAtual, qtdProd, fichas]);

  const handleConfirmar = async () => {
    if (travaConfirmacao.current) return;
    if (!colabSelecionado) return alert("Selecione quem está produzindo.");
    const numQtd = Number(String(qtdProd).replace(",", "."));
    if (!Number.isFinite(numQtd) || numQtd <= 0) return alert("Informe uma quantidade maior que zero.");
    if (!previa) return alert(erroPrevia || "A ficha tem um problema que impede calcular a produção.");
    travaConfirmacao.current = true; setSalvando(true);
    try {
      const res = await registrarProducaoSimples(registroDeProducao({
        unidadeId: unidadeAtiva, ficha: fichaAtual, quantidade: numQtd, colaboradorId: colabSelecionado,
        previa, departamento: deptUrl, localArmazenamento, chave: chaveProducao.current,
      }));
      if (res.error) return alert("Produção não registrada: " + res.error);
      // O que foi produzido entra no estoque das bases, pelo motor do estoque.
      const espelho = itensPreparo.find(item => String(item.ficha_tecnica_id || "") === String(fichaAtual.id));
      const noSaldo = espelho ? producaoNoSaldo(numQtd, unidadeProducao(fichaAtual), espelho.unidade_medida) : null;
      const quem = colaboradores.find(c => String(c.id) === String(colabSelecionado))?.nome || "";
      let entrouPronto = "";
      if (espelho && noSaldo) {
        const mov = await registrarMovimentoMulti({
          unidadeId: unidadeAtiva, estoqueId: espelho.estoque_id, insumoId: espelho.insumo_id, tipo: "entrada", quantidade: noSaldo,
          motivo: "producao", origem: "producao", chave: `${chaveProducao.current}-pronto`,
          observacao: `Produção do dia${quem ? ` (${quem})` : ""}`, usuarioNome: sessao?.nome || "",
          quantidadeInformada: numQtd, unidadeInformada: unidadeProducao(fichaAtual),
        });
        entrouPronto = mov?.error ? ` Não entrou no estoque das bases: ${mov.error}` : " Já está no estoque das bases.";
      } else {
        entrouPronto = espelho ? " Não entrou no estoque das bases: a unidade da receita não bate com a do estoque." : " Esta receita não tem lugar no estoque das bases.";
      }
      try { localStorage.setItem(`producao_responsavel_${unidadeAtiva}`, String(colabSelecionado)); } catch {}
      await onFeito?.({ quantidade: numQtd, quem, mensagem: `Produção registrada: ${textoSaldo(numQtd, unidadeProducao(fichaAtual))} de ${nomeSemBase(fichaAtual.nome_receita)}.${entrouPronto}` });
    } catch (e) { alert("Não foi possível confirmar: " + e.message + ". Confira o histórico antes de iniciar outra produção."); }
    finally { travaConfirmacao.current = false; setSalvando(false); }
  };

  if (!fichaAtual) return null;
  return (
         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div className="bg-card rounded-[32px] w-full max-w-lg p-5 sm:p-8 max-h-[calc(100dvh-1rem)] overflow-y-auto shadow-2xl animate-in zoom-in-95">
               <div className="flex justify-between items-center mb-6">
                  <div>
                     <h2 className="font-black text-2xl text-slate-800">Registrar Produção</h2>
                     <p className="text-sm font-bold text-fg mt-1">{fichaAtual.nome_receita}</p>
                  </div>
                  <button onClick={() => setModalProduzir(false)} className="w-10 h-10 bg-card rounded-full flex items-center justify-center text-fg hover:bg-slate-200"><X size={20}/></button>
               </div>

               <div className="space-y-6">
                  {/* Quem fez? */}
                  <div>
                     <label className="text-xs font-bold text-fg uppercase tracking-widest block mb-2">Quem está preparando?</label>
                     <select value={colabSelecionado} onChange={e=>setColabSelecionado(e.target.value)} className="w-full p-4 bg-white border border-line rounded-xl font-bold text-fg-soft outline-none focus:border-slate-800">
                        <option value="">-- Selecione seu nome --</option>
                        {/* Só quem é do setor (dono, 01/12/2026). */}
                        {equipeDoSetor(colaboradores, deptUrl).map(c => <option key={c.id} value={c.id}>{c.nome} ({String(c.cargo || "").trim()})</option>)}
                     </select>
                  </div>

                  {fichaAtual.eh_base && <div>
                     <label className="text-xs font-bold text-fg uppercase tracking-widest block mb-2">Onde será guardado?</label>
                     <div className="grid grid-cols-2 gap-2 mb-2">
                        {(isBar ? ["Geladeira do Bar", "Prateleira do Bar", "Freezer do Bar", "Câmara fria"] : ["Freezer 1", "Freezer 2", "Geladeira", "Câmara fria"]).map(local => (
                           <button type="button" key={local} onClick={() => setLocalArmazenamento(local)} className={`min-h-11 rounded-xl border px-3 text-sm font-black ${localArmazenamento === local ? "border-amber-600 bg-amber-600 text-white" : "border-line bg-card text-slate-900"}`}>{local}</button>
                        ))}
                     </div>
                     <input value={localArmazenamento} onChange={e => setLocalArmazenamento(e.target.value)} placeholder={isBar ? "Ex.: Geladeira dos xaropes" : "Ex.: Freezer 3"} className="w-full p-4 bg-white border border-line rounded-xl font-bold text-fg-soft outline-none focus:border-amber-600" />
                     <p className="mt-2 text-xs font-semibold text-amber-700">O local será registrado junto à produção e ao item de estoque.</p>
                  </div>}

                  {/* Quantidade */}
                  <div className="bg-white p-6 rounded-2xl border border-line">
                     <label className="text-xs font-bold text-fg uppercase tracking-widest block text-center mb-4">Vai render ({unidadeProducao(fichaAtual)})</label>
                     <div className="flex items-center justify-center gap-4">
                        <button onClick={()=>{ setQtdProd(p => Math.max(0.001, Number(p)-1)); setBaseDoCalculo(null); }} className="w-14 h-14 rounded-full bg-card border border-line flex items-center justify-center text-3xl font-black text-fg hover:text-slate-800">-</button>
                        <input 
                           type="number" 
                           value={qtdProd} 
                           onChange={e=>{ setQtdProd(e.target.value); setBaseDoCalculo(null); }} 
                           className="w-24 p-2 text-center text-4xl font-black text-slate-800 bg-transparent outline-none"
                        />
                        <button onClick={()=>{ setQtdProd(p => Number(p)+1); setBaseDoCalculo(null); }} className="w-14 h-14 rounded-full bg-card border border-line flex items-center justify-center text-3xl font-black text-fg hover:text-slate-800">+</button>
                     </div>
                     {/* Pela receita (dono, 28/11/2026: "a quantidade é baseada no
                         rendimento de cada receita"). */}
                     {Number(fichaAtual.rendimento_porcoes) > 0 && (
                        <div className="mt-4 grid grid-cols-4 gap-2">
                           {[0.5, 1, 2, 3].map(m => {
                              const v = +(Number(fichaAtual.rendimento_porcoes) * m).toFixed(3);
                              const ativo = Math.abs(Number(String(qtdProd).replace(",", ".")) - v) < 0.0005;
                              return (
                                 <button key={m} type="button" onClick={() => { setQtdProd(String(v)); setBaseDoCalculo(null); }}
                                    className={`min-h-[52px] rounded-xl border px-1 text-center ${ativo ? "border-hf-menu bg-hf-menu text-white" : "border-line bg-card text-slate-800"}`}>
                                    <b className="block text-sm">{m === 0.5 ? "½" : m} {m > 1 ? "receitas" : "receita"}</b>
                                    <span className="block text-[11px]">{v.toLocaleString("pt-BR")} {unidadeProducao(fichaAtual)}</span>
                                 </button>
                              );
                           })}
                        </div>
                     )}
                  </div>

                  {/* Sem custo e sem valor da receita aqui (dono, 01/12/2026): só a
                      quantidade e os ingredientes em g ou ml. */}
                  <div className="space-y-2 text-sm" aria-live="polite">
                    {erroPrevia && <p role="alert" className="text-red-700 font-bold">{erroPrevia}</p>}
                    {previa && (
                      <div className="rounded-xl border border-line">
                        <p className="border-b border-line px-4 py-3 text-base font-black text-slate-900">
                          {Number(previa.receitas).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} receita(s) · rende {Number(String(qtdProd).replace(",", ".")).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {unidadeProducao(fichaAtual)}
                        </p>
                        <p className="px-4 pt-3 text-xs font-bold uppercase tracking-wider text-subtle">Ingredientes (com a perda)</p>
                        {/* Produzir pelo que tem (dono, 01/12/2026): toca no
                            ingrediente, diz quanto tem, e o resto se ajusta. */}
                        <p className="px-4 pt-1 text-xs font-semibold text-subtle">Toque num ingrediente para calcular pelo que você tem dele.</p>
                        {baseDoCalculo && (
                          <p className="mx-4 mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                            Calculado por {baseDoCalculo.nome}: {Number(baseDoCalculo.valor).toLocaleString("pt-BR")} {baseDoCalculo.unidade}
                          </p>
                        )}
                        <ul className="divide-y divide-[color:var(--line-soft)] px-4 pb-2">
                          {previa.itens.map(item => {
                            const exib = emGramas(item.necessario, item.unidade);
                            const aberto = tenhoDe === item.chave;
                            const ehBase = baseDoCalculo?.chave === item.chave;
                            const aplicar = () => {
                              const nova = producaoPeloIngrediente(item, qtdProd, tenhoValor);
                              if (!nova) return alert("Informe quanto você tem, maior que zero.");
                              setQtdProd(String(nova));
                              setBaseDoCalculo({ chave: item.chave, nome: item.nome, valor: Number(String(tenhoValor).replace(",", ".")), unidade: exib.unidade });
                              setTenhoDe(null); setTenhoValor("");
                            };
                            return (
                              <li key={item.chave} className="py-1">
                                <button type="button" onClick={() => { setTenhoDe(aberto ? null : item.chave); setTenhoValor(""); }}
                                  className={`flex w-full min-h-11 flex-wrap items-baseline justify-between gap-x-3 rounded-lg px-1 py-1.5 text-left text-[17px] ${ehBase ? "bg-amber-50" : ""}`}>
                                  <span className="font-bold text-fg">{item.nome}</span>
                                  <span className="ml-auto whitespace-nowrap font-black tabular-nums text-fg">{qtdEmGramas(item.necessario, item.unidade)}</span>
                                </button>
                                {aberto && (
                                  <div className="mt-1 mb-2 rounded-xl border border-line bg-card p-3">
                                    <label className="block text-xs font-bold text-fg">Quanto você tem de {item.nome}? ({exib.unidade})</label>
                                    <div className="mt-2 flex gap-2">
                                      <input autoFocus type="number" inputMode="decimal" value={tenhoValor}
                                        onChange={e => setTenhoValor(e.target.value)}
                                        onKeyDown={e => { if (e.key === "Enter") aplicar(); }}
                                        placeholder={`Ex.: ${(+exib.valor.toFixed(0) * 2).toLocaleString("pt-BR")}`}
                                        className="min-w-0 flex-1 rounded-xl border border-line bg-white p-3 text-lg font-black outline-none focus:border-slate-800" />
                                      <button type="button" onClick={aplicar} className="min-h-11 rounded-xl bg-hf-menu px-4 font-black text-white">Calcular</button>
                                    </div>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    <p className="text-3xs font-semibold text-subtle">O registro guarda o que foi produzido e por quem. O estoque não é baixado automaticamente: o CMV real vem da contagem de estoque.</p>
                  </div>

                  <div className="flex gap-3 pt-4 border-t border-line">
                     <button type="button" onClick={() => setModalProduzir(false)} className="flex-1 py-4 bg-slate-100 hover:bg-slate-200 rounded-2xl font-bold text-slate-900 transition-colors">
                        Cancelar
                     </button>
                     <button type="button" onClick={handleConfirmar} disabled={salvando || !previa} className="flex-1 py-4 bg-accent hover:bg-accent text-accent-fg rounded-2xl font-black transition-colors disabled:opacity-50">
                        {salvando ? "Confirmando..." : "Confirmar Produção"}
                     </button>
                  </div>
               </div>
            </div>
         </div>
  );
}
