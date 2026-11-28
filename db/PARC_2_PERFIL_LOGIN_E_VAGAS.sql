/* ═══════════════════════════════════════════════════════════════════════════
   PARC-2 · PERFIL DO PARCEIRO, LOGIN E VAGAS PARA RESERVA

   STATUS: NÃO APLICADA. Aplicar só com o OK do dono no chat. Depende da PARC-1.

   PEDIDOS DO DONO (28/11/2026):
   - "nome completo, a gente abrevia; idade, CPF, estado civil; trabalha por
     conta própria (nome e CNPJ da empresa dele) ou em qual empresa e função;
     tipo de automóvel (carro para 4, 6, 8 pessoas, van, ônibus); qual horário
     fica melhor (café da manhã, almoço, jantar)". Empresa também tem uma
     pessoa responsável pela conta.
   - "assim que eu fizer o cadastro já é gerado o login e a senha para ele
     entrar no aplicativo" e "tenho 20 vagas para reserva; eles vão apertando
     quantas querem e já vai diminuindo; não temos mais reservas para hoje".

   FAZ (uma transação; só aditiva):
     parcerias: colunas do perfil + auth_user_id/login (o login é criado pelo
       servidor, /api/parcerias/acesso, nunca pelo navegador);
     parcerias_vagas: vagas por dia e refeição que a casa abre para parceiros;
     parcerias_agendamentos.vaga_id: a reserva feita numa vaga;
     funções parc_portal_*: o parceiro logado só passa por elas (nunca lê as
       tabelas): o próprio cadastro, as próprias visitas e agendamentos, as
       vagas da unidade dele com o que sobra, reservar (com trava da vaga:
       nunca passa do total) e cancelar reserva futura.
   NÃO FAZ: não muda as políticas da PARC-1 da equipe; o parceiro não ganha
   nenhuma permissão nas tabelas.

   VERIFICAÇÃO: impressão digital das colunas das 4 tabelas (PGlite:
   app/lib/parcerias-portal-banco.test.mjs).

   ROLLBACK (não rodar sem decisão do dono):
     drop function if exists public.parc_portal_eu(), public.parc_portal_visitas(),
       public.parc_portal_agendamentos(), public.parc_portal_vagas(date, date),
       public.parc_portal_reservar(uuid, integer, text), public.parc_portal_cancelar(uuid),
       public.parc_portal_parceria_id();
     alter table public.parcerias_agendamentos drop column if exists vaga_id;
     drop table if exists public.parcerias_vagas;
     alter table public.parcerias drop column if exists apelido, drop column if exists data_nascimento,
       drop column if exists estado_civil, drop column if exists trabalho, drop column if exists empresa_nome,
       drop column if exists empresa_cnpj, drop column if exists funcao, drop column if exists veiculo,
       drop column if exists veiculo_lugares, drop column if exists horarios, drop column if exists responsavel_cpf,
       drop column if exists auth_user_id, drop column if exists login;
   ═══════════════════════════════════════════════════════════════════════════ */

begin;

do $$
begin
  if to_regclass('public.parcerias') is null or to_regclass('public.parcerias_agendamentos') is null then
    raise exception 'PARC-2: falta a PARC-1. Nada foi alterado.';
  end if;
  if to_regclass('public.parcerias_vagas') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'parcerias' and column_name = 'auth_user_id') then
    raise exception 'PARC-2: já aplicada. Nada foi alterado.';
  end if;
end $$;

