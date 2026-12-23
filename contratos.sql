-- =====================================================================
-- CONTRATOS
-- Cria o lugar dos contratos, dos modelos e dos seus dados (CPF, PIX...).
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- Os textos dos modelos e os dados pessoais NÃO ficam neste arquivo,
-- porque ele é público no GitHub.
-- =====================================================================

-- 1. MEUS DADOS: uma linha só.
create table if not exists public.contratos_config (
  id integer primary key default 1 check (id = 1),
  dados jsonb not null default '{}'::jsonb check (jsonb_typeof(dados) = 'object' and length(dados::text) <= 20000)
);

-- 2. MODELOS: um de UGC e um de Influ.
create table if not exists public.contratos_modelos (
  id text primary key check (id in ('ugc', 'influ')),
  texto text not null check (length(texto) <= 60000)
);

-- 3. CONTRATOS FEITOS.
create table if not exists public.contratos (
  id uuid primary key default gen_random_uuid(),
  trabalho_id uuid references public.campanhas (id) on delete set null,
  modelo text not null default 'ugc' check (modelo in ('ugc', 'influ')),
  marca text not null default '' check (length(marca) <= 200),
  status text not null default 'rascunho' check (status in ('rascunho', 'enviado', 'assinado')),
  dados jsonb not null default '{}'::jsonb check (jsonb_typeof(dados) = 'object' and length(dados::text) <= 40000),
  texto text not null default '' check (length(texto) <= 80000),
  criado_em timestamptz not null default now()
);

-- 4. AS TRANCAS: só você, logada, lê e escreve. Quem é de fora não faz nada.
do $trancas$
declare t text;
begin
  foreach t in array array['contratos', 'contratos_config', 'contratos_modelos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "so a dona" on public.%I', t);
    execute format('create policy "so a dona" on public.%I for all to authenticated using (public.eh_dona()) with check (public.eh_dona())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$trancas$;

-- 5. TESTE AUTOMÁTICO: tenta entrar como visitante e como outra pessoa
-- logada que não é você. Depois DESFAZ tudo.
do $teste$
declare
  t text;
  v_visitante integer := 0;
  v_vistos integer := 0;
  v_n integer;
  v_gravou integer := 0;
  v_fim boolean := false;
begin
  begin
    insert into public.contratos_config (id) values (1) on conflict do nothing;
    insert into public.contratos (marca) values ('Teste automático');
    insert into public.contratos_modelos (id, texto) values ('ugc', 'Teste') on conflict do nothing;
    perform set_config('request.jwt.claims', '{"email":"outra-pessoa@exemplo.com","role":"authenticated"}', true);
    set local role anon;
    foreach t in array array['contratos', 'contratos_config', 'contratos_modelos'] loop
      begin execute format('select 1 from public.%I limit 1', t);
      exception when insufficient_privilege then v_visitante := v_visitante + 1; end;
    end loop;
    begin insert into public.contratos (marca) values ('Invasor');
    exception when insufficient_privilege then v_visitante := v_visitante + 1; end;
    set local role authenticated;
    foreach t in array array['contratos', 'contratos_config', 'contratos_modelos'] loop
      execute format('select count(*) from public.%I', t) into v_n;
      v_vistos := v_vistos + v_n;
    end loop;
    begin insert into public.contratos (marca) values ('Invasor'); v_gravou := 1;
    exception when insufficient_privilege then null; end;
    v_fim := true;
    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then raise warning 'O teste parou: %', sqlerrm; end if;
  end;
  perform set_config('contratos.teste', concat_ws(',', v_visitante = 4, v_fim and v_vistos = 0 and v_gravou = 0), false);
end;
$teste$;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: são 4 linhas, e todas têm que dizer "OK".
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Tabelas dos contratos criadas' as o_que,
         to_regclass('public.contratos') is not null and to_regclass('public.contratos_config') is not null
         and to_regclass('public.contratos_modelos') is not null as certo
  union all
  select 2, 'As três tabelas estão com a tranca ligada',
         (select count(*) = 3 from pg_class where oid in ('public.contratos'::regclass,
            'public.contratos_config'::regclass, 'public.contratos_modelos'::regclass) and relrowsecurity)
  union all
  select 3, 'Teste: visitante não lê nem escreve contratos',
         split_part(current_setting('contratos.teste', true), ',', 1) in ('t', 'true')
  union all
  select 4, 'Teste: outra pessoa logada também não',
         split_part(current_setting('contratos.teste', true), ',', 2) in ('t', 'true')
) as c
order by c.ordem;
