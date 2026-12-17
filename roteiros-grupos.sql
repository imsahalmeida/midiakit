-- =====================================================================
-- VÁRIOS VÍDEOS NUM LINK SÓ, duas versões do mesmo vídeo, e stories
--
-- Onde colar: no Supabase, "SQL Editor", "New query". Cole TUDO e "Run".
-- Antes: o roteiros.sql e o roteiros-avisos.sql já precisam ter rodado.
--
-- Pode rodar mais de uma vez, inclusive se você já rodou a versão
-- anterior deste arquivo. Nenhum roteiro é apagado, e os links que você
-- já mandou continuam funcionando.
-- No final aparece uma tabela de conferência: tudo tem que dizer "OK".
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABELA DOS GRUPOS
-- Um grupo junta os vídeos que vão para a marca no mesmo link. O painel
-- cria sozinho quando tem mais de um vídeo ou duas versões.
-- nome: opcional. Hoje o painel deixa vazio.
-- codigo: a parte secreta do link, sorteada.
-- ---------------------------------------------------------------------
create table if not exists public.roteiros_grupos (
  id uuid primary key default gen_random_uuid(),
  nome text not null default '',
  codigo text not null unique default replace(gen_random_uuid()::text, '-', ''),
  aberto_em timestamptz,
  criado_em timestamptz not null default now()
);

-- Ajusta a versão anterior: o nome agora é opcional e pode repetir, e a
-- escolha entre opções passou a ser por vídeo, não pelo grupo inteiro.
drop index if exists public.roteiros_grupos_nome_idx;
alter table public.roteiros_grupos drop constraint if exists roteiros_grupos_nome_check;
alter table public.roteiros_grupos alter column nome set default '';
alter table public.roteiros_grupos add constraint roteiros_grupos_nome_check check (length(nome) <= 200);
alter table public.roteiros_grupos drop column if exists escolher_um;

-- Cada roteiro pode estar em um grupo, ou em nenhum (vídeo avulso).
alter table public.roteiros
  add column if not exists grupo_id uuid references public.roteiros_grupos (id) on delete set null;
create index if not exists roteiros_grupo_idx on public.roteiros (grupo_id, criado_em);

-- Versão B de um vídeo aponta para a versão A. Cada vídeo tem no máximo duas.
alter table public.roteiros
  add column if not exists versao_de uuid references public.roteiros (id) on delete set null;
create unique index if not exists roteiros_versao_idx
  on public.roteiros (versao_de) where versao_de is not null;

-- O que é: um vídeo ou um combo de stories.
alter table public.roteiros
  add column if not exists tipo text not null default 'video';
alter table public.roteiros drop constraint if exists roteiros_tipo_check;
alter table public.roteiros add constraint roteiros_tipo_check check (tipo in ('video', 'stories'));

-- Marca quais acontecimentos mandam e-mail. Na abertura, cada roteiro
-- ganha a sua linha no histórico, mas o e-mail é um só.
alter table public.roteiros_eventos
  add column if not exists avisar boolean not null default true;


-- ---------------------------------------------------------------------
-- 2. A TRANCA: só você, logada, lê e escreve os grupos
-- ---------------------------------------------------------------------
alter table public.roteiros_grupos enable row level security;

drop policy if exists "so a dona" on public.roteiros_grupos;
create policy "so a dona" on public.roteiros_grupos
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

revoke all on public.roteiros_grupos from public, anon;
grant select, insert, update, delete on public.roteiros_grupos to authenticated;


-- ---------------------------------------------------------------------
-- 3. AJUDANTES INTERNOS (ninguém chama de fora)
-- ---------------------------------------------------------------------

-- A marca já aprovou a outra versão deste vídeo?
create or replace function public.roteiro_nao_escolhido(p_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.roteiros r
    join public.roteiros outra on outra.id = r.versao_de or outra.versao_de = r.id
    where r.id = p_id and r.aprovado_em is null and outra.aprovado_em is not null
  );
$$;