alter table public.parcerias
  add column apelido          text check (apelido is null or length(apelido) <= 60),
  add column data_nascimento  date check (data_nascimento is null or (data_nascimento > date '1900-01-01' and data_nascimento < current_date)),
  add column estado_civil     text check (estado_civil is null or estado_civil in ('solteiro', 'casado', 'uniao_estavel', 'divorciado', 'viuvo')),
  add column trabalho         text check (trabalho is null or trabalho in ('conta_propria', 'empregado', 'outro')),
  add column empresa_nome     text check (empresa_nome is null or length(empresa_nome) <= 120),
  add column empresa_cnpj     text check (empresa_cnpj is null or length(empresa_cnpj) <= 20),
  add column funcao           text check (funcao is null or length(funcao) <= 80),
  add column veiculo          text check (veiculo is null or veiculo in ('nenhum', 'carro_4', 'carro_6', 'carro_8', 'van', 'micro_onibus', 'onibus', 'outro')),
  add column veiculo_lugares  integer check (veiculo_lugares is null or (veiculo_lugares > 0 and veiculo_lugares < 200)),
  add column horarios         text[] not null default '{}' check (horarios <@ array['cafe', 'almoco', 'jantar']::text[]),
  add column responsavel_cpf  text check (responsavel_cpf is null or length(responsavel_cpf) <= 20),
  add column auth_user_id     uuid unique,
  add column login            text unique check (login is null or login ~ '^[a-z0-9]{3,30}$');

create table public.parcerias_vagas (
  id           uuid primary key default gen_random_uuid(),
  unidade_id   text not null,
  data         date not null,
  refeicao     text not null check (refeicao in ('cafe', 'almoco', 'jantar')),
  vagas        integer not null check (vagas >= 0 and vagas < 10000),
  observacao   text check (observacao is null or length(observacao) <= 200),
  criado_em    timestamptz not null default now(),
  criado_por   uuid default auth.uid(),
  unique (unidade_id, data, refeicao)
);
create index parcerias_vagas_unidade on public.parcerias_vagas (unidade_id, data);

alter table public.parcerias_agendamentos add column vaga_id uuid references public.parcerias_vagas(id);
create index parcerias_agendamentos_vaga on public.parcerias_agendamentos (vaga_id) where vaga_id is not null;

alter table public.parcerias_vagas enable row level security;
create policy parcerias_vagas_ler on public.parcerias_vagas for select to authenticated using (public.hefisto_user_can('parcerias.partners.view', unidade_id));
create policy parcerias_vagas_criar on public.parcerias_vagas for insert to authenticated with check (public.hefisto_user_can('parcerias.partners.edit', unidade_id));
create policy parcerias_vagas_editar on public.parcerias_vagas for update to authenticated
  using (public.hefisto_user_can('parcerias.partners.edit', unidade_id)) with check (public.hefisto_user_can('parcerias.partners.edit', unidade_id));
revoke all on public.parcerias_vagas from anon, authenticated;
grant select, insert, update on public.parcerias_vagas to authenticated;

-- ── Portal do parceiro: só por estas funções ──────────────────────────────

create function public.parc_portal_parceria_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.parcerias where auth_user_id = auth.uid() and ativo limit 1
$$;

create function public.parc_portal_eu() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'nome', p.nome, 'apelido', p.apelido, 'codigo', p.codigo, 'categoria', p.categoria,
    'modalidade', p.modalidade, 'percentual', p.percentual, 'valor_por_pessoa', p.valor_por_pessoa, 'beneficio', p.beneficio, 'onde', p.onde)
    from public.parcerias p where p.id = public.parc_portal_parceria_id()
$$;

create function public.parc_portal_visitas() returns table (id uuid, data date, negocio text, pessoas integer, valor_vendas numeric, valor_refeicao numeric, pago boolean, pago_em date)
language sql stable security definer set search_path = public as $$
  select v.id, v.data, v.negocio, v.pessoas, v.valor_vendas, v.valor_refeicao, v.pago, v.pago_em
    from public.parcerias_visitas v where v.parceria_id = public.parc_portal_parceria_id() and not v.cancelada
   order by v.data desc limit 2000
$$;

create function public.parc_portal_agendamentos() returns table (id uuid, data date, pessoas_previstas integer, pessoas_vieram integer, status text, refeicao text, observacao text)
language sql stable security definer set search_path = public as $$
  select a.id, a.data, a.pessoas_previstas, a.pessoas_vieram, a.status, g.refeicao, a.observacao
    from public.parcerias_agendamentos a left join public.parcerias_vagas g on g.id = a.vaga_id
   where a.parceria_id = public.parc_portal_parceria_id()
   order by a.data desc limit 500
