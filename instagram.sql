-- =====================================================================
-- INSTAGRAM
-- Cria o lugar das suas ideias e posts da aba Instagram.
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- Precisa do roteiros.sql, que você já rodou, e do trabalhos-parcerias.sql.
-- =====================================================================

-- 1. UMA LINHA POR IDEIA OU POST
create table if not exists public.instagram_posts (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(titulo) between 1 and 300),
  formato text check (formato in ('Reels', 'Carrossel', 'Foto', 'Stories')),
  etapa text not null default 'Ideia' check (etapa in ('Ideia', 'Roteiro', 'Gravar', 'Editar', 'Pronto', 'Postado')),
  dia date,
  hora text check (hora ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  objetivo text check (objetivo in ('Alcance', 'Conexão', 'Autoridade', 'Informação', 'Entretenimento', 'Desejo', 'Venda')),
  funil text check (funil in ('Topo', 'Meio', 'Fundo')),
  quem text not null default 'eu' check (quem in ('eu', 'casal')),
  legenda text check (length(legenda) <= 5000),
  referencia text check (length(referencia) <= 1000 and referencia ~* '^https?://'),
  obs text check (length(obs) <= 5000),
  criado_em timestamptz not null default now()
);

-- O roteiro do post, em partes (ganchos e cenas), igual ao roteiro das marcas.
-- Links e fotos: ou vazios, ou um endereço http:// ou https://
alter table public.instagram_posts add column if not exists roteiro jsonb not null default '[]'::jsonb
  check (jsonb_typeof(roteiro) = 'array' and length(roteiro::text) <= 60000)
  check (not jsonb_path_exists(roteiro, '$[*].referencia ? (@ != "" && !(@ like_regex "^https?://" flag "i"))'))
  check (not jsonb_path_exists(roteiro, '$[*].foto ? (@ != "" && !(@ like_regex "^https?://" flag "i"))'));

-- 2. A TRANCA: só você, logada, lê e escreve. Quem é de fora não faz nada.
alter table public.instagram_posts enable row level security;
drop policy if exists "so a dona" on public.instagram_posts;
create policy "so a dona" on public.instagram_posts
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());
revoke all on public.instagram_posts from anon;
grant select, insert, update, delete on public.instagram_posts to authenticated;

-- 3. TESTE AUTOMÁTICO: tenta entrar como visitante e como outra pessoa
-- logada que não é você. Depois DESFAZ tudo.
do $teste$
declare
  v_visitante integer := 0;
  v_outra boolean := false;
  v_n integer;
begin
  begin
    insert into public.instagram_posts (titulo) values ('Teste automático');
    perform set_config('request.jwt.claims', '{"email":"outra-pessoa@exemplo.com","role":"authenticated"}', true);

    set local role anon;
    begin perform 1 from public.instagram_posts limit 1;
    exception when insufficient_privilege then v_visitante := v_visitante + 1; end;
    begin insert into public.instagram_posts (titulo) values ('Invasor');
    exception when insufficient_privilege then v_visitante := v_visitante + 1; end;

    set local role authenticated;
    select count(*) from public.instagram_posts into v_n;
    begin insert into public.instagram_posts (titulo) values ('Invasor');
    exception when insufficient_privilege then v_outra := v_n = 0; end;
    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then raise warning 'O teste parou: %', sqlerrm; end if;
  end;
  perform set_config('instagram.teste', concat_ws(',', v_visitante = 2, v_outra), false);
end;
$teste$;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: são 3 linhas, e todas têm que dizer "OK".
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Tabela do Instagram criada e com a tranca ligada' as o_que,
         (select relrowsecurity from pg_class where oid = to_regclass('public.instagram_posts')) as certo
  union all
  select 2, 'Teste: visitante não lê nem escreve',
         split_part(current_setting('instagram.teste', true), ',', 1) in ('t', 'true')
  union all
  select 3, 'Teste: outra pessoa logada também não',
         split_part(current_setting('instagram.teste', true), ',', 2) in ('t', 'true')
) as c
order by c.ordem;
