"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import PreviaEtiqueta60x40 from "./etiquetas/PreviaEtiqueta60x40";
import { ArrowLeft, Bluetooth, Check, CheckCircle2, SlidersHorizontal, ChefHat, FolderOpen, Maximize2, Mic, Minus, Plus, Printer, RefreshCw, Save, Search, Tag, Trash2, UserRound, X, XCircle, List, ChevronRight, ChevronDown } from "lucide-react";
import { useERP } from "../context/ERPContext";
import { fetchColaboradores } from "../lib/rh";
import { CONSERVACAO, criarEtiqueta, excluirListaEtiquetas, fetchListasEtiquetas, gerarCodigo, salvarListaEtiquetas } from "../lib/etiquetas";
import { fetchValidadesEtiqueta, fetchPerfisEtiquetas } from "../lib/parametros";
import { imprimirHtml } from "../lib/imprimir";
import { criarEscuta, vozDisponivel } from "../lib/hefisto-voz";
import { areaDoFuncionario, equipeParaEtiquetar } from "../lib/equipe-area.mjs";
import { registrarAuditoria } from "../lib/hefisto-acoes";
import { conectarImpressoraBluetooth, imprimirEtiquetasBluetooth, enviarBytesTermicaBluetooth } from "../lib/impressaoTermica";
import { escolherLinguagemBluetooth } from "../lib/bluetooth-linguagem.mjs";
const lerLinguagemBt = () => { try { return localStorage.getItem("hefisto.bt.linguagem") || "auto"; } catch { return "auto"; } };
import { WebUsbDisponivel, imprimirEtiquetaMdk022Usb, imprimirFilaMdk022Usb } from "../lib/impressaoMdk022";
import { limitarEscala, rotuloEscala, PASSO_ESCALA, ESCALA_MIN, ESCALA_MAX, carregarImagem, layoutNome } from "../lib/etiqueta-centralizada.mjs";
import { PARAMETRO_LOTE, chaveDeNome, loteDaUrl } from "../lib/etiquetas-pedido.mjs";
import { carregarCatalogoEtiquetas } from "../lib/etiquetas-catalogo";

const UNIDADES = ["UN", "UNIDADE", "GARRAFA", "LATA", "KG", "G", "L", "ML", "CX", "PCT", "BANDEJA"];
const TAMANHOS = {
  "60x40": { w: 60, h: 40, pad: 1.5, titulo: 3.8, texto: 2.2, pequeno: 1.7, qr: 32 },
  "80x40": { w: 80, h: 40, pad: 2, titulo: 4.1, texto: 2.75, pequeno: 2.15, qr: 41 },
  "60x60": { w: 60, h: 60, pad: 2.5, titulo: 4.3, texto: 2.8, pequeno: 2.25, qr: 55 },
};

const numero = valor => Number(valor) || 0;
const validadeDe = (momento, dias) => new Date(momento.getTime() + Math.max(0, numero(dias)) * 86400000);
const dataHora = data => data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const dataCurta = data => data.toLocaleDateString("pt-BR");
// "Apenas imagem" precisa da imagem carregada antes de desenhar no canvas.
async function comImagensCarregadas(lista) {
  return Promise.all(lista.map(async (p) => (p.modeloEtiqueta === "logo" && !p.logoImagem ? { ...p, logoImagem: await carregarImagem(p.logoEtiqueta) } : p)));
}

// Mesmo cálculo da impressora (203 dpi = 8 pontos por mm): a prévia mostra o
// nome no tamanho e nas linhas em que ele vai sair.
const PONTOS_MM = 8;
function layoutNomeDaPrevia(nomes, dim, escala, rodape) {
  if (typeof document === "undefined") return null;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  const margem = dim.pad + 1;
  const w = Math.round((dim.w - 2 * margem) * PONTOS_MM);
  const h = Math.round((dim.h - 2 * margem) * PONTOS_MM);
  return layoutNome(ctx, w, h, { nomes, escala, rodape });
}

const AREAS = ["cozinha", "bar"];
const chaveListasLocais = (unidadeId, setor) => `hefisto_listas_etiquetas_${unidadeId || "sem-unidade"}_${setor || "todos"}`;

function lerListasLocais(unidadeId, setor) {
  try { return JSON.parse(localStorage.getItem(chaveListasLocais(unidadeId, setor)) || "[]"); } catch { return []; }
}

function gravarListasLocais(unidadeId, setor, listas) {
  try { localStorage.setItem(chaveListasLocais(unidadeId, setor), JSON.stringify(listas)); } catch {}
}

const normalizarVoz = valor => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const UNIDADES_VOZ = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const NUMEROS_VOZ = { ...UNIDADES_VOZ, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezassete: 17, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100 };

function converterNumerosDaVoz(texto) {
  let convertido = normalizarVoz(texto);
  const dezenas = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
  convertido = convertido.replace(/\b(vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa) e (um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove)\b/g, (_, dezena, unidade) => String(dezenas[dezena] + UNIDADES_VOZ[unidade]));
  return convertido.replace(/\b(zero|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezassete|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem)\b/g, palavra => String(NUMEROS_VOZ[palavra]));
}

function nomeBonitoVoz(nome) {
  return String(nome || "").trim().replace(/\b\w/g, letra => letra.toUpperCase());
}

function Aviso({ aviso, fechar }) {
  // fechar chega como função nova a cada render do pai. Com ela na lista de
  // dependências, o efeito reiniciava o cronômetro a CADA renderização — e a
  // tela de etiquetas renderiza o tempo todo (busca, seleção, fila). O aviso
  // só sumia quando a tela finalmente parava, muito depois dos 1,6s.
  //
  // A ref guarda sempre a última versão da função sem entrar nas dependências.
  const fecharRef = useRef(fechar);
  fecharRef.current = fechar;

  useEffect(() => {
    // Confirmação de rotina ("X adicionado à fila") o operador já sabe que deu
    // certo — banner tapando a tela só atrasa a próxima etiqueta. Erro fica
    // mais tempo: esse precisa ser lido antes de sumir.
    const timer = setTimeout(() => fecharRef.current(), aviso.duracao || (aviso.tipo === "erro" ? 5200 : 1400));
    return () => clearTimeout(timer);
  }, [aviso]);
  return <div className={`etq-toast ${aviso.tipo}`}>
    {aviso.tipo === "ok" ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
    <span>{aviso.texto}</span><button onClick={fechar}><X size={17} /></button>
  </div>;
}

// Prévia de qualquer etiqueta (completa, só nome, só imagem) no tamanho real,
// ampliada ou reduzida só para caber na tela — o mesmo papel que vai impresso.
const FORMATO_ROTULO = { validade: "Completa", nome: "Somente nome", logo: "Apenas imagem" };
function PreviaEtiqueta({ item, tamanho, responsavel, unidadeInfo, momento, larguraMax = 300 }) {
  const dim = TAMANHOS[tamanho] || TAMANHOS["60x40"];
  const larguraPx = dim.w * 3.7795;                 // mm -> px
  const escalaTela = Math.min(1.5, larguraMax / larguraPx);
  return (
    <div style={{ width: `${larguraPx * escalaTela}px`, height: `${dim.h * 3.7795 * escalaTela}px`, boxShadow: "0 2px 10px rgba(15,23,42,0.18)", background: "#fff", overflow: "hidden" }}>
      <div style={{ transform: `scale(${escalaTela})`, transformOrigin: "top left" }}>
        <EtiquetaPapel item={item} responsavel={responsavel} unidadeInfo={unidadeInfo} momento={momento} tamanho={tamanho} tipoEtiqueta={item.tipoEtiqueta || "aberto"} />
      </div>
    </div>
  );
}

function EtiquetaPapel({ item, responsavel, unidadeInfo, momento, tamanho = "60x40", tipoEtiqueta }) {
  const dim = TAMANHOS[tamanho] || TAMANHOS["60x40"];
  if (item.modeloEtiqueta === "logo") {
    const escala = limitarEscala(item.escalaLogo);
    const lado = `${Math.min(100, 80 * escala)}%`;
    return <div className="etiqueta-rapida-papel etiqueta-somente-imagem" style={{ width: `${dim.w}mm`, height: `${dim.h}mm`, padding: `${dim.pad + 1}mm`, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", boxSizing: "border-box" }}>
      {item.logoEtiqueta
        ? <img src={item.logoEtiqueta} alt="" style={{ maxWidth: lado, maxHeight: lado, objectFit: "contain" }} />
        : <span style={{ fontSize: "2.4mm", fontWeight: 800, color: "#64748b", textAlign: "center" }}>Adicione a imagem</span>}
    </div>;
  }
  if (item.modeloEtiqueta === "nome") {
    const nomes = [item.nome, item.nome2].map(n => String(n || "").trim()).filter(Boolean);
    const rodape = item.informarQuantidade && numero(item.quantidade) > 0 ? `${item.quantidade} ${item.unidade || "UN"}` : "";
    const lay = layoutNomeDaPrevia(nomes, dim, item.escalaNome, rodape);
    const mm = (pontos) => `${pontos / PONTOS_MM}mm`;
    return <div className="etiqueta-rapida-papel etiqueta-somente-nome" style={{ width: `${dim.w}mm`, height: `${dim.h}mm`, padding: `${dim.pad + 1}mm`, background: "#fff", color: "#000", fontFamily: "Arial,Helvetica,sans-serif", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", boxSizing: "border-box" }}>
      <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: lay ? mm(lay.espacoEntreNomes) : "1.2mm" }}>
        {lay
          ? lay.blocos.map((linhas, i) => (
              <div key={i} style={{ textAlign: "center" }}>
                {linhas.map((linha, j) => <div key={j} style={{ fontSize: mm(lay.fonte), lineHeight: mm(lay.alturaLinha), fontWeight: 900, whiteSpace: "nowrap" }}>{linha}</div>)}
              </div>
            ))
          : nomes.map((nome, i) => <div key={i} style={{ fontSize: `${dim.titulo * 2}mm`, fontWeight: 900, textAlign: "center", textTransform: "uppercase" }}>{nome}</div>)}
        {lay?.rodape && <div style={{ fontSize: mm(lay.fonteRodape), fontWeight: 800, marginTop: mm(lay.fonteRodape * 0.3) }}>{lay.rodape}</div>}
      </div>
    </div>;
  }

  const validade = validadeDe(momento, item.dias);
  // 60x40: o desenho é o mesmo que a MDK-022 imprime (sem QR Code).
  if (tamanho === "60x40") {
    const origem60 = typeof window !== "undefined" ? window.location.origin : "";
    return <div className="etiqueta-rapida-papel" style={{ width: `${dim.w}mm`, height: `${dim.h}mm`, background: "#fff", overflow: "hidden" }}>
      <PreviaEtiqueta60x40
        largura={`${dim.w}mm`}
        altura={`${dim.h}mm`}
        dados={{ codigo: item.codigo, produto: item.nome, conservacao: item.conservacao, tipoEtiqueta, momento, validade, responsavel: responsavel?.nome || responsavel || "", lote: item.lote || "COZINHA" }}
      />
      {/* QR escondido: a impressão por Bluetooth (impressaoTermica) ainda o busca aqui */}
      <div style={{ display: "none" }} aria-hidden="true"><QRCodeSVG data-qr-codigo={item.codigo} value={`${origem60}/rastreio/${item.codigo}`} size={dim.qr * 0.65} level="M" /></div>
    </div>;
  }
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const labelTipo = tipoEtiqueta === "aberto" ? "MANIPULADO" : "FECHADO";
  const labelManip = tipoEtiqueta === "aberto" ? "MANIPULAÇÃO:" : "ETIQUETADO:";

  return (
    <div className="etiqueta-rapida-papel" style={{
      width: `${dim.w}mm`,
      height: `${dim.h}mm`,
      padding: "0.8mm 1.5mm 0.8mm 1.5mm",
      background: "#fff",
      color: "#000",
      fontFamily: "Arial, Helvetica, sans-serif",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      overflow: "hidden",
      boxSizing: "border-box",
      position: "relative"
    }}>
      {/* 1. PRODUTO NO TOPO (Nível 1 — Maior e Bold Forte, Sem Vazio Superior) */}
      <div>
        <div style={{
          fontSize: `${item.nome?.length > 22 ? "3.2mm" : "4.2mm"}`,
          lineHeight: 1.05,
          fontWeight: 950,
          textTransform: "uppercase",
          letterSpacing: "-0.2px",
          color: "#000",
          wordBreak: "break-word"
        }}>
          {item.nome}
        </div>

        {/* 2. CONSERVAÇÃO / TIPO (Esquerda) + PESO / QTD (Direita) (Nível 2 — Bold) */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: `${dim.texto * 0.85}mm`,
          fontWeight: 900,
          marginTop: "0.6mm",
          marginBottom: "0.4mm",
          color: "#000"
        }}>
          <span>{item.conservacao?.toUpperCase()} / {labelTipo}</span>
          {numero(item.quantidade) > 0 && (
            <span style={{ fontWeight: 950 }}>{item.quantidade} {item.unidade}</span>
          )}
        </div>

        {/* 3. DIVISÓRIA 1 */}
        <div style={{ height: "0.3mm", background: "#000", margin: "0.3mm 0 0.5mm 0" }} />

        {/* 4. BLOCO DE DATAS & LOTE (Compactado Verticialmente, Validade em Destaque) */}
        <div style={{ fontSize: `${dim.texto * 0.85}mm`, lineHeight: 1.2, fontWeight: 700 }}>
          <div style={{ display: "flex", gap: "1.5mm" }}>
            <span style={{ width: "20mm", fontWeight: 900 }}>{labelManip}</span>
            <span>{dataHora(momento)}</span>
          </div>
          <div style={{ display: "flex", gap: "1.5mm", fontSize: `${dim.texto * 0.98}mm`, fontWeight: 950, margin: "0.1mm 0" }}>
            <span style={{ width: "20mm" }}>VALIDADE:</span>
            <span>{tipoEtiqueta === "aberto" ? dataHora(validade) : dataCurta(validade)}</span>
          </div>
          <div style={{ display: "flex", gap: "1.5mm" }}>
            <span style={{ width: "20mm", fontWeight: 900 }}>LOTE:</span>
            <span>{item.lote || "COZINHA"}</span>
          </div>
        </div>

        {/* 5. SEGUNDA DIVISÓRIA */}
        <div style={{ height: "0.3mm", background: "#000", margin: "0.5mm 0 0.4mm 0" }} />

        {/* 6. RESPONSÁVEL (RESP. em Negrito, Nome Completo) */}
        <div style={{ fontSize: `${dim.texto * 0.78}mm`, fontWeight: 700, lineHeight: 1.1, textTransform: "uppercase" }}>
          <span style={{ fontWeight: 900 }}>RESP.:</span> {String(responsavel?.nome || responsavel || "JOSEPH ANDREY GOMES DA SILVA").toUpperCase()}
        </div>
      </div>

      {/* 7. RODAPÉ (Empresa na esquerda + QR Code e Código no canto inferior direito, QR Mais Alto) */}
      <div style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        borderTop: "0.3mm solid #000",
        paddingTop: "0.4mm",
        marginTop: "0.4mm"
      }}>
        <div style={{ textTransform: "uppercase", maxWidth: "34mm" }}>
          <div style={{ fontSize: `${dim.pequeno * 1.05}mm`, fontWeight: 950 }}>SELDEESTRELA</div>
          <div style={{ fontSize: `${dim.pequeno * 0.75}mm`, fontWeight: 700, opacity: 0.9 }}>COMIDAS NORTISTAS</div>
          <div style={{ fontSize: `${dim.pequeno * 0.75}mm`, fontWeight: 900, fontFamily: "monospace" }}>#{item.codigo}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.1mm", marginBottom: "0.5mm" }}>
          <QRCodeSVG data-qr-codigo={item.codigo} value={`${origem}/rastreio/${item.codigo}`} size={dim.qr * 0.65} level="M" />
          <div style={{ fontSize: `${dim.pequeno * 0.75}mm`, fontWeight: 900, fontFamily: "monospace" }}>#{item.codigo}</div>
        </div>
      </div>
    </div>
  );
}

