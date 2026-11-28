// SQL REAL das migrações PARC-1 + PARC-2 (perfil, login e vagas do parceiro) num Postgres em memória (PGlite).
// Rode: PGLITE=<caminho de @electric-sql/pglite> node app/lib/parcerias-portal-banco.test.mjs
// Sem PGLITE os testes NÃO rodam (o processo sai com código 2).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
let falhas = 0;
const conferir = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(`${ok ? "ok  " : "FALHA"} ${nome}${ok ? "" : `\n      obtido:   ${JSON.stringify(obtido)}\n      esperado: ${JSON.stringify(esperado)}`}`);
};
if (!process.env.PGLITE) {
  console.log("PGLITE não informado: testes de banco do PARC-2 NÃO executados.");
  process.exit(2);
}
const { PGlite } = await import(pathToFileURL(path.join(process.env.PGLITE, "dist", "index.js")).href);
const pg = new PGlite();

const DONO = "11111111-1111-1111-1111-111111111111";
const JOAO = "55555555-5555-5555-5555-555555555555"; // login do parceiro João (unidade casa)
const ANA = "66666666-6666-6666-6666-666666666666"; // login da parceira Ana (unidade outra)
const ESTRANHO = "77777777-7777-7777-7777-777777777777"; // logado, mas não é parceiro nem equipe

await pg.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  create table public.usuario_teste (uid uuid primary key, unidade text, perms text[]);
  insert into public.usuario_teste values
    ('${DONO}', 'casa', array['parcerias.partners.view','parcerias.partners.create','parcerias.partners.edit']);
  create function public.hefisto_user_can(p_permission text, p_unidade_id text default null) returns boolean
    language sql stable security definer set search_path = public as
    $$ select exists (select 1 from public.usuario_teste where uid = auth.uid() and unidade = p_unidade_id and p_permission = any(perms)) $$;
`);

await pg.exec(fs.readFileSync(path.join(raiz, "db", "PARC_1_PARCERIAS.sql"), "utf8"));
const sql2 = fs.readFileSync(path.join(raiz, "db", "PARC_2_PERFIL_LOGIN_E_VAGAS.sql"), "utf8");
const res = await pg.exec(sql2);
const digital = res.find((r) => r.rows?.[0]?.impressao_digital)?.rows?.[0]?.impressao_digital;
console.log(`     impressão digital: ${digital}`);

async function como(uid, consulta) {
  await pg.exec("begin");
  try {
    await pg.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true);`);
    const r = await pg.query(consulta);
    await pg.exec("commit");
    return { rows: r.rows };
  } catch (e) {
    await pg.exec("rollback");
    return { erro: e.message };
  }
}

let falhouDeNovo = false;
try { await pg.exec(sql2); } catch { falhouDeNovo = true; await pg.exec("rollback"); }
conferir("rodar a PARC-2 de novo aborta sem mudar nada", falhouDeNovo, true);

// Cadastro com perfil completo (a equipe cadastra; o servidor liga o login).
const P = "aaaaaaaa-0000-4000-8000-000000000001";
const Q = "aaaaaaaa-0000-4000-8000-000000000002";
let r = await como(DONO, `insert into public.parcerias (id, unidade_id, tipo, nome, apelido, codigo, modalidade, valor_por_pessoa,
    data_nascimento, estado_civil, trabalho, empresa_nome, funcao, veiculo, veiculo_lugares, horarios)
  values ('${P}', 'casa', 'pessoa', 'João da Silva Souza', 'João Silva', 'JOAO', 'por_pessoa', 20,
    '1990-05-10', 'casado', 'empregado', 'Turismo Sol', 'Guia', 'van', 15, array['almoco','jantar']) returning horarios`);
conferir("cadastra o perfil completo", r.rows?.[0]?.horarios, ["almoco", "jantar"]);

