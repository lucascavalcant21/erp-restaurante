"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, Sparkles, User, Settings, LogOut, ChevronDown, Menu, X, ChevronRight, Bell, CalendarCheck } from "lucide-react";
import { mostraBarraInferior } from "../../lib/barra-inferior.mjs";
import { useState, useEffect, useRef } from "react";
import { canAccessRoute, hasPermission } from "../../lib/permissions-catalog.mjs";
import { homeDoUsuario } from "../../lib/auth";
import { menuPrincipal, menuVisivel, universoLiberado, areaDaRota, universoDaRota, cardsDaArea } from "../../lib/menu-principal.mjs";
import { lerOrigem, limparOrigem } from "../../lib/universo-origem";
import LogoHefisto from "./LogoHefisto";
import { useERP } from "../../context/ERPContext";
import { negociosDoLogin, semNegociosDaTroca } from "../../lib/negocios.mjs";
import TrocaNegocio from "./TrocaNegocio";

// App dedicado não abre a tela de cards: as telas liberadas viram submenu.
const linksDoApp = (mod) => mod.submodules || cardsDaArea(mod);

// Cada área do menu lateral é um cartão, destacado do fundo. O dourado marca a atual.
const cardDoMenu = (ativo) => `flex min-h-[52px] items-center justify-between rounded-2xl border px-4 font-bold shadow-[0_2px_6px_rgba(0,0,0,0.35)] transition-colors ${ativo
  ? "border-hf-menu-accent bg-hf-menu-hover text-hf-menu-text shadow-[inset_4px_0_0_rgb(var(--hf-menu-accent)),0_2px_6px_rgba(0,0,0,0.35)]"
  : "border-hf-menu-border bg-hf-menu-hover text-hf-menu-text hover:border-hf-menu-muted"}`;

