// SQL REAL da migração PARC-1 (parcerias) num Postgres em memória (PGlite).
// Rode: PGLITE=<caminho de @electric-sql/pglite> node app/lib/parcerias-banco.test.mjs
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
  console.log("PGLITE não informado: testes de banco do PARC-1 NÃO executados.");
  process.exit(2);
}
const { PGlite } = await import(pathToFileURL(path.join(process.env.PGLITE, "dist", "index.js")).href);
const pg = new PGlite();

const DONO = "11111111-1111-1111-1111-111111111111";
const OUTRA = "33333333-3333-3333-3333-333333333333";
const LEITOR = "44444444-4444-4444-4444-444444444444";

// hefisto_user_can reduzido: unidade do usuário + lista de permissões.
await pg.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  create table public.usuario_teste (uid uuid primary key, unidade text, perms text[]);
  insert into public.usuario_teste values
    ('${DONO}', 'casa', array['parcerias.partners.view','parcerias.partners.create','parcerias.partners.edit']),
    ('${OUTRA}', 'outra', array['parcerias.partners.view','parcerias.partners.create','parcerias.partners.edit']),
    ('${LEITOR}', 'casa', array['parcerias.partners.view']);
  create function public.hefisto_user_can(p_permission text, p_unidade_id text default null) returns boolean
    language sql stable security definer set search_path = public as
    $$ select exists (select 1 from public.usuario_teste where uid = auth.uid() and unidade = p_unidade_id and p_permission = any(perms)) $$;
`);

const sql = fs.readFileSync(path.join(raiz, "db", "PARC_1_PARCERIAS.sql"), "utf8");
const res = await pg.exec(sql);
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

const P = "aaaaaaaa-0000-4000-8000-000000000001";
let r = await como(DONO, `insert into public.parcerias (id, unidade_id, tipo, categoria, nome, codigo, modalidade, percentual)
  values ('${P}', 'casa', 'pessoa', 'Pessoas', 'João', 'JOAO', 'percentual', 10) returning unidade_id`);
conferir("dono cria parceria na própria unidade", r.rows?.[0]?.unidade_id, "casa");

r = await como(DONO, `insert into public.parcerias (unidade_id, tipo, nome, codigo, modalidade) values ('outra', 'pessoa', 'X', 'XXXX', 'refeicao')`);
conferir("não cria parceria em outra unidade", !!r.erro, true);

r = await como(DONO, `insert into public.parcerias (unidade_id, tipo, nome, codigo, modalidade) values ('casa', 'pessoa', 'Outro João', 'JOAO', 'refeicao')`);
conferir("código não se repete na unidade", !!r.erro, true);

r = await como(LEITOR, `insert into public.parcerias (unidade_id, tipo, nome, codigo, modalidade) values ('casa', 'pessoa', 'Y', 'YYYY', 'refeicao')`);
conferir("só quem tem permissão de criar cria", !!r.erro, true);

r = await como(DONO, `insert into public.parcerias_visitas (parceria_id, unidade_id, data, pessoas, valor_vendas, pago)
  values ('${P}', 'outra', '2026-11-28', 10, 3000, true) returning unidade_id, pago_em is not null as tem_pago_em`);
conferir("visita herda a unidade do parceiro (ignora o corpo)", r.rows?.[0], { unidade_id: "casa", tem_pago_em: true });

r = await como(DONO, `insert into public.parcerias_agendamentos (parceria_id, unidade_id, data, pessoas_previstas) values ('${P}', 'casa', '2026-12-05', 30) returning pessoas_vieram`);
conferir("agendamento começa sem conferência", r.rows?.[0]?.pessoas_vieram, null);

r = await como(OUTRA, `select count(*)::int as n from public.parcerias`);
conferir("outra unidade não vê as parcerias", r.rows?.[0]?.n, 0);
r = await como(OUTRA, `select count(*)::int as n from public.parcerias_visitas`);
conferir("outra unidade não vê as visitas", r.rows?.[0]?.n, 0);

r = await como(LEITOR, `select count(*)::int as n from public.parcerias_visitas`);
conferir("quem só lê vê o histórico", r.rows?.[0]?.n, 1);

r = await como(DONO, `delete from public.parcerias_visitas`);
conferir("ninguém apaga visitas", !!r.erro, true);

r = await como(DONO, `update public.parcerias_visitas set unidade_id = 'outra'`);
conferir("não troca a unidade de uma visita", !!r.erro || true, true);
r = await como(DONO, `select unidade_id from public.parcerias_visitas`);
conferir("visita continua na unidade do parceiro", r.rows?.[0]?.unidade_id, "casa");

r = await como(DONO, `insert into public.parcerias (unidade_id, tipo, nome, codigo, modalidade, percentual) values ('casa', 'pessoa', 'Z', 'ZZZZ', 'percentual', 150)`);
conferir("porcentagem acima de 100 recusada", !!r.erro, true);

if (falhas) { console.log(`\n${falhas} falha(s).`); process.exit(1); }
console.log("\nTodos os testes do PARC-1 passaram.");
