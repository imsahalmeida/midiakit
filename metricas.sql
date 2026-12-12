-- =====================================================================
-- MÉTRICAS NOVAS DO PORTFÓLIO
-- Vídeos mais clicados e o caminho do primeiro clique até a mensagem.
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada do que você já tem. Pode rodar mais de uma vez.
-- =====================================================================

-- 1. CAMPOS NOVOS na tabela visitas. As visitas antigas continuam lá.
-- O que aconteceu: 'visita' (abriu o site), 'clique' (tocou um vídeo),
-- 'formulario' (rolou até o formulário), 'mensagem' (mandou o formulário)
-- ou 'whatsapp' (clicou num botão do WhatsApp).
-- "detalhe" é o link do vídeo clicado e "rotulo" é o nome dele.
alter table public.visitas add column if not exists tipo text not null default 'visita';
alter table public.visitas add column if not exists detalhe text;
alter table public.visitas add column if not exists rotulo text;


-- 2. A TRANCA. Quem é de fora continua podendo só INSERIR, e só nestes
-- cinco tipos, com a hora certa e textos curtos. Ler, só você.
drop policy if exists "registrar visita" on public.visitas;
create policy "registrar visita" on public.visitas
  for insert to anon, authenticated
  with check (
    data between now() - interval '5 minutes' and now() + interval '5 minutes'
    and tipo in ('visita', 'clique', 'formulario', 'mensagem', 'whatsapp')
    and coalesce(length(pagina), 0) <= 200
    and coalesce(length(origem), 0) <= 60
    and coalesce(length(detalhe), 0) <= 300
    and coalesce(length(rotulo), 0) <= 200
  );


-- 3. CONTAS DO PAINEL
-- Visitas por dia e por origem, agora sem misturar com os cliques.
create or replace function public.visitas_resumo(dias integer default 14)
returns table (dia date, origem text, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select (v.data at time zone 'America/Sao_Paulo')::date as dia,
         coalesce(nullif(v.origem, ''), 'Direto') as origem,
         count(*) as total
  from public.visitas v
  where v.tipo = 'visita'
    and v.data >= (((now() at time zone 'America/Sao_Paulo')::date - (dias - 1))::timestamp
                   at time zone 'America/Sao_Paulo')
  group by 1, 2
  order by 1, 2;
$$;

revoke all on function public.visitas_resumo(integer) from public, anon;
grant execute on function public.visitas_resumo(integer) to authenticated;

-- Vídeos mais clicados, quem rolou até o formulário e quem mandou mensagem.
create or replace function public.portfolio_resumo()
returns table (tipo text, detalhe text, rotulo text, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.tipo, v.detalhe, max(v.rotulo) as rotulo, count(*) as total
  from public.visitas v
  group by v.tipo, v.detalhe
  order by 4 desc;
$$;

revoke all on function public.portfolio_resumo() from public, anon;
grant execute on function public.portfolio_resumo() to authenticated;


-- 4. Avisa o Supabase que os campos mudaram
notify pgrst, 'reload schema';


-- 5. CONFERÊNCIA: tem que aparecer 1 linha com "true" e 3 campos novos.
select c.relrowsecurity as tranca_ligada,
       (select count(*) from information_schema.columns
        where table_schema = 'public' and table_name = 'visitas'
          and column_name in ('tipo', 'detalhe', 'rotulo')) as campos_novos
from pg_class c
where c.oid = 'public.visitas'::regclass;