r = await como(DONO, `insert into public.parcerias (unidade_id, tipo, nome, codigo, modalidade, horarios) values ('casa', 'pessoa', 'X', 'XXXX', 'refeicao', array['madrugada'])`);
conferir("horário fora de café/almoço/jantar recusado", !!r.erro, true);
r = await como(DONO, `insert into public.parcerias (unidade_id, tipo, nome, codigo, modalidade, veiculo) values ('casa', 'pessoa', 'X', 'XXXX', 'refeicao', 'helicoptero')`);
conferir("tipo de veículo desconhecido recusado", !!r.erro, true);

// O login é ligado pelo servidor (service role); aqui, como dono do banco.
await pg.exec(`update public.parcerias set auth_user_id = '${JOAO}', login = 'joao' where id = '${P}'`);
await pg.exec(`insert into public.parcerias (id, unidade_id, tipo, nome, codigo, modalidade, auth_user_id, login)
  values ('${Q}', 'outra', 'pessoa', 'Ana', 'ANA1', 'percentual', '${ANA}', 'ana')`);
let dup = false;
try { await pg.exec(`update public.parcerias set login = 'joao' where id = '${Q}'`); } catch { dup = true; }
conferir("login não se repete", dup, true);

// Vagas: a casa abre 20 vagas para hoje no almoço e 10 amanhã.
r = await como(DONO, `insert into public.parcerias_vagas (unidade_id, data, refeicao, vagas) values
  ('casa', current_date, 'almoco', 20), ('casa', current_date + 1, 'jantar', 10), ('casa', current_date - 1, 'almoco', 50) returning id`);
const [VHOJE, VAMANHA, VONTEM] = (r.rows || []).map((x) => x.id);
conferir("equipe abre vagas", (r.rows || []).length, 3);
await pg.exec(`insert into public.parcerias_vagas (unidade_id, data, refeicao, vagas) values ('outra', current_date, 'almoco', 99)`);

r = await como(DONO, `insert into public.parcerias_vagas (unidade_id, data, refeicao, vagas) values ('casa', current_date, 'almoco', 5)`);
conferir("uma só linha de vagas por dia e refeição", !!r.erro, true);

// O parceiro não lê nenhuma tabela direto.
r = await como(JOAO, `select count(*)::int as n from public.parcerias`);
conferir("parceiro não lê a tabela de parcerias", r.rows?.[0]?.n, 0);
r = await como(JOAO, `select count(*)::int as n from public.parcerias_vagas`);
conferir("parceiro não lê a tabela de vagas", r.rows?.[0]?.n, 0);
r = await como(JOAO, `insert into public.parcerias_agendamentos (parceria_id, unidade_id, data, pessoas_previstas) values ('${P}', 'casa', current_date, 5)`);
conferir("parceiro não grava agendamento direto", !!r.erro, true);

r = await como(JOAO, `select public.parc_portal_eu() ->> 'apelido' as a, public.parc_portal_eu() ? 'documento' as tem_doc`);
conferir("parceiro vê o próprio cadastro (sem documentos)", r.rows?.[0], { a: "João Silva", tem_doc: false });
r = await como(ESTRANHO, `select public.parc_portal_eu() as eu`);
conferir("quem não é parceiro não vê nada", r.rows?.[0]?.eu, null);

r = await como(JOAO, `select refeicao, vagas, restantes from public.parc_portal_vagas(current_date - 5, current_date + 30)`);
conferir("parceiro vê só as vagas futuras da unidade dele", r.rows, [
  { refeicao: "almoco", vagas: 20, restantes: 20 },
  { refeicao: "jantar", vagas: 10, restantes: 10 },
]);

