/* ═══════════════════════════════════════════════════════════════════════════
   PARC-1 · PARCERIAS

   STATUS: APLICADA no banco do restaurante em 28/11/2026 (APR-032, dono:
   "Pode aplicar"). Impressão digital e1acd670300d9e5743fe6f6dec03e4c8.

   PEDIDO DO DONO (28/11/2026): parcerias com pessoas e empresas que trazem
   clientes para o restaurante, os eventos ou o delivery. Cadastro completo,
   código e QR Code; como a parceria funciona (porcentagem, valor por pessoa,
   refeição no local, refeição + porcentagem, benefício para o cliente ou sem
   contrapartida); agendamentos (agendou 30, trouxe 20 ou ninguém); quantas
   vezes veio, quanto gerou de venda e quanto ganhou no dia, semana, mês e ano.
   Categorias criadas pelo dono (pessoas, pousadas, hotéis…).

   FAZ (uma transação; só aditiva):
     parcerias               cadastro (pessoa ou empresa) com código único por unidade
     parcerias_agendamentos  quantas pessoas o parceiro agendou e quantas vieram
     parcerias_visitas       cada vez que trouxe gente: pessoas, venda gerada,
                             refeição dada, pago ou não
   Segurança:
     - unidade vem do parceiro (gatilho) nos agendamentos e visitas, nunca do corpo;
     - ler/criar/editar só com a permissão parcerias.partners.* da unidade
       (hefisto_user_can), como as demais tabelas da casa;
     - sem DELETE de visitas e agendamentos (histórico; corrige-se cancelando);
     - parceiro desativado continua no histórico.
   NÃO FAZ: não cria login de parceiro (fase 2, com aprovação própria), não
   mexe em vendas, eventos, financeiro nem permissões existentes.

   VERIFICAÇÃO: o select do fim devolve a impressão digital das colunas das três
   tabelas (conferida no PGlite por app/lib/parcerias-banco.test.mjs).

   ROLLBACK (não rodar sem decisão do dono; apaga parcerias e histórico):
     drop table if exists public.parcerias_visitas, public.parcerias_agendamentos, public.parcerias;
     drop function if exists public.parcerias_filho_antes();
   ═══════════════════════════════════════════════════════════════════════════ */

begin;

do $$
begin
  if to_regprocedure('public.hefisto_user_can(text,text)') is null then
    raise exception 'PARC-1: falta hefisto_user_can. Nada foi alterado.';
  end if;
  if to_regclass('public.parcerias') is not null or to_regclass('public.parcerias_visitas') is not null
     or to_regclass('public.parcerias_agendamentos') is not null then
    raise exception 'PARC-1: as tabelas de parcerias já existem. Nada foi alterado.';
  end if;
end $$;

create table public.parcerias (
  id                uuid primary key default gen_random_uuid(),
  unidade_id        text not null,
  tipo              text not null check (tipo in ('pessoa', 'empresa')),
  categoria         text not null default 'Pessoas' check (length(btrim(categoria)) between 1 and 60),
  nome              text not null check (length(btrim(nome)) between 1 and 120),
  codigo            text not null check (codigo ~ '^[A-Z0-9]{3,16}$'),
  modalidade        text not null check (modalidade in ('percentual', 'por_pessoa', 'refeicao', 'refeicao_percentual', 'beneficio_cliente', 'sem_contrapartida')),
  percentual        numeric(5,2) check (percentual is null or (percentual >= 0 and percentual < 100)),
  valor_por_pessoa  numeric(10,2) check (valor_por_pessoa is null or valor_por_pessoa >= 0),
  beneficio         text check (beneficio is null or length(beneficio) <= 200),
  onde              text not null default 'todos' check (onde in ('todos', 'restaurante', 'eventos', 'delivery')),
  contato_nome      text check (contato_nome is null or length(contato_nome) <= 120),
  telefone          text check (telefone is null or length(telefone) <= 30),
  email             text check (email is null or length(email) <= 160),
  documento         text check (documento is null or length(documento) <= 30),
  chave_pix         text check (chave_pix is null or length(chave_pix) <= 120),
  endereco          text check (endereco is null or length(endereco) <= 240),
  observacoes       text check (observacoes is null or length(observacoes) <= 2000),
  ativo             boolean not null default true,
  criado_em         timestamptz not null default now(),
  criado_por        uuid default auth.uid(),
  unique (unidade_id, codigo)
);
create index parcerias_unidade on public.parcerias (unidade_id, ativo, nome);

create table public.parcerias_agendamentos (
  id                 uuid primary key default gen_random_uuid(),
  unidade_id         text not null,
  parceria_id        uuid not null references public.parcerias(id),
  data               date not null,
  pessoas_previstas  integer not null check (pessoas_previstas > 0 and pessoas_previstas < 100000),
  pessoas_vieram     integer check (pessoas_vieram is null or (pessoas_vieram >= 0 and pessoas_vieram < 100000)),
  status             text not null default 'agendado' check (status in ('agendado', 'cancelado')),
  observacao         text check (observacao is null or length(observacao) <= 500),
  criado_em          timestamptz not null default now(),
  criado_por         uuid default auth.uid()
);
create index parcerias_agendamentos_parceria on public.parcerias_agendamentos (parceria_id, data desc);
create index parcerias_agendamentos_unidade on public.parcerias_agendamentos (unidade_id, data);

