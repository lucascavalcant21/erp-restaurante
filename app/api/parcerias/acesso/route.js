import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { getSupabaseServerClient } from "../../../lib/server/supabase-server.mjs";

// Login do parceiro (dono, 28/11/2026): "assim que eu fizer o cadastro da pessoa
// ou da empresa já é gerado o login e a senha para ele entrar no aplicativo".
// A equipe pede; o servidor cria (ou troca a senha de) um login no Auth ligado
// à parceria. A senha aparece uma vez só, para entregar ao parceiro.
// Quem pede precisa poder editar parcerias NA UNIDADE DO PARCEIRO (lida do
// banco, nunca do corpo). Falha fechada: sem a chave de serviço, nada é criado.
// O parceiro logado só passa pelas funções parc_portal_* (PARC-2).

const DOMINIO = "parceiros.hefisto.app";
const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
const senhaTemporaria = () => [...randomBytes(10)].map((b) => LETRAS[b % LETRAS.length]).join("");

export async function POST(request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token) return NextResponse.json({ error: "Sessão ausente." }, { status: 401 });
  if (!url || !anon) return NextResponse.json({ error: "Servidor sem configuração do banco." }, { status: 503 });
  const doUsuario = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });

  let corpo = {};
  try { corpo = await request.json(); } catch { /* vazio */ }
  const parceriaId = String(corpo.parceria_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(parceriaId)) return NextResponse.json({ error: "Parceiro inválido." }, { status: 400 });

  // Lido com o login de quem pede: se a RLS não mostra, não é desta equipe.
  const { data: parceiro, error: erroLeitura } = await doUsuario.from("parcerias").select("id, unidade_id, nome, auth_user_id, login, ativo").eq("id", parceriaId).maybeSingle();
  if (erroLeitura && /auth_user_id|login/.test(erroLeitura.message || "")) return NextResponse.json({ error: "O banco ainda não tem o login de parceiros (migração PARC-2)." }, { status: 409 });
  if (!parceiro || !parceiro.ativo) return NextResponse.json({ error: "Parceiro não encontrado." }, { status: 404 });
  const { data: pode } = await doUsuario.rpc("hefisto_user_can", { p_permission: "parcerias.partners.edit", p_unidade_id: parceiro.unidade_id });
  if (!pode) return NextResponse.json({ error: "Sem permissão para editar parcerias." }, { status: 403 });

  const pedido = String(corpo.login || "").toLowerCase();
  const login = parceiro.login || pedido;
  if (!/^[a-z0-9]{3,30}$/.test(login)) return NextResponse.json({ error: "Login com 3 a 30 letras ou números, sem espaço." }, { status: 400 });

  let admin;
  try { admin = getSupabaseServerClient(); }
  catch { return NextResponse.json({ error: "O servidor ainda não tem a chave de serviço (SUPABASE_SERVICE_ROLE_KEY) para criar logins.", semChave: true }, { status: 503 }); }

  const senha = senhaTemporaria();
  if (parceiro.auth_user_id) {
    const { error } = await admin.auth.admin.updateUserById(parceiro.auth_user_id, { password: senha });
    if (error) return NextResponse.json({ error: "Não consegui trocar a senha." }, { status: 500 });
    return NextResponse.json({ login, senha, nova: false });
  }
  const { data: livre } = await admin.from("parcerias").select("id").eq("login", login).maybeSingle();
  if (livre) return NextResponse.json({ error: "Esse login já é de outro parceiro." }, { status: 409 });
  const { data: criado, error } = await admin.auth.admin.createUser({
    email: `${login}@${DOMINIO}`, password: senha, email_confirm: true,
    user_metadata: { tipo: "parceiro", nome: parceiro.nome },
    app_metadata: { tipo: "parceiro" },
  });
  if (error || !criado?.user?.id) {
    const repetido = /already|registered|exists/i.test(error?.message || "");
    return NextResponse.json({ error: repetido ? "Esse login já existe." : "Não consegui criar o login." }, { status: repetido ? 409 : 500 });
  }
  const { error: erroVinculo } = await admin.from("parcerias").update({ auth_user_id: criado.user.id, login }).eq("id", parceiro.id).is("auth_user_id", null);
  if (erroVinculo) {
    await admin.auth.admin.deleteUser(criado.user.id).catch(() => {});
    return NextResponse.json({ error: "Não consegui ligar o login ao parceiro." }, { status: 500 });
  }
  return NextResponse.json({ login, senha, nova: true });
}
