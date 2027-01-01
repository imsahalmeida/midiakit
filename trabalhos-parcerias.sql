-- =====================================================================
-- TRABALHOS E PARCERIAS
-- Deixa a tabela de campanhas pronta para a aba Trabalhos e cria o lugar
-- das parcerias fixas (influ e afiliada).
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- Precisa do roteiros.sql, que você já rodou.
-- =====================================================================

-- 1. TRABALHOS: campos novos na tabela que já existe.
-- O que já está cadastrado continua igual. Enquanto categoria e etapa
-- estiverem vazias, o painel descobre pelos campos antigos (tipo e status).
alter table public.campanhas add column if not exists categoria text;
alter table public.campanhas add column if not exists etapa text;
alter table public.campanhas add column if not exists entregas text;
alter table public.campanhas add column if not exists origem text;
-- Quem procurou quem: inbound (a marca me procurou) ou outbound (eu procurei a marca).
alter table public.campanhas add column if not exists contato text;
alter table public.campanhas add column if not exists permuta boolean not null default false;
alter table public.campanhas add column if not exists entregue_em date;
alter table public.campanhas add column if not exists pagamento_previsto date;
alter table public.campanhas add column if not exists pago_em date;
alter table public.campanhas add column if not exists obs text;
-- Nicho, pacote e quantidades. A quantidade de vídeos usa o campo qtd, que já existia.
alter table public.campanhas add column if not exists nicho text;
alter table public.campanhas add column if not exists pacote text;
alter table public.campanhas add column if not exists qtd_fotos integer not null default 0;
alter table public.campanhas add column if not exists qtd_stories integer not null default 0;
-- Qual pedido da aba Roteiros é deste trabalho. Apagou o roteiro, o trabalho continua.
alter table public.campanhas add column if not exists roteiro_id uuid references public.roteiros (id) on delete set null;
-- Trabalho que se repete todo mês. Cada mês é uma linha, e todas têm o mesmo serie_id.
alter table public.campanhas add column if not exists repete boolean not null default false;
alter table public.campanhas add column if not exists repete_dia smallint;
alter table public.campanhas add column if not exists serie_id uuid;
alter table public.campanhas add column if not exists serie_mes text;
alter table public.campanhas add column if not exists serie_ate text;
-- Último mês da repetição, quando o contrato tem fim. Vazio: sem data para acabar.
alter table public.campanhas add column if not exists repete_ate text;
-- Vai para o seu feed em collab com a marca. Vale para UGC e para influ.
alter table public.campanhas add column if not exists collab boolean not null default false;
-- Cada vídeo, foto ou story do trabalho, com status e data. Os nomes e as quantidades vêm do trabalho.
alter table public.campanhas add column if not exists conteudos jsonb not null default '[]'::jsonb;
-- Figuração e modelo: tipo, hora de chegar, horas, diárias, local e uso da imagem.
alter table public.campanhas add column if not exists presenca jsonb not null default '{}'::jsonb;
alter table public.campanhas drop constraint if exists campanhas_presenca_check;
alter table public.campanhas add constraint campanhas_presenca_check check (jsonb_typeof(presenca) = 'object' and length(presenca::text) <= 3000);
-- Garante um trabalho só por mês, mesmo com o painel aberto em dois lugares.
create unique index if not exists campanhas_serie_unica on public.campanhas (serie_id, serie_mes);

