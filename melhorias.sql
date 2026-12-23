-- =====================================================================
-- MELHORIAS
-- 1. Prazo de uso em anúncios de cada trabalho.
-- 2. Resultado dos posts do Instagram (alcance, salvamentos e compartilhamentos).
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- Precisa do trabalhos-parcerias.sql e do instagram.sql.
-- =====================================================================

-- Quantos dias a marca pode usar em anúncios, contados da entrega, e o último dia.
alter table public.campanhas add column if not exists uso_dias integer;
alter table public.campanhas add column if not exists uso_ate date;
-- 'encerrado': a marca não renovou e o aviso não precisa mais aparecer.
alter table public.campanhas add column if not exists uso_fim text;
alter table public.campanhas drop constraint if exists campanhas_uso_check;
alter table public.campanhas add constraint campanhas_uso_check check (
  (uso_dias is null or uso_dias between 1 and 3650)
  and (uso_fim is null or uso_fim = 'encerrado')
);

alter table public.instagram_posts add column if not exists alcance integer;
alter table public.instagram_posts add column if not exists salvamentos integer;
alter table public.instagram_posts add column if not exists compartilhamentos integer;
alter table public.instagram_posts drop constraint if exists instagram_numeros_check;
alter table public.instagram_posts add constraint instagram_numeros_check check (
  coalesce(alcance, 0) >= 0 and coalesce(salvamentos, 0) >= 0 and coalesce(compartilhamentos, 0) >= 0
);

notify pgrst, 'reload schema';

-- CONFERÊNCIA: são 3 linhas, e todas têm que dizer "OK".
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Prazo de uso em anúncios criado em Trabalhos' as o_que,
         (select count(*) = 3 from information_schema.columns where table_schema = 'public'
          and table_name = 'campanhas' and column_name in ('uso_dias', 'uso_ate', 'uso_fim')) as certo
  union all
  select 2, 'Resultado dos posts criado no Instagram',
         (select count(*) = 3 from information_schema.columns where table_schema = 'public'
          and table_name = 'instagram_posts' and column_name in ('alcance', 'salvamentos', 'compartilhamentos'))
  union all
  select 3, 'As duas tabelas continuam com a tranca ligada',
         (select count(*) = 2 from pg_class where relrowsecurity
          and oid in ('public.campanhas'::regclass, 'public.instagram_posts'::regclass))
) as c
order by c.ordem;
