-- =====================================================================
-- ROTEIROS: enviar roteiros de UGC para as marcas e receber o feedback
--
-- Onde colar: no Supabase, "SQL Editor", "New query". Cole TUDO e clique
-- em "Run". Precisa do banco.sql já rodado antes (ele cria a eh_dona).
--
-- Pode rodar mais de uma vez: nenhum roteiro é apagado.
-- Se rodar este arquivo de novo, rode depois o roteiros-grupos.sql.
-- No final aparece uma tabela de conferência: tudo tem que dizer "OK".
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABELA ROTEIROS
-- codigo: a parte secreta do link da marca (32 letras e números sorteados).
-- partes: a lista de ganchos e cenas. Cada parte tem:
--   id, tipo ("gancho" ou "cena"), nome, fala, aparece, referencia, foto.
-- ---------------------------------------------------------------------
create table if not exists public.roteiros (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default replace(gen_random_uuid()::text, '-', ''),
  marca text not null default '' check (length(marca) <= 200),
  titulo text not null default '' check (length(titulo) <= 200),
  logo text check (logo is null or logo ~* '^https?://'),
  cor text not null default '#750707' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  partes jsonb not null default '[]'::jsonb
    check (jsonb_typeof(partes) = 'array')
    -- referência e foto: ou vazias, ou um endereço http:// ou https://
    check (not jsonb_path_exists(partes, '$[*].referencia ? (@ != "" && !(@ like_regex "^https?://" flag "i"))'))
    check (not jsonb_path_exists(partes, '$[*].foto ? (@ != "" && !(@ like_regex "^https?://" flag "i"))')),
  status text not null default 'rascunho'
    check (status in ('rascunho', 'enviado', 'visto', 'aprovado')),
  enviado_em timestamptz,
  aberto_em timestamptz,
  gancho_id text,
  gancho_em timestamptz,
  aprovado_por text,
  aprovado_em timestamptz,
  exemplo boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 2. TABELA ROTEIROS_EVENTOS
-- Tudo o que a marca fez, uma linha por ação:
-- abriu, gancho, comentario ou aprovou.
-- Se você apagar um roteiro, o histórico dele vai junto.
-- ---------------------------------------------------------------------
create table if not exists public.roteiros_eventos (
  id uuid primary key default gen_random_uuid(),
  roteiro_id uuid not null references public.roteiros (id) on delete cascade,
  tipo text not null check (tipo in ('abriu', 'gancho', 'comentario', 'aprovou')),
  parte_id text,
  parte_nome text,
  nome text,
  texto text,
  criado_em timestamptz not null default clock_timestamp()
);

create index if not exists roteiros_eventos_roteiro_idx
  on public.roteiros_eventos (roteiro_id, criado_em);


-- ---------------------------------------------------------------------
-- 3. A TRANCA
-- Só você, logada, lê e escreve. Quem está de fora não tem acesso
-- nenhum às tabelas: só às 4 funções da parte 4.
-- ---------------------------------------------------------------------
alter table public.roteiros         enable row level security;
alter table public.roteiros_eventos enable row level security;

drop policy if exists "so a dona" on public.roteiros;
create policy "so a dona" on public.roteiros
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

drop policy if exists "so a dona" on public.roteiros_eventos;
create policy "so a dona" on public.roteiros_eventos
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

revoke all on public.roteiros, public.roteiros_eventos from public, anon;
grant select, insert, update, delete on public.roteiros, public.roteiros_eventos to authenticated;


-- ---------------------------------------------------------------------
-- 4. AS FUNÇÕES DA PÁGINA DA MARCA
-- Cada uma recebe o código secreto do link e só mexe naquele roteiro.
-- Rascunho não abre para a marca. Você, logada, consegue ver a página
-- (inclusive rascunho) sem contar como visita da marca.
-- ---------------------------------------------------------------------

-- Ajudante interno: monta o que a marca pode ver. Ninguém chama de fora.
create or replace function public.roteiro_para_marca(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'marca', r.marca,
    'titulo', r.titulo,
    'logo', r.logo,
    'cor', r.cor,
    'partes', r.partes,
    'gancho_id', r.gancho_id,
    'aprovado_por', r.aprovado_por,
    'aprovado_em', r.aprovado_em,
    'comentarios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'parte_id', e.parte_id, 'nome', e.nome,
               'texto', e.texto, 'criado_em', e.criado_em) order by e.criado_em)
      from public.roteiros_eventos e
      where e.roteiro_id = r.id and e.tipo = 'comentario'
    ), '[]'::jsonb)
  )
  from public.roteiros r
  where r.id = p_id;
$$;


