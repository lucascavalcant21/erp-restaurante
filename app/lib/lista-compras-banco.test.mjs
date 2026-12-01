// SQL REAL da migração COMPRAS-LISTA-1 (listas de compras salvas) num Postgres em memória (PGlite).
// Rode: PGLITE=<caminho de @electric-sql/pglite> node app/lib/lista-compras-banco.test.mjs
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
  console.log("PGLITE não informado: testes de banco do COMPRAS-LISTA-1 NÃO executados.");
  process.exit(2);
}
const { PGlite } = await import(pathToFileURL(path.join(process.env.PGLITE, "dist", "index.js")).href);
const pg = new PGlite();

const DONO = "11111111-1111-1111-1111-111111111111";
const OUTRA = "33333333-3333-3333-3333-333333333333";

await pg.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  create table public.usuario_teste (uid uuid primary key, unidades text[]);
  insert into public.usuario_teste values ('${DONO}', array['casa','marmitaria']), ('${OUTRA}', array['outra']);
  create function public.hefisto_ve_todas_unidades() returns boolean language sql stable as $$ select false $$;
  create function public.hefisto_unidades_do_usuario() returns text[] language sql stable security definer set search_path = public as
    $$ select unidades from public.usuario_teste where uid = auth.uid() $$;
  grant execute on function public.hefisto_ve_todas_unidades(), public.hefisto_unidades_do_usuario() to authenticated;
  create table public.compras (id uuid primary key default gen_random_uuid());
`);

const sql = fs.readFileSync(path.join(raiz, "db", "COMPRAS_LISTA_1_LISTAS_DE_COMPRAS.sql"), "utf8");
const res = await pg.exec(sql);
const digital = res.find((r) => r.rows?.[0]?.impressao_digital)?.rows?.[0]?.impressao_digital;
console.log(`     impressão digital: ${digital}`);

async function como(uid, consulta) {
  await pg.exec("begin");
  try {
    await pg.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true);`);
    const r = await pg.query(consulta);
    await pg.exec("commit");
    return r.rows;
  } catch (e) {
    await pg.exec("rollback");
    return { excecao: e.message };
  }
}
const nova = (unidade, setor = "cozinha") => `insert into public.listas_compras (unidade_id, setor, data, itens, criado_por, status)
  values ('${unidade}', '${setor}', '2026-12-01', '[{"insumo_id":"x","qtd":3}]', '${OUTRA}', 'finalizada')
  returning id, criado_por, status`;

const l1 = await como(DONO, nova("casa"));
conferir("dono cria a lista; autor e status vêm do banco, não do corpo", [l1[0]?.criado_por, l1[0]?.status], [DONO, "aberta"]);
const id = l1[0]?.id;
conferir("cria lista do delivery na outra unidade dele", !!(await como(DONO, nova("marmitaria", "delivery")))[0]?.id, true);
conferir("não cria lista em unidade que não é dele", !!(await como(DONO, nova("outra"))).excecao, true);
conferir("setor inválido é recusado", !!(await como(DONO, nova("casa", "salao"))).excecao, true);
conferir("a outra empresa não vê as listas", (await como(OUTRA, "select count(*)::int n from public.listas_compras")).at(0)?.n, 0);
conferir("o dono vê as duas listas", (await como(DONO, "select count(*)::int n from public.listas_compras")).at(0)?.n, 2);
conferir("anônimo não lê", !!(await (async () => { await pg.exec("begin"); try { await pg.exec("set local role anon"); await pg.query("select * from public.listas_compras"); await pg.exec("commit"); return {}; } catch (e) { await pg.exec("rollback"); return { excecao: e.message }; } })()).excecao, true);

conferir("marca item comprado (muda itens)", (await como(DONO, `update public.listas_compras set itens = '[{"insumo_id":"x","qtd":3,"comprado":true}]' where id = '${id}' returning itens->0->>'comprado' c`)).at(0)?.c, "true");
conferir("data não muda", !!(await como(DONO, `update public.listas_compras set data = '2026-12-02' where id = '${id}' returning id`)).excecao, true);
conferir("unidade não muda", !!(await como(DONO, `update public.listas_compras set unidade_id = 'marmitaria' where id = '${id}' returning id`)).excecao, true);
const fin = await como(DONO, `update public.listas_compras set status = 'finalizada' where id = '${id}' returning finalizada_em is not null f`);
conferir("finaliza e carimba a hora", fin.at(0)?.f, true);
conferir("finalizada não muda mais", !!(await como(DONO, `update public.listas_compras set itens = '[]' where id = '${id}' returning id`)).excecao, true);
conferir("finalizada não se apaga", !!(await como(DONO, `delete from public.listas_compras where id = '${id}' returning id`)).excecao, true);
const aberta = (await como(DONO, "select id from public.listas_compras where status = 'aberta'"))[0]?.id;
conferir("lista aberta se apaga", (await como(DONO, `delete from public.listas_compras where id = '${aberta}' returning id`)).length, 1);
conferir("preflight: rodar de novo não altera nada", /já existe/.test((await pg.exec(sql).catch((e) => ({ m: e.message }))).m || ""), true);

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTodos os casos passaram.");
process.exit(falhas ? 1 : 0);
