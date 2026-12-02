"use client";

import { useState, useEffect } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { useERP } from "../../../../context/ERPContext";
import { supabase } from "../../../../lib/supabase";
import { fetchPontosMes } from "../../../../lib/ponto";
import { fetchFolgasEsporadicas, fetchFeriados, fetchAtestados, calcularAdicionaisPorDia, entradaContratadaDoDia, jornadaContratadaMin, opcoesDaCasa, fetchEspelhoFechado, fecharEspelho, refazerEspelho } from "../../../../lib/rh";
import { Printer, ArrowLeft, Download, Clock3, Edit3 } from "lucide-react";
import { fetchConvencaoAtiva } from "../../../../lib/trabalhista/convencoes-dados";
import { regrasDaCompetencia } from "../../../../lib/trabalhista/regras-competencia.mjs";
import ModalAjustePonto from "../../components/ModalAjustePonto";
import { faltasPorDia } from "../../../../lib/ficha-funcionario.mjs";
import { supabase as sbFaltas, isSupabaseReady as sbFaltasPronto } from "../../../../lib/supabase";

export default function EspelhoDePonto() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  
  const colabId = params.id;
  const mesParam = searchParams.get("mes") || new Date().toISOString().slice(0, 7); // ex: 2026-06

  const trocarMes = (novoMes) => {
    if (!novoMes) return;
    router.replace(`/dashboard/rh/espelho/${colabId}?mes=${novoMes}`);
  };

  const { unidadeAtiva, sessao } = useERP();
  const [colaborador, setColaborador] = useState(null);
  const [convencao, setConvencao] = useState(null); // convenção coletiva ativa (RH-3)
  useEffect(() => { if (colaborador?.unidade_id) fetchConvencaoAtiva(colaborador.unidade_id).then(setConvencao); }, [colaborador?.unidade_id]);
  // regra da competência do espelho (CLT ou convenção ativa): números e textos saem daqui
  const rgEsp = regrasDaCompetencia(mesParam, { convencao }).regras;
  const rgCct = rgEsp.id !== "clt";
  const [pontos, setPontos] = useState([]);
  const [folgasEsporadicas, setFolgasEsporadicas] = useState([]);
  const [atestadosMes, setAtestadosMes] = useState([]);
  const [feriadosMes, setFeriadosMes] = useState([]);
  const [fechamento, setFechamento] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modalAjusteAberto, setModalAjusteAberto] = useState(false);
  const [diaParaAjustar, setDiaParaAjustar] = useState(null);
  // Este estado fica aqui em cima com os outros de proposito. Mais abaixo a
  // tela tem `if (loading) return ...` e `if (!colaborador) return ...`; um
  // useState depois deles roda em um render e nao roda no outro, e o React
  // derruba a tela com o erro #310 ("rendered more hooks than during the
  // previous render"). Hook nenhum pode ficar abaixo daqueles returns.
  const [refazendo, setRefazendo] = useState(false);
  // Faltas lançadas no ajuste do dia (dono, 01/12/2026): registro da ficha.
  const [faltasMes, setFaltasMes] = useState(new Map());
  const carregarFaltas = async () => {
    if (!sbFaltasPronto() || !colabId) return;
    const { data } = await sbFaltas.from("rh_registros_colab").select("id, tipo, data, titulo, anulado_em")
      .eq("colaborador_id", colabId).in("tipo", ["falta_justificada", "falta_injustificada"])
      .gte("data", `${mesParam}-01`).lte("data", `${mesParam}-31`);
    setFaltasMes(faltasPorDia(data || []));
  };
  useEffect(() => { carregarFaltas(); }, [colabId, mesParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const recarregarPontos = async () => {
    const { data: pts } = await fetchPontosMes(colabId, mesParam);
    setPontos(pts || []);
    const resFolgas = await fetchFolgasEsporadicas(colabId);
    setFolgasEsporadicas(resFolgas.data || []);
  };

  const abrirAjusteDia = (dataISO) => {
    setDiaParaAjustar(dataISO || `${mesParam}-01`);
    setModalAjusteAberto(true);
  };

  useEffect(() => {
    async function carregar() {
      if (!colabId) return;
      
      // Busca Colaborador
      const { data: colab } = await supabase
        .from("colaboradores")
        .select("*")
        .eq("id", colabId)
        .single();
        
      if (colab) {
        if (colab.unidade_id) {
           const { data: unid } = await supabase.from("unidades").select("nome, cnpj").eq("id", colab.unidade_id).single();
           colab.unidade = unid;
        }
        // Mês encerrado: a folha tem que sair igual à que foi assinada. Se já
        // existe retrato do contrato, ele manda; se não existe, tira um agora e
        // congela. Mês corrente segue ao vivo, porque ainda está sendo formado.
        const mesAtual = new Date().toISOString().slice(0, 7);
        if (mesParam < mesAtual) {
          const { data: fechado } = await fetchEspelhoFechado(colabId, mesParam);
          if (fechado?.contrato) {
            Object.assign(colab, fechado.contrato);
            setFechamento(fechado);
          } else {
            // Best-effort: se o fechamento falhar (rede, permissão), a folha
            // ainda imprime com o cadastro atual em vez de não abrir.
            const res = await fecharEspelho(colab, mesParam);
            if (!res?.error) {
              const { data: novo } = await fetchEspelhoFechado(colabId, mesParam);
              if (novo) setFechamento(novo);
            }
          }
        }
        setColaborador(colab);
      }

      // Busca Pontos
      const { data: pts } = await fetchPontosMes(colabId, mesParam);
      setPontos(pts || []);

      // Busca Folgas Esporádicas e Atestados Médicos
      const resFolgas = await fetchFolgasEsporadicas(colabId);
      setFolgasEsporadicas(resFolgas.data || []);

      const resAtestados = await fetchAtestados(colabId);
      setAtestadosMes(resAtestados.data || []);

      // Banco de horas do mês (intervalos não tirados)

      // Feriados do mês (para o relatório de adicionais dia a dia)
      if (colab?.unidade_id) {
        const resFer = await fetchFeriados(colab.unidade_id, mesParam);
        setFeriadosMes(resFer.data || []);
      }

      setLoading(false);
    }
    carregar();
  }, [colabId, mesParam]);

  if (loading) return <div className="p-10 font-bold text-center text-fg">Carregando relatório...</div>;
  if (!colaborador) return <div className="p-10 font-bold text-center text-red-500">Colaborador não encontrado.</div>;

  const diasNoMes = new Date(mesParam.slice(0,4), mesParam.slice(5,7), 0).getDate();
  const arrayDias = Array.from({length: diasNoMes}, (_, i) => i + 1);

  // ── Cabeçalho no formato da folha oficial ─────────────────────────────────
  // "Lotação....:" — os pontos preenchem até a mesma coluna em todos os
  // rótulos, que é como a folha datilografada alinha os dois pontos.
  const rotulo = (texto) => `${texto}${".".repeat(Math.max(0, 11 - texto.length))}:`;
  const dataBR = (iso) => iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—";
  const periodoBR = `${dataBR(`${mesParam}-01`)} à ${dataBR(`${mesParam}-${String(diasNoMes).padStart(2, "0")}`)}`;

  // "01 SÁB" — o dia da semana ao lado do número, como na folha de papel.
  const SIGLA_DIA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
  const rotuloDia = (dia) => {
    const d = new Date(`${mesParam}-${String(dia).padStart(2, "0")}T12:00:00`);
    return `${String(dia).padStart(2, "0")} ${SIGLA_DIA[d.getDay()]}`;
  };

  // A jornada contratada, dia a dia. O domingo pode ter horário próprio; os
  // demais seguem o padrão. O intervalo sai pela duração quando a janela não
  // está cadastrada — o sistema guarda os minutos, não as horas de início e fim.
  const NOME_DIA = ["DOMINGO", "SEGUNDA", "TERÇA", "QUARTA", "QUINTA", "SEXTA", "SÁBADO"];
  const trabalhaNo = (n) => String(colaborador.dias_trabalho || "0,1,2,3,4,5,6").split(",").includes(String(n));

  // A janela do intervalo é o que a folha mostra ("int: 17:00 as 18:00"). Quem
  // ainda não tem a janela cadastrada cai na duração, para a linha não sair
  // vazia — mas o certo é preencher as duas horas no RH.
  const janelaIntervalo = (ehDom) => {
    const ini = (ehDom && colaborador.intervalo_dom_inicio) || colaborador.intervalo_inicio;
    const fim = (ehDom && colaborador.intervalo_dom_fim) || colaborador.intervalo_fim;
    if (ini && fim) return ` - int: ${ini} as ${fim}`;
    return colaborador.tempo_intervalo ? ` - int: ${colaborador.tempo_intervalo} min` : "";
  };

  const linhasHorario = [2, 3, 4, 5, 6, 0]
    .filter(trabalhaNo)
    .map(n => {
      const ehDom = n === 0;
      const ent = (ehDom && colaborador.horario_dom_entrada) || colaborador.horario_entrada || "—";
      const sai = (ehDom && colaborador.horario_dom_saida) || colaborador.horario_saida || "—";
      return `${NOME_DIA[n]} Ent: ${ent} Sai: ${sai}${janelaIntervalo(ehDom)}`;
    });

  // Calcula horas
  const calcularHorasDecimais = (h1, h2) => {
    if (!h1 || !h2) return 0;
    const diff = new Date(h2) - new Date(h1);
    if (diff < 0) return 0;
    return diff / (1000 * 60 * 60);
  };

  const fmtHoras = (horasDecimais) => {
    const h = Math.floor(horasDecimais);
    const m = Math.round((horasDecimais - h) * 60);
    return `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')}`;
  };

  let totalHorasMes = 0;

  const mascaraCNPJ = (v) => {
    if(!v) return "";
    v = v.replace(/\D/g, "");
    if (v.length > 14) v = v.substring(0, 14);
    v = v.replace(/^(\d{2})(\d)/, "$1.$2");
    v = v.replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3");
    v = v.replace(/\.(\d{3})(\d)/, ".$1/$2");
    v = v.replace(/(\d{4})(\d)/, "$1-$2");
    return v;
  };

  // O navegador nao deixa a pagina gravar um PDF sozinha: nao existe API para
  // isso. Os dois botoes abrem a mesma janela de impressao — o PDF e um
  // DESTINO escolhido la dentro. O que da para fazer de util e o nome do
  // arquivo: o Chrome usa o titulo da pagina como nome sugerido ao salvar em
  // PDF, entao sem isto a folha do funcionario nasce chamada
  // "Dashboard · Seldeestrela".
  const nomeDoArquivo = () => {
    const [ano, mes] = mesParam.split("-");
    const quem = (colaborador.nome || "colaborador").trim().replace(/\s+/g, " ");
    return `Espelho de ponto - ${quem} - ${mes}-${ano}`;
  };

  const salvarPdf = () => {
    const tituloOriginal = document.title;
    document.title = nomeDoArquivo();
    // Devolve o titulo quando a janela de impressao fecha, senao a aba fica
    // com o nome do arquivo para sempre. O setTimeout e rede de seguranca:
    // nem todo navegador dispara o afterprint.
    const restaurar = () => {
      document.title = tituloOriginal;
      window.removeEventListener("afterprint", restaurar);
    };
    window.addEventListener("afterprint", restaurar);
    setTimeout(restaurar, 60000);
    window.print();
  };

  // Descarta o retrato antigo e grava o cadastro de agora no lugar.
  const refazerRetrato = async () => {
    if (refazendo || !colaborador) return;
    if (!confirm("Refazer o retrato do contrato deste mês com os dados atuais do cadastro?")) return;
    setRefazendo(true);
    const { error } = await refazerEspelho(colaborador, mesParam);
    setRefazendo(false);
    if (error) { alert(error); return; }
    window.location.reload();
  };

  return (
    <div className="min-h-screen bg-card font-sans pb-20 print:bg-card print:pb-0">
      
      {/* Barra de Ações (Oculta na impressão) */}
      <div className="bg-card border-b border-line p-4 flex flex-wrap items-center justify-between gap-3 print:hidden max-w-[210mm] mx-3 sm:mx-auto mt-4 sm:mt-6 rounded-t-xl" style={{ marginTop: "calc(var(--erp-safe-top, 3.5rem) + 0.5rem)" }}>
         <button onClick={() => router.push("/dashboard/rh")} className="flex items-center gap-2 text-slate-900 font-bold hover:text-slate-800">
            <ArrowLeft size={20}/> Voltar
         </button>

         {/* Escolher o mês aqui. Antes o mês só chegava pela URL (?mes=), então
             quem entrava pelo menu caía sempre no mês atual e não tinha como
             ver agosto sem editar o endereço à mão. */}
         <label className="flex w-full items-center justify-between gap-2 text-xs font-bold uppercase tracking-widest text-subtle sm:w-auto sm:justify-start">
            Mês
            <input type="month" value={mesParam} max={new Date().toISOString().slice(0, 7)}
               onChange={e => trocarMes(e.target.value)}
               className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-card px-3 text-sm font-bold normal-case tracking-normal text-fg-soft outline-none focus:border-emerald-500 sm:flex-none" />
         </label>

         <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:gap-3">
            {/* Congelar um mês antigo usa o cadastro de hoje. Se o contrato já
                tinha mudado antes de alguém abrir a folha, o retrato nasce
                errado — e sem isto não haveria como corrigir. */}
            {fechamento && (
               <button onClick={refazerRetrato} disabled={refazendo}
                  className="w-full text-left text-xs font-bold text-fg hover:text-slate-800 underline underline-offset-2 disabled:opacity-40 sm:w-auto sm:text-right">
                  {refazendo ? "Atualizando..." : "Refazer retrato do contrato"}
               </button>
            )}
            {/* Todos os fixos num PDF só, para mandar ao RH (dono, 02/12/2026). */}
            <a href={`/dashboard/rh/espelho/todos`} title="Os espelhos de todos os fixos num PDF só"
               className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-card px-3 py-2.5 font-bold text-fg-soft sm:flex-none sm:px-4 sm:py-2">
               <Download size={18}/> Todos do mês
            </a>
            <button onClick={() => abrirAjusteDia(`${mesParam}-01`)} title="Ajustar ou lançar ponto deste colaborador em qualquer dia do mês"
               className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2.5 font-bold text-white shadow-lg shadow-emerald-600/20 transition-colors hover:bg-emerald-700 sm:flex-none sm:px-4 sm:py-2">
               <Clock3 size={18}/> Ajustar Ponto
            </button>
            <button onClick={() => window.print()} title="Enviar a folha para a impressora"
               className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-accent px-3 py-2.5 font-bold text-accent-fg shadow-lg shadow-emerald-600/20 transition-colors hover:bg-accent sm:flex-none sm:px-5 sm:py-2">
               <Printer size={18}/> Imprimir
            </button>
            <button onClick={salvarPdf} title="Abre a mesma janela, com o nome do arquivo pronto: escolha 'Salvar como PDF' no destino"
               className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-card px-3 py-2.5 font-bold text-fg-soft transition-colors hover:bg-white sm:flex-none sm:px-5 sm:py-2">
               <Download size={18}/> Salvar PDF
            </button>
         </div>
      </div>

      {/* Folha A4 */}
      <div className="folha-espelho max-w-[210mm] mx-3 sm:mx-auto bg-card py-0 px-3 sm:px-[10mm] shadow-md print:shadow-none print:p-0 print:m-0 min-h-[297mm] print:min-h-0 overflow-x-auto print:overflow-visible">
         <style dangerouslySetInnerHTML={{__html: `
           @media print {
             @page { size: A4 portrait; margin: 5mm; }
             body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }

             /* A folha ocupa o papel inteiro: A4 (297mm) menos as margens.
                Em coluna, so a tabela cresce - cabecalho e assinaturas ficam do
                tamanho do conteudo. As 31 linhas se distribuem no espaco que
                sobra, entao o mes cabe numa pagina so E sem faixa branca no
                rodape. Altura fixa por linha nao servia: ou sobrava papel, ou
                estourava para a segunda folha. */
             .folha-espelho {
               display: flex;
               flex-direction: column;
               height: 287mm;
               page-break-inside: avoid;
             }
             .tabela-ponto { flex: 1 1 auto; page-break-inside: avoid; }
             .tabela-ponto th, .tabela-ponto td {
               font-size: 8.5px !important;
               padding: 0 2px !important;
               height: auto !important;
             }
             .bloco-identificacao { font-size: 10.5px !important; }

             /* Banco de horas e adicionais sao analise interna do ERP, nao
                fazem parte do registro de jornada. Ficam na tela e fora do
                papel - senao empurrariam a folha para uma segunda pagina. */
             .fora-da-folha { display: none !important; }
           }

           /* Tela: linha curta para caber o mes sem rolagem vertical longa. */
           .tabela-ponto th, .tabela-ponto td {
             font-size: 9px !important;
             line-height: 1 !important;
             padding: 1px !important;
             height: 12px !important;
           }

           /* Tinta cheia. A folha e assinada, fotocopiada e arquivada, e o
              cinza claro do tema some na copia - o dado do trabalhador tem que
              sair legivel na terceira via. */
           .folha-espelho { color: #000; }
           .folha-espelho th, .folha-espelho td { color: #000; font-weight: 700; }

           /* O bloco de identificacao e datilografado. A fonte de largura fixa
              e o que faz os rotulos pontilhados alinharem os dois pontos numa
              coluna so, como no papel. */
           .bloco-identificacao {
             font-family: "Courier New", Courier, monospace;
             color: #000;
             font-weight: 700;
           }
         `}} />
         
         {/* Cabeçalho no formato da folha oficial da casa: título, dados do
             trabalhador à esquerda e o quadro de totais à direita. */}
         <div className="border border-slate-800 mb-1">
            <h1 className="text-[15px] font-black text-center uppercase tracking-[0.25em] py-0.5">
               Registro de Jornada Diária
            </h1>
            <div className="flex items-start justify-between border-t border-slate-800 px-1 py-0.5">
               <p className="text-2xs font-bold uppercase">{colaborador.unidade?.nome || "Empresa"}</p>
               <p className="text-3xs font-bold">CNPJ: {mascaraCNPJ(colaborador.unidade?.cnpj) || "—"}</p>
            </div>
            <div className="flex items-stretch border-t border-slate-800">
               <div className="bloco-identificacao flex-1 px-1 py-1 text-[10.5px] leading-[1.5]">
                  <p>{rotulo("Lotação")} {colaborador.setor || "Administrativo"}</p>
                  <p>{rotulo("Trabalhador")} {(colaborador.nome || "").toUpperCase()}</p>
                  <p>{rotulo("Admissão")} {dataBR(colaborador.data_admissao)}
                     <span className="ml-8">Cargo: {(colaborador.cargo || "—").toUpperCase()}</span></p>
                  <p>{rotulo("Período")} {periodoBR}</p>
                  <div className="flex">
                     <span className="shrink-0 whitespace-pre">{rotulo("Horário")} </span>
                     <div className="grid flex-1 grid-cols-2 gap-x-3">
                        {linhasHorario.map(l => <span key={l} className="text-[9.5px] leading-[1.5]">{l}</span>)}
                     </div>
                  </div>
               </div>
               {/* Totais do mês. O que depende de conferência da contabilidade
                   fica em branco, como na folha de papel. */}
               <table data-print-table className="tabela-totais border-l border-slate-800 text-3xs shrink-0" style={{ width: "38mm" }}>
                  <thead>
                     <tr>
                        <th className="border-b border-slate-800 px-1 font-black">TOTAIS</th>
                        <th className="border-b border-l border-slate-800 px-1 w-8">%</th>
                        <th className="border-b border-l border-slate-800 px-1 w-8">%</th>
                     </tr>
                  </thead>
                  <tbody>
                     {["H. E. Diurna", "H. E. Noturna", "Adic.Noturno", "Faltas"].map((rot, i) => (
                        <tr key={rot}>
                           <td className={`px-1 whitespace-nowrap ${i < 3 ? "border-b border-slate-800" : ""}`}>{rot}</td>
                           <td className={`border-l border-slate-800 text-center font-bold ${i < 3 ? "border-b border-slate-800" : ""}`}>{rot === "Faltas" && faltasMes.size ? (() => { const inj = [...faltasMes.values()].filter((f) => f.tipo === "falta_injustificada").length; return `${faltasMes.size}${inj !== faltasMes.size ? ` (${inj} s/ just.)` : ""}`; })() : ""}</td>
                           <td className={`border-l border-slate-800 ${i < 3 ? "border-b border-slate-800" : ""}`}></td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </div>
         </div>

         {/* Tabela de Pontos */}
          <table data-print-table className="tabela-ponto w-full min-w-[680px] print:min-w-0 border-collapse border border-slate-800 text-center">
            <thead>
               {/* Duas linhas de cabeçalho, como na folha: INTERVALO e HORAS
                   EXTRAS são grupos com subcolunas. */}
               <tr className="bg-card">
                  <th rowSpan={2} className="border border-slate-800 !py-0 !px-1 w-14">DIAS</th>
                  <th rowSpan={2} className="border border-slate-800 !py-0 !px-1 w-16">ENTRADA</th>
                  <th colSpan={2} className="border border-slate-800 !py-0 !px-1">INTERVALO</th>
                  <th rowSpan={2} className="border border-slate-800 !py-0 !px-1 w-16">SAÍDA</th>
                  <th colSpan={3} className="border border-slate-800 !py-0 !px-1">HORAS EXTRAS</th>
                  <th rowSpan={2} className="border border-slate-800 !py-0 !px-1">ASSINATURA<br/>DO TRABALHADOR</th>
                  <th rowSpan={2} className="border border-slate-800 !py-0 !px-1 w-10 print:hidden text-3xs font-black">AJUSTAR</th>
               </tr>
               <tr className="bg-card">
                  <th className="border border-slate-800 !py-0 !px-1 w-16">INÍCIO</th>
                  <th className="border border-slate-800 !py-0 !px-1 w-16">FIM</th>
                  <th className="border border-slate-800 !py-0 !px-1 w-12">ENTRADA</th>
                  <th className="border border-slate-800 !py-0 !px-1 w-12">SAÍDA</th>
                  <th className="border border-slate-800 !py-0 !px-1 w-12">TOTAIS</th>
               </tr>
            </thead>
            <tbody>
               {arrayDias.map(dia => {
                  const dataString = `${mesParam}-${dia.toString().padStart(2,'0')}`;
                  const reg = pontos.find(p => p.data_referencia === dataString);
                  
                  // Verifica atestado médico
                  const atestado = atestadosMes.find(a => {
                     const ini = String(a.data_inicio).slice(0, 10);
                     const fim = String(a.data_fim || a.data_inicio).slice(0, 10);
                     return ini <= dataString && dataString <= fim;
                  });

                  // Verifica se é folga
                  const dataObj = new Date(dataString + "T12:00:00Z");
                  const diaSemana = dataObj.getUTCDay().toString();
                  const isFolgaFixa = colaborador?.dias_trabalho ? !colaborador.dias_trabalho.split(',').includes(diaSemana) : false;
                  const esporadica = folgasEsporadicas.find(f => String(f.data_folga).slice(0, 10) === dataString);
                  const isFolgaEsporadica = !!esporadica;
                  const isFolga = isFolgaFixa || isFolgaEsporadica;
                  const feriado = feriadosMes.find(f => String(f.data).slice(0, 10) === dataString);

                  // Verifica se há batidas reais gravadas no dia
                  const temBatida = Boolean(reg && (reg.hora_entrada || reg.hora_saida_intervalo || reg.hora_retorno_intervalo || reg.hora_saida));

                  // Falta lançada no dia (e não bateu ponto).
                  const falta = faltasMes.get(dataString);
                  if (falta && !temBatida) {
                      const just = falta.tipo === "falta_justificada";
                      return (
                         <tr key={dia} className={just ? "bg-amber-50" : "bg-rose-50"}>
                            <td className="border border-slate-800 !py-0 !px-1 font-bold text-left">{rotuloDia(dia)}</td>
                            <td colSpan={7} className="border border-slate-800 !py-0 !px-1 font-black tracking-[0.15em]">
                                {just ? "FALTA JUSTIFICADA" : "FALTA"} — {String(falta.titulo || "").toUpperCase()}
                            </td>
                            <td className="border border-slate-800 !py-0 !px-1 font-bold tracking-[0.10em] text-3xs">{just ? "JUSTIFICADA" : "SEM JUSTIFICATIVA"}</td>
                            <td className="border border-slate-800 !py-0 !px-1 print:hidden text-center"><button type="button" onClick={() => abrirAjusteDia(dataString)} className="p-0.5 hover:bg-slate-200 rounded text-slate-700" title="Ajustar ou anular a falta"><Edit3 size={11} className="inline" /></button></td>
                         </tr>
                      );
                  }

                  // Se tem Atestado Médico no dia (e não bateu ponto)
                  if (atestado && !temBatida) {
                      return (
                         <tr key={dia} className="bg-zinc-100/80">
                            <td className="border border-slate-800 !py-0 !px-1 font-bold text-zinc-900 text-left">{rotuloDia(dia)}</td>
                            <td colSpan={7} className="border border-slate-800 !py-0 !px-1 font-black tracking-[0.15em] text-zinc-900 bg-zinc-100/60">
                                🏥 ATESTADO MÉDICO — AUSÊNCIA ABONADA {atestado.cid ? `(CID ${atestado.cid})` : ""}
                            </td>
                            <td className="border border-slate-800 !py-0 !px-1 font-bold tracking-[0.10em] text-zinc-900 bg-zinc-100/60 text-3xs">ABONADO — NÃO DESCONTAR</td>
                            <td className="border border-slate-800 !py-0 !px-1 print:hidden text-center"><button type="button" onClick={() => abrirAjusteDia(dataString)} className="p-0.5 hover:bg-slate-200 rounded text-slate-700" title="Ajustar batidas ou presença neste dia"><Edit3 size={11} className="inline" /></button></td>
                         </tr>
                      );
                  }

                  const partesFolga = [];
                  if (isFolgaFixa) partesFolga.push("FOLGA SEMANAL");
                  else if (isFolgaEsporadica) partesFolga.push(diaSemana === "0" ? "FOLGA DE DOMINGO" : "FOLGA PROGRAMADA");
                  if (feriado) partesFolga.push(`FERIADO${feriado.nome ? " - " + String(feriado.nome).toUpperCase() : ""}`);
                  const textoFolga = partesFolga.join("   ·   ");

                  if ((isFolga || feriado) && !temBatida) {
                      return (
                         <tr key={dia}>
                            <td className="border border-slate-800 !py-0 !px-1 font-bold bg-white text-fg text-left">{rotuloDia(dia)}</td>
                            <td colSpan={7} className="border border-slate-800 !py-0 !px-1 font-black tracking-[0.18em] bg-white">{textoFolga}</td>
                            <td className="border border-slate-800 !py-0 !px-1 font-bold tracking-[0.12em] bg-white text-3xs">{partesFolga[0]} — NÃO ASSINAR</td>
                            <td className="border border-slate-800 !py-0 !px-1 print:hidden text-center"><button type="button" onClick={() => abrirAjusteDia(dataString)} className="p-0.5 hover:bg-slate-200 rounded text-slate-700" title="Lançar batidas ou alterar folga deste domingo/dia"><Edit3 size={11} className="inline" /></button></td>
                         </tr>
                      );
                  }
                  
                  // Calculando horas do dia
                  let horasDia = 0;
                  if (reg && reg.hora_entrada && reg.hora_saida_intervalo) {
                     horasDia += calcularHorasDecimais(reg.hora_entrada, reg.hora_saida_intervalo);
                  }
                  if (reg && reg.hora_retorno_intervalo && reg.hora_saida) {
                     horasDia += calcularHorasDecimais(reg.hora_retorno_intervalo, reg.hora_saida);
                  }
                  totalHorasMes += horasDia;

                  const horaStr = (iso) => iso ? new Date(iso).toLocaleTimeString('pt-BR').slice(0,5) : "";

                  return (
                     <tr key={dia}>
                        <td className="border border-slate-800 !py-0 !px-1 font-bold text-left">{rotuloDia(dia)}</td>
                        <td className="border border-slate-800 !py-0 !px-1">{horaStr(reg?.hora_entrada)}</td>
                        <td className="border border-slate-800 !py-0 !px-1">{horaStr(reg?.hora_saida_intervalo)}</td>
                        <td className="border border-slate-800 !py-0 !px-1">{horaStr(reg?.hora_retorno_intervalo)}</td>
                        <td className="border border-slate-800 !py-0 !px-1">{horaStr(reg?.hora_saida)}</td>
                        {/* Hora extra é conferência da contabilidade: a folha
                            de papel também sai em branco para preenchimento. */}
                        <td className="border border-slate-800 !py-0 !px-1"></td>
                        <td className="border border-slate-800 !py-0 !px-1"></td>
                        <td className="border border-slate-800 !py-0 !px-1"></td>
                        <td className="border border-slate-800 !py-0 !px-1"></td>
                        <td className="border border-slate-800 !py-0 !px-1 print:hidden text-center"><button type="button" onClick={() => abrirAjusteDia(dataString)} className="p-0.5 hover:bg-emerald-100 rounded text-emerald-800" title="Ajustar batidas deste dia"><Edit3 size={11} className="inline" /></button></td>
                     </tr>
                  );
               })}
            </tbody>
            <tfoot>
               <tr className="bg-card">
                  <td colSpan={5} className="border border-slate-800 !py-1 !px-2 text-right font-bold uppercase text-3xs">Total de Horas no Mês:</td>
                  <td colSpan={4} className="border border-slate-800 !py-1 !px-2 text-left font-bold text-2xs">{fmtHoras(totalHorasMes)} hrs</td>
                  <td className="border border-slate-800 !py-1 !px-2 print:hidden"></td>
               </tr>
            </tfoot>
         </table>

         {/* Rodape de assinatura: tres campos iguais - mesma largura, mesma
             linha, mesmo rotulo embaixo. A data ficava mais baixa e mais
             estreita que as assinaturas, e a folha parecia montada em dois
             momentos. Quem assina espera os tres campos no mesmo nivel. */}
         <div className="mt-14 grid grid-cols-3 items-end gap-8 px-1 text-3xs print:mt-[18mm]">
            {[
               { chave: "data", rotulo: "Data", comBarras: true },
               { chave: "trabalhador", rotulo: colaborador.nome },
               { chave: "responsavel", rotulo: "Responsável Lotação" },
            ].map(campo => (
               <div key={campo.chave} className="text-center">
                  {/* As barras fazem parte da linha, nao ficam em cima dela:
                      a linha preta e a mesma das outras duas colunas, so
                      dividida em dia / mes / ano. Sem as barras quem preenche
                      a mao nao sabe onde termina um campo e comeca o outro. */}
                  {campo.comBarras ? (
                     <div className="flex items-end">
                        <span className="flex-1 border-t border-slate-800" />
                        <span className="px-1 leading-[0.4] text-black">/</span>
                        <span className="flex-1 border-t border-slate-800" />
                        <span className="px-1 leading-[0.4] text-black">/</span>
                        <span className="flex-[1.6] border-t border-slate-800" />
                     </div>
                  ) : (
                     <div className="border-t border-slate-800" />
                  )}
                  <p className="pt-1 uppercase font-bold tracking-wide text-black">{campo.rotulo}</p>
               </div>
            ))}
         </div>

         {/* Hora extra e adicional noturno — dia a dia */}
         {(() => {
            // entradaDoDia: quem bate antes do turno não ganha hora extra por
            // ter chegado cedo. A batida real continua no espelho e no livro;
            // o corte é só na conta.
            const dias = calcularAdicionaisPorDia(pontos, feriadosMes, opcoesDaCasa(colaborador, {
              folgas: folgasEsporadicas, regras: rgEsp,
              entradaDoDia: (d) => entradaContratadaDoDia(colaborador, d),
            }));
            if (!dias.length) return null;
            const tot = dias.reduce((a, d) => ({ e: a.e + d.minExtra, n: a.n + d.minNoturno, f: a.f + d.minFeriado }), { e: 0, n: 0, f: 0 });
            const fmtM = (m) => m > 0 ? `${m} min` : "—";
            return (
               <div className="fora-da-folha mt-2 print:mt-1">
                  <p className="text-3xs font-bold uppercase tracking-widest mb-0.5">Hora extra e adicionais — dia a dia</p>
                  <table className="w-full border-collapse text-3xs">
                     <thead>
                        <tr className="bg-card">
                           <th className="border border-slate-800 !py-1 !px-2 text-left">Dia</th>
                           <th className="border border-slate-800 !py-1 !px-2 text-right">Hora extra (+{rgEsp.extraPct}%)</th>
                           <th className="border border-slate-800 !py-1 !px-2 text-right">Ad. noturno (+{rgEsp.noturnoPct}%)</th>
                           <th className="border border-slate-800 !py-1 !px-2 text-right">Feriado (+100%)</th>
                        </tr>
                     </thead>
                     <tbody>
                        {dias.map(d => (
                           <tr key={d.data}>
                              <td className="border border-slate-800 !py-0.5 !px-2">{d.data ? d.data.split("-").reverse().join("/") : "—"}</td>
                              {/* Passou de 2h no dia: os minutos continuam
                                  devidos, mas o art. 59 da CLT limita o
                                  acréscimo a duas horas — e é esse também o
                                  teto do acordo de banco de horas da casa.
                                  Quem monta a escala precisa ver o dia. */}
                              <td className={`border border-slate-800 !py-0.5 !px-2 text-right font-bold ${d.extraAcimaDoLimite > 0 ? "text-red-700" : ""}`}>
                                 {fmtM(d.minExtra)}
                                 {d.extraAcimaDoLimite > 0 && <span className="ml-1 font-black">· {d.extraAcimaDoLimite} min acima do limite</span>}
                              </td>
                              <td className="border border-slate-800 !py-0.5 !px-2 text-right font-bold">{fmtM(d.minNoturno)}</td>
                              <td className="border border-slate-800 !py-0.5 !px-2 text-right font-bold">{fmtM(d.minFeriado)}</td>
                           </tr>
                        ))}
                     </tbody>
                     <tfoot>
                        <tr className="bg-card">
                           <td className="border border-slate-800 !py-1 !px-2 text-right font-bold uppercase text-3xs">Totais:</td>
                           <td className="border border-slate-800 !py-1 !px-2 text-right font-black">{fmtM(tot.e)}</td>
                           <td className="border border-slate-800 !py-1 !px-2 text-right font-black">{fmtM(tot.n)}</td>
                           <td className="border border-slate-800 !py-1 !px-2 text-right font-black">{fmtM(tot.f)}</td>
                        </tr>
                     </tfoot>
                  </table>
               </div>
            );
         })()}

         <div className="mt-2 text-3xs text-slate-900 leading-snug">
            <b>Descanso Semanal Remunerado (DSR):</b> incluso na remuneração mensal (Lei 605/49). {rgCct
              ? `Adicional noturno de ${rgEsp.noturnoPct}% das ${String(rgEsp.noturnoInicioH).padStart(2, "0")}h00 às ${String(rgEsp.noturnoFimH).padStart(2, "0")}h00 (CCT Foz 2026/2027, cl. 13; jornada iniciada após 05h00 não é noturna), com hora noturna reduzida de 52min30s entre 22h00 e 05h00 (CLT art. 73). Hora extra além da jornada contratada com acréscimo de ${rgEsp.extraPct}% (CCT cl. 10); tolerância de 5 min por marcação, limitada a 10 min diários (CLT art. 58, §1º). Feriado trabalhado sem compensação com adicional de ${rgEsp.feriadoPct}% (CCT cl. 17).`
              : `Adicional noturno de ${rgEsp.noturnoPct}% das 22h00 às 05h00, com hora noturna reduzida de 52min30s (CLT art. 73). Hora extra além da jornada contratada com acréscimo de ${rgEsp.extraPct}%; tolerância de 5 min por marcação, limitada a 10 min diários (CLT art. 58, §1º). Feriado trabalhado com adicional de ${rgEsp.feriadoPct}%.`}
         </div>

         
         <div className="mt-2 text-3xs text-center text-fg">
            Documento gerado pelo sistema REP-A. Reconhecimento de marcação de ponto nos termos da Portaria MTP nº 671/2021.
            {fechamento?.fechado_em && ` Mês encerrado em ${new Date(fechamento.fechado_em).toLocaleDateString("pt-BR")} — jornada contratada congelada nesta data.`}
         </div>

      </div>

      <ModalAjustePonto
        aberto={modalAjusteAberto}
        onClose={() => setModalAjusteAberto(false)}
        colaborador={colaborador}
        dataReferencia={diaParaAjustar}
        registroPonto={pontos.find((p) => p.data_referencia === diaParaAjustar) || null}
        ehFolgaDomingoAtual={folgasEsporadicas.some((f) => String(f.data_folga).slice(0, 10) === diaParaAjustar)}
        unidadeId={colaborador?.unidade_id || unidadeAtiva}
        sessao={sessao}
        faltaDoDia={diaParaAjustar ? faltasMes.get(diaParaAjustar) || null : null}
        atestadoDoDia={diaParaAjustar ? atestadosMes.find((a) => String(a.data_inicio).slice(0, 10) <= diaParaAjustar && diaParaAjustar <= String(a.data_fim || a.data_inicio).slice(0, 10)) || null : null}
        onSalvo={async () => { recarregarPontos(); carregarFaltas(); const r = await fetchAtestados(colabId); setAtestadosMes(r.data || []); }}
      />

    </div>
  );
}
