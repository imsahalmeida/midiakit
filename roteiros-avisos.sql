-- =====================================================================
-- AVISOS DOS ROTEIROS: quando a marca abre, escolhe o gancho, comenta ou
-- aprova, o Supabase avisa o seu Google Apps Script, que manda o e-mail.
--
-- Antes: o roteiros.sql já precisa ter sido rodado.
-- Se rodar este arquivo de novo, rode depois o roteiros-grupos.sql.
-- Onde colar: no Supabase, "SQL Editor", "New query".
--
-- SÓ UMA COISA PARA TROCAR: na linha logo abaixo, no lugar de
-- COLE_AQUI_O_LINK, cole o link do seu App da Web (termina em /exec).
-- Não apague as aspas.
-- =====================================================================
select set_config('roteiros.link', 'COLE_AQUI_O_LINK', false);


-- ---------------------------------------------------------------------
-- 1. O carteiro do Supabase (pg_net): deixa o banco chamar um endereço
-- ---------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;


-- ---------------------------------------------------------------------
-- 2. O COFRE
-- Guarda o link e uma senha sorteada aqui mesmo. A senha prova para o
-- Google que o aviso veio do seu banco. Ela não vai para o site.
-- Rodar de novo não troca a senha.
-- ---------------------------------------------------------------------
do $cofre$
declare
  v_link text := btrim(coalesce(current_setting('roteiros.link', true), ''));
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'roteiros_aviso_link';
  if v_link ~ '^https://script\.google\.com/\S+/exec$' then
    if v_id is null then
      perform vault.create_secret(v_link, 'roteiros_aviso_link');
    else
      perform vault.update_secret(v_id, v_link);
    end if;
  elsif v_id is null or v_link <> 'COLE_AQUI_O_LINK' then
    raise exception 'Falta o link do App da Web. Cole no começo do arquivo, no lugar de COLE_AQUI_O_LINK. Ele começa com https://script.google.com e termina em /exec.';
  end if;

  if not exists (select 1 from vault.secrets where name = 'roteiros_aviso_senha') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'roteiros_aviso_senha');
  end if;
end;
$cofre$;


-- ---------------------------------------------------------------------
-- 3. MANDAR O AVISO
-- ---------------------------------------------------------------------

-- Ajudante interno: pega o link e a senha no cofre e manda. Ninguém chama de fora.
create or replace function public.roteiros_mandar_aviso(p_dados jsonb)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_link text;
  v_senha text;
begin
  select decrypted_secret into v_link from vault.decrypted_secrets where name = 'roteiros_aviso_link';
  select decrypted_secret into v_senha from vault.decrypted_secrets where name = 'roteiros_aviso_senha';
  if v_link is null or v_senha is null then
    raise exception 'Falta o link ou a senha dos avisos no cofre.';
  end if;
  return net.http_post(
    url := v_link,
    body := p_dados || jsonb_build_object('senha', v_senha),
    timeout_milliseconds := 20000
  );
end;
$$;

-- Roda sozinha a cada coisa nova que a marca faz.
-- Se o aviso falhar, a ação da marca continua valendo e aparece no painel.
create or replace function public.roteiros_avisar_evento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.roteiros%rowtype;
begin
  begin
    select * into r from public.roteiros where id = new.roteiro_id;
    perform public.roteiros_mandar_aviso(jsonb_build_object(
      'tipo', new.tipo,
      'marca', r.marca,
      'titulo', r.titulo,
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

drop trigger if exists roteiros_avisar on public.roteiros_eventos;
create trigger roteiros_avisar
  after insert on public.roteiros_eventos
  for each row execute function public.roteiros_avisar_evento();

revoke all on function public.roteiros_mandar_aviso(jsonb) from public, anon, authenticated;
revoke all on function public.roteiros_avisar_evento() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 4. TESTE AUTOMÁTICO
-- Põe um aviso na fila e DESFAZ: nenhum e-mail sai daqui.
-- ---------------------------------------------------------------------
do $teste$
declare
  v_msg text := '';
begin
  begin
    if public.roteiros_mandar_aviso('{"tipo":"teste"}'::jsonb) is null then
      raise exception 'o aviso não entrou na fila';
    end if;
    raise exception 'DESFAZER_TESTE';
  exception when others then
    v_msg := sqlerrm;
  end;
  perform set_config('roteiros.aviso_teste', v_msg, false);
end;
$teste$;


-- ---------------------------------------------------------------------
-- 5. CONFERÊNCIA
-- São 5 linhas, todas têm que dizer "OK". A senha não aparece aqui, então
-- pode mandar print desta tabela.
-- ---------------------------------------------------------------------
select c.n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado,
       c.detalhe
from (
  select 1 as n, 'Carteiro do Supabase ligado' as o_que,
         exists (select 1 from pg_extension where extname = 'pg_net') as certo, '' as detalhe
  union all
  select 2, 'Link e senha guardados no cofre',
         (select count(*) = 2 from vault.secrets
          where name in ('roteiros_aviso_link', 'roteiros_aviso_senha')), ''
  union all
  select 3, 'O aviso roda a cada ação da marca',
         exists (select 1 from pg_trigger where tgname = 'roteiros_avisar'
                 and tgrelid = 'public.roteiros_eventos'::regclass), ''
  union all
  select 4, 'Ninguém de fora consegue mandar aviso',
         not has_function_privilege('anon', 'public.roteiros_mandar_aviso(jsonb)', 'execute')
         and not has_function_privilege('authenticated', 'public.roteiros_mandar_aviso(jsonb)', 'execute'), ''
  union all
  select 5, 'Teste: o aviso entra na fila',
         current_setting('roteiros.aviso_teste', true) = 'DESFAZER_TESTE',
         nullif(current_setting('roteiros.aviso_teste', true), 'DESFAZER_TESTE')
) as c
order by c.n;