alter table public.campanhas drop constraint if exists campanhas_trabalho_check;
alter table public.campanhas add constraint campanhas_trabalho_check check (
  (categoria is null or categoria in ('UGC', 'Influ', 'Figuração', 'Modelo'))
  and (etapa is null or etapa in (
    'Negociação', 'Fechado', 'Aguardando produto', 'Roteiro', 'Aprovação do roteiro',
    'Gravação', 'Edição', 'Enviar', 'Aprovação final', 'Entregue', 'Cancelado'))
  and (contato is null or contato in ('inbound', 'outbound'))
  and qtd_fotos >= 0 and qtd_stories >= 0
  and coalesce(length(nicho), 0) <= 100
  and coalesce(length(pacote), 0) <= 60
  and (repete_dia is null or repete_dia between 1 and 31)
  and (serie_mes is null or serie_mes ~ '^\d{4}-(0[1-9]|1[0-2])$')
  and (serie_ate is null or serie_ate ~ '^\d{4}-(0[1-9]|1[0-2])$')
  and (repete_ate is null or repete_ate ~ '^\d{4}-(0[1-9]|1[0-2])$')
  and jsonb_typeof(conteudos) = 'array'
  and coalesce(length(entregas), 0) <= 1000
  and coalesce(length(origem), 0) <= 200
  and coalesce(length(obs), 0) <= 5000
);


-- 2. PARCERIAS: uma linha por marca parceira.
create table if not exists public.parcerias (
  id uuid primary key default gen_random_uuid(),
  marca text not null check (length(marca) between 1 and 200),
  formato text not null default 'influ' check (formato in ('influ', 'afiliada', 'ambas')),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'pausada', 'encerrada')),
  cupom text check (length(cupom) <= 100),
  link text check (length(link) <= 1000 and link ~* '^https?://'),
  ganho text check (length(ganho) <= 500),
  entregas text check (length(entregas) <= 2000),
  inicio date,
  ate date,
  obs text check (length(obs) <= 5000),
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);

