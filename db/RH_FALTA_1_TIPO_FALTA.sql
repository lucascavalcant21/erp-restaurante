/* ═══════════════════════════════════════════════════════════════════════════
   RH-FALTA-1 · FALTA DO FUNCIONÁRIO NA FICHA

   STATUS: APLICADA no banco do restaurante (sezccspqxgklicfndwxx) em 01/12/2026
   com o OK do dono no chat ("Pode aplicar").

   PEDIDO DO DONO (01/12/2026): "no ponto do funcionário tem a opção de colocar
   falta". Decisão do dono: a falta é REGISTRO (fica na ficha e conta no
   espelho); o desconto em folha fica com o contador.

   FAZ (uma transação; só aditiva no que aceita):
     - rh_registros_colab_tipo_check passa a aceitar também
       'falta_justificada' e 'falta_injustificada'. Todos os tipos antigos
       continuam valendo; nenhuma linha muda.
   PREFLIGHT: aborta se a regra antiga não estiver lá como esperado.
   VERIFICAÇÃO: o select do fim mostra a regra nova.
   ROLLBACK (não rodar sem decisão do dono; falha se já houver falta gravada):
     alter table public.rh_registros_colab drop constraint rh_registros_colab_tipo_check;
     alter table public.rh_registros_colab add constraint rh_registros_colab_tipo_check
       check (tipo = any (array['advertencia_verbal','advertencia_escrita','suspensao',
       'ocorrencia','observacao','quebra','uniforme','reuniao','documento','elogio']));
   ═══════════════════════════════════════════════════════════════════════════ */
begin;

do $$
declare v text;
begin
  select pg_get_constraintdef(oid) into v from pg_constraint
   where conrelid = 'public.rh_registros_colab'::regclass and conname = 'rh_registros_colab_tipo_check';
  if v is null then raise exception 'PREFLIGHT: regra rh_registros_colab_tipo_check não existe. Nada foi mudado.'; end if;
  if v like '%falta_justificada%' then raise exception 'PREFLIGHT: já aplicada. Nada foi mudado.'; end if;
  if v not like '%advertencia_verbal%' or v not like '%elogio%' then raise exception 'PREFLIGHT: regra diferente da esperada: %', v; end if;
end $$;

alter table public.rh_registros_colab drop constraint rh_registros_colab_tipo_check;
alter table public.rh_registros_colab add constraint rh_registros_colab_tipo_check
  check (tipo = any (array['advertencia_verbal','advertencia_escrita','suspensao','ocorrencia',
    'observacao','quebra','uniforme','reuniao','documento','elogio',
    'falta_justificada','falta_injustificada']));

commit;

select pg_get_constraintdef(oid) as regra_nova from pg_constraint
 where conrelid = 'public.rh_registros_colab'::regclass and conname = 'rh_registros_colab_tipo_check';
