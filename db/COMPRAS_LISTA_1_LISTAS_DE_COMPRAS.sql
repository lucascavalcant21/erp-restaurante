/* ═══════════════════════════════════════════════════════════════════════════
   COMPRAS-LISTA-1 · LISTAS DE COMPRAS SALVAS (com histórico)

   STATUS: APLICADA no banco do restaurante em 01/12/2026 (dono: "Pode criar").
   Impressão digital 9b43687bd837804da03ca091b6e22d5e (igual à do PGlite).

   PEDIDO DO DONO (01/12/2026): "Você vai entrar no compras, selecionar tudo
   que quer — cozinha da cozinha, bar do bar, eventos dos eventos e delivery do
   delivery —, colocar a quantidade (X caixas de leite, 3 kg de limão) e salvar
   a lista. Ela fica no histórico, para a gente saber quanto compra por dia, se
   aumentou a compra do limão, da carne. A lista vai para 'O que comprar': a
   pessoa vai clicando conforme compra, com a quantidade e o valor."

   FAZ (uma transação; só aditiva):
     listas_compras: uma linha por lista (setor + data), itens em jsonb.
       - a unidade precisa ser uma das do usuário (RLS sec_unidade, o mesmo
         modelo das outras tabelas por unidade);
       - quem criou e quando vêm do banco (gatilho), nunca do corpo;
       - unidade, setor e data não mudam depois de criada;
       - lista finalizada (virou compra oficial) não muda mais e não se apaga.
   NÃO FAZ: não mexe em compras, estoque, insumos, financeiro nem permissões.
     A compra oficial continua pelo compras_confirmar de sempre.

   VERIFICAÇÃO: o select do fim devolve a impressão digital das colunas
   (conferida no PGlite por app/lib/lista-compras-banco.test.mjs).

   ROLLBACK (não rodar sem decisão do dono; apaga o histórico de listas):
     drop table if exists public.listas_compras;
     drop function if exists public.listas_compras_antes();
   ═══════════════════════════════════════════════════════════════════════════ */

begin;

do $$
begin
  if to_regclass('public.compras') is null then
    raise exception 'COMPRAS-LISTA-1: falta a tabela compras. Nada foi alterado.';
  end if;
  if to_regprocedure('public.hefisto_ve_todas_unidades()') is null
     or to_regprocedure('public.hefisto_unidades_do_usuario()') is null then
    raise exception 'COMPRAS-LISTA-1: faltam as funções de unidade do usuário. Nada foi alterado.';
  end if;
  if to_regclass('public.listas_compras') is not null then
    raise exception 'COMPRAS-LISTA-1: listas_compras já existe. Nada foi alterado.';
  end if;
end $$;

create table public.listas_compras (
  id               uuid primary key default gen_random_uuid(),
  unidade_id       text not null,
  setor            text not null check (setor in ('cozinha', 'bar', 'delivery', 'evento')),
  data             date not null,
  status           text not null default 'aberta' check (status in ('aberta', 'finalizada')),
  itens            jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 400),
  local_nome       text check (local_nome is null or length(local_nome) <= 120),
  compra_id        uuid references public.compras(id) on delete set null,
  criado_por       uuid,
  criado_por_nome  text check (criado_por_nome is null or length(criado_por_nome) <= 120),
  finalizada_em    timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index listas_compras_unidade_data on public.listas_compras (unidade_id, data desc);

create function public.listas_compras_antes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'finalizada' then
      raise exception 'Lista finalizada virou compra: não se apaga.';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'finalizada' then
      raise exception 'Lista finalizada não muda mais.';
    end if;
    if new.unidade_id is distinct from old.unidade_id or new.setor is distinct from old.setor
       or new.data is distinct from old.data or new.criado_por is distinct from old.criado_por
       or new.created_at is distinct from old.created_at then
      raise exception 'Unidade, setor, data e autor da lista não mudam.';
    end if;
    new.updated_at := now();
    new.finalizada_em := case when new.status = 'finalizada' then now() else null end;
    return new;
  end if;
  new.criado_por := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  new.status := 'aberta';
  new.compra_id := null;
  new.finalizada_em := null;
  return new;
end $$;

create trigger listas_compras_antes
  before insert or update or delete on public.listas_compras
  for each row execute function public.listas_compras_antes();

alter table public.listas_compras enable row level security;

create policy sec_unidade on public.listas_compras for all to authenticated
  using ((select public.hefisto_ve_todas_unidades()) or unidade_id in (select unnest(public.hefisto_unidades_do_usuario())))
  with check ((select public.hefisto_ve_todas_unidades()) or unidade_id in (select unnest(public.hefisto_unidades_do_usuario())));

revoke all on public.listas_compras from anon, authenticated;
grant select, insert, update, delete on public.listas_compras to authenticated;
revoke all on function public.listas_compras_antes() from public, anon, authenticated;

select md5(string_agg(column_name || ':' || data_type, ',' order by ordinal_position)) as impressao_digital
  from information_schema.columns
 where table_schema = 'public' and table_name = 'listas_compras';

commit;