r = await como(JOAO, `select public.parc_portal_reservar('${VHOJE}', 12, 'Grupo da van') as id`);
conferir("reserva 12 de 20", !!r.rows?.[0]?.id, true);
r = await como(JOAO, `select restantes from public.parc_portal_vagas(current_date, current_date)`);
conferir("restam 8", r.rows?.[0]?.restantes, 8);
r = await como(JOAO, `select public.parc_portal_reservar('${VHOJE}', 9)`);
conferir("não passa do total (pede 9, restam 8)", /restam 8/.test(r.erro || ""), true);
r = await como(JOAO, `select public.parc_portal_reservar('${VHOJE}', 8) as id`);
conferir("fecha as 8 que faltam", !!r.rows?.[0]?.id, true);
r = await como(JOAO, `select restantes from public.parc_portal_vagas(current_date, current_date)`);
conferir("esgotou: 0 restantes", r.rows?.[0]?.restantes, 0);
r = await como(JOAO, `select public.parc_portal_reservar('${VHOJE}', 1)`);
conferir("esgotada recusa mais reservas", !!r.erro, true);
r = await como(JOAO, `select public.parc_portal_reservar('${VONTEM}', 1)`);
conferir("data passada recusada", !!r.erro, true);
r = await como(JOAO, `select public.parc_portal_reservar('${VAMANHA}', 0)`);
conferir("zero pessoas recusado", !!r.erro, true);

r = await como(ANA, `select count(*)::int as n from public.parc_portal_vagas(current_date, current_date + 30) where id = '${VHOJE}'`);
conferir("parceira de outra unidade não vê as vagas da casa", r.rows?.[0]?.n, 0);
r = await como(ANA, `select public.parc_portal_reservar('${VAMANHA}', 1)`);
conferir("parceira de outra unidade não reserva vaga da casa", !!r.erro, true);
r = await como(ESTRANHO, `select public.parc_portal_reservar('${VAMANHA}', 1)`);
conferir("quem não é parceiro não reserva", !!r.erro, true);

r = await como(JOAO, `select data = current_date as hoje, pessoas_previstas, refeicao from public.parc_portal_agendamentos() order by pessoas_previstas`);
conferir("parceiro vê as próprias reservas", r.rows, [
  { hoje: true, pessoas_previstas: 8, refeicao: "almoco" },
  { hoje: true, pessoas_previstas: 12, refeicao: "almoco" },
]);
r = await como(ANA, `select count(*)::int as n from public.parc_portal_agendamentos()`);
conferir("outro parceiro não vê essas reservas", r.rows?.[0]?.n, 0);
r = await como(DONO, `select count(*)::int as n, min(unidade_id) as u from public.parcerias_agendamentos where vaga_id = '${VHOJE}'`);
conferir("a equipe vê as reservas na unidade certa", r.rows?.[0], { n: 2, u: "casa" });

const idOito = (await como(JOAO, `select id from public.parc_portal_agendamentos() where pessoas_previstas = 8`)).rows?.[0]?.id;
r = await como(ANA, `select public.parc_portal_cancelar('${idOito}')`);
conferir("outro parceiro não cancela a reserva", !!r.erro, true);
r = await como(JOAO, `select public.parc_portal_cancelar('${idOito}')`);
conferir("parceiro cancela a própria reserva", !r.erro, true);
r = await como(JOAO, `select restantes from public.parc_portal_vagas(current_date, current_date)`);
conferir("cancelou: as 8 vagas voltam", r.rows?.[0]?.restantes, 8);

await como(DONO, `insert into public.parcerias_visitas (parceria_id, unidade_id, data, pessoas, valor_vendas) values ('${P}', 'casa', current_date, 12, 900)`);
r = await como(JOAO, `select pessoas, valor_vendas::float as v from public.parc_portal_visitas()`);
conferir("parceiro vê as próprias visitas", r.rows, [{ pessoas: 12, v: 900 }]);

await pg.exec(`update public.parcerias set ativo = false where id = '${P}'`);
r = await como(JOAO, `select public.parc_portal_eu() as eu`);
conferir("parceiro desativado perde o acesso", r.rows?.[0]?.eu, null);

r = await pg.query(`select has_function_privilege('anon', 'public.parc_portal_reservar(uuid, integer, text)', 'execute') as a,
  has_function_privilege('anon', 'public.parc_portal_vagas(date, date)', 'execute') as b`);
conferir("anon não executa as funções do portal", r.rows?.[0], { a: false, b: false });

if (falhas) { console.log(`\n${falhas} falha(s).`); process.exit(1); }
console.log("\nTodos os testes do PARC-2 passaram.");