$$;

-- Vagas da unidade do parceiro, com quanto já foi reservado (reserva não cancelada).
create function public.parc_portal_vagas(p_de date, p_ate date) returns table (id uuid, data date, refeicao text, vagas integer, reservadas integer, restantes integer)
language sql stable security definer set search_path = public as $$
  select g.id, g.data, g.refeicao, g.vagas,
         coalesce(sum(a.pessoas_previstas) filter (where a.status <> 'cancelado'), 0)::int,
         greatest(0, g.vagas - coalesce(sum(a.pessoas_previstas) filter (where a.status <> 'cancelado'), 0))::int
    from public.parcerias_vagas g
    join public.parcerias p on p.id = public.parc_portal_parceria_id() and p.unidade_id = g.unidade_id
    left join public.parcerias_agendamentos a on a.vaga_id = g.id
   where g.data between greatest(p_de, current_date) and least(p_ate, current_date + 90)
   group by g.id, g.data, g.refeicao, g.vagas
   order by g.data, g.refeicao
$$;

-- Reserva atômica: trava a vaga, confere o que sobra e grava o agendamento.
create function public.parc_portal_reservar(p_vaga_id uuid, p_pessoas integer, p_observacao text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_parceria uuid := public.parc_portal_parceria_id();
  v_vaga public.parcerias_vagas%rowtype;
  v_unidade text;
  v_usadas integer;
  v_id uuid;
begin
  if v_parceria is null then raise exception 'Login de parceiro não encontrado.'; end if;
  if p_pessoas is null or p_pessoas < 1 or p_pessoas > 500 then raise exception 'Quantidade de pessoas inválida.'; end if;
  select unidade_id into v_unidade from public.parcerias where id = v_parceria;
  select * into v_vaga from public.parcerias_vagas where id = p_vaga_id and unidade_id = v_unidade for update;
  if not found then raise exception 'Vaga não encontrada.'; end if;
  if v_vaga.data < current_date then raise exception 'Essa data já passou.'; end if;
  select coalesce(sum(pessoas_previstas), 0) into v_usadas from public.parcerias_agendamentos where vaga_id = v_vaga.id and status <> 'cancelado';
  if v_usadas + p_pessoas > v_vaga.vagas then
    raise exception 'Só restam % vagas.', greatest(0, v_vaga.vagas - v_usadas);
  end if;
  insert into public.parcerias_agendamentos (unidade_id, parceria_id, data, pessoas_previstas, observacao, vaga_id)
  values (v_unidade, v_parceria, v_vaga.data, p_pessoas, left(p_observacao, 500), v_vaga.id) returning id into v_id;
  return v_id;
end $$;

create function public.parc_portal_cancelar(p_agendamento_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.parcerias_agendamentos set status = 'cancelado'
   where id = p_agendamento_id and parceria_id = public.parc_portal_parceria_id()
     and data >= current_date and pessoas_vieram is null and status <> 'cancelado';
  if not found then raise exception 'Reserva não encontrada ou já conferida.'; end if;
end $$;

revoke all on function public.parc_portal_parceria_id(), public.parc_portal_eu(), public.parc_portal_visitas(),
  public.parc_portal_agendamentos(), public.parc_portal_vagas(date, date), public.parc_portal_reservar(uuid, integer, text),
  public.parc_portal_cancelar(uuid) from public, anon;
grant execute on function public.parc_portal_eu(), public.parc_portal_visitas(), public.parc_portal_agendamentos(),
  public.parc_portal_vagas(date, date), public.parc_portal_reservar(uuid, integer, text), public.parc_portal_cancelar(uuid) to authenticated;

select md5(string_agg(table_name || '.' || column_name || ':' || data_type, ',' order by table_name, ordinal_position)) as impressao_digital
  from information_schema.columns
 where table_schema = 'public' and table_name in ('parcerias', 'parcerias_agendamentos', 'parcerias_visitas', 'parcerias_vagas');

commit;
