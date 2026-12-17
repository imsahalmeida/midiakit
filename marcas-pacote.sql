-- =====================================================================
-- PACOTE DA MARCA
-- Cria o lugar para guardar qual pacote cada marca contratou.
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- Se rodar o banco.sql de novo, rode depois este arquivo.
-- =====================================================================

-- pacote: qual da lista. pacote_detalhe: o que inclui ou o que foi combinado.
alter table public.marcas add column if not exists pacote text;
alter table public.marcas add column if not exists pacote_detalhe text;

alter table public.marcas drop constraint if exists marcas_pacote_tamanho;
alter table public.marcas add constraint marcas_pacote_tamanho
  check (coalesce(length(pacote), 0) <= 60 and coalesce(length(pacote_detalhe), 0) <= 3000);

-- A mesma regra de antes para o formulário do site, com uma linha a mais:
-- quem é de fora não preenche o pacote. Só você marca.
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
  );


-- TESTE AUTOMÁTICO: faz de conta que é um visitante do site e DESFAZ tudo.
do $teste$
declare
  v_pedido boolean := false;
  v_pacote boolean := false;
  v_leitura boolean := false;
begin
  begin
    set local role anon;
    insert into public.marcas (nome, situacao, origem, obs) values ('Teste automático', 'lead', 'site', 'PEDIDO:');
    v_pedido := true;
    begin
      insert into public.marcas (nome, situacao, origem, pacote) values ('Teste automático', 'lead', 'site', 'ugc-essencial');
    exception when insufficient_privilege then v_pacote := true;
    end;
    begin
      perform 1 from public.marcas limit 1;
    exception when insufficient_privilege then v_leitura := true;
    end;
    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then raise warning 'O teste parou: %', sqlerrm; end if;
  end;
  perform set_config('marcas.teste', concat_ws(',', v_pedido, v_pacote, v_leitura), false);
end;
$teste$;

notify pgrst, 'reload schema';


-- CONFERÊNCIA: são 5 linhas, e todas têm que dizer "OK".
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Campo do pacote criado em Marcas' as o_que,
         (select count(*) = 2 from information_schema.columns
          where table_schema = 'public' and table_name = 'marcas'
            and column_name in ('pacote', 'pacote_detalhe')) as certo
  union all
  select 2, 'A tranca da tabela continua ligada',
         (select relrowsecurity from pg_class where oid = 'public.marcas'::regclass)
  union all
  select 3, 'Teste: o pedido do site continua chegando',
         split_part(current_setting('marcas.teste', true), ',', 1) in ('t', 'true')
  union all
  select 4, 'Teste: quem é de fora não marca pacote',
         split_part(current_setting('marcas.teste', true), ',', 2) in ('t', 'true')
  union all
  select 5, 'Teste: quem é de fora não lê as marcas',
         split_part(current_setting('marcas.teste', true), ',', 3) in ('t', 'true')
) as c
order by c.ordem;