create table public.parcerias_visitas (
  id               uuid primary key default gen_random_uuid(),
  unidade_id       text not null,
  parceria_id      uuid not null references public.parcerias(id),
  agendamento_id   uuid references public.parcerias_agendamentos(id),
  data             date not null,
  negocio          text not null default 'restaurante' check (negocio in ('restaurante', 'eventos', 'delivery')),
  pessoas          integer not null default 0 check (pessoas >= 0 and pessoas < 100000),
  valor_vendas     numeric(12,2) not null default 0 check (valor_vendas >= 0 and valor_vendas < 100000000),
  valor_refeicao   numeric(10,2) not null default 0 check (valor_refeicao >= 0 and valor_refeicao < 1000000),
  pago             boolean not null default false,
  pago_em          date,
  cancelada        boolean not null default false,
  observacao       text check (observacao is null or length(observacao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid()
);
create index parcerias_visitas_parceria on public.parcerias_visitas (parceria_id, data desc);
create index parcerias_visitas_unidade on public.parcerias_visitas (unidade_id, data);

-- Agendamento e visita herdam a unidade do parceiro (nunca do corpo).
create function public.parcerias_filho_antes()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_unidade text;
begin
  select unidade_id into v_unidade from public.parcerias where id = new.parceria_id;
  if v_unidade is null then raise exception 'Parceria não encontrada.'; end if;
  if tg_op = 'UPDATE' and (new.parceria_id is distinct from old.parceria_id or new.unidade_id is distinct from old.unidade_id) then
    raise exception 'Não dá para trocar a parceria de um registro.';
  end if;
  new.unidade_id := v_unidade;
  if tg_table_name = 'parcerias_visitas' then
    if new.agendamento_id is not null and not exists (
      select 1 from public.parcerias_agendamentos a where a.id = new.agendamento_id and a.parceria_id = new.parceria_id) then
      raise exception 'O agendamento é de outra parceria.';
    end if;
    new.pago_em := case when new.pago then coalesce(new.pago_em, current_date) else null end;
  end if;
  return new;
end $$;

create trigger parcerias_agendamentos_antes before insert or update on public.parcerias_agendamentos
  for each row execute function public.parcerias_filho_antes();
create trigger parcerias_visitas_antes before insert or update on public.parcerias_visitas
  for each row execute function public.parcerias_filho_antes();

alter table public.parcerias enable row level security;
alter table public.parcerias_agendamentos enable row level security;
alter table public.parcerias_visitas enable row level security;

create policy parcerias_ler on public.parcerias for select to authenticated using (public.hefisto_user_can('parcerias.partners.view', unidade_id));
create policy parcerias_criar on public.parcerias for insert to authenticated with check (public.hefisto_user_can('parcerias.partners.create', unidade_id));
create policy parcerias_editar on public.parcerias for update to authenticated
  using (public.hefisto_user_can('parcerias.partners.edit', unidade_id)) with check (public.hefisto_user_can('parcerias.partners.edit', unidade_id));

create policy parcerias_ag_ler on public.parcerias_agendamentos for select to authenticated using (public.hefisto_user_can('parcerias.partners.view', unidade_id));
create policy parcerias_ag_criar on public.parcerias_agendamentos for insert to authenticated with check (public.hefisto_user_can('parcerias.partners.edit', unidade_id));
create policy parcerias_ag_editar on public.parcerias_agendamentos for update to authenticated
  using (public.hefisto_user_can('parcerias.partners.edit', unidade_id)) with check (public.hefisto_user_can('parcerias.partners.edit', unidade_id));

create policy parcerias_vi_ler on public.parcerias_visitas for select to authenticated using (public.hefisto_user_can('parcerias.partners.view', unidade_id));
create policy parcerias_vi_criar on public.parcerias_visitas for insert to authenticated with check (public.hefisto_user_can('parcerias.partners.edit', unidade_id));
create policy parcerias_vi_editar on public.parcerias_visitas for update to authenticated
  using (public.hefisto_user_can('parcerias.partners.edit', unidade_id)) with check (public.hefisto_user_can('parcerias.partners.edit', unidade_id));

revoke all on public.parcerias, public.parcerias_agendamentos, public.parcerias_visitas from anon, authenticated;
grant select, insert, update on public.parcerias, public.parcerias_agendamentos, public.parcerias_visitas to authenticated;
revoke all on function public.parcerias_filho_antes() from public, anon, authenticated;

select md5(string_agg(table_name || '.' || column_name || ':' || data_type, ',' order by table_name, ordinal_position)) as impressao_digital
  from information_schema.columns
 where table_schema = 'public' and table_name in ('parcerias', 'parcerias_agendamentos', 'parcerias_visitas');

commit;