-- Nome do roteiro no e-mail: "Vídeo 2, Título, versão B" ou "Combo Stories 1, Título", só com o que existir.
-- Vídeos e stories são contados separados, igual na página da marca.
create or replace function public.roteiro_rotulo(p_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select concat_ws(', ',
    case when q.itens > 1 or r.tipo = 'stories' then
      case when r.tipo = 'stories' then 'Combo Stories' else 'Vídeo' end ||
      case when q.total > 1 then ' ' || q.pos else '' end
    end,
    nullif(r.titulo, ''),
    case
      when exists (select 1 from public.roteiros a where a.id = r.versao_de and a.status <> 'rascunho') then 'versão B'
      when exists (select 1 from public.roteiros b where b.versao_de = r.id and b.status <> 'rascunho') then 'versão A'
    end)
  from public.roteiros r
  left join lateral (
    select x.pos, x.total, x.itens
    from (
      select v.video,
             row_number() over (partition by v.tipo order by v.ordem, v.video) as pos,
             count(*) over (partition by v.tipo) as total,
             count(*) over () as itens
      from (
        select coalesce(y.versao_de, y.id) as video,
               min(coalesce(a.tipo, y.tipo)) as tipo,
               min(coalesce(a.criado_em, y.criado_em)) as ordem
        from public.roteiros y
        left join public.roteiros a on a.id = y.versao_de
        where y.grupo_id = r.grupo_id and y.status <> 'rascunho'
        group by coalesce(y.versao_de, y.id)
      ) v
    ) x
    where x.video = coalesce(r.versao_de, r.id)
  ) q on true
  where r.id = p_id;
$$;

-- Limite do grupo inteiro: 40 comentários e trocas de gancho por hora
create or replace function public.roteiros_grupo_cheio(p_grupo uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_grupo is not null and (
    select count(*)
    from public.roteiros_eventos e
    join public.roteiros r on r.id = e.roteiro_id
    where r.grupo_id = p_grupo
      and e.tipo in ('comentario', 'gancho')
      and e.criado_em > now() - interval '1 hour'
  ) >= 40;
$$;

-- O que a marca pode ver de um roteiro
create or replace function public.roteiro_para_marca(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'codigo', r.codigo,
    'marca', r.marca,
    'tipo', r.tipo,
    'titulo', r.titulo,
    'logo', r.logo,
    'cor', r.cor,
    'partes', r.partes,
    'rascunho', r.status = 'rascunho',
    'gancho_id', r.gancho_id,
    'aprovado_por', r.aprovado_por,
    'aprovado_em', r.aprovado_em,
    'nao_escolhido', public.roteiro_nao_escolhido(r.id),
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


-- ---------------------------------------------------------------------
-- 4. O E-MAIL DE CADA ACONTECIMENTO
-- Igual a antes, só que pula os que não são para avisar e diz qual é o vídeo.
-- ---------------------------------------------------------------------
create or replace function public.roteiros_avisar_evento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.roteiros%rowtype;
begin
  if not new.avisar then
    return null;
  end if;
  begin
    select * into r from public.roteiros where id = new.roteiro_id;
    perform public.roteiros_mandar_aviso(jsonb_build_object(
      'tipo', new.tipo,
      'marca', r.marca,
      'titulo', public.roteiro_rotulo(r.id),
      'parte', new.parte_nome,
      'nome', new.nome,
      'texto', new.texto,
      'link', 'https://imsahalmeida.github.io/midiakit/admin/#roteiros/' || r.id
    ));
  exception when others then
    raise warning 'Aviso do roteiro não saiu: %', sqlerrm;
  end;
  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. ABRIR
-- Recebe o código secreto e devolve só os vídeos daquele grupo, na ordem
-- em que foram criados. Cada vídeo vem com uma ou duas versões.
-- Rascunho só aparece para você, logada.
-- ---------------------------------------------------------------------
create or replace function public.roteiros_grupo_abrir(p_codigo text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  g public.roteiros_grupos%rowtype;
  v_dona boolean := coalesce(public.eh_dona(), false);
  v_quantos integer;
  v_stories integer;
  v_primeiro public.roteiros%rowtype;
  v_lista jsonb;
begin
  select * into g from public.roteiros_grupos where codigo = p_codigo for update;
  if found then
    select count(distinct coalesce(r.versao_de, r.id)),
           count(distinct coalesce(r.versao_de, r.id)) filter (where r.tipo = 'stories')
      into v_quantos, v_stories from public.roteiros r
      where r.grupo_id = g.id and (v_dona or r.status <> 'rascunho');
  end if;
  if g.id is null or v_quantos = 0 then
    return jsonb_build_object('ok', false, 'erro', 'Roteiros não encontrados. Confira se o link está completo.');
  end if;

  if not v_dona then
    -- Segura os roteiros sempre na mesma ordem, para duas pessoas não travarem uma à outra
    perform 1 from public.roteiros r where r.grupo_id = g.id order by r.id for update;

    -- Cada roteiro que a marca vê pela primeira vez ganha a linha no histórico, sem e-mail
    with abertos as (
      update public.roteiros
        set aberto_em = now(),
            status = case when status = 'enviado' then 'visto' else status end
        where grupo_id = g.id and status <> 'rascunho' and aberto_em is null
        returning id
    )
    insert into public.roteiros_eventos (roteiro_id, tipo, avisar)
      select id, 'abriu', false from abertos;

    -- E sai um e-mail só, na primeira abertura
    if g.aberto_em is null then
      update public.roteiros_grupos set aberto_em = now() where id = g.id;
      begin
        select r.* into v_primeiro from public.roteiros r
          where r.grupo_id = g.id and r.status <> 'rascunho' order by r.criado_em, r.id limit 1;
        perform public.roteiros_mandar_aviso(jsonb_build_object(
          'tipo', 'abriu',
          'marca', v_primeiro.marca,
          'titulo', concat_ws(', ', nullif(g.nome, ''),
                      case when v_quantos > 1 then concat_ws(' e ',
                        case when v_quantos > v_stories then (v_quantos - v_stories) || case when v_quantos - v_stories = 1 then ' vídeo' else ' vídeos' end end,
                        case when v_stories > 0 then v_stories || case when v_stories = 1 then ' combo de stories' else ' combos de stories' end end)
                      else nullif(v_primeiro.titulo, '') end),
          'link', 'https://imsahalmeida.github.io/midiakit/admin/#roteiros/' || v_primeiro.id
        ));
      exception when others then
        raise warning 'Aviso do grupo não saiu: %', sqlerrm;
      end;
    end if;
  end if;

  select jsonb_agg(v.versoes order by v.ordem, v.video) into v_lista
  from (
    select coalesce(r.versao_de, r.id) as video,
           min(coalesce(a.criado_em, r.criado_em)) as ordem,
           jsonb_agg(public.roteiro_para_marca(r.id) order by (r.versao_de is not null), r.criado_em, r.id) as versoes
    from public.roteiros r
    left join public.roteiros a on a.id = r.versao_de
    where r.grupo_id = g.id and (v_dona or r.status <> 'rascunho')
    group by coalesce(r.versao_de, r.id)
  ) v;

  return jsonb_build_object('ok', true, 'videos', v_lista);
end;
$$;


-- O link de um vídeo avulso. Se depois você juntou mais vídeos a ele, o
-- link antigo passa a mostrar todos.
create or replace function public.roteiro_abrir(p_codigo text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.roteiros%rowtype;
  v_grupo text;
begin
  select g.codigo into v_grupo
    from public.roteiros x join public.roteiros_grupos g on g.id = x.grupo_id
    where x.codigo = p_codigo and (x.status <> 'rascunho' or public.eh_dona());
  if v_grupo is not null then
    return public.roteiros_grupo_abrir(v_grupo);
  end if;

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


-- ---------------------------------------------------------------------
-- 6. AS AÇÕES DA MARCA, agora sabendo dos grupos e das versões
-- ---------------------------------------------------------------------

-- Escolher o gancho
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
  if public.roteiro_nao_escolhido(r.id) then
    return jsonb_build_object('ok', false, 'erro', 'A outra versão já foi aprovada. Recarregue a página.');
  end if;

  select x into v_parte from jsonb_array_elements(r.partes) as x
    where x ->> 'id' = p_parte_id and x ->> 'tipo' = 'gancho' limit 1;
  if v_parte is null then
    return jsonb_build_object('ok', false, 'erro', 'Esse gancho não existe mais. Recarregue a página.');
  end if;

  if r.gancho_id is distinct from p_parte_id then
    if public.roteiros_grupo_cheio(r.grupo_id)
       or (select count(*) from public.roteiros_eventos e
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


-- Comentar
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

  if public.roteiros_grupo_cheio(r.grupo_id)
     or (select count(*) from public.roteiros_eventos e
         where e.roteiro_id = r.id and e.tipo = 'comentario'
           and e.criado_em > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'erro', 'Muitos comentários seguidos. Tente de novo daqui a pouco.');
  end if;

  insert into public.roteiros_eventos (roteiro_id, tipo, parte_id, parte_nome, nome, texto)
    values (r.id, 'comentario', p_parte_id, left(v_parte ->> 'nome', 100), nullif(v_nome, ''), v_texto);

  return public.roteiro_para_marca(r.id);
end;
$$;


-- Aprovar. Se o vídeo tem duas versões, só uma pode ser aprovada.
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
  -- Segura as duas versões: duas pessoas não conseguem aprovar as duas ao mesmo tempo
  perform 1 from public.roteiros v
    where coalesce(v.versao_de, v.id) =
          (select coalesce(x.versao_de, x.id) from public.roteiros x where x.codigo = p_codigo)
    order by v.id for update;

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
  if public.roteiro_nao_escolhido(r.id) then
    return jsonb_build_object('ok', false, 'erro', 'A outra versão já foi aprovada. Recarregue a página.');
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
revoke all on function public.roteiro_nao_escolhido(uuid) from public, anon, authenticated;
revoke all on function public.roteiro_rotulo(uuid) from public, anon, authenticated;
revoke all on function public.roteiros_grupo_cheio(uuid) from public, anon, authenticated;
revoke all on function public.roteiro_para_marca(uuid) from public, anon, authenticated;
revoke all on function public.roteiros_avisar_evento() from public, anon, authenticated;
revoke all on function public.roteiros_grupo_abrir(text) from public;
revoke all on function public.roteiro_abrir(text) from public;
grant execute on function public.roteiro_abrir(text) to anon, authenticated;
grant execute on function public.roteiros_grupo_abrir(text) to anon, authenticated;


-- ---------------------------------------------------------------------
-- 7. TESTE AUTOMÁTICO
-- Cria grupos de mentira, age como a marca (sem login) e DESFAZ tudo.
-- Não sobra nada no banco e nenhum e-mail sai.
-- ---------------------------------------------------------------------
do $teste$
declare
  v_g uuid;
  v_gcod text;
  v_partes jsonb := '[{"id":"g1","tipo":"gancho","nome":"Gancho 1","fala":"a"},{"id":"c1","tipo":"cena","nome":"Cena 1","fala":"b"}]'::jsonb;
  v_v1 text;
  v_v1id uuid;
  v_a text;
  v_aid uuid;
  v_b text;
  v_bid uuid;
  v_fora text;
  v_g2 uuid;
  v_gcod2 text;
  v_s0 uuid;
  v_s2 uuid;
  v_scod2 text;
  v_stories jsonb := '[{"id":"s1","tipo":"cena","nome":"Story 1","fala":"a"}]'::jsonb;
  v jsonb;
  v_res jsonb := '[]'::jsonb;
  v_ok boolean;
begin
  begin
    insert into public.roteiros_grupos (nome) values ('Teste automático') returning id, codigo into v_g, v_gcod;

    -- Vídeo 2 com duas versões, vídeo 1 com uma, um rascunho e um avulso
    insert into public.roteiros (marca, titulo, status, partes, grupo_id, criado_em)
      values ('Marca Teste', 'Segundo', 'enviado', v_partes, v_g, now() - interval '2 minutes') returning id, codigo into v_aid, v_a;
    insert into public.roteiros (marca, titulo, status, partes, grupo_id, versao_de, criado_em)
      values ('Marca Teste', 'Segundo', 'enviado', v_partes, v_g, v_aid, now() - interval '1 minute') returning id, codigo into v_bid, v_b;
    insert into public.roteiros (marca, titulo, status, partes, grupo_id, criado_em)
      values ('Marca Teste', 'Primeiro', 'enviado', v_partes, v_g, now() - interval '3 minutes') returning id, codigo into v_v1id, v_v1;
    insert into public.roteiros (marca, titulo, partes, grupo_id)
      values ('Marca Teste', 'Rascunho', v_partes, v_g);
    insert into public.roteiros (marca, titulo, status, partes)
      values ('Marca Teste', 'Avulso', 'enviado', v_partes) returning codigo into v_fora;

    v_res := v_res || jsonb_build_array(jsonb_build_array('O e-mail diz qual é o vídeo e a versão',
      public.roteiro_rotulo(v_v1id) = 'Vídeo 1, Primeiro'
      and public.roteiro_rotulo(v_aid) = 'Vídeo 2, Segundo, versão A'
      and public.roteiro_rotulo(v_bid) = 'Vídeo 2, Segundo, versão B'));

    -- Outro pedido: 1 vídeo e 2 combos de stories
    insert into public.roteiros_grupos (nome) values ('Teste stories') returning id, codigo into v_g2, v_gcod2;
    insert into public.roteiros (marca, titulo, status, partes, grupo_id, criado_em)
      values ('Marca Teste', 'Reels', 'enviado', v_partes, v_g2, now() - interval '3 minutes') returning id into v_s0;
    insert into public.roteiros (marca, titulo, status, partes, grupo_id, tipo, criado_em)
      values ('Marca Teste', 'Perfil 1', 'enviado', v_stories, v_g2, 'stories', now() - interval '2 minutes');
    insert into public.roteiros (marca, titulo, status, partes, grupo_id, tipo, criado_em)
      values ('Marca Teste', '', 'enviado', v_stories, v_g2, 'stories', now() - interval '1 minute') returning id, codigo into v_s2, v_scod2;
    v_res := v_res || jsonb_build_array(jsonb_build_array('O e-mail separa vídeo de stories',
      public.roteiro_rotulo(v_s0) = 'Vídeo, Reels' and public.roteiro_rotulo(v_s2) = 'Combo Stories 2'));

    -- a partir daqui, "sou" uma pessoa sem login
    set local role anon;

    v_ok := false;
    begin
      perform 1 from public.roteiros_grupos limit 1;
    exception when insufficient_privilege then v_ok := true;
    end;
    v_res := v_res || jsonb_build_array(jsonb_build_array('Quem não tem login não lê os grupos', v_ok));

    v := public.roteiros_grupo_abrir('codigo-inventado');
    v_ok := (v ->> 'ok') = 'false';
    v := public.roteiros_grupo_abrir(v_fora);
    v_res := v_res || jsonb_build_array(jsonb_build_array('Código errado não abre grupo nenhum', v_ok and (v ->> 'ok') = 'false'));

    v := public.roteiros_grupo_abrir(v_gcod);
    v_res := v_res || jsonb_build_array(jsonb_build_array('O link abre só os vídeos do grupo, na ordem, sem rascunho',
      jsonb_array_length(v -> 'videos') = 2
      and jsonb_array_length(v -> 'videos' -> 0) = 1
      and jsonb_array_length(v -> 'videos' -> 1) = 2
      and v -> 'videos' -> 0 -> 0 ->> 'titulo' = 'Primeiro'
      and v -> 'videos' -> 1 -> 0 ->> 'codigo' = v_a
      and v -> 'videos' -> 1 -> 1 ->> 'codigo' = v_b));
    v := public.roteiros_grupo_abrir(v_gcod);

    v := public.roteiro_escolher_gancho(v_v1, 'g1');
    v := public.roteiro_aprovar(v_v1, 'Ana');
    v := public.roteiros_grupo_abrir(v_gcod);
    v_res := v_res || jsonb_build_array(jsonb_build_array('Aprovar um vídeo não aprova o outro (1 de 2)',
      v -> 'videos' -> 0 -> 0 ->> 'aprovado_por' = 'Ana'
      and v -> 'videos' -> 1 -> 0 ->> 'aprovado_por' is null
      and v -> 'videos' -> 1 -> 0 ->> 'nao_escolhido' = 'false'));

    v := public.roteiro_comentar(v_a, 'c1', 'Ana', 'Comentário');
    v_ok := jsonb_array_length(v -> 'comentarios') = 1;
    v := public.roteiros_grupo_abrir(v_gcod);
    v_res := v_res || jsonb_build_array(jsonb_build_array('Comentário fica só no roteiro certo',
      v_ok and jsonb_array_length(v -> 'videos' -> 0 -> 0 -> 'comentarios') = 0
      and jsonb_array_length(v -> 'videos' -> 1 -> 1 -> 'comentarios') = 0));

    v := public.roteiro_escolher_gancho(v_a, 'g1');
    v := public.roteiro_escolher_gancho(v_b, 'g1');
    v := public.roteiro_aprovar(v_b, 'Ana');
    v_ok := v ->> 'aprovado_por' = 'Ana';
    v := public.roteiro_aprovar(v_a, 'Ana');
    v_ok := v_ok and (v ->> 'ok') = 'false';
    v := public.roteiros_grupo_abrir(v_gcod);
    v_res := v_res || jsonb_build_array(jsonb_build_array('Duas versões: aprova uma, e a outra fica não escolhida',
      v_ok and v -> 'videos' -> 1 -> 0 ->> 'nao_escolhido' = 'true'
      and v -> 'videos' -> 1 -> 1 ->> 'nao_escolhido' = 'false'));

    v := public.roteiro_aprovar(v_scod2, 'Ana');
    v := public.roteiros_grupo_abrir(v_gcod2);
    v_res := v_res || jsonb_build_array(jsonb_build_array('A marca abre e aprova os stories no mesmo link',
      jsonb_array_length(v -> 'videos') = 3
      and v -> 'videos' -> 0 -> 0 ->> 'tipo' = 'video'
      and v -> 'videos' -> 1 -> 0 ->> 'tipo' = 'stories'
      and v -> 'videos' -> 1 -> 0 ->> 'aprovado_por' is null
      and v -> 'videos' -> 2 -> 0 ->> 'aprovado_por' = 'Ana'));

    v := public.roteiro_abrir(v_fora);
    v_ok := (v ->> 'ok') = 'true' and v ->> 'titulo' = 'Avulso';
    v := public.roteiro_abrir(v_v1);
    v_res := v_res || jsonb_build_array(jsonb_build_array('O link de um vídeo avulso continua funcionando',
      v_ok and jsonb_array_length(v -> 'videos') = 2));

    reset role;

    v_ok := (select count(*) = 3 and bool_and(not e.avisar)
             from public.roteiros_eventos e join public.roteiros r on r.id = e.roteiro_id
             where r.grupo_id = v_g and e.tipo = 'abriu')
            and (select aberto_em is not null from public.roteiros_grupos where id = v_g);
    v_res := v_res || jsonb_build_array(jsonb_build_array('A abertura avisa uma vez só, não por vídeo', v_ok));

    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then
      v_res := v_res || jsonb_build_array(jsonb_build_array('O teste parou no meio: ' || sqlerrm, false));
    end if;
  end;

  perform set_config('roteiros.teste_grupos', v_res::text, false);
end;
$teste$;


-- Avisa o Supabase que existem tabelas e funções novas
notify pgrst, 'reload schema';


-- ---------------------------------------------------------------------
-- 8. CONFERÊNCIA
-- São 15 linhas, e todas têm que dizer "OK" na coluna resultado.
-- ---------------------------------------------------------------------
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Tabela dos grupos com a tranca ligada' as o_que,
         (select relrowsecurity from pg_class where oid = 'public.roteiros_grupos'::regclass) as certo
  union all
  select 2, 'Campos de grupo, de versão e de stories criados nos roteiros',
         (select count(*) = 3 from information_schema.columns
          where table_schema = 'public' and table_name = 'roteiros' and column_name in ('grupo_id', 'versao_de', 'tipo'))
  union all
  select 3, 'A página da marca consegue abrir o grupo e usar as ações',
         has_function_privilege('anon', 'public.roteiros_grupo_abrir(text)', 'execute')
         and has_function_privilege('anon', 'public.roteiro_abrir(text)', 'execute')
         and has_function_privilege('anon', 'public.roteiro_escolher_gancho(text, text)', 'execute')
         and has_function_privilege('anon', 'public.roteiro_comentar(text, text, text, text)', 'execute')
         and has_function_privilege('anon', 'public.roteiro_aprovar(text, text)', 'execute')
  union all
  select 4, 'As funções internas estão fechadas para quem é de fora',
         not has_function_privilege('anon', 'public.roteiro_nao_escolhido(uuid)', 'execute')
         and not has_function_privilege('anon', 'public.roteiro_rotulo(uuid)', 'execute')
         and not has_function_privilege('anon', 'public.roteiros_grupo_cheio(uuid)', 'execute')
         and not has_function_privilege('anon', 'public.roteiro_para_marca(uuid)', 'execute')
         and not has_function_privilege('anon', 'public.roteiros_mandar_aviso(jsonb)', 'execute')
  union all
  select 4 + t.n::integer, 'Teste: ' || (t.item ->> 0), (t.item ->> 1)::boolean
  from jsonb_array_elements(coalesce(nullif(current_setting('roteiros.teste_grupos', true), ''), '[]')::jsonb)
       with ordinality as t (item, n)
) as c
order by c.ordem;
