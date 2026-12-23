-- =====================================================================
-- FINANCEIRO
-- Cria o lugar das entradas e dos gastos que você anota à mão. O que vem
-- dos trabalhos e das parcerias continua nas tabelas deles.
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- Precisa do banco.sql, que você já rodou.
-- =====================================================================

-- 1. UMA LINHA POR ENTRADA OU GASTO
create table if not exists public.financeiro (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrada', 'gasto')),
  descricao text not null check (length(descricao) between 1 and 200),
  categoria text not null default 'Outros' check (length(categoria) between 1 and 60),
  valor numeric(12, 2) not null check (valor > 0),
  data date not null,
  obs text check (length(obs) <= 5000),
  criado_em timestamptz not null default now()
);

-- 2. A TRANCA: só você, logada, lê e escreve. Quem é de fora não faz nada.
alter table public.financeiro enable row level security;
drop policy if exists "so a dona" on public.financeiro;
create policy "so a dona" on public.financeiro
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());
revoke all on public.financeiro from anon;
grant select, insert, update, delete on public.financeiro to authenticated;

-- 3. TESTE AUTOMÁTICO: tenta entrar como visitante e como outra pessoa
-- logada que não é você. Depois DESFAZ tudo.
do $teste$
declare
  v_visitante integer := 0;
  v_outra boolean := false;
  v_n integer;
begin
  begin
    insert into public.financeiro (tipo, descricao, valor, data) values ('entrada', 'Teste automático', 1, current_date);
    perform set_config('request.jwt.claims', '{"email":"outra-pessoa@exemplo.com","role":"authenticated"}', true);

    set local role anon;
    begin perform 1 from public.financeiro limit 1;
    exception when insufficient_privilege then v_visitante := v_visitante + 1; end;
    begin insert into public.financeiro (tipo, descricao, valor, data) values ('entrada', 'Invasor', 1, current_date);
    exception when insufficient_privilege then v_visitante := v_visitante + 1; end;

    set local role authenticated;
    select count(*) from public.financeiro into v_n;
    begin insert into public.financeiro (tipo, descricao, valor, data) values ('entrada', 'Invasor', 1, current_date);
    exception when insufficient_privilege then v_outra := v_n = 0; end;
    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then raise warning 'O teste parou: %', sqlerrm; end if;
  end;
  perform set_config('financeiro.teste', concat_ws(',', v_visitante = 2, v_outra), false);
end;
$teste$;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: são 3 linhas, e todas têm que dizer "OK".
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Tabela do financeiro criada e com a tranca ligada' as o_que,
         (select relrowsecurity from pg_class where oid = to_regclass('public.financeiro')) as certo
  union all
  select 2, 'Teste: visitante não lê nem escreve',
         split_part(current_setting('financeiro.teste', true), ',', 1) in ('t', 'true')
  union all
  select 3, 'Teste: outra pessoa logada também não',
         split_part(current_setting('financeiro.teste', true), ',', 2) in ('t', 'true')
) as c
order by c.ordem;