export default function EtiquetasRapidas() {
  // Janela do produto enxuta (dono, 28/11/2026: "mais bonita, mais rápida,
  // mais prática"): prévia no topo, quantidade e validade, o resto recolhido.
  const [maisOpcoesEtq, setMaisOpcoesEtq] = useState(false);
  const [diasOutro, setDiasOutro] = useState(false);
  const router = useRouter();
  const { unidadeAtiva, unidadeInfo, sessao, abrirMenu } = useERP();
  // Não há mais escolha de área: abre em "quem está etiquetando" e mostra os
  // produtos da cozinha e do bar juntos. O ?dept= dos cards só define o lote.
  const dept = useSearchParams().get("dept");
  const setorDaUrl = dept === "cozinha" || dept === "bar" ? dept : "";
  const [funcionarios, setFuncionarios] = useState([]);
  const [responsavelId, setResponsavelId] = useState("");
  const [produtos, setProdutos] = useState([]);
  const [item, setItem] = useState(null);
  const [fila, setFila] = useState([]);
  const [filaImpressao, setFilaImpressao] = useState([]);
  const [nomeLivre, setNomeLivre] = useState("");
  const [criandoLivre, setCriandoLivre] = useState(false);
  const [categorias, setCategorias] = useState([]);
  const [categoriaId, setCategoriaId] = useState("");
  const [busca, setBusca] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [catalogoPronto, setCatalogoPronto] = useState(false); // lista de produtos já lida (para a fila do Assistente)
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [tipoEtiqueta, setTipoEtiqueta] = useState("aberto");
  const [modeloEtiqueta, setModeloEtiqueta] = useState("validade");
  // Tamanho do nome / da imagem nos formatos "Somente nome" e "Apenas imagem".
  const [escalaNome, setEscalaNome] = useState(() => { try { return limitarEscala(localStorage.getItem("hefisto_etq_escala_nome") || 1); } catch { return 1; } });
  const [escalaLogo, setEscalaLogo] = useState(() => { try { return limitarEscala(localStorage.getItem("hefisto_etq_escala_logo") || 1); } catch { return 1; } });
  useEffect(() => { try { localStorage.setItem("hefisto_etq_escala_nome", String(escalaNome)); } catch {} }, [escalaNome]);
  useEffect(() => { try { localStorage.setItem("hefisto_etq_escala_logo", String(escalaLogo)); } catch {} }, [escalaLogo]);
  // Antes de QUALQUER impressão, a confirmação mostra a prévia do que vai sair.
  const [confirmacao, setConfirmacao] = useState(null); // { origem: "agora" | "fila", lista }
  const [vozAberta, setVozAberta] = useState(false);
  const [ouvindoVoz, setOuvindoVoz] = useState(false);
  const [textoVoz, setTextoVoz] = useState("");
  const [respostaVoz, setRespostaVoz] = useState("Fale todos os produtos e quantidades em uma unica frase.");
  const escutaVozRef = useRef(null);
  const [listasSalvas, setListasSalvas] = useState([]);
  const [confirmandoLimpar, setConfirmandoLimpar] = useState(false);
  const [salvandoLista, setSalvandoLista] = useState(false);
  const [modalSalvarLista, setModalSalvarLista] = useState(false);
  const [nomeNovaLista, setNomeNovaLista] = useState("");
  const [listaParaExcluir, setListaParaExcluir] = useState(null);
  const [bluetoothNome, setBluetoothNome] = useState("");
  const chaveLogo = `hefisto_etq_logo_${unidadeAtiva || "sem-unidade"}`;
  const [logoEtiqueta, setLogoEtiqueta] = useState("");
  const [mostrarLogo, setMostrarLogo] = useState(() => { try { return localStorage.getItem("hefisto_etq_logo_on") === "1"; } catch { return false; } });
  const [erroLogo, setErroLogo] = useState("");
  const inputLogoRef = useRef(null);
  useEffect(() => { try { setLogoEtiqueta(localStorage.getItem(chaveLogo) || ""); } catch { setLogoEtiqueta(""); } }, [chaveLogo]);
  useEffect(() => { try { localStorage.setItem("hefisto_etq_logo_on", mostrarLogo ? "1" : "0"); } catch {} }, [mostrarLogo]);
  const escolherLogo = (arquivo) => {
    if (!arquivo) return;
    setErroLogo("");
    if (!/^image\//.test(arquivo.type)) { setErroLogo("Escolha um arquivo de imagem."); return; }
    const leitor = new FileReader();
    leitor.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width, h = img.height;
        if (w > 300) { h = Math.round((h * 300) / w); w = 300; }
        if (h > 300) { w = Math.round((w * 300) / h); h = 300; }
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const reduzida = canvas.toDataURL("image/jpeg", 0.7);
          localStorage.setItem(chaveLogo, reduzida);
          setLogoEtiqueta(reduzida);
          setMostrarLogo(true);
        } catch { setErroLogo("Imagem muito grande."); }
      };
      img.onerror = () => setErroLogo("Não consegui ler essa imagem.");
      img.src = e.target.result;
    };
    leitor.onerror = () => setErroLogo("Não consegui ler o arquivo.");
    leitor.readAsDataURL(arquivo);
  };
  const removerLogo = () => {
    try { localStorage.removeItem(chaveLogo); } catch {}
    setLogoEtiqueta(""); setMostrarLogo(false); setErroLogo("");
  };
  const [conectandoBluetooth, setConectandoBluetooth] = useState(false);
  const [tamanho] = useState(() => { try { return localStorage.getItem("hefisto_etq_tamanho") || "60x40"; } catch { return "60x40"; } });
  const [momento, setMomento] = useState(() => new Date());
  const [statusMdk, setStatusMdk] = useState("");
  const [detalhesMdk, setDetalhesMdk] = useState(null);
  const [mostrarDetalhesMdk, setMostrarDetalhesMdk] = useState(false);
  const [perfisImpressora, setPerfisImpressora] = useState([]);
  const [buscaPessoa, setBuscaPessoa] = useState("");

  // Novos states UX
  const [recentesIds, setRecentesIds] = useState(() => { try { return JSON.parse(localStorage.getItem("hefisto_etq_recentes") || "[]"); } catch { return []; } });
  const [filtroMenu, setFiltroMenu] = useState("Todos");
  const [filaAberta, setFilaAberta] = useState(false);
  const [listasRecolhidas, setListasRecolhidas] = useState(false);

  const responsavel = funcionarios.find(pessoa => String(pessoa.id) === String(responsavelId));
  const setor = setorDaUrl || areaDoFuncionario(responsavel);
  const perfilFisico = perfisImpressora.find(p => p.setor === setor) || null;
  const totalEtiquetas = fila.reduce((total, produto) => total + Math.max(1, Math.floor(numero(produto.copias))), 0);

  const carregarBase = useCallback(async () => {
    if (!unidadeAtiva || unidadeAtiva === "todas") { setCarregando(false); return; }
    const [colaboradores, validades, perfisRes] = await Promise.all([fetchColaboradores(unidadeAtiva), fetchValidadesEtiqueta(unidadeAtiva), fetchPerfisEtiquetas(unidadeAtiva)]);
    setFuncionarios(equipeParaEtiquetar(colaboradores.data));
    setCategorias(validades.data || []);
    setPerfisImpressora(perfisRes?.data || []);
  }, [unidadeAtiva]);
  useEffect(() => { carregarBase(); }, [carregarBase]);

  const carregarListas = useCallback(async () => {
    if (!unidadeAtiva || unidadeAtiva === "todas") return setListasSalvas([]);
    const remotas = await fetchListasEtiquetas(unidadeAtiva, null, 30);
    const locais = AREAS.flatMap(area => lerListasLocais(unidadeAtiva, area));
    const mapa = new Map([...(remotas.data || []), ...locais].map(lista => [String(lista.id), lista]));
    setListasSalvas([...mapa.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)));
  }, [unidadeAtiva]);
  useEffect(() => { carregarListas(); }, [carregarListas]);

  useEffect(() => {
    if (!unidadeAtiva || unidadeAtiva === "todas") return;
    let ativo = true; setCarregando(true);
    carregarCatalogoEtiquetas(unidadeAtiva).then((lista) => {
      if (!ativo) return;
      setProdutos(lista);
      setCarregando(false);
      setCatalogoPronto(true);
    });
    return () => { ativo = false; };
  }, [unidadeAtiva]);

  // Aplicar Filtros Novos (Todos, Recentes, Favoritos, Ingredientes, Preparos)
  const visiveis = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    let lista = produtos;
    if (filtroMenu === "Ingredientes") lista = lista.filter(p => p.origem === "Ingrediente");
    if (filtroMenu === "Preparos") lista = lista.filter(p => p.origem === "Base" || p.origem === "Cardápio");
    if (filtroMenu === "Recentes") lista = lista.filter(p => recentesIds.includes(p.id));
    return lista.filter(produto => !termo || produto.nome.toLocaleLowerCase("pt-BR").includes(termo));
  }, [busca, produtos, filtroMenu, recentesIds]);

  const produtosRecentes = useMemo(() => {
    return produtos.filter(p => recentesIds.includes(p.id)).slice(0, 10);
  }, [produtos, recentesIds]);

  function registrarRecente(id) {
    setRecentesIds(atuais => {
      const nova = [id, ...atuais.filter(x => x !== id)].slice(0, 20);
      try { localStorage.setItem("hefisto_etq_recentes", JSON.stringify(nova)); } catch {}
      return nova;
    });
  }

  // Validade padrão pelo nome, usando a lista de categorias de validade. Match simples.
  function validadePadraoDe(nome) {
    const cat = categorias.find(c => String(nome || "").toLocaleLowerCase("pt-BR").includes(c.nome.toLocaleLowerCase("pt-BR")));
    return cat ? cat.dias : 3;
  }

  // Fila pedida no Assistente ("20 etiquetas de maniçoba, 30 de jambu"): chega em ?lote=
  // e entra na fila. Não imprime sozinha: quem etiquetou, prévia e confirmação continuam aqui.
  const params = useSearchParams();
  const loteDaConversa = params.get(PARAMETRO_LOTE);
  // Etiqueta guiada pelo Nico (24/11/2026): já vem quem etiqueta, aberto/fechado e a prévia aberta.
  const respDaConversa = params.get("resp");
  const tipoDaConversa = params.get("tipo") === "fechado" ? "fechado" : params.get("tipo") === "aberto" ? "aberto" : null;
  const imprimirDaConversa = params.get("imprimir") === "1";
  const loteAplicado = useRef(false);
  useEffect(() => {
    if (!loteDaConversa || loteAplicado.current || !catalogoPronto) return;
    if (respDaConversa && !funcionarios.length) return; // espera a equipe para marcar quem etiqueta
    loteAplicado.current = true;
    const pedidos = loteDaUrl(loteDaConversa);
    try { router.replace("/dashboard/operacao/etiquetas" + (setorDaUrl ? `?dept=${setorDaUrl}` : "")); } catch { /* a fila já foi lida */ }
    if (!pedidos.length) return;
    const porNome = new Map(produtos.map(p => [chaveDeNome(p.nome), p]));
    const novos = pedidos.map(({ nome, copias, dias }) => {
      const produto = porNome.get(chaveDeNome(nome)) || { id: `livre:${nome}`, nome, unidade: "UN", custo: 0, origem: "Nome livre" };
      return { ...produto, quantidade: "", informarQuantidade: false, copias, dias: Number.isInteger(dias) ? dias : validadePadraoDe(produto.nome), conservacao: "Resfriado", codigo: gerarCodigo(), modeloEtiqueta: "validade", tipoEtiqueta: tipoDaConversa || tipoEtiqueta, escalaNome, escalaLogo, logoEtiqueta: mostrarLogo ? logoEtiqueta : "" };
    });
    if (tipoDaConversa) setTipoEtiqueta(tipoDaConversa);
    const pessoa = respDaConversa && funcionarios.find(f => String(f.id) === String(respDaConversa));
    if (pessoa) setResponsavelId(pessoa.id);
    setFila(atual => [...atual, ...novos]);
    setFilaAberta(true);
    // Tudo escolhido no Nico: abre a prévia; um toque em Imprimir e sai.
    if (imprimirDaConversa && pessoa) { setConfirmacao({ origem: "fila", lista: novos }); return; }
    const total = novos.reduce((t, p) => t + p.copias, 0);
    const livres = novos.filter(p => p.origem === "Nome livre").length;
    setAviso({ tipo: "ok", texto: `${total} etiqueta${total === 1 ? "" : "s"} do Assistente na fila${livres ? ` (${livres} com nome livre)` : ""}. Escolha quem etiquetou e imprima.`, duracao: 7000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loteDaConversa, catalogoPronto, produtos, funcionarios]);

  function abrirProduto(produto) {
    registrarRecente(produto.id);
    const validadePadrao = validadePadraoDe(produto.nome);

    setItem({ ...produto, quantidade: "", informarQuantidade: false, copias: 1, dias: validadePadrao, conservacao: "Resfriado", codigo: gerarCodigo() });
    setCategoriaId("");
    setModeloEtiqueta("validade");
    setMomento(new Date());
    setStatusMdk("");
    setDetalhesMdk(null);
    setMostrarDetalhesMdk(false);
  }

  function alterar(campo, valor) { setItem(atual => ({ ...atual, [campo]: valor })); }

  // Lista de etiquetas (dono, 01/12/2026): "primeiro seleciona todos os
  // produtos que quer etiquetar, forma uma lista; depois diz tantas etiquetas
  // para tantos dias". Tocar no produto põe ou tira da lista, com 1 etiqueta e
  // a validade padrão; o ajuste fino continua no botão de ajustar.
  const naLista = useMemo(() => new Set(fila.map(f => String(f.id))), [fila]);
  function alternarNaLista(produto) {
    if (naLista.has(String(produto.id))) { setFila(atual => atual.filter(f => String(f.id) !== String(produto.id))); return; }
    registrarRecente(produto.id);
    setFila(atual => [...atual, { ...produto, quantidade: "", informarQuantidade: false, copias: 1, dias: validadePadraoDe(produto.nome), conservacao: "Resfriado", codigo: gerarCodigo(), modeloEtiqueta: "validade", tipoEtiqueta, escalaNome, escalaLogo, logoEtiqueta: mostrarLogo ? logoEtiqueta : "" }]);
  }
  function mudarNaFila(idx, campo, valor) { setFila(atual => atual.map((f, i) => (i === idx ? { ...f, [campo]: valor } : f))); }

  function voltar() {
    if (item) return setItem(null);
    if (responsavelId) { setResponsavelId(""); setFila([]); return; }
    if (setorDaUrl) { abrirMenu(); return; }
    router.back();
  }

  async function telaCheia() { try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.(); } catch {} }

  async function imprimirAgora() {
    if (!item || salvando) return;
    if (numero(item.copias) < 1 || (modeloEtiqueta === "validade" && numero(item.dias) < 0)) return setAviso({ tipo: "erro", texto: "Revise a quantidade de cópias e a validade." });
    if (!responsavel) return setAviso({ tipo: "erro", texto: "Escolha quem está etiquetando." });
    const pronto = { ...item, modeloEtiqueta, tipoEtiqueta, escalaNome, escalaLogo,
      logoEtiqueta: modeloEtiqueta === "logo" || mostrarLogo ? logoEtiqueta : "", codigo: item.codigo || gerarCodigo() };
    if (modeloEtiqueta === "logo") {
      if (!logoEtiqueta) return setAviso({ tipo: "erro", texto: "Adicione a imagem (logo) antes de imprimir." });
      try { pronto.logoImagem = await carregarImagem(logoEtiqueta); } catch (e) { return setAviso({ tipo: "erro", texto: e?.message || "Não consegui ler a imagem." }); }
    }
    const direta = true;

    // FLUXO DE IMPRESSÃO (NÃO ALTERAR LÓGICA)
    if (WebUsbDisponivel() && !bluetoothNome) {
      setSalvando(true); setStatusMdk("Conectando à MDK-022..."); setDetalhesMdk(null);
      try {
        if (modeloEtiqueta === "validade") {
          try {
            await criarEtiqueta({ codigo: pronto.codigo, produto: pronto.nome, conservacao: pronto.conservacao, quantidade: pronto.informarQuantidade ? numero(pronto.quantidade) : 0, unidade: pronto.unidade, validade_dias: numero(pronto.dias), manipulacao_em: momento.toISOString(), validade_em: validadeDe(momento, pronto.dias).toISOString(), lote: setor === "bar" ? "BAR" : "COZINHA", responsavel: responsavel.nome, custo_unit: pronto.custo || 0, status: "ativa", copias: Math.max(1, Math.floor(numero(pronto.copias))), tipo_etiqueta: pronto.tipoEtiqueta || "aberto" }, unidadeAtiva, { departamento: setor, usuario: responsavel });
          } catch (eSupabase) {}
        }
        const res = await imprimirEtiquetaMdk022Usb({ dados: { ...pronto, produto: pronto.nome, unidadeNome: unidadeInfo?.nome_fantasia || unidadeInfo?.nome, momento, validade: validadeDe(momento, pronto.dias), responsavel: responsavel.nome, lote: setor === "bar" ? "BAR" : "COZINHA" }, tamanho, copias: Math.max(1, Math.floor(numero(pronto.copias))), perfilFisico, onStatusChange: (s) => setStatusMdk(s) });
        setStatusMdk("Etiqueta impressa."); setAviso({ tipo: "ok", texto: `✓ ${pronto.nome} impresso com sucesso.` });
        setItem(null); // Fecha o modal e volta p lista rapidamente
      } catch (errMdk) {
        setStatusMdk("Falha na MDK-022."); setAviso({ tipo: "erro", texto: `Falha: ${errMdk?.message || String(errMdk)}` });
      } finally { setSalvando(false); }
      return;
    }
    await imprimirFila("", [pronto]);
    setItem(null);
    setAviso({ tipo: "ok", texto: `✓ ${pronto.nome} preparado para impressão.` });
  }

  function pedirImpressaoAgora() {
    if (!item || salvando) return;
    if (numero(item.copias) < 1 || (modeloEtiqueta === "validade" && numero(item.dias) < 0)) return setAviso({ tipo: "erro", texto: "Revise a quantidade de cópias e a validade." });
    if (!responsavel) return setAviso({ tipo: "erro", texto: "Escolha quem está etiquetando." });
    if (modeloEtiqueta === "logo" && !logoEtiqueta) return setAviso({ tipo: "erro", texto: "Adicione a imagem (logo) antes de imprimir." });
    setConfirmacao({ origem: "agora", lista: [{ ...item, modeloEtiqueta, tipoEtiqueta, escalaNome, escalaLogo, logoEtiqueta: modeloEtiqueta === "logo" || mostrarLogo ? logoEtiqueta : "" }] });
  }
  function pedirImpressaoFila() {
    if (!fila.length || salvando) return;
    if (!responsavel) return setAviso({ tipo: "erro", texto: "Escolha quem está etiquetando." });
    setConfirmacao({ origem: "fila", lista: fila });
  }
  async function confirmarImpressao() {
    const c = confirmacao;
    setConfirmacao(null);
    if (c?.origem === "agora") await imprimirAgora();
    else if (c) {
      // Toda lista impressa fica salva, como os recibos: dá para usar de novo amanhã.
      await salvarListaAutomatica(c.lista);
      await imprimirFila();
    }
  }

  function adicionarFila() {
    if (!item || numero(item.copias) < 1 || (modeloEtiqueta === "validade" && numero(item.dias) < 0)) return setAviso({ tipo: "erro", texto: "Revise os dados." });
    if (modeloEtiqueta === "logo" && !logoEtiqueta) return setAviso({ tipo: "erro", texto: "Adicione a imagem (logo) antes." });
    setFila(atual => [...atual, { ...item, modeloEtiqueta, tipoEtiqueta, escalaNome, escalaLogo, logoEtiqueta: modeloEtiqueta === "logo" || mostrarLogo ? logoEtiqueta : "", codigo: item.codigo || gerarCodigo() }]);
    setItem(null);
    setCriandoLivre(false);
    setNomeLivre("");
    setAviso({ tipo: "ok", texto: `${item.nome} adicionado à fila (${fila.length + 1})` });
  }

  function abrirNomeLivre() {
    const nome = nomeLivre.trim();
    if (!nome) return setAviso({ tipo: "erro", texto: "Digite o nome da etiqueta avulsa." });
    abrirProduto({ id: `livre:${Date.now()}`, nome, unidade: "UN", custo: 0, origem: "Nome livre" });
  }

  function salvarFilaComoLista() {
    if (!fila.length || salvandoLista) return;
    setNomeNovaLista(`Lista ${new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`);
    setModalSalvarLista(true);
  }

  async function confirmarSalvarLista() {
    if (!fila.length || salvandoLista) return;
    const nome = nomeNovaLista; setModalSalvarLista(false); setSalvandoLista(true);
    const itens = fila.map(({ codigo: _c, ...produto }) => produto);
    const dados = { nome: nome.trim() || "Lista Salva", setor, responsavelId: responsavel?.id, responsavelNome: responsavel?.nome, itens, totalEtiquetas, criadoPor: sessao?.nome || responsavel?.nome || null };
    const resposta = await salvarListaEtiquetas(dados, unidadeAtiva);
    if (resposta.error) {
      const locais = lerListasLocais(unidadeAtiva, setor);
      gravarListasLocais(unidadeAtiva, setor, [{ id: `local:${Date.now()}`, unidade_id: unidadeAtiva, ...dados, responsavel_nome: dados.responsavelNome, total_etiquetas: totalEtiquetas, created_at: new Date().toISOString() }, ...locais]);
      setAviso({ tipo: "ok", texto: "Lista salva offline." });
    } else { setAviso({ tipo: "ok", texto: `Lista ${dados.nome} salva.` }); }
    setSalvandoLista(false); await carregarListas();
  }

  async function salvarListaAutomatica(lista) {
    if (!lista?.length) return;
    const itens = lista.map(({ codigo: _c, logoImagem: _l, ...produto }) => produto);
    const total = lista.reduce((t, p) => t + Math.max(1, Math.floor(numero(p.copias))), 0);
    const nome = `Etiquetas ${new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
    const dados = { nome, setor, responsavelId: responsavel?.id, responsavelNome: responsavel?.nome, itens, totalEtiquetas: total, criadoPor: sessao?.nome || responsavel?.nome || null };
    const r = await salvarListaEtiquetas(dados, unidadeAtiva);
    if (r.error) {
      gravarListasLocais(unidadeAtiva, setor, [{ id: `local:${Date.now()}`, unidade_id: unidadeAtiva, ...dados, responsavel_nome: dados.responsavelNome, total_etiquetas: total, created_at: new Date().toISOString() }, ...lerListasLocais(unidadeAtiva, setor)]);
    }
    carregarListas();
  }

  function carregarListaSalva(lista) {
    const itens = Array.isArray(lista.itens) ? lista.itens : [];
    if (!itens.length) return setAviso({ tipo: "erro", texto: "Lista vazia." });
    setFila(itens.map((i, idx) => ({ ...i, id: i.id || `lista:${lista.id}:${idx}`, codigo: gerarCodigo() })));
    setMomento(new Date()); setAviso({ tipo: "ok", texto: `Lista ${lista.nome} carregada.` });
    setFilaAberta(true); // Abre painel da fila
  }

  async function removerListaSalva(lista) {
    if (String(listaParaExcluir) !== String(lista.id)) return setListaParaExcluir(lista.id);
    setListaParaExcluir(null);
    if (String(lista.id).startsWith("local:")) {
      AREAS.forEach(area => gravarListasLocais(unidadeAtiva, area, lerListasLocais(unidadeAtiva, area).filter(i => String(i.id) !== String(lista.id))));
    } else { await excluirListaEtiquetas(lista.id); }
    await carregarListas();
  }

  async function conectarTomatoBluetooth() {
    if (conectandoBluetooth) return;
    setConectandoBluetooth(true);
    try { const conexao = await conectarImpressoraBluetooth(); setBluetoothNome(conexao.nome); setAviso({ tipo: "ok", texto: `${conexao.nome} conectada.` }); } 
    catch (erro) { setBluetoothNome(""); setAviso({ tipo: "erro", texto: erro?.message || "Falha Bluetooth." }); } 
    finally { setConectandoBluetooth(false); }
  }

  function processarComandoVozIA(t) {} function processarComandoVoz(t) {} function iniciarEscutaVoz() {} function fecharVoz() {}

  async function imprimirFila(comandoVoz = "", listaDireta = null) {
    const direta = Array.isArray(listaDireta) && listaDireta.length > 0;
    const listaBase = direta ? listaDireta : fila;
    let lista;
    try { lista = await comImagensCarregadas(listaBase); } catch (e) { return setAviso({ tipo: "erro", texto: e?.message || "Não consegui ler a imagem." }); }
    const total = lista.reduce((soma, p) => soma + Math.max(1, Math.floor(numero(p.copias))), 0);
    if (!responsavel) return setAviso({ tipo: "erro", texto: "Escolha quem está etiquetando." });
    if (!lista.length) return setAviso({ tipo: "erro", texto: "Fila vazia." });

    if (WebUsbDisponivel() && !bluetoothNome) {
      setSalvando(true); setStatusMdk("Enviando fila..."); setDetalhesMdk(null);
      try {
        const resLote = await imprimirFilaMdk022Usb({ fila: lista, tamanho, responsavel, unidadeInfo, setor, momento, perfilFisico, onStatusChange: (s) => setStatusMdk(s) });
        if (resLote.ok) {
          setAviso({ tipo: "ok", texto: `✓ ${total} etiqueta(s) impressas!` });
          if (!direta) { setFila([]); setFilaAberta(false); }
        }
      } catch (err) { setAviso({ tipo: "erro", texto: `Falha: ${err?.message}` }); } 
      finally { setSalvando(false); }
      return;
    }
    
    // HTML / Bluetooth fallback
    setSalvando(true);
    if (direta) { setFilaImpressao(lista); await new Promise(r => setTimeout(r, 80)); }
    try {
      const linguagemBt = bluetoothNome ? escolherLinguagemBluetooth({ escolha: lerLinguagemBt(), printerType: perfilFisico?.printerType, nome: bluetoothNome }) : "";
      if (linguagemBt === "tspl") {
        // Etiquetadora (MDK-022) pelo Bluetooth: os mesmos comandos TSPL do cabo.
        const r = await imprimirFilaMdk022Usb({ fila: lista, tamanho, responsavel, unidadeInfo, setor, momento, perfilFisico, enviar: enviarBytesTermicaBluetooth, onStatusChange: (s) => setStatusMdk(s) });
        if (r && r.ok === false) throw new Error(r.erro);
        setAviso({ tipo: "ok", texto: `✓ ${total} etiqueta(s) enviadas por Bluetooth.` });
      } else if (bluetoothNome) { for (const produto of lista) await imprimirEtiquetasBluetooth({ tamanho, copias: Math.max(1, Math.floor(numero(produto.copias))), larguraImpressora: "58mm", perfilFisico, dados: { ...produto } }); } 
      else { const f = document.getElementById("etiquetas-rapidas-print"); if (f) imprimirHtml(`<!doctype html><html><head><style>@page{size:${(TAMANHOS[tamanho] || TAMANHOS["60x40"]).w}mm ${(TAMANHOS[tamanho] || TAMANHOS["60x40"]).h}mm;margin:0}*{box-sizing:border-box}body{margin:0}#etiquetas-rapidas-print{width:${(TAMANHOS[tamanho] || TAMANHOS["60x40"]).w}mm}</style></head><body>${f.outerHTML}</body></html>`, { aoFalhar: () => setAviso({tipo:"erro", texto:"Falha"})}); }
    } catch (e) { setAviso({ tipo: "erro", texto: e?.message }); }
    setSalvando(false);
    if (!direta) { setFila([]); setFilaAberta(false); }
  }

  function limparFila() { setFila([]); setFilaAberta(false); setAviso({ tipo: "ok", texto: "Fila esvaziada." }); }

  if (!unidadeAtiva || unidadeAtiva === "todas") return <div className="etq-vazio"><Tag size={56} /><h1>Escolha uma loja</h1></div>;

  // TELA 1: QUEM ESTÁ ETIQUETANDO
  const termoPessoa = buscaPessoa.trim().toLocaleLowerCase("pt-BR");
  const pessoasVisiveis = termoPessoa ? funcionarios.filter(f => String(f.nome || "").toLocaleLowerCase("pt-BR").includes(termoPessoa)) : funcionarios;
  if (!responsavel) return (
    <div className="ux-app">
      <style>{ESTILOS}</style>
      <header className="ux-header-simples">
        <button onClick={voltar}><ArrowLeft size={20} /> Voltar</button>
      </header>
      <main className="ux-pessoas-main">
        <h1>Quem está etiquetando?</h1>

        <div className="ux-busca-pessoa">
           <Search size={20} />
           <input placeholder="Buscar funcionário..." aria-label="Buscar funcionário" value={buscaPessoa} onChange={e => setBuscaPessoa(e.target.value)} />
        </div>

        {carregando ? <div className="etq-sem"><RefreshCw className="animate-spin"/> Carregando...</div> : 
        <div className="ux-pessoas-grid">
          {!pessoasVisiveis.length && <div className="etq-sem">Nenhum funcionário encontrado.</div>}
          {pessoasVisiveis.map(f => (
            <button key={f.id} onClick={() => { setResponsavelId(String(f.id)); setBuscaPessoa(""); }}>
              <div className="ux-avatar"><UserRound size={22}/></div>
              <div className="ux-pessoa-info">
                <strong>{f.nome}</strong>
                <small>{f.cargo || "Funcionário"}</small>
              </div>
            </button>
          ))}
        </div>}
      </main>
    </div>
  );

  // TELA 2: PRODUTOS (MAIN)
  return (
    <div className="ux-app">
      <style>{ESTILOS}</style>
      <header className="ux-header-op">
        <div className="ux-header-left">
          <button onClick={voltar}><ArrowLeft size={20} /></button>
          <div className="ux-header-title">
            <strong>Etiquetas</strong>
            <span>Responsável: <b>{responsavel.nome}</b> <span className="ux-trocar" onClick={() => setResponsavelId("")}>Trocar</span></span>
          </div>
        </div>
        <div className="ux-header-right">
          <button className="ux-btn-icon" onClick={conectarTomatoBluetooth}><Bluetooth size={19} /></button>
          <button className="ux-btn-icon" onClick={telaCheia}><Maximize2 size={19} /></button>
          <button className="ux-btn-fila" onClick={() => setFilaAberta(true)} aria-label="Abrir a lista de etiquetas"><List size={16}/> Lista {fila.length ? `(${fila.length})` : ""}</button>
        </div>
      </header>

      <main className="ux-main-content">
        {/* BUSCA E NOME LIVRE */}
        <div className="ux-busca-bar">
          <div className="ux-busca-input">
            <Search size={20} />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar produto ou ingrediente..." />
            {busca && <button onClick={() => setBusca("")}><X size={18}/></button>}
          </div>
          {!criandoLivre ? 
            <button className="ux-btn-livre" onClick={() => setCriandoLivre(true)}><Plus size={18}/> Nome livre</button> :
            <div className="ux-livre-form">
              <input autoFocus value={nomeLivre} onChange={e => setNomeLivre(e.target.value)} onKeyDown={e => e.key === "Enter" && abrirNomeLivre()} placeholder="Qual nome?" />
              <button onClick={abrirNomeLivre}>OK</button>
              <button onClick={() => setCriandoLivre(false)}><X size={18}/></button>
            </div>
          }
        </div>

        {/* FILTROS */}
        {!busca && (
          <div className="ux-filtros">
            {["Todos", "Recentes", "Favoritos", "Ingredientes", "Preparos"].map(f => (
              <button key={f} className={filtroMenu === f ? "ativo" : ""} onClick={() => setFiltroMenu(f)}>{f}</button>
            ))}
          </div>
        )}

        {/* RECENTES (Se filtro == Todos e sem busca) */}
        {!busca && filtroMenu === "Todos" && produtosRecentes.length > 0 && (
          <div className="ux-section">
            <h3>Usados recentemente</h3>
            <div className="etq2-recentes">
              {produtosRecentes.map(p => (
                <button key={"rec-"+p.id} className={`etq2-recente ${naLista.has(String(p.id)) ? "na-lista" : ""}`} onClick={() => alternarNaLista(p)}>{naLista.has(String(p.id)) ? "✓ " : ""}{p.nome}</button>
              ))}
            </div>
          </div>
        )}

        {/* LISTA GERAL */}
        <div className="ux-section">
          <h3>{busca ? "Resultados da busca" : filtroMenu}</h3>
          <div className="etq2-lista">
            {visiveis.map(p => (
              <div key={p.id} className={`etq2-item ${naLista.has(String(p.id)) ? "na-lista" : ""}`}>
                <button className="etq2-marcar" onClick={() => alternarNaLista(p)} aria-pressed={naLista.has(String(p.id))} aria-label={naLista.has(String(p.id)) ? `Tirar ${p.nome} da lista` : `Pôr ${p.nome} na lista`}>
                  <span className="etq2-check">{naLista.has(String(p.id)) && <Check size={16} />}</span>
                  <span className="etq2-nome">{p.nome}</span>
                  <span className={`etq2-origem ${p.origem === "Base" ? "prep" : ""}`}>{p.origem === "Base" ? "Preparo" : p.origem}</span>
                </button>
                <button className="etq2-ajustar" onClick={() => abrirProduto(p)} aria-label={`Ajustar e imprimir só ${p.nome}`}><SlidersHorizontal size={17} /></button>
              </div>
            ))}
            {visiveis.length === 0 && <p className="ux-vazio">Nenhum produto encontrado.</p>}
          </div>
        </div>

        {/* LISTAS SALVAS (COMPACTAS) */}
        <div className="ux-listas-recolhivel">
          <button className="ux-listas-toggle" onClick={() => setListasRecolhidas(!listasRecolhidas)}>
            <List size={18} /> Listas salvas e impressas ({listasSalvas.length}) 
            {listasRecolhidas ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
          </button>
          {!listasRecolhidas && (
            <div className="ux-listas-conteudo">
              {listasSalvas.length === 0 ? <p>Nenhuma lista salva.</p> : listasSalvas.map(l => (
                <div key={l.id} className="ux-lista-item">
                  <button className="abrir" onClick={() => carregarListaSalva(l)}>
                    <span className="min-w-0">
                      <strong>{l.nome}</strong>
                      <span className="block">{(Array.isArray(l.itens) ? l.itens.length : 0)} produtos · {l.total_etiquetas} etiquetas{l.responsavel_nome ? ` · ${l.responsavel_nome}` : ""}</span>
                    </span>
                    <span className="usar">Usar de novo</span>
                  </button>
                  <button className="excluir" onClick={() => removerListaSalva(l)}>{String(listaParaExcluir) === String(l.id) ? "Confirmar" : "..."}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* MODAL CONFIGURAÇÃO ETIQUETA */}
      {item && (
        <div className="ux-modal-overlay" onClick={() => setItem(null)}>
          <div className="ux-modal-largo" onClick={e => e.stopPropagation()}>
            <div className="ux-modal-header">
              <h2>{item.nome}</h2>
              <button onClick={() => setItem(null)}><X size={24} /></button>
            </div>
            
            <div className="ux-modal-body etq2-corpo">
              {/* Prévia em cima: o que sai na impressora. */}
              <div className="etq2-previa">
                <div className="ux-preview-scale">
                  <EtiquetaPapel item={{ ...item, modeloEtiqueta, escalaNome, escalaLogo, logoEtiqueta: modeloEtiqueta === "logo" || mostrarLogo ? logoEtiqueta : "" }} responsavel={responsavel} unidadeInfo={unidadeInfo} momento={momento} tamanho={tamanho} tipoEtiqueta={tipoEtiqueta} />
                </div>
                <span className="etq2-tam">{String(tamanho).replace("x", "×")} mm</span>
              </div>

              <div className="etq2-campos">
                <div className="etq2-linha">
                  <span className="etq2-rot">Quantas</span>
                  <div className="ux-qty-control etq2-qtd">
                    <button aria-label="Uma a menos" onClick={() => alterar("copias", Math.max(1, numero(item.copias) - 1))}><Minus size={20}/></button>
                    <input type="number" inputMode="numeric" min="1" max="999" value={item.copias} aria-label="Quantidade de etiquetas"
                           onChange={e => alterar("copias", e.target.value === "" ? "" : Number(e.target.value))}
                           onBlur={e => alterar("copias", Math.max(1, Number(e.target.value) || 1))} />
                    <button aria-label="Uma a mais" onClick={() => alterar("copias", numero(item.copias) + 1)}><Plus size={20}/></button>
                  </div>
                </div>

                <div>
                  <div className="etq2-linha"><span className="etq2-rot">Validade</span><span className="etq2-vence">vence {dataCurta(validadeDe(momento, item.dias))}</span></div>
                  <div className="etq2-chips">
                    {[1, 2, 3, 5, 7].map(d => (
                      <button key={d} className={numero(item.dias) === d && !diasOutro ? "ativo" : ""} onClick={() => { setDiasOutro(false); alterar("dias", d); }}>{d} {d === 1 ? "dia" : "dias"}</button>
                    ))}
                    {diasOutro || ![1, 2, 3, 5, 7].includes(numero(item.dias))
                      ? <input autoFocus={diasOutro} type="number" inputMode="numeric" min="1" max="365" aria-label="Outro número de dias" value={item.dias} onChange={e => alterar("dias", e.target.value === "" ? "" : Number(e.target.value))} className="etq2-outro ativo" />
                      : <button onClick={() => setDiasOutro(true)}>Outro</button>}
                  </div>
                </div>

                <div>
                  <span className="etq2-rot">Guardado</span>
                  <div className="etq2-chips">
                    {["Resfriado", "Congelado", "Ambiente"].map(c => (
                      <button key={c} className={item.conservacao === c ? "ativo" : ""} onClick={() => alterar("conservacao", c)}>{c}</button>
                    ))}
                  </div>
                  <div className="etq2-chips">
                    <button className={tipoEtiqueta === "aberto" ? "ativo" : ""} onClick={() => setTipoEtiqueta("aberto")}>Aberto / manipulado</button>
                    <button className={tipoEtiqueta === "fechado" ? "ativo" : ""} onClick={() => setTipoEtiqueta("fechado")}>Fechado</button>
                  </div>
                </div>

                <button type="button" className="etq2-mais" aria-expanded={maisOpcoesEtq} onClick={() => setMaisOpcoesEtq(v => !v)}>
                  <ChevronDown size={16} style={{ transform: maisOpcoesEtq ? "rotate(180deg)" : "none" }} /> Mais opções <span>formato, imagem, peso</span>
                </button>

                {maisOpcoesEtq && <>
                <div>
                  <span className="etq2-rot">Formato</span>
                  <div className="etq2-chips">
                    <button className={modeloEtiqueta === "validade" ? "ativo" : ""} onClick={() => setModeloEtiqueta("validade")}>Completa</button>
                    <button className={modeloEtiqueta === "nome" ? "ativo" : ""} onClick={() => setModeloEtiqueta("nome")}>Só o nome</button>
                    <button className={modeloEtiqueta === "logo" ? "ativo" : ""} onClick={() => setModeloEtiqueta("logo")}>Só a imagem</button>
                  </div>
                </div>

                {(modeloEtiqueta === "nome" || modeloEtiqueta === "logo") && (() => {
                  const valor = modeloEtiqueta === "logo" ? escalaLogo : escalaNome;
                  const mudar = modeloEtiqueta === "logo" ? setEscalaLogo : setEscalaNome;
                  return (
                    <div>
                      <span className="etq2-rot">Tamanho {modeloEtiqueta === "logo" ? "da imagem" : "do nome"}</span>
                      <div className="etq2-chips">
                        <button aria-label="Diminuir" disabled={valor <= ESCALA_MIN} onClick={() => mudar(v => limitarEscala(v - PASSO_ESCALA))}>A −</button>
                        <button className="ativo" title="Voltar ao tamanho padrão" onClick={() => mudar(1)}>{rotuloEscala(valor)}</button>
                        <button aria-label="Aumentar" disabled={valor >= ESCALA_MAX} onClick={() => mudar(v => limitarEscala(v + PASSO_ESCALA))}>A +</button>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <span className="etq2-rot">Imagem / logo</span>
                  <input ref={inputLogoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { escolherLogo(e.target.files?.[0]); e.target.value = ""; }} />
                  <div className="etq2-chips">
                    {logoEtiqueta ? (
                      <>
                        <img src={logoEtiqueta} alt="Logo" className="etq2-logo" />
                        <button className={mostrarLogo ? "ativo" : ""} onClick={() => setMostrarLogo(v => !v)}>{mostrarLogo ? "Aparece" : "Escondida"}</button>
                        <button onClick={() => inputLogoRef.current?.click()}>Trocar</button>
                        <button onClick={removerLogo} className="etq2-perigo">Remover</button>
                      </>
                    ) : (
                      <button onClick={() => inputLogoRef.current?.click()}>+ Pôr imagem</button>
                    )}
                  </div>
                  {erroLogo && <span className="etq2-erro">{erroLogo}</span>}
                </div>

                <div>
                  <span className="etq2-rot">Peso / quantidade na etiqueta</span>
                  <div className="etq2-chips">
                    <button className={!item.informarQuantidade ? "ativo" : ""} onClick={() => alterar("informarQuantidade", false)}>Não pôr</button>
                    <button className={item.informarQuantidade ? "ativo" : ""} onClick={() => alterar("informarQuantidade", true)}>Pôr</button>
                  </div>
                  {item.informarQuantidade && (
                    <div className="ux-peso-input" style={{ marginTop: 8 }}>
                      <input type="number" inputMode="decimal" step="0.01" value={item.quantidade} onChange={e => alterar("quantidade", e.target.value)} placeholder="0,00" aria-label="Peso ou quantidade" />
                      <select value={item.unidade} onChange={e => alterar("unidade", e.target.value)} aria-label="Unidade">
                        {UNIDADES.map(u => <option key={u}>{u}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                </>}
              </div>
            </div>

            <div className="ux-modal-footer">
              <button className="ux-btn-outline etq2-fila" onClick={adicionarFila} aria-label="Pôr na fila"><List size={18}/> Fila</button>
              <button className="ux-btn-primary etq2-imprimir" onClick={pedirImpressaoAgora} disabled={salvando}>{salvando ? <RefreshCw className="animate-spin" size={18}/> : <Printer size={18}/>} Imprimir {Math.max(1, numero(item.copias))} {Math.max(1, numero(item.copias)) === 1 ? "etiqueta" : "etiquetas"}</button>
            </div>
          </div>
        </div>
      )}

      {/* SIDEBAR FILA */}
      {filaAberta && (
        <div className="ux-fila-overlay" onClick={() => setFilaAberta(false)}>
          <div className="ux-fila-panel" onClick={e => e.stopPropagation()}>
            <div className="ux-fila-header">
              <h3>Lista de etiquetas ({totalEtiquetas})</h3>
              <button onClick={() => setFilaAberta(false)}><X size={20}/></button>
            </div>
            <div className="ux-fila-body">
              {fila.length === 0 ? <p className="ux-vazio">Toque nos produtos para montar a lista.</p> : fila.map((f, idx) => (
                <div key={f.codigo} className="ux-fila-item etq-lista-linha">
                  <div className="linha1">
                    <strong>{f.nome}</strong>
                    <button aria-label={`Tirar ${f.nome} da lista`} onClick={() => setFila(atual => atual.filter((_, i) => i !== idx))}><X size={18}/></button>
                  </div>
                  <div className="linha2">
                    <span className="passo">
                      <button aria-label="Menos etiquetas" onClick={() => mudarNaFila(idx, "copias", Math.max(1, Math.floor(numero(f.copias)) - 1))}><Minus size={16}/></button>
                      <b>{Math.max(1, Math.floor(numero(f.copias)))}</b>
                      <button aria-label="Mais etiquetas" onClick={() => mudarNaFila(idx, "copias", Math.floor(numero(f.copias)) + 1)}><Plus size={16}/></button>
                      <small>etiqueta{Math.max(1, Math.floor(numero(f.copias))) === 1 ? "" : "s"}</small>
                    </span>
                    <label className="dias">para
                      <input inputMode="numeric" value={f.dias ?? ""} onChange={e => mudarNaFila(idx, "dias", e.target.value.replace(/\D/g, "") === "" ? "" : Number(e.target.value.replace(/\D/g, "")))} aria-label={`Dias de validade de ${f.nome}`} />
                      dia{Number(f.dias) === 1 ? "" : "s"}
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <div className="ux-fila-footer">
              <button className="ux-btn-limpar" onClick={limparFila}>Limpar</button>
              <button className="ux-btn-salvar" onClick={salvarFilaComoLista} aria-label="Só salvar a lista"><Save size={18}/></button>
              <button className="ux-btn-primary" onClick={pedirImpressaoFila} disabled={fila.length===0 || salvando || fila.some(f => numero(f.dias) < 0 || f.dias === "")}>{salvando ? "Enviando..." : `Salvar e imprimir ${totalEtiquetas}`}</button>
            </div>
          </div>
        </div>
      )}

      
      {confirmacao && (() => {
        const total = confirmacao.lista.reduce((s, p) => s + Math.max(1, Math.floor(numero(p.copias))), 0);
        const destino = WebUsbDisponivel() ? "MDK-022 (USB)" : bluetoothNome ? `Bluetooth · ${bluetoothNome}` : "impressora do aparelho";
        return (
          <div className="ux-confirma-overlay" onClick={() => setConfirmacao(null)}>
            <div className="ux-confirma" role="dialog" aria-modal="true" aria-label="Confira antes de imprimir" onClick={e => e.stopPropagation()}>
              <div className="ux-modal-header">
                <h3 style={{ fontWeight: 900, fontSize: 17 }}>Confira antes de imprimir</h3>
                <button onClick={() => setConfirmacao(null)} aria-label="Fechar"><X size={20} /></button>
              </div>
              <div className="ux-confirma-corpo">
                {confirmacao.lista.map((p, i) => (
                  <div key={`${p.codigo || p.nome}-${i}`} className="ux-confirma-item">
                    <PreviaEtiqueta item={p} tamanho={tamanho} responsavel={responsavel} unidadeInfo={unidadeInfo} momento={momento} />
                    <p><strong>{p.nome}</strong> · {FORMATO_ROTULO[p.modeloEtiqueta] || "Completa"} · {Math.max(1, Math.floor(numero(p.copias)))} cópia{Math.max(1, Math.floor(numero(p.copias))) !== 1 ? "s" : ""}</p>
                  </div>
                ))}
              </div>
              <div className="ux-confirma-rodape">
                <p>{total} etiqueta{total !== 1 ? "s" : ""} · {String(tamanho).replace("x", "×")} mm · {destino}</p>
                <div>
                  <button className="ux-btn-outline" onClick={() => setConfirmacao(null)}>Voltar</button>
                  <button className="ux-btn-primary" onClick={confirmarImpressao} disabled={salvando}><Printer size={18} /> Imprimir {total}</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {modalSalvarLista && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl animate-in zoom-in-95">
            <h3 className="mb-4 text-lg font-black text-slate-900">Salvar lista de etiquetas</h3>
            <p className="mb-4 text-sm font-medium text-slate-600">Dê um nome para esta lista para poder imprimi-la novamente no futuro.</p>
            <input 
              autoFocus
              type="text" 
              value={nomeNovaLista} 
              onChange={e => setNomeNovaLista(e.target.value)} 
              className="mb-6 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-bold text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-hf-accent/20"
              placeholder="Ex: Produção Manhã"
            />
            <div className="flex items-center gap-3">
              <button onClick={() => setModalSalvarLista(false)} className="flex-1 rounded-xl bg-slate-100 p-3 font-bold text-slate-700 hover:bg-slate-200">Cancelar</button>
              <button onClick={confirmarSalvarLista} className="flex-1 rounded-xl bg-emerald-600 p-3 font-black text-white shadow-md hover:bg-emerald-700">Salvar</button>
            </div>
          </div>
        </div>
      )}

      <div id="etiquetas-rapidas-print" aria-hidden="true">{responsavel && (filaImpressao.length ? filaImpressao : fila).flatMap(produto => Array.from({ length: Math.max(1, Math.floor(numero(produto.copias))) }, (_, indice) => <EtiquetaPapel key={`${produto.codigo}-${indice}`} item={produto} responsavel={responsavel} unidadeInfo={unidadeInfo} momento={momento} tamanho={tamanho} tipoEtiqueta={produto.tipoEtiqueta || "aberto"} />))}</div>
      {aviso && <Aviso aviso={aviso} fechar={() => setAviso(null)} />}
    </div>
  );
}

const ESTILOS = `
  /* Visual novo (dono, 28/11/2026) */
  .ux-filtros { flex-wrap: wrap; overflow: visible; }
  .etq2-lista { display: grid; grid-template-columns: 1fr; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; }
  @media (min-width: 768px) { .etq2-lista { grid-template-columns: 1fr 1fr; } }
  .etq2-item { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 10px 14px; text-align: left; border-bottom: 1px solid #f1f5f9; background: #fff; }
  .etq2-item:active { background: #f8fafc; }
  .etq2-nome { flex: 1; min-width: 0; font-size: 16px; font-weight: 700; color: #0f172a; line-height: 1.25; }
  .etq2-origem { flex-shrink: 0; font-size: 12px; font-weight: 600; color: #64748b; }
  .etq2-origem.prep { color: #b45309; }
  .etq2-seta { flex-shrink: 0; color: #94a3b8; }
  .etq2-item { padding: 0; }
  .etq2-item.na-lista { background: #f0fdf4; }
  .etq2-marcar { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 10px 6px 10px 14px; text-align: left; }
  .etq2-check { flex-shrink: 0; width: 26px; height: 26px; border-radius: 999px; border: 2px solid #cbd5e1; display: grid; place-items: center; color: #fff; background: #fff; }
  .na-lista .etq2-check { border-color: #059669; background: #059669; }
  .etq2-ajustar { flex-shrink: 0; width: 48px; min-height: 56px; display: grid; place-items: center; color: #64748b; border-left: 1px solid #f1f5f9; }
  .etq2-recente.na-lista { background: #ecfdf5; border-color: #059669; color: #065f46; }
  .ux-lista-item .abrir .usar { flex-shrink: 0; font-size: 13px; font-weight: 800; color: #0f172a; text-decoration: underline; }
  .ux-fila-item.etq-lista-linha { flex-direction: column; align-items: stretch; gap: 8px; }
  .etq-lista-linha .linha1 { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .etq-lista-linha .linha1 strong { font-size: 15px; font-weight: 800; color: #0f172a; }
  .etq-lista-linha .linha1 button { width: 40px; height: 40px; display: grid; place-items: center; color: #94a3b8; }
  .etq-lista-linha .linha2 { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .etq-lista-linha .passo { display: inline-flex; align-items: center; gap: 6px; }
  .etq-lista-linha .passo button { width: 40px; height: 40px; border-radius: 999px; border: 1px solid #e2e8f0; background: #fff; display: grid; place-items: center; color: #0f172a; }
  .etq-lista-linha .passo b { min-width: 24px; text-align: center; font-size: 18px; font-weight: 900; color: #0f172a; }
  .etq-lista-linha .passo small { font-size: 13px; color: #64748b; font-weight: 600; }
  .etq-lista-linha .dias { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: #64748b; font-weight: 600; }
  .etq-lista-linha .dias input { width: 56px; height: 40px; border-radius: 10px; border: 1px solid #e2e8f0; text-align: center; font-size: 17px; font-weight: 800; color: #0f172a; background: #fff; }
  .etq2-recentes { display: flex; flex-wrap: wrap; gap: 8px; }
  .etq2-recente { min-height: 40px; padding: 0 14px; border-radius: 20px; background: #0f172a; color: #fff; font-size: 14px; font-weight: 700; }
  .etq2-corpo { flex-direction: column !important; }
  .etq2-previa { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px; background: #f1f5f9; border-bottom: 1px solid #e2e8f0; }
  .etq2-tam { font-size: 11px; font-weight: 600; color: #64748b; }
  .etq2-campos { display: flex; flex-direction: column; gap: 16px; padding: 16px 20px 20px; }
  .etq2-linha { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .etq2-rot { display: block; font-size: 13px; font-weight: 800; color: #475569; margin-bottom: 6px; }
  .etq2-linha .etq2-rot { margin-bottom: 0; }
  .etq2-vence { font-size: 13px; font-weight: 700; color: #0f172a; }
  .etq2-qtd { max-width: 190px; }
  .etq2-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
  .etq2-chips button, .etq2-outro { min-height: 42px; padding: 0 14px; border-radius: 21px; border: 1px solid #e2e8f0; background: #fff; color: #334155; font-size: 14px; font-weight: 700; }
  .etq2-chips button.ativo, .etq2-outro.ativo { background: #0f172a; color: #fff; border-color: #0f172a; }
  .etq2-chips button:disabled { opacity: .4; }
  .etq2-outro { width: 84px; text-align: center; }
  .etq2-perigo { color: #dc2626 !important; }
  .etq2-logo { height: 36px; width: auto; object-fit: contain; background: #fff; border-radius: 6px; border: 1px solid #cbd5e1; }
  .etq2-erro { color: #dc2626; font-size: 12px; font-weight: 700; display: block; margin-top: 4px; }
  .etq2-mais { display: flex; align-items: center; gap: 6px; min-height: 44px; font-size: 14px; font-weight: 800; color: #334155; }
  .etq2-mais span { font-weight: 500; color: #94a3b8; font-size: 12px; }
  .etq2-fila { flex: 0 0 auto !important; padding: 0 18px; }
  .ux-btn-fila { display: inline-flex; align-items: center; gap: 6px; }
  .ux-header-title strong { text-transform: none; }
  .etq2-imprimir { background: #0f172a !important; }

  .ux-app { min-height: 100vh; background: #f1f5f9; color: #0f172a; font-family: system-ui, -apple-system, sans-serif; }
  .ux-app * { box-sizing: border-box; }
  button { cursor: pointer; border: none; background: none; font-family: inherit; }
  input, select { font-family: inherit; }
  
  .ux-btn-pequeno { padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; cursor: pointer; }
  /* HEADER SIMPLES */
  .ux-header-simples { min-height: calc(60px + var(--erp-safe-top, 0px)); padding: var(--erp-safe-top, 0px) 16px 0; background: #fff; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; }
  .ux-header-simples button { display: flex; align-items: center; gap: 8px; font-weight: 700; color: #475569; padding: 8px 12px; border-radius: 8px; border: 1px solid #cbd5e1; }
  
  /* MAIN AREA (TELA 1) */
  .ux-area-main { max-width: 600px; margin: 40px auto; text-align: center; padding: 20px; }
  .ux-area-main h1 { font-size: 32px; font-weight: 800; margin: 16px 0 8px; }
  .ux-area-main p { color: #64748b; font-size: 16px; margin-bottom: 32px; }
  .ux-area-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .ux-area-grid button { padding: 32px 20px; border-radius: 20px; border: 2px solid #e2e8f0; background: #fff; display: flex; flexDirection: column; align-items: center; transition: 0.2s; }
  .ux-area-grid button:active { border-color: #059669; background: #ecfdf5; }
  .ux-area-grid strong { font-size: 20px; font-weight: 800; display: block; margin: 12px 0 4px; color: #0f172a; }
  .ux-area-grid span { font-size: 13px; color: #64748b; }
  
  /* PESSOAS (TELA 2) */
  .ux-pessoas-main { max-width: 800px; margin: 30px auto; padding: 20px; text-align: center; }
  .ux-pessoas-main h1 { font-size: 28px; font-weight: 800; margin: 0 0 4px; }
  .ux-subtitle { color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 24px; }
  .ux-busca-pessoa { position: relative; max-width: 400px; margin: 0 auto 24px; }
  .ux-busca-pessoa svg { position: absolute; left: 16px; top: 14px; color: #94a3b8; }
  .ux-busca-pessoa input { width: 100%; height: 48px; border-radius: 12px; border: 2px solid #e2e8f0; padding: 0 16px 0 44px; font-size: 16px; outline: none; }
  .ux-busca-pessoa input:focus { border-color: #059669; }
  .ux-pessoas-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
  .ux-pessoas-grid button { display: flex; align-items: center; gap: 12px; background: #fff; border: 2px solid #e2e8f0; padding: 12px; border-radius: 16px; text-align: left; }
  .ux-pessoas-grid button:active { border-color: #059669; }
  .ux-avatar { width: 44px; height: 44px; border-radius: 12px; background: #ecfdf5; color: #059669; display: flex; align-items: center; justify-content: center; }
  .ux-pessoa-info strong { display: block; font-size: 15px; font-weight: 700; color: #1e293b; }
  .ux-pessoa-info small { display: block; font-size: 13px; color: #64748b; margin-top: 2px; }

  /* HEADER OP (TELA 3) */
  .ux-header-op { position: sticky; top: 0; z-index: 40; min-height: calc(64px + var(--erp-safe-top, 0px)); background: #fff; border-bottom: 1px solid #e2e8f0; padding: var(--erp-safe-top, 0px) 16px 0; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 2px 10px rgba(0,0,0,0.03); }
  .ux-header-left { display: flex; align-items: center; gap: 16px; }
  .ux-header-left > button { width: 40px; height: 40px; border-radius: 10px; border: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: center; color: #475569; }
  .ux-header-title strong { display: block; font-size: 16px; font-weight: 800; color: #0f172a; }
  .ux-header-title span { display: block; font-size: 12px; color: #64748b; margin-top: 2px; }
  .ux-trocar { color: #059669; font-weight: 700; text-decoration: underline; cursor: pointer; margin-left: 4px; }
  .ux-header-right { display: flex; align-items: center; gap: 8px; }
  .ux-btn-icon { width: 40px; height: 40px; border-radius: 10px; background: #f8fafc; color: #475569; display: flex; align-items: center; justify-content: center; }
  .ux-btn-fila { height: 40px; padding: 0 16px; border-radius: 10px; background: #0f172a; color: #fff; font-weight: 700; font-size: 14px; }

  /* PRODUTOS */
  .ux-main-content { max-width: 1200px; margin: 0 auto; padding: 20px 16px 60px; }
  .ux-busca-bar { display: flex; gap: 12px; margin-bottom: 20px; }
  .ux-busca-input { position: relative; flex: 1; }
  .ux-busca-input svg { position: absolute; left: 14px; top: 14px; color: #94a3b8; }
  .ux-busca-input input { width: 100%; height: 48px; border-radius: 12px; border: 2px solid #e2e8f0; padding: 0 44px; font-size: 16px; outline: none; }
  .ux-busca-input input:focus { border-color: #059669; }
  .ux-busca-input button { position: absolute; right: 8px; top: 8px; width: 32px; height: 32px; border-radius: 8px; background: #f1f5f9; color: #64748b; display: flex; align-items: center; justify-content: center; }
  .ux-btn-livre { height: 48px; padding: 0 16px; border-radius: 12px; background: #ecfdf5; color: #059669; border: 2px solid #a7f3d0; font-weight: 700; display: flex; align-items: center; gap: 6px; white-space: nowrap; }
  .ux-livre-form { display: flex; gap: 8px; }
  .ux-livre-form input { height: 48px; border-radius: 12px; border: 2px solid #059669; padding: 0 12px; width: 180px; outline: none; }
  .ux-livre-form button { height: 48px; padding: 0 16px; border-radius: 12px; background: #059669; color: #fff; font-weight: 700; }
  
  .ux-filtros { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 8px; margin-bottom: 16px; scrollbar-width: none; }
  .ux-filtros::-webkit-scrollbar { display: none; }
  .ux-filtros button { height: 36px; padding: 0 16px; border-radius: 18px; border: 1px solid #e2e8f0; background: #fff; color: #475569; font-size: 14px; font-weight: 600; white-space: nowrap; }
  .ux-filtros button.ativo { background: #0f172a; color: #fff; border-color: #0f172a; }

  .ux-section { margin-bottom: 32px; }
  .ux-section h3 { font-size: 14px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px; }
  .ux-grid-produtos { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
  .ux-card-produto { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; text-align: left; box-shadow: 0 2px 4px rgba(0,0,0,0.02); display: flex; flex-direction: column; justify-content: space-between; min-height: 84px; }
  .ux-card-produto:active { border-color: #059669; }
  .ux-card-produto strong { display: block; font-size: 15px; font-weight: 700; color: #1e293b; line-height: 1.3; margin-bottom: 8px; }
  .ux-card-produto span { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: #64748b; background: #f1f5f9; padding: 4px 8px; border-radius: 6px; }
  .ux-card-produto span.prep { color: #d97706; background: #fef3c7; }
  .ux-vazio { color: #94a3b8; font-size: 15px; font-weight: 600; }

  .ux-listas-recolhivel { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; margin-top: 10px; }
  .ux-listas-toggle { width: 100%; height: 54px; padding: 0 16px; display: flex; align-items: center; gap: 10px; font-weight: 700; color: #334155; font-size: 15px; }
  .ux-listas-toggle svg:last-child { margin-left: auto; color: #94a3b8; }
  .ux-listas-conteudo { padding: 0 16px 16px; display: flex; flex-direction: column; gap: 8px; }
  .ux-lista-item { display: flex; gap: 8px; }
  .ux-lista-item .abrir { flex: 1; text-align: left; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; }
  .ux-lista-item .abrir strong { font-size: 14px; font-weight: 700; color: #1e293b; }
  .ux-lista-item .abrir span { font-size: 12px; color: #64748b; font-weight: 600; }
  .ux-lista-item .excluir { width: 44px; background: #fff1f2; color: #e11d48; border-radius: 10px; font-weight: 800; font-size: 12px; }

  /* MODAL CONFIGURAÇÃO */
  .ux-modal-overlay { position: fixed; inset: 0; z-index: 100; background: rgba(15,23,42,0.7); display: flex; align-items: center; justify-content: center; padding: calc(16px + var(--erp-safe-top, 0px)) 16px 16px; backdrop-filter: blur(4px); }
  .ux-confirma-overlay { position: fixed; inset: 0; z-index: 200; background: rgba(15,23,42,0.75); display: flex; align-items: flex-end; justify-content: center; }
  .ux-confirma { width: 100%; max-width: 560px; background: #fff; border-radius: 24px 24px 0 0; display: flex; flex-direction: column; max-height: 92vh; overflow: hidden; }
  .ux-confirma-corpo { overflow-y: auto; padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 18px; background: #f1f5f9; }
  .ux-confirma-item { display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .ux-confirma-item p { font-size: 13px; color: #0f172a; text-align: center; }
  .ux-confirma-rodape { padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 10px; }
  .ux-confirma-rodape p { font-size: 13px; font-weight: 700; color: #334155; text-align: center; }
  .ux-confirma-rodape > div { display: flex; gap: 8px; }
  .ux-confirma-rodape button { flex: 1; justify-content: center; }
  @media (min-width: 640px) { .ux-confirma-overlay { align-items: center; padding: 16px; } .ux-confirma { border-radius: 24px; } }
  .ux-modal-largo { width: 100%; max-width: 900px; background: #fff; border-radius: 24px; display: flex; flex-direction: column; max-height: calc(100vh - 32px - var(--erp-safe-top, 0px)); box-shadow: 0 20px 60px rgba(0,0,0,0.3); overflow: hidden; }
  .ux-modal-header { height: 64px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; padding: 0 20px; background: #f8fafc; }
  .ux-modal-header h2 { font-size: 20px; font-weight: 800; margin: 0; color: #0f172a; }
  .ux-modal-header button { width: 36px; height: 36px; border-radius: 10px; background: #e2e8f0; color: #475569; display: flex; align-items: center; justify-content: center; }
  
  .ux-modal-body { display: flex; flex: 1; overflow-y: auto; }
  .ux-modal-config { flex: 1; padding: 24px; border-right: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 20px; }
  .ux-modal-preview { width: 380px; padding: 24px; background: #f8fafc; display: flex; flex-direction: column; align-items: center; }
  
  @media(max-width: 768px) {
    .ux-modal-body { flex-direction: column; }
    .ux-modal-preview { width: 100%; border-top: 1px solid #e2e8f0; padding: 16px; }
  }

  .ux-field > label { display: flex; justify-content: space-between; font-size: 13px; font-weight: 800; color: #475569; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px; }
  .ux-val-fim { color: #059669; text-transform: none; font-weight: 700; letter-spacing: 0; }
  
  .ux-qty-control { display: inline-flex; align-items: center; border: 2px solid #e2e8f0; border-radius: 12px; overflow: hidden; height: 48px; background: #fff; }
  .ux-qty-control button { width: 48px; height: 100%; background: #f8fafc; color: #0f172a; font-weight: 800; }
  .ux-qty-control input { width: 60px; height: 100%; text-align: center; border: none; outline: none; font-size: 20px; font-weight: 800; }

  .ux-val-shortcuts { display: flex; flex-wrap: wrap; gap: 8px; }
  .ux-val-shortcuts button { height: 44px; padding: 0 16px; border-radius: 10px; border: 2px solid #e2e8f0; background: #fff; font-weight: 700; font-size: 15px; color: #475569; flex: 1; min-width: 60px; }
  .ux-val-shortcuts button.ativo { border-color: #059669; background: #ecfdf5; color: #059669; }

  .ux-segmented { display: flex; background: #f1f5f9; border-radius: 12px; padding: 4px; gap: 4px; }
  .ux-segmented button { flex: 1; height: 40px; border-radius: 8px; font-weight: 700; font-size: 14px; color: #64748b; }
  .ux-segmented button.ativo { background: #fff; color: #0f172a; box-shadow: 0 2px 4px rgba(0,0,0,0.05); }

  .ux-peso-input { display: flex; gap: 8px; height: 48px; }
  .ux-peso-input input, .ux-peso-input select { height: 100%; border: 2px solid #e2e8f0; border-radius: 12px; padding: 0 12px; font-weight: 700; outline: none; }
  .ux-peso-input input { flex: 1; }
  .ux-peso-input select { width: 100px; background: #fff; }

  .ux-preview-box { width: 100%; aspect-ratio: 3/2; background: #e2e8f0; border-radius: 12px; display: flex; align-items: center; justify-content: center; border: 1px dashed #cbd5e1; margin-top: 10px; overflow: hidden; position: relative; }
  .ux-preview-scale { transform: scale(0.9); transform-origin: center; display: flex; align-items: center; justify-content: center; }

  .ux-modal-footer { padding: 16px 24px; border-top: 1px solid #e2e8f0; display: flex; gap: 12px; background: #fff; }
  .ux-btn-outline { flex: 1; height: 54px; border-radius: 14px; border: 2px solid #e2e8f0; font-weight: 800; font-size: 16px; color: #475569; display: flex; align-items: center; justify-content: center; gap: 8px; }
  .ux-btn-primary { flex: 1; height: 54px; border-radius: 14px; background: #059669; color: #fff; font-weight: 800; font-size: 16px; display: flex; align-items: center; justify-content: center; gap: 8px; }

  /* SIDEBAR FILA */
  .ux-fila-overlay { position: fixed; inset: 0; z-index: 120; background: rgba(0,0,0,0.4); display: flex; justify-content: flex-end; }
  .ux-fila-panel { width: 100%; max-width: 400px; background: #fff; height: 100%; display: flex; flex-direction: column; box-shadow: -10px 0 30px rgba(0,0,0,0.1); animation: slideIn 0.2s; }
  @keyframes slideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
  .ux-fila-header { min-height: calc(64px + var(--erp-safe-top, 0px)); padding: var(--erp-safe-top, 0px) 20px 0; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; background: #f8fafc; }
  .ux-fila-header h3 { margin: 0; font-size: 18px; font-weight: 800; }
  .ux-fila-header button { width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; background: #e2e8f0; border-radius: 10px; }
  .ux-fila-body { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 8px; }
  .ux-fila-item { display: flex; justify-content: space-between; align-items: center; padding: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; }
  .ux-fila-item .info strong { display: block; font-size: 14px; font-weight: 800; color: #0f172a; }
  .ux-fila-item .info span { font-size: 12px; color: #64748b; font-weight: 600; }
  .ux-fila-item .actions { display: flex; align-items: center; gap: 12px; }
  .ux-fila-item .qtd { font-weight: 900; color: #059669; font-size: 15px; }
  .ux-fila-item button { color: #ef4444; }
  .ux-fila-footer { padding: 16px; border-top: 1px solid #e2e8f0; display: flex; gap: 8px; background: #fff; }
  .ux-btn-limpar { height: 50px; padding: 0 16px; border-radius: 12px; background: #fef2f2; color: #ef4444; font-weight: 700; }
  .ux-btn-salvar { width: 50px; height: 50px; border-radius: 12px; background: #f1f5f9; color: #475569; display: flex; align-items: center; justify-content: center; }

  .etq-toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 200; background: #0f172a; color: #fff; padding: 14px 20px; border-radius: 14px; font-weight: 700; display: flex; align-items: center; gap: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.2); }
  .etq-toast.ok { background: #059669; }
  .etq-toast.erro { background: #e11d48; }
`;