-- Abrir: devolve o roteiro e anota a primeira vez que a marca abriu.
create or replace function public.roteiro_abrir(p_codigo text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.roteiros%rowtype;
begin
  select * into r from public.roteiros where codigo = p_codigo for update;
  if not found or (r.status = 'rascunho' and not public.eh_dona()) then
    return jsonb_build_object('ok', false, 'erro', 'Roteiro não encontrado. Confira se o link está completo.');
  end if;

  if r.aberto_em is null and not public.eh_dona() then
    update public.roteiros
      set aberto_em = now(),
          status = case when status = 'enviado' then 'visto' else status end
      where id = r.id;
    insert into public.roteiros_eventos (roteiro_id, tipo) values (r.id, 'abriu');
  end if;

  return public.roteiro_para_marca(r.id);
end;
$$;


-- Escolher o gancho. Pode trocar até aprovar, no máximo 10 vezes por hora.
create or replace function public.roteiro_escolher_gancho(p_codigo text, p_parte_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.roteiros%rowtype;
  v_parte jsonb;
begin
  select * into r from public.roteiros where codigo = p_codigo for update;
  if not found or r.status = 'rascunho' then
    return jsonb_build_object('ok', false, 'erro', 'Roteiro não encontrado. Confira se o link está completo.');
  end if;
  if public.eh_dona() then
    return jsonb_build_object('ok', false, 'erro', 'Você está logada no painel. Para testar como a marca, abra o link numa aba anônima.');
  end if;
  if r.aprovado_em is not null then
    return jsonb_build_object('ok', false, 'erro', 'Este roteiro já foi aprovado.');
  end if;

  select x into v_parte from jsonb_array_elements(r.partes) as x
    where x ->> 'id' = p_parte_id and x ->> 'tipo' = 'gancho' limit 1;
  if v_parte is null then
    return jsonb_build_object('ok', false, 'erro', 'Esse gancho não existe mais. Recarregue a página.');
  end if;

  if r.gancho_id is distinct from p_parte_id then
    if (select count(*) from public.roteiros_eventos e
        where e.roteiro_id = r.id and e.tipo = 'gancho'
          and e.criado_em > now() - interval '1 hour') >= 10 then
      return jsonb_build_object('ok', false, 'erro', 'Muitas trocas seguidas. Tente de novo daqui a pouco.');
    end if;
    update public.roteiros set gancho_id = p_parte_id, gancho_em = now() where id = r.id;
    insert into public.roteiros_eventos (roteiro_id, tipo, parte_id, parte_nome)
      values (r.id, 'gancho', p_parte_id, left(v_parte ->> 'nome', 100));
  end if;

  return public.roteiro_para_marca(r.id);
end;
$$;


-- Comentar numa parte. No máximo 20 comentários por hora em cada roteiro.
create or replace function public.roteiro_comentar(p_codigo text, p_parte_id text, p_nome text, p_texto text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.roteiros%rowtype;
  v_parte jsonb;
  v_nome text := left(btrim(coalesce(p_nome, '')), 100);
  v_texto text := btrim(coalesce(p_texto, ''), E' \n\r\t');
begin
  select * into r from public.roteiros where codigo = p_codigo for update;
  if not found or r.status = 'rascunho' then
    return jsonb_build_object('ok', false, 'erro', 'Roteiro não encontrado. Confira se o link está completo.');
  end if;
  if public.eh_dona() then
    return jsonb_build_object('ok', false, 'erro', 'Você está logada no painel. Para testar como a marca, abra o link numa aba anônima.');
  end if;
  if v_texto = '' then
    return jsonb_build_object('ok', false, 'erro', 'Escreva o comentário antes de enviar.');
  end if;
  if length(v_texto) > 3000 then
    return jsonb_build_object('ok', false, 'erro', 'O comentário ficou muito longo. O limite é de 3.000 letras.');
  end if;

  select x into v_parte from jsonb_array_elements(r.partes) as x
    where x ->> 'id' = p_parte_id limit 1;
  if v_parte is null then
    return jsonb_build_object('ok', false, 'erro', 'Essa parte do roteiro não existe mais. Recarregue a página.');
  end if;

  if (select count(*) from public.roteiros_eventos e
      where e.roteiro_id = r.id and e.tipo = 'comentario'
        and e.criado_em > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'erro', 'Muitos comentários seguidos. Tente de novo daqui a pouco.');
  end if;

  insert into public.roteiros_eventos (roteiro_id, tipo, parte_id, parte_nome, nome, texto)
    values (r.id, 'comentario', p_parte_id, left(v_parte ->> 'nome', 100), nullif(v_nome, ''), v_texto);

  return public.roteiro_para_marca(r.id);
end;
$$;


-- Aprovar. Precisa do nome e, se houver ganchos, de um gancho escolhido.
create or replace function public.roteiro_aprovar(p_codigo text, p_nome text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.roteiros%rowtype;
  v_nome text := left(btrim(coalesce(p_nome, '')), 100);
begin
  select * into r from public.roteiros where codigo = p_codigo for update;
  if not found or r.status = 'rascunho' then
    return jsonb_build_object('ok', false, 'erro', 'Roteiro não encontrado. Confira se o link está completo.');
  end if;
  if public.eh_dona() then
    return jsonb_build_object('ok', false, 'erro', 'Você está logada no painel. Para testar como a marca, abra o link numa aba anônima.');
  end if;
  if r.aprovado_em is not null then
    return jsonb_build_object('ok', false, 'erro', 'Este roteiro já foi aprovado.');
  end if;
  if v_nome = '' then
    return jsonb_build_object('ok', false, 'erro', 'Escreva o nome de quem está aprovando.');
  end if;
  if exists (select 1 from jsonb_array_elements(r.partes) as x where x ->> 'tipo' = 'gancho')
     and not exists (select 1 from jsonb_array_elements(r.partes) as x
                     where x ->> 'tipo' = 'gancho' and x ->> 'id' = r.gancho_id) then
    return jsonb_build_object('ok', false, 'erro', 'Escolha um dos ganchos antes de aprovar.');
  end if;

  update public.roteiros
    set status = 'aprovado', aprovado_por = v_nome, aprovado_em = now()
    where id = r.id;
  insert into public.roteiros_eventos (roteiro_id, tipo, nome) values (r.id, 'aprovou', v_nome);

  return public.roteiro_para_marca(r.id);
end;
$$;


-- Quem pode chamar o quê
revoke all on function public.roteiro_para_marca(uuid) from public, anon, authenticated;
revoke all on function public.roteiro_abrir(text) from public;
revoke all on function public.roteiro_escolher_gancho(text, text) from public;
revoke all on function public.roteiro_comentar(text, text, text, text) from public;
revoke all on function public.roteiro_aprovar(text, text) from public;
grant execute on function public.roteiro_abrir(text) to anon, authenticated;
grant execute on function public.roteiro_escolher_gancho(text, text) to anon, authenticated;
grant execute on function public.roteiro_comentar(text, text, text, text) to anon, authenticated;
grant execute on function public.roteiro_aprovar(text, text) to anon, authenticated;


-- ---------------------------------------------------------------------
-- 5. LUGAR DOS LOGOS E DAS FOTOS
-- Só você envia, troca e apaga. Quem tem o endereço exato de uma imagem
-- consegue abrir (a marca precisa disso), mas ninguém consegue listar.
-- Aceita só imagem, até 5 MB.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('roteiros', 'roteiros', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "roteiros so a dona" on storage.objects;
create policy "roteiros so a dona" on storage.objects
  for all to authenticated
  using (bucket_id = 'roteiros' and public.eh_dona())
  with check (bucket_id = 'roteiros' and public.eh_dona());


-- ---------------------------------------------------------------------
-- 6. TESTE AUTOMÁTICO
-- Cria um roteiro de mentira, finge ser a marca (sem login), tenta o que
-- pode e o que não pode, e DESFAZ tudo. Não sobra nada no seu banco.
-- ---------------------------------------------------------------------
do $teste$
declare
  v_cod text;
  v_rasc text;
  v jsonb;
  v_res jsonb := '[]'::jsonb;
  v_ok boolean;
  i integer;
begin
  begin
    insert into public.roteiros (marca, titulo, status, partes) values
      ('Marca Teste', 'Teste', 'enviado',
       '[{"id":"g1","tipo":"gancho","nome":"Gancho 1","fala":"a"},
         {"id":"g2","tipo":"gancho","nome":"Gancho 2","fala":"b"},
         {"id":"c1","tipo":"cena","nome":"Cena 1","fala":"c","referencia":"https://exemplo.com"}]'::jsonb)
      returning codigo into v_cod;
    insert into public.roteiros (marca, titulo) values ('Marca Teste', 'Rascunho')
      returning codigo into v_rasc;

    -- a partir daqui, "sou" uma pessoa sem login
    set local role anon;

    v_ok := false;
    begin
      perform 1 from public.roteiros limit 1;
    exception when insufficient_privilege then v_ok := true;
    end;
    v_res := v_res || jsonb_build_array(jsonb_build_array('Quem não tem login não lê os roteiros', v_ok));

    v_ok := false;
    begin
      perform 1 from public.roteiros_eventos limit 1;
    exception when insufficient_privilege then v_ok := true;
    end;
    v_res := v_res || jsonb_build_array(jsonb_build_array('Quem não tem login não lê os comentários', v_ok));

    v := public.roteiro_abrir('codigo-inventado');
    v_res := v_res || jsonb_build_array(jsonb_build_array('Código errado não abre nada', (v ->> 'ok') = 'false'));

    v := public.roteiro_abrir(v_rasc);
    v_res := v_res || jsonb_build_array(jsonb_build_array('Rascunho não abre para a marca', (v ->> 'ok') = 'false'));

    v := public.roteiro_abrir(v_cod);
    v_res := v_res || jsonb_build_array(jsonb_build_array('O link certo abre o roteiro', (v ->> 'ok') = 'true' and v ->> 'marca' = 'Marca Teste'));

    v := public.roteiro_aprovar(v_cod, 'Ana');
    v_res := v_res || jsonb_build_array(jsonb_build_array('Não aprova sem escolher o gancho', (v ->> 'ok') = 'false'));

    v := public.roteiro_escolher_gancho(v_cod, 'c1');
    v_ok := (v ->> 'ok') = 'false';
    v := public.roteiro_escolher_gancho(v_cod, 'g2');
    v_res := v_res || jsonb_build_array(jsonb_build_array('A marca escolhe o gancho', v_ok and v ->> 'gancho_id' = 'g2'));

    for i in 1..20 loop
      v := public.roteiro_comentar(v_cod, 'c1', 'Ana', 'Comentário ' || i);
    end loop;
    v_res := v_res || jsonb_build_array(jsonb_build_array('A marca comenta', jsonb_array_length(v -> 'comentarios') = 20));
    v := public.roteiro_comentar(v_cod, 'c1', 'Ana', 'Comentário a mais');
    v_res := v_res || jsonb_build_array(jsonb_build_array('O limite de 20 comentários por hora segura', (v ->> 'ok') = 'false'));

    v := public.roteiro_aprovar(v_cod, 'Ana');
    v_ok := v ->> 'aprovado_por' = 'Ana';
    v := public.roteiro_escolher_gancho(v_cod, 'g1');
    v_res := v_res || jsonb_build_array(jsonb_build_array('A marca aprova, e depois não troca mais o gancho', v_ok and (v ->> 'ok') = 'false'));

    reset role;

    v_ok := (select count(*) = 23 from public.roteiros_eventos e
             join public.roteiros r on r.id = e.roteiro_id where r.codigo = v_cod);
    v_res := v_res || jsonb_build_array(jsonb_build_array('Tudo o que a marca fez ficou no histórico', v_ok));

    v_ok := false;
    begin
      insert into public.roteiros (marca, partes)
        values ('Marca Teste', '[{"id":"x","tipo":"cena","referencia":"javascript:alert(1)"}]'::jsonb);
    exception when check_violation then v_ok := true;
    end;
    v_res := v_res || jsonb_build_array(jsonb_build_array('Link de referência perigoso é recusado', v_ok));

    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then
      v_res := v_res || jsonb_build_array(jsonb_build_array('O teste parou no meio: ' || sqlerrm, false));
    end if;
  end;

  perform set_config('roteiros.teste', v_res::text, false);
end;
$teste$;


-- Avisa o Supabase que existem tabelas e funções novas
notify pgrst, 'reload schema';


-- ---------------------------------------------------------------------
-- 7. CONFERÊNCIA
-- São 17 linhas, e todas têm que dizer "OK" na coluna resultado.
-- ---------------------------------------------------------------------
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Tabela roteiros com a tranca ligada' as o_que,
         (select relrowsecurity from pg_class where oid = 'public.roteiros'::regclass) as certo
  union all
  select 2, 'Tabela roteiros_eventos com a tranca ligada',
         (select relrowsecurity from pg_class where oid = 'public.roteiros_eventos'::regclass)
  union all
  select 3, 'A página da marca consegue usar as 4 funções',
         has_function_privilege('anon', 'public.roteiro_abrir(text)', 'execute')
         and has_function_privilege('anon', 'public.roteiro_escolher_gancho(text, text)', 'execute')
         and has_function_privilege('anon', 'public.roteiro_comentar(text, text, text, text)', 'execute')
         and has_function_privilege('anon', 'public.roteiro_aprovar(text, text)', 'execute')
  union all
  select 4, 'A função interna está fechada para quem é de fora',
         not has_function_privilege('anon', 'public.roteiro_para_marca(uuid)', 'execute')
  union all
  select 5, 'Lugar dos logos e das fotos criado, só você envia',
         exists (select 1 from storage.buckets where id = 'roteiros' and file_size_limit = 5242880)
         and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                     and policyname = 'roteiros so a dona')
  union all
  select 5 + t.n::integer, 'Teste: ' || (t.item ->> 0), (t.item ->> 1)::boolean
  from jsonb_array_elements(coalesce(nullif(current_setting('roteiros.teste', true), ''), '[]')::jsonb)
       with ordinality as t (item, n)
) as c
order by c.ordem;