-- 3. O QUE JÁ FOI FEITO EM CADA MÊS, e quanto entrou de comissão.
create table if not exists public.parcerias_meses (
  parceria_id uuid not null references public.parcerias(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  feitos jsonb not null default '[]'::jsonb check (jsonb_typeof(feitos) = 'array'),
  comissao numeric(12, 2) not null default 0 check (comissao >= 0),
  primary key (parceria_id, mes)
);
-- Para o planner: o dia de cada entrega do mês e os dias da semana preferidos da marca.
alter table public.parcerias_meses add column if not exists datas jsonb not null default '{}'::jsonb;
alter table public.parcerias add column if not exists dias jsonb not null default '[]'::jsonb;
alter table public.parcerias_meses drop constraint if exists parcerias_meses_datas_check;
alter table public.parcerias_meses add constraint parcerias_meses_datas_check check (jsonb_typeof(datas) = 'object');
alter table public.parcerias drop constraint if exists parcerias_dias_check;
alter table public.parcerias add constraint parcerias_dias_check check (jsonb_typeof(dias) = 'array');
-- A porcentagem da comissão de cada parceria.
alter table public.parcerias add column if not exists comissao_pct numeric(5, 2) not null default 0;
alter table public.parcerias drop constraint if exists parcerias_comissao_pct_check;
alter table public.parcerias add constraint parcerias_comissao_pct_check check (comissao_pct between 0 and 100);


-- Suas escolhas do painel, como a meta de marcas. É uma linha só.
create table if not exists public.painel_config (
  id integer primary key default 1 check (id = 1),
  dados jsonb not null default '{}'::jsonb check (jsonb_typeof(dados) = 'object')
);


-- 4. AS TRANCAS: só você, logada, lê e escreve. Quem é de fora não faz nada.
alter table public.parcerias enable row level security;
alter table public.parcerias_meses enable row level security;

drop policy if exists "so a dona" on public.parcerias;
create policy "so a dona" on public.parcerias
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

drop policy if exists "so a dona" on public.parcerias_meses;
create policy "so a dona" on public.parcerias_meses
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

alter table public.painel_config enable row level security;
drop policy if exists "so a dona" on public.painel_config;
create policy "so a dona" on public.painel_config
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

revoke all on public.parcerias, public.parcerias_meses, public.painel_config from anon;
grant select, insert, update, delete on public.parcerias, public.parcerias_meses, public.painel_config to authenticated;


-- 5. TESTE AUTOMÁTICO: tenta entrar como visitante e como outra pessoa
-- logada que não é você. Depois DESFAZ tudo.
do $teste$
declare
  v_id uuid;
  v_visitante boolean := false;
  v_outra boolean := false;
  v_trabalhos boolean := false;
  v_n integer;
  v_barrou integer := 0;
begin
  begin
    insert into public.parcerias (marca) values ('Teste automático') returning id into v_id;
    insert into public.parcerias_meses (parceria_id, mes) values (v_id, '2026-01');
    perform set_config('request.jwt.claims', '{"email":"outra-pessoa@exemplo.com","role":"authenticated"}', true);

    set local role anon;
    begin perform 1 from public.parcerias limit 1;
    exception when insufficient_privilege then v_barrou := v_barrou + 1; end;
    begin perform 1 from public.parcerias_meses limit 1;
    exception when insufficient_privilege then v_barrou := v_barrou + 1; end;
    begin insert into public.parcerias (marca) values ('Invasor');
    exception when insufficient_privilege then v_barrou := v_barrou + 1; end;
    begin perform 1 from public.painel_config limit 1;
    exception when insufficient_privilege then v_barrou := v_barrou + 1; end;
    v_visitante := v_barrou = 4;
    begin perform 1 from public.campanhas limit 1;
    exception when insufficient_privilege then v_trabalhos := true; end;

    set local role authenticated;
    select (select count(*) from public.parcerias) + (select count(*) from public.parcerias_meses) into v_n;
    begin insert into public.parcerias (marca) values ('Invasor');
    exception when insufficient_privilege then v_outra := v_n = 0; end;
    raise exception 'DESFAZER_TESTE';
  exception when others then
    if sqlerrm <> 'DESFAZER_TESTE' then raise warning 'O teste parou: %', sqlerrm; end if;
  end;
  perform set_config('parcerias.teste', concat_ws(',', v_visitante, v_outra, v_trabalhos), false);
end;
$teste$;

notify pgrst, 'reload schema';


-- CONFERÊNCIA: são 6 linhas, e todas têm que dizer "OK".
select c.ordem as n, c.o_que as conferencia,
       case when coalesce(c.certo, false) then 'OK' else 'ERRO' end as resultado
from (
  select 1 as ordem, 'Campos novos dos trabalhos criados' as o_que,
         (select count(*) = 23 from information_schema.columns
          where table_schema = 'public' and table_name = 'campanhas'
            and column_name in ('categoria', 'etapa', 'entregas', 'origem', 'permuta',
                                'entregue_em', 'pagamento_previsto', 'pago_em', 'obs', 'nicho',
                                'pacote', 'qtd_fotos', 'qtd_stories', 'roteiro_id', 'repete',
                                'repete_dia', 'serie_id', 'serie_mes', 'serie_ate',
                                'repete_ate', 'conteudos', 'collab', 'contato')) as certo
  union all
  select 2, 'Tabelas das parcerias criadas',
         to_regclass('public.parcerias') is not null and to_regclass('public.parcerias_meses') is not null
         and (select count(*) = 2 from information_schema.columns where table_schema = 'public'
              and (table_name, column_name) in (('parcerias', 'dias'), ('parcerias_meses', 'datas')))
  union all
  select 3, 'As quatro tabelas estão com a tranca ligada',
         (select count(*) = 4 from pg_class
          where oid in ('public.campanhas'::regclass, 'public.parcerias'::regclass, 'public.parcerias_meses'::regclass, 'public.painel_config'::regclass)
            and relrowsecurity)
  union all
  select 4, 'Teste: visitante não lê nem escreve parcerias',
         split_part(current_setting('parcerias.teste', true), ',', 1) in ('t', 'true')
  union all
  select 5, 'Teste: outra pessoa logada também não',
         split_part(current_setting('parcerias.teste', true), ',', 2) in ('t', 'true')
  union all
  select 6, 'Teste: visitante não lê os trabalhos',
         split_part(current_setting('parcerias.teste', true), ',', 3) in ('t', 'true')
) as c
order by c.ordem;