export default function TopNavigation({ sessao, onSair, onOpenSearch }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const menuRef = useRef(null);
  const notifRef = useRef(null);
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(event.target)) setNotifOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  const [hoveredModule, setHoveredModule] = useState(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [expandedMobileModule, setExpandedMobileModule] = useState(null);
  const [atalho, setAtalho] = useState("Ctrl");
  useEffect(() => { if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setAtalho("⌘"); }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname]);

  const podeInteligencia = !!sessao && (!sessao.gerenciado || hasPermission(sessao, "dashboard.intelligence.view"));
  // A lista do menu mora em app/lib/menu-principal.mjs (a mesma do "voltar" das telas).
  const { unidades } = useERP();
  const todosOsModulos = menuPrincipal({ podeInteligencia });
  // Conta com perfil só enxerga as áreas dela. App dedicado tem filtro próprio abaixo.
  const modules = sessao?.gerenciado && !sessao?.is_app
    ? menuVisivel(todosOsModulos, (rota, busca) => canAccessRoute(sessao, rota, busca) || universoLiberado(rota, (r, b) => canAccessRoute(sessao, r, b)))
    : todosOsModulos;

  // A área ativa é a do universo aberto (Validades vinda do Bar acende Bar) ou,
  // fora deles, a do link mais específico que casa com a tela.
  const [universoId, setUniversoId] = useState(null);
  useEffect(() => {
    setUniversoId(universoDaRota(pathname, window.location.search, lerOrigem())?.id || null);
  }, [pathname]);
  const ativoId = universoId || areaDaRota(pathname, modules)?.id || null;

  // Filtra módulos caso seja um App dedicado com rotas restritas
  const negocios = sessao && !sessao.is_app ? negociosDoLogin(unidades, (rota) => canAccessRoute(sessao, rota)) : [];
  const modulosVisiveis = semNegociosDaTroca(modules, negocios)
    .filter((mod) => {
      if (!sessao?.is_app) return true;
      const rotas = sessao.allowed_routes || [];
      const rotaMod = mod.href.split("?")[0];
      const matchMod = rotas.some((r) => r.split("?")[0] === rotaMod || r.startsWith(rotaMod));
      const submodulesValidos = linksDoApp(mod).filter((sub) => {
        const rSub = sub.href.split("?")[0];
        return rotas.some((r) => r.split("?")[0] === rSub || r.startsWith(rSub));
      });
      return matchMod || submodulesValidos.length > 0;
    })
    .map((mod) => {
      if (!sessao?.is_app || !linksDoApp(mod).length) return mod;
      const rotas = sessao.allowed_routes || [];
      return {
        ...mod,
        submodules: linksDoApp(mod).filter((sub) => {
          const rSub = sub.href.split("?")[0];
          return rotas.some((r) => r.split("?")[0] === rSub || r.startsWith(rSub));
        }),
      };
    });

  // Quem navega pelo menu saiu do universo; a tela de cards marca a origem de novo.
  const aoClicarNoMenu = (e) => { if (e.target.closest?.("a")) limparOrigem(); };

  const comBarraInferior = mostraBarraInferior(pathname, sessao);

  return (
    <div className="contents" onClickCapture={aoClicarNoMenu}>
      {/* TOPO CLARO NO CELULAR E NO TABLET (visual da Medway, 14/11/2026): logo
          redondo, o negócio aberto com a setinha para trocar, a rotina do dia e
          o sino. O menu de três linhas só aparece nas telas sem a barra de abas. */}
      {/* A conversa do Nico e do Jhon é tela cheia: o topo dela já tem voltar, nome e status (14/11/2026). */}
      {!sessao?.is_app && !pathname.startsWith("/dashboard/conta") && pathname !== "/dashboard/menu" && !pathname.startsWith("/dashboard/inteligencia/assistente") && (
        <header className="xl:hidden sticky top-0 z-50 w-full shrink-0 border-b border-mw-borda bg-mw-card print:hidden" style={{ paddingTop: "var(--erp-safe-top)" }}>
          <div className="flex min-h-[72px] items-center justify-between gap-3 px-4">
            <div className="flex min-w-0 items-center gap-3">
              <Link href={sessao?.gerenciado ? homeDoUsuario(sessao) : "/dashboard"} aria-label="Ir para o Início" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-[2.5px] border-mw-marinho bg-mw-card p-[2px]">
                <span className="grid h-full w-full place-items-center rounded-full bg-mw-marinho"><LogoHefisto className="h-6 w-6" /></span>
              </Link>
              <TrocaNegocio sessao={sessao} pathname={pathname} claro />
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Link href="/dashboard/tarefas" aria-label="Rotina do dia" className="grid h-12 w-12 place-items-center rounded-full text-mw-texto hover:bg-mw-bg">
                <CalendarCheck size={24} strokeWidth={1.5} aria-hidden="true" />
              </Link>
              <Link href="/dashboard/notificacoes" aria-label="Notificações" className="grid h-12 w-12 place-items-center rounded-full text-mw-texto hover:bg-mw-bg">
                <Bell size={24} strokeWidth={1.5} aria-hidden="true" />
              </Link>
              {/* Um menu só (dono, 24/11/2026: "fica aparecendo 2 menus laterais"): as três
                  linhas abrem o mesmo Menu da aba de baixo, não a gaveta escura antiga. */}
              {!comBarraInferior && (
                <Link href="/dashboard/menu" aria-label="Abrir menu" className="grid h-12 w-12 place-items-center rounded-full text-mw-marinho shadow-none hover:bg-mw-bg">
                  <Menu size={26} strokeWidth={1.6} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

      <header className={`${sessao?.is_app ? "" : "hidden xl:block"} bg-hf-menu border-b border-hf-menu-border text-hf-menu-text sticky top-0 z-50 shadow-sm shrink-0 w-full relative print:hidden`} style={{ paddingTop: "var(--erp-safe-top)" }}>
        <div className="h-14 flex items-center justify-between gap-3 px-4 lg:px-6 w-full">
        <div className="flex items-center gap-4 lg:gap-5 h-full min-w-0">
          {/* HAMBURGER MOBILE */}
          <button 
            onClick={() => setMobileDrawerOpen(true)} 
            aria-label="Abrir menu" className="xl:hidden w-11 h-11 flex items-center justify-center text-hf-menu-muted hover:text-hf-menu-text transition-colors"
          >
            <Menu size={24} />
          </button>

          <Link href={sessao?.is_app || sessao?.gerenciado ? homeDoUsuario(sessao) : "/dashboard"} className="flex items-center gap-2 shrink-0 group">
            <LogoHefisto animada className="w-8 h-8" />
            <span className="font-black tracking-tight text-xl hidden sm:block xl:hidden 2xl:block">Héfisto</span>
          </Link>

          <TrocaNegocio sessao={sessao} pathname={pathname} />

          {/* BADGE DE APP DEDICADO / ESTAÇÃO */}
          {sessao?.is_app && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {sessao.app_nome || `App ${sessao.login}`}
            </div>
          )}

          {/* NAVEGAÇÃO DESKTOP COM SUBMENUS */}
          <nav className="hidden xl:flex items-center h-full gap-0.5">
            {modulosVisiveis.map((mod) => {
              const isActive = ativoId === mod.id;
              const isHovered = hoveredModule === mod.id;
              // Eventos é uma tela só, sem submenu. Ler mod.submodules nele
              // derrubava o app inteiro só de passar o mouse no menu.
              const temSubmenu = mod.submodules?.length > 0;

              return (
                <div 
                  key={mod.id} 
                  className="h-full relative flex items-center"
                  onMouseEnter={() => setHoveredModule(mod.id)}
                  onMouseLeave={() => setHoveredModule(null)}
                >
                  <Link 
                    href={mod.href} 
                    aria-current={isActive ? "page" : undefined}
                    className={`h-full px-2.5 2xl:px-3 flex items-center gap-1 text-[13px] font-bold whitespace-nowrap transition-colors border-b-2 mt-[2px] ${isActive ? 'text-hf-menu-accent border-hf-menu-accent' : 'text-hf-menu-muted border-transparent hover:text-hf-menu-text hover:bg-hf-menu-hover'}`}
                  >
                    {mod.label}
                    {temSubmenu && <ChevronDown size={12} className={`opacity-50 transition-transform ${isHovered ? 'rotate-180' : ''}`} />}
                  </Link>

                  {/* DROPDOWN SUBMENU */}
                  {isHovered && temSubmenu && (
                    <div className="absolute top-full left-0 mt-0 w-64 bg-hf-surface border border-hf-border rounded-b-2xl rounded-tr-2xl z-[100] shadow-2xl overflow-hidden py-2 animate-in fade-in slide-in-from-top-2">
                      {mod.submodules.map(sub => (
                        <Link 
                          key={sub.href} 
                          href={sub.href}
                          className="flex items-center px-4 py-2.5 text-sm font-medium text-hf-text-2 hover:text-hf-text hover:bg-hf-elevated transition-colors"
                        >
                          {sub.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          <button onClick={onOpenSearch} aria-label="Abrir a Central de Comando" className="hidden md:flex xl:hidden 2xl:flex items-center gap-3 bg-hf-menu-hover hover:border-hf-menu-muted border border-hf-menu-border transition-colors rounded-xl px-3.5 py-2 w-44 lg:w-60 2xl:w-72 group text-left">
            <Search size={16} className="text-hf-menu-muted group-hover:text-hf-menu-text transition-colors shrink-0" />
            <span className="text-sm font-medium text-hf-menu-muted truncate flex-1">Pesquisar ou comandar…</span>
            <kbd className="hidden lg:inline-flex items-center gap-1 text-[10px] font-bold text-hf-menu-muted bg-hf-menu px-1.5 py-0.5 rounded border border-hf-menu-border font-sans">
              {atalho} K
            </kbd>
          </button>

          <button onClick={onOpenSearch} aria-label="Abrir a Central de Comando" className="md:hidden xl:flex 2xl:hidden w-11 h-11 rounded-xl bg-hf-menu-hover flex items-center justify-center text-hf-menu-text border border-hf-menu-border">
            <Search size={18} />
          </button>

          <div className="w-px h-6 bg-hf-menu-border hidden sm:block mx-1"></div>

          
          <div className="relative" ref={notifRef}>
            <button onClick={() => setNotifOpen(!notifOpen)} aria-label="Notificações" className="relative w-11 h-11 rounded-xl bg-hf-menu-hover border border-hf-menu-border flex items-center justify-center text-hf-menu-text hover:border-hf-menu-muted transition-all group" title="Notificações">
              <Bell size={18} />
            </button>
            {notifOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 bg-hf-surface rounded-2xl shadow-xl shadow-black/10 border border-hf-border py-4 px-4 z-50 animate-in fade-in slide-in-from-top-2 flex flex-col items-center justify-center text-center gap-2">
                <Bell size={24} className="text-hf-muted" />
                <p className="text-sm font-bold text-hf-text-2">Nenhuma notificação no momento</p>
              </div>
            )}
          </div>


          <div className="relative" ref={menuRef}>
            <button onClick={() => setMenuOpen(!menuOpen)} aria-label="Conta" className="flex items-center gap-2 hover:bg-hf-menu-hover p-1 rounded-full transition-colors border border-transparent hover:border-hf-menu-border">
              <div className="w-8 h-8 rounded-full bg-hf-menu-accent flex items-center justify-center text-hf-menu font-bold text-sm shrink-0">
                {sessao?.nome?.substring(0,1).toUpperCase() || <User size={16}/>}
              </div>
              
            </button>
            
            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-60 bg-hf-surface rounded-2xl shadow-xl shadow-black/10 border border-hf-border py-2 z-50 animate-in fade-in slide-in-from-top-2 text-hf-text">
                <div className="px-4 py-3 border-b border-hf-border mb-2">
                  <div className="text-sm font-black text-hf-text flex items-center gap-2">
                    {sessao?.is_app && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />}
                    {sessao?.app_nome || sessao?.nome}
                  </div>
                  <div className="text-xs text-hf-text-2 truncate font-semibold">
                    {sessao?.is_app ? `Login: @${sessao.login}` : sessao?.email}
                  </div>
                  {sessao?.is_app && (
                    <div className="text-[10px] text-emerald-600 font-extrabold mt-1 uppercase tracking-wider">
                      App Dedicado da Loja
                    </div>
                  )}
                </div>

                {!sessao?.is_app ? (
                  <>
                    <Link href="/dashboard/configuracoes/apps" className="flex items-center gap-3 px-4 py-2 text-sm text-hf-text hover:bg-hf-elevated font-medium">
                      <span className="text-base">📱</span> Apps &amp; Terminais
                    </Link>
                    <Link href="/dashboard/configuracoes" className="flex items-center gap-3 px-4 py-2 text-sm text-hf-text hover:bg-hf-elevated font-medium">
                      <Settings size={16} className="text-hf-muted"/> Configurações
                    </Link>
                    <button onClick={onSair} className="w-full flex items-center gap-3 px-4 py-2 text-sm text-hf-text hover:bg-hf-elevated font-medium text-left">
                      <LogOut size={16} className="text-hf-muted"/> Sair do sistema
                    </button>
                  </>
                ) : (
                  <button onClick={onSair} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-rose-600 hover:bg-rose-50 font-bold text-left transition-colors">
                    <LogOut size={16} className="text-rose-500"/> Sair do App / Trocar
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
              </div>
      </header>

      {/* MOBILE MENU DRAWER */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-[100] flex xl:hidden print:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileDrawerOpen(false)}></div>
          <div className="relative w-80 max-w-[80vw] h-full bg-hf-menu border-r border-hf-menu-border flex flex-col shadow-2xl animate-in slide-in-from-left">
            <div className="flex items-center justify-between px-4 pb-4 border-b border-hf-menu-border" style={{ paddingTop: "calc(var(--erp-safe-top) + 0.75rem)" }}>
              {/* Tocar no logo ou no nome leva à tela inicial (pedido do dono, 07/11/2026),
                  com a mesma regra do logo da barra de cima. */}
              <Link
                href={sessao?.is_app || sessao?.gerenciado ? homeDoUsuario(sessao) : "/dashboard"}
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Ir para a tela inicial"
                className="-ml-1 flex min-h-[44px] items-center gap-2 rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hf-menu-accent"
              >
                <LogoHefisto cambalhota />
                <span className="font-black tracking-tight text-xl text-hf-menu-text">Héfisto</span>
                {sessao?.is_app && (
                  <span className="text-3xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold uppercase">
                    App
                  </span>
                )}
              </Link>
              <button onClick={() => setMobileDrawerOpen(false)} aria-label="Fechar menu" className="w-11 h-11 flex items-center justify-center text-hf-menu-muted hover:text-hf-menu-text rounded-xl hover:bg-hf-menu-hover">
                <X size={20} />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto py-4 px-3 space-y-2 custom-scrollbar">
              {modulosVisiveis.map((mod) => {
                const isExpanded = expandedMobileModule === mod.id;
                const isActive = ativoId === mod.id;
                
                // Sem submenu não há o que expandir: o botão vira o próprio
                // link. Antes ele expandia uma lista inexistente e quebrava.
                if (!(mod.submodules?.length > 0)) {
                  return (
                    <Link key={mod.id} href={mod.href}
                      className={`${cardDoMenu(isActive)} w-full`}>
                      {mod.label}
                    </Link>
                  );
                }

                return (
                  <div key={mod.id} className={`${isExpanded ? "rounded-2xl bg-hf-menu-hover/60 pb-1" : ""} flex flex-col`}>
                    <button 
                      onClick={() => setExpandedMobileModule(isExpanded ? null : mod.id)}
                      className={`${cardDoMenu(isActive)} w-full`}
                    >
                      {mod.label}
                      <ChevronRight size={16} className={`transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                    </button>
                    
                    {isExpanded && (
                      <div className="mx-3 mt-1 flex flex-col gap-1 border-l border-hf-menu-border py-1 pl-3">
                        {mod.submodules.map((sub) => (
                          <Link 
                            key={sub.href} 
                            href={sub.href}
                            className="p-2 text-sm font-medium text-hf-menu-muted hover:text-hf-menu-text rounded-lg hover:bg-hf-menu-hover"
                          >
                            {sub.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}