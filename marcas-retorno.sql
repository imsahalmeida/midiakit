-- =====================================================================
-- LEMBRETE DE RETORNO
-- Cria em Marcas o dia de voltar a falar com cada uma e o assunto.
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- Precisa do marcas-pacote.sql, que você já rodou. Se rodar um dos dois
-- (banco.sql ou marcas-pacote.sql) de novo, rode depois este arquivo.
-- =====================================================================

alter table public.marcas add column if not exists retomar_em date;
alter table public.marcas add column if not exists retomar_obs text;

alter table public.marcas drop constraint if exists marcas_retomar_tamanho;
alter table public.marcas add constraint marcas_retomar_tamanho
  check (coalesce(length(retomar_obs), 0) <= 200);

-- A mesma regra de antes para o formulário do site, com duas linhas a mais:
-- quem é de fora não cria lembrete para você.
drop policy if exists "formulario do site" on public.marcas;
create policy "formulario do site" on public.marcas
  for insert to anon, authenticated
  with check (
    situacao = 'lead'
    and origem = 'site'
    and exemplo = false
    and length(nome) between 1 and 200
    and coalesce(length(email), 0) <= 200
    and coalesce(length(obs), 0) <= 5000
    and coalesce(length(instagram), 0) <= 100
    and coalesce(length(telefone), 0) <= 30
    and pacote is null
    and pacote_detalhe is null
    and retomar_em is null
    and retomar_obs is null
  );

-- TESTE AUTOMÁTICO: faz de conta que é um visitante do site e DESFAZ tudo.
do $teste$
declare
  v_pedido boolean := false;
  v_barrou integer := 0;
  v_leitura boolean := false;
begin
  begin
    set local role anon;
    insert into public.marcas (nome, situacao, origem, obs) values ('Teste automático', 'lead', 'site', 'PEDIDO:');
    v_pedido := true;
    begin insert into public.marcas (nome, situacao, origem, retomar_em) values ('Teste automático', 'lead', 'site', current_date);
    exception when insufficient_privilege then v_barrou := v_barrou + 1; end;
    begin insert into public.marcas (nome, situacao, origem, retomar_obs) values ('Teste automático', 'lead', 'site', 'x');
    exception when insufficient_privilege then v_barrou := v_barrou + 1; end;
    begin insert into public.marcas (nome, situacao, origem, pacote) values ('Teste automático', 'lead', 'site', 'ugc-essencial');
    exception when insufficient_privilege then v_barrou := v_barrou + 1; end;
    begin perform 1 from public.marcas limit 1;
    exception when insufficient_privilege then v_leitura := true; end;
    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then raise warning 'O teste parou: %', sqlerrm; end if;
  end;
  perform set_config('retorno.teste', concat_ws(',', v_pedido, v_barrou = 3, v_leitura), false);
end;
$teste$;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: são 5 linhas, e todas têm que dizer "OK".
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Campos do lembrete criados em Marcas' as o_que,
         (select count(*) = 2 from information_schema.columns
          where table_schema = 'public' and table_name = 'marcas'
            and column_name in ('retomar_em', 'retomar_obs')) as certo
  union all
  select 2, 'A tranca da tabela continua ligada',
         (select relrowsecurity from pg_class where oid = 'public.marcas'::regclass)
  union all
  select 3, 'Teste: o pedido do site continua chegando',
         split_part(current_setting('retorno.teste', true), ',', 1) in ('t', 'true')
  union all
  select 4, 'Teste: quem é de fora não marca lembrete nem pacote',
         split_part(current_setting('retorno.teste', true), ',', 2) in ('t', 'true')
  union all
  select 5, 'Teste: quem é de fora não lê as marcas',
         split_part(current_setting('retorno.teste', true), ',', 3) in ('t', 'true')
) as c
order by c.ordem;
