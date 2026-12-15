-- =====================================================================
-- BANCO DO PAINEL DA SARAH ALMEIDA (@imsahalmeida)
--
-- Onde colar: no Supabase, abra o seu projeto, clique em "SQL Editor"
-- no menu da esquerda, depois em "New query". Cole TUDO deste arquivo
-- e clique em "Run" (ou aperte Ctrl+Enter / Cmd+Enter).
--
-- Pode rodar mais de uma vez sem medo: nada é apagado, e o que já
-- existe é mantido. As linhas de exemplo só entram se a tabela estiver vazia.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. QUEM É A DONA
-- Esta função responde "sim" só quando quem está logado é você.
-- Todas as regras de segurança lá embaixo usam ela.
-- Se um dia você trocar o e-mail de login, troque aqui também e rode de novo.
-- ---------------------------------------------------------------------
create or replace function public.eh_dona()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(lower(auth.jwt() ->> 'email'), '') = 'contatoeusarahalmeida@gmail.com';
$$;


-- ---------------------------------------------------------------------
-- 2. TABELA VIDEOS
-- Os vídeos do portfólio. O site lê daqui.
-- link: o endereço do vídeo (um arquivo videos/nome.mp4 do site, ou um
--       link do Instagram, TikTok, YouTube...).
-- capa: imagem de capa (opcional). Para vídeos da pasta videos/, o site
--       acha a capa sozinho.
-- visivel: se aparece no site. exemplo: linha de exemplo, nunca aparece.
-- ---------------------------------------------------------------------
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null default '',
  link text not null default '',
  capa text,
  nicho text,
  formato text,
  marca text,
  destaque text,
  ordem integer not null default 0,
  visivel boolean not null default true,
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 3. TABELA MARCAS
-- A sua base de contatos de empresa.
-- situacao: lead, conversando, cliente ou parada.
-- origem: "painel" quando você cadastra, "site" quando veio do formulário.
-- ---------------------------------------------------------------------
create table if not exists public.marcas (
  id uuid primary key default gen_random_uuid(),
  nome text not null default '',
  instagram text,
  email text,
  telefone text,
  situacao text not null default 'lead'
    check (situacao in ('lead', 'conversando', 'cliente', 'parada')),
  obs text,
  ultimo_contato date,
  origem text not null default 'painel',
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 4. TABELA CALENDARIO
-- O que você tem pra gravar, editar e postar.
-- ---------------------------------------------------------------------
create table if not exists public.calendario (
  id uuid primary key default gen_random_uuid(),
  titulo text not null default '',
  marca text,
  tipo text not null default 'gravar'
    check (tipo in ('gravar', 'editar', 'postar')),
  data date not null default current_date,
  status text not null default 'a fazer'
    check (status in ('a fazer', 'feito')),
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 5. TABELA CAMPANHAS
-- Os seus trabalhos com marcas. O prazo aparece sozinho no calendário.
-- status segue o funil: Briefing, Roteiro, Aprovação Roteiro, Gravação,
-- Edição, Aprovado, Entregue.
-- ---------------------------------------------------------------------
create table if not exists public.campanhas (
  id uuid primary key default gen_random_uuid(),
  campanha text not null default '',
  cliente text,
  tipo text not null default 'Conteúdo'
    check (tipo in ('Conteúdo', 'Publicidade')),
  status text not null default 'Briefing'
    check (status in ('Briefing', 'Roteiro', 'Aprovação Roteiro', 'Gravação', 'Edição', 'Aprovado', 'Entregue')),
  qtd integer not null default 0 check (qtd >= 0),
  valor numeric(12, 2) not null default 0 check (valor >= 0),
  prazo date,
  pagamento text not null default 'pendente'
    check (pagamento in ('pendente', 'pago')),
  ativa boolean not null default true,
  favorita boolean not null default false,
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 6. TABELA MARCADOS
-- O que você já marcou no Checklist. Cada item tem uma chave de texto,
-- por exemplo "checklist:capa:0".
-- ---------------------------------------------------------------------
create table if not exists public.marcados (
  chave text primary key,
  marcado boolean not null default true,
  atualizado_em timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 7. TABELA VISITAS
-- Uma linha por visita ao portfólio: quando, qual página e de onde veio.
-- Também guarda os vídeos clicados e quem chegou até o formulário.
-- Não guarda nada de quem visitou (nem IP, nem nome).
-- ---------------------------------------------------------------------
create table if not exists public.visitas (
  id uuid primary key default gen_random_uuid(),
  data timestamptz not null default now(),
  pagina text,
  origem text
);

-- O que aconteceu: 'visita' (abriu o site), 'clique' (tocou um vídeo),
-- 'formulario' (rolou até o formulário), 'mensagem' (mandou o formulário)
-- ou 'whatsapp' (clicou num botão do WhatsApp).
-- "detalhe" é o link do vídeo clicado e "rotulo" é o nome dele.
alter table public.visitas add column if not exists tipo text not null default 'visita';
alter table public.visitas add column if not exists detalhe text;
alter table public.visitas add column if not exists rotulo text;

create index if not exists visitas_data_idx on public.visitas (data);
create index if not exists videos_ordem_idx on public.videos (ordem);


-- ---------------------------------------------------------------------
-- 8. A TRANCA (Row Level Security)
-- Liga o RLS em TODAS as tabelas. Com ele ligado, o banco recusa tudo
-- que não tiver uma regra liberando.
-- ---------------------------------------------------------------------
alter table public.videos     enable row level security;
alter table public.marcas     enable row level security;
alter table public.calendario enable row level security;
alter table public.campanhas  enable row level security;
alter table public.marcados   enable row level security;
alter table public.visitas    enable row level security;


-- ---------------------------------------------------------------------
-- 9. AS REGRAS
-- Regra geral: só você, logada, lê e escreve. Vale para as 6 tabelas.
-- (Apagamos a regra antes de criar, para poder rodar de novo sem erro.)
-- ---------------------------------------------------------------------
drop policy if exists "so a dona" on public.videos;
create policy "so a dona" on public.videos
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

drop policy if exists "so a dona" on public.marcas;
create policy "so a dona" on public.marcas
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

drop policy if exists "so a dona" on public.calendario;
create policy "so a dona" on public.calendario
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

drop policy if exists "so a dona" on public.campanhas;
create policy "so a dona" on public.campanhas
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

drop policy if exists "so a dona" on public.marcados;
create policy "so a dona" on public.marcados
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());

drop policy if exists "so a dona" on public.visitas;
create policy "so a dona" on public.visitas
  for all to authenticated using (public.eh_dona()) with check (public.eh_dona());


-- Exceção 1: qualquer pessoa pode INSERIR uma marca, mas só do jeito que o
-- formulário do site manda: como "lead", origem "site", e com tamanho limitado.
-- Ler continua sendo só você.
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
  );

-- Exceção 2: qualquer pessoa pode INSERIR uma visita, com a hora certa
-- (a do próprio banco) e textos curtos. Ler continua sendo só você.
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

-- Necessário para o site funcionar: o portfólio é público, então quem
-- visita precisa LER os vídeos que você marcou como visíveis (só esses,
-- e nunca a linha de exemplo). É o que já aparece no site hoje.
-- Vídeo escondido continua sendo só você que vê.
drop policy if exists "videos visiveis no site" on public.videos;
create policy "videos visiveis no site" on public.videos
  for select to anon
  using (visivel = true and exemplo = false);


-- ---------------------------------------------------------------------
-- 10. PERMISSÕES BÁSICAS
-- Tira tudo de quem não está logado e devolve só o mínimo:
-- inserir em marcas e visitas, e ler videos (filtrado pela regra acima).
-- ---------------------------------------------------------------------
revoke all on public.videos, public.marcas, public.calendario,
              public.campanhas, public.marcados, public.visitas from anon;
grant insert on public.marcas, public.visitas to anon;
grant select on public.videos to anon;

grant select, insert, update, delete on public.videos, public.marcas, public.calendario,
              public.campanhas, public.marcados, public.visitas to authenticated;

revoke all on function public.eh_dona() from public, anon;
grant execute on function public.eh_dona() to authenticated;


-- ---------------------------------------------------------------------
-- 11. RESUMO DAS VISITAS
-- Conta as visitas por dia e por origem, no horário de Brasília.
-- Roda com as permissões de quem chama: só você consegue ver o resultado.
-- ---------------------------------------------------------------------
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

-- Soma tudo por tipo: visitas, cliques em cada vídeo, quem rolou até o
-- formulário e quem mandou mensagem. Também só você consegue ver.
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


-- ---------------------------------------------------------------------
-- 12. LINHAS DE EXEMPLO
-- Uma linha em cada lista, marcada como exemplo, só para você ver o
-- formato. Apague pelo painel quando quiser. Não entram nas contas.
-- ---------------------------------------------------------------------
insert into public.marcas (nome, instagram, email, telefone, situacao, obs, ultimo_contato, exemplo)
select 'Marca Exemplo', '@marcaexemplo', 'contato@marcaexemplo.com', '(11) 90000-0000', 'lead',
       'Linha de exemplo. Pode apagar.', current_date, true
where not exists (select 1 from public.marcas);

insert into public.calendario (titulo, marca, tipo, data, status, exemplo)
select 'Exemplo: gravar vídeo de unboxing', 'Marca Exemplo', 'gravar', current_date + 2, 'a fazer', true
where not exists (select 1 from public.calendario);

insert into public.campanhas (campanha, cliente, tipo, status, qtd, valor, prazo, pagamento, ativa, favorita, exemplo)
select 'Exemplo: campanha de verão', 'Marca Exemplo', 'Conteúdo', 'Briefing', 0, 0, current_date + 7, 'pendente', true, false, true
where not exists (select 1 from public.campanhas);

insert into public.videos (titulo, link, nicho, formato, marca, destaque, ordem, visivel, exemplo)
select 'Exemplo: título do vídeo', 'https://www.instagram.com/reel/EXEMPLO/', 'lifestyle', 'Reels',
       'Marca Exemplo', '0 views', 0, false, true
where not exists (select 1 from public.videos);


-- ---------------------------------------------------------------------
-- 13. OS SEUS VÍDEOS DE HOJE
-- Traz para o banco os vídeos que já estão no seu portfólio, na mesma
-- ordem, todos visíveis. Assim o site continua igual depois da troca.
-- Só roda se ainda não houver nenhum vídeo de verdade no banco.
-- ---------------------------------------------------------------------
insert into public.videos (titulo, link, capa, nicho, marca, ordem)
select t.titulo, t.link, t.capa, t.nicho, t.marca, t.ordem
from (values
  ('consultoria de treino', 'videos/thiago-vilela.mp4', 'videos/thiago-vilela.jpg', 'fitness', 'Treinador Thiago Vilela', 1),
  ('treino', 'videos/d-treinador-thiago-vilela.mp4', 'videos/d-treinador-thiago-vilela.jpg', 'fitness', 'Treinador Thiago Vilela', 2),
  ('registrando a evolução', 'videos/s3-thiago-vilela-2.mp4', 'videos/s3-thiago-vilela-2.jpg', 'fitness', 'Treinador Thiago Vilela', 3),
  ('exercícios em casa', 'videos/d-moderacao.mp4', 'videos/d-moderacao.jpg', 'fitness', 'Moderação', 4),
  ('academia', 'videos/d-smartfit.mp4', 'videos/d-smartfit.jpg', 'fitness', 'SmartFit', 5),
  ('treino na academia', 'videos/d-tonus-gym.mp4', 'videos/d-tonus-gym.jpg', 'fitness', 'Tônus Gym', 6),
  ('mobilidade e treino na academia', 'videos/d-brasalab-1.mp4', 'videos/d-brasalab-1.jpg', 'fitness', 'Brasalab', 7),
  ('treino com conjunto rosa', 'videos/d-heatz.mp4', 'videos/d-heatz.jpg', 'fitness', 'Heatz', 8),
  ('outfit fitness', 'videos/s-store-guette-1.mp4', 'videos/s-store-guette-1.jpg', 'modafit', 'Store Guette', 9),
  ('conjunto rosé', 'videos/s-store-guette-ads.mp4', 'videos/s-store-guette-ads.jpg', 'modafit', 'Store Guette', 10),
  ('abrindo a caixa', 'videos/s-store-guette-unboxing.mp4', 'videos/s-store-guette-unboxing.jpg', 'modafit', 'Store Guette', 11),
  ('conjunto verde na academia', 'videos/s-store-guette.mp4', 'videos/s-store-guette.jpg', 'modafit', 'Store Guette', 12),
  ('unboxing de shorts', 'videos/s-mawai-fitwear.mp4', 'videos/s-mawai-fitwear.jpg', 'modafit', 'Mawai Fitwear', 13),
  ('provando os looks', 'videos/s-mawai-fitwear-mp4.mp4', 'videos/s-mawai-fitwear-mp4.jpg', 'modafit', 'Mawai Fitwear', 14),
  ('looks fitness', 'videos/d-fit-for-real.mp4', 'videos/d-fit-for-real.jpg', 'modafit', 'Fit For Real', 15),
  ('looks de treino no provador', 'videos/d-c-a.mp4', 'videos/d-c-a.jpg', 'modafit', 'C&A', 16),
  ('roupas de treino', 'videos/d-dark-lab-2.mp4', 'videos/d-dark-lab-2.jpg', 'modafit', 'Dark Lab', 17),
  ('GRWM com conjunto rosa', 'videos/d-heatz-2.mp4', 'videos/d-heatz-2.jpg', 'modafit', 'Heatz', 18),
  ('look esportivo no dia a dia', 'videos/d-arara-sport-1.mp4', 'videos/d-arara-sport-1.jpg', 'modafit', 'Arara Sport', 19),
  ('chocobar proteica', 'videos/oz-all-fit.mp4', 'videos/oz-all-fit.jpg', 'suplementos', 'Oz All Fit', 20),
  ('rotina com o suplemento', 'videos/d-denavita.mp4', 'videos/d-denavita.jpg', 'suplementos', 'Denavita', 21),
  ('café com o suplemento', 'videos/d-denavita-1.mp4', 'videos/d-denavita-1.jpg', 'suplementos', 'Denavita', 22),
  ('produto e treino', 'videos/d-oficialfarma.mp4', 'videos/d-oficialfarma.jpg', 'suplementos', 'Oficialfarma', 23),
  ('suplemento no dia a dia', 'videos/s3-oficialfarma.mp4', 'videos/s3-oficialfarma.jpg', 'suplementos', 'Oficialfarma', 24),
  ('pré-treino', 'videos/d-dark-lab.mp4', 'videos/d-dark-lab.jpg', 'suplementos', 'Dark Lab', 25),
  ('unboxing da caixa', 'videos/s3-dark-lab.mp4', 'videos/s3-dark-lab.jpg', 'suplementos', 'Dark Lab', 26),
  ('produto ao ar livre', 'videos/d-blessy.mp4', 'videos/d-blessy.jpg', 'suplementos', 'Blessy', 27),
  ('beauty protein com colágeno', 'videos/s-bigboom.mp4', 'videos/s-bigboom.jpg', 'suplementos', 'Bigboom', 28),
  ('unboxing de creatina', 'videos/s-bigboom-fitness.mp4', 'videos/s-bigboom-fitness.jpg', 'suplementos', 'Bigboom', 29),
  ('chá para retenção', 'videos/s-eleveslim.mp4', 'videos/s-eleveslim.jpg', 'suplementos', 'Eleveslim', 30),
  ('rotina com treino e pole', 'videos/d-feelin.mp4', 'videos/d-feelin.jpg', 'suplementos', 'Feelin', 31),
  ('refeições prontas em casa', 'videos/d-livup.mp4', 'videos/d-livup.jpg', 'alimentacao', 'LivUp', 32),
  ('marmitas no micro-ondas', 'videos/s-livup.mp4', 'videos/s-livup.jpg', 'alimentacao', 'LivUp', 33),
  ('refeições LivUp no dia a dia', 'videos/s-livup-2.mp4', 'videos/s-livup-2.jpg', 'alimentacao', 'LivUp', 34),
  ('snack nunca frito', 'videos/s3-popcorners.mp4', 'videos/s3-popcorners.jpg', 'alimentacao', 'Popcorners', 35),
  ('capuccino cremoso com leite', 'videos/parmalat.mp4', 'videos/parmalat.jpg', 'alimentacao', 'Parmalat', 36),
  ('petisco em casa', 'videos/d-hellmans-tostitos.mp4', 'videos/d-hellmans-tostitos.jpg', 'alimentacao', 'Hellmann''s & Tostitos', 37),
  ('desafio dos sabores de olhos vendados', 'videos/s3-fanta.mp4', 'videos/s3-fanta.jpg', 'alimentacao', 'Fanta', 38),
  ('ChocoBiscuit no break do evento', 'videos/dl-nestle-chocobiscuit.mp4', 'videos/dl-nestle-chocobiscuit.jpg', 'alimentacao', 'Nestlé', 39),
  ('Choco Trio com pipoca a dois', 'videos/dl-nestle-chocotrio.mp4', 'videos/dl-nestle-chocotrio.jpg', 'alimentacao', 'Nestlé', 40),
  ('drinks, burger e milkshake na casa', 'videos/e-oldman.mp4', 'videos/e-oldman.jpg', 'restaurantes', 'Old Man', 41),
  ('hambúrguer na hamburgueria', 'videos/bullguer.mp4', 'videos/bullguer.jpg', 'restaurantes', 'Bullguer', 42),
  ('refeição livre no restaurante', 'videos/california-food.mp4', 'videos/california-food.jpg', 'restaurantes', 'California Food', 43),
  ('provando doces com amiga', 'videos/d-doceria-feiler.mp4', 'videos/d-doceria-feiler.jpg', 'restaurantes', 'Doceria Feiler', 44),
  ('rotina, academia e mercado', 'videos/d-mineiro-delivery.mp4', 'videos/d-mineiro-delivery.jpg', 'restaurantes', 'Mineiro Delivery', 45),
  ('pedido chegando em casa', 'videos/s-mineiro-delivery.mp4', 'videos/s-mineiro-delivery.jpg', 'restaurantes', 'Mineiro Delivery', 46),
  ('combo pelo app', 'videos/s-mineiro-delivery-2.mp4', 'videos/s-mineiro-delivery-2.jpg', 'restaurantes', 'Mineiro Delivery', 47),
  ('depois do treino', 'videos/s-mineiro-delivery-3.mp4', 'videos/s-mineiro-delivery-3.jpg', 'restaurantes', 'Mineiro Delivery', 48),
  ('tratamento na clínica', 'videos/pro-corpo.mp4', 'videos/pro-corpo.jpg', 'saude', 'Pró Corpo', 49),
  ('tratamento estético', 'videos/d-pro-corpo-estetica-avancada.mp4', 'videos/d-pro-corpo-estetica-avancada.jpg', 'saude', 'Pró Corpo', 50),
  ('consulta no dentista', 'videos/d-dra-fabi-nicastro-cirurgia-dentista.mp4', 'videos/d-dra-fabi-nicastro-cirurgia-dentista.jpg', 'saude', 'Dra. Fabi Nicastro', 51),
  ('limpeza no dentista', 'videos/d-dra-andrea-franco-odontologia.mp4', 'videos/d-dra-andrea-franco-odontologia.jpg', 'saude', 'Dra. Andrea Franco', 52),
  ('dentista, lentes', 'videos/d-dr-leandro-mozzo.mp4', 'videos/d-dr-leandro-mozzo.jpg', 'saude', 'Dr. Leandro Mozzo', 53),
  ('estética de sobrancelha e lábios', 'videos/d-davila-studio.mp4', 'videos/d-davila-studio.jpg', 'saude', 'D''Ávila Studio', 54),
  ('sessão de quiropraxia', 'videos/s3-quirovida.mp4', 'videos/s3-quirovida.jpg', 'saude', 'Quirovida', 55),
  ('manutenção na quiropraxia', 'videos/s3-quirovida-2.mp4', 'videos/s3-quirovida-2.jpg', 'saude', 'Quirovida', 56),
  ('avaliação com a nutricionista', 'videos/s3-nutri-noemi-jesus.mp4', 'videos/s3-nutri-noemi-jesus.jpg', 'saude', 'Nutri Noemi Jesus', 57),
  ('camisetas no dia a dia', 'videos/casal-trend-store.mp4', 'videos/casal-trend-store.jpg', 'moda', 'Casal Trend Store', 58),
  ('camisetas com tema do Brasil', 'videos/d-chico-rei.mp4', 'videos/d-chico-rei.jpg', 'moda', 'Chico Rei', 59),
  ('se arrumando, troca de looks', 'videos/d-grwm.mp4', 'videos/d-grwm.jpg', 'moda', 'GRWM', 60),
  ('look com Vans', 'videos/s-grwm.mp4', 'videos/s-grwm.jpg', 'moda', 'GRWM', 61),
  ('provando calças', 'videos/d-monteleste.mp4', 'videos/d-monteleste.jpg', 'moda', 'Monteleste', 62),
  ('vestido estampado', 'videos/d-guspa.mp4', 'videos/d-guspa.jpg', 'moda', 'GUSPA', 63),
  ('lingerie', 'videos/d-brasalab.mp4', 'videos/d-brasalab.jpg', 'moda', 'Brasalab', 64),
  ('camisetas oversized', 'videos/s3-vb-camisetas.mp4', 'videos/s3-vb-camisetas.jpg', 'moda', 'VB Camisetas', 65),
  ('moletom Tatted Girls Club', 'videos/s3-vb-camisetas-2.mp4', 'videos/s3-vb-camisetas-2.jpg', 'moda', 'VB Camisetas', 66),
  ('camisetas', 'videos/d-treze-core.mp4', 'videos/d-treze-core.jpg', 'moda', 'Treze Core', 67),
  ('camisetas', 'videos/d-treze-core-1.mp4', 'videos/d-treze-core-1.jpg', 'moda', 'Treze Core', 68),
  ('camisetas', 'videos/d-treze-core-2.mp4', 'videos/d-treze-core-2.jpg', 'moda', 'Treze Core', 69),
  ('GRWM com camisetas a dois', 'videos/dl-grwm-brutalkill.mp4', 'videos/dl-grwm-brutalkill.jpg', 'moda', 'Brutal Kill', 70),
  ('unboxing das camisetas', 'videos/dl-unboxing-brutalkill.mp4', 'videos/dl-unboxing-brutalkill.jpg', 'moda', 'Brutal Kill', 71),
  ('óculos e relógios na loja', 'videos/chilli-beans.mp4', 'videos/chilli-beans.jpg', 'acessorios', 'Chilli Beans', 72),
  ('relógio', 'videos/d-saint-germain.mp4', 'videos/d-saint-germain.jpg', 'acessorios', 'Saint Germain', 73),
  ('óculos de grau', 'videos/d-otica-firmoo.mp4', 'videos/d-otica-firmoo.jpg', 'acessorios', 'Ótica Firmoo', 74),
  ('camisa de time e bolsa', 'videos/d-va-rog.mp4', 'videos/d-va-rog.jpg', 'acessorios', 'VÅ ROG', 75),
  ('Dream Coat no cabelo', 'videos/color-wow.mp4', 'videos/color-wow.jpg', 'haircare', 'Color Wow', 76),
  ('resultado com Dream Coat', 'videos/color-wow-2.mp4', 'videos/color-wow-2.jpg', 'haircare', 'Color Wow', 77),
  ('cuidado com o cabelo', 'videos/vult.mp4', 'videos/vult.jpg', 'haircare', 'Vult', 78),
  ('tratamento no cabelo', 'videos/d-loreal-professionel.mp4', 'videos/d-loreal-professionel.jpg', 'haircare', 'L''Oréal Professionnel', 79),
  ('óleo no cabelo seco', 'videos/d-pantene.mp4', 'videos/d-pantene.jpg', 'haircare', 'Pantene', 80),
  ('protetor térmico no cabelo', 'videos/d-dove-2.mp4', 'videos/d-dove-2.jpg', 'haircare', 'Dove', 81),
  ('linha Cabelo Perfeito', 'videos/d-knut.mp4', 'videos/d-knut.jpg', 'haircare', 'KNUT', 82),
  ('máscara Molecular', 'videos/d-pantene-2.mp4', 'videos/d-pantene-2.jpg', 'haircare', 'Pantene', 83),
  ('cabelo com bobes e finalização', 'videos/s-cetim-tim-haircare.mp4', 'videos/s-cetim-tim-haircare.jpg', 'haircare', 'Cetim-tim', 84),
  ('sérum Lorm no site', 'videos/s-lorm-cosmetics-ads-haircare.mp4', 'videos/s-lorm-cosmetics-ads-haircare.jpg', 'haircare', 'Lorm Cosmetics', 85),
  ('sérum na viagem para a neve', 'videos/s-lorm-cosmetics-haircare-2.mp4', 'videos/s-lorm-cosmetics-haircare-2.jpg', 'haircare', 'Lorm Cosmetics', 86),
  ('rotina noturna com o sérum', 'videos/s-lorm-cosmetics-haircare.mp4', 'videos/s-lorm-cosmetics-haircare.jpg', 'haircare', 'Lorm Cosmetics', 87),
  ('shampoo e finalização', 'videos/s-nuance-haircare.mp4', 'videos/s-nuance-haircare.jpg', 'haircare', 'Nuance', 88),
  ('shampoo a seco', 'videos/s-ricca.mp4', 'videos/s-ricca.jpg', 'haircare', 'Ricca', 89),
  ('cabelo depois do treino', 'videos/s-seda.mp4', 'videos/s-seda.jpg', 'haircare', 'Seda', 90),
  ('Lily L''or Elixir', 'videos/boticario.mp4', 'videos/boticario.jpg', 'make', 'O Boticário', 91),
  ('Floratta Blue Crystal', 'videos/boticario-2.mp4', 'videos/boticario-2.jpg', 'make', 'O Boticário', 92),
  ('Boti Recicla', 'videos/s3-boticario-recicla.mp4', 'videos/s3-boticario-recicla.jpg', 'make', 'O Boticário', 93),
  ('batom Una', 'videos/d-avon.mp4', 'videos/d-avon.jpg', 'make', 'Avon', 94),
  ('batons retráteis', 'videos/d-avon-1.mp4', 'videos/d-avon-1.jpg', 'make', 'Avon', 95),
  ('maquiagem', 'videos/d-avon-b.mp4', 'videos/d-avon-b.jpg', 'make', 'Avon', 96),
  ('perfume', 'videos/d-avon-2.mp4', 'videos/d-avon-2.jpg', 'make', 'Avon', 97),
  ('produto na barriga', 'videos/d-oficialfarma-2.mp4', 'videos/d-oficialfarma-2.jpg', 'skincare', 'Oficialfarma', 98),
  ('linha Tododia', 'videos/d-natura.mp4', 'videos/d-natura.jpg', 'skincare', 'Natura', 99),
  ('creme dental para sensibilidade', 'videos/sensodyne.mp4', 'videos/sensodyne.jpg', 'skincare', 'Sensodyne', 100),
  ('loção para o corpo', 'videos/d-dove-1.mp4', 'videos/d-dove-1.jpg', 'skincare', 'Dove', 101),
  ('desodorante All Body', 'videos/d-dove.mp4', 'videos/d-dove.jpg', 'skincare', 'Dove', 102),
  ('creme e desodorante', 'videos/s-dove.mp4', 'videos/s-dove.jpg', 'skincare', 'Dove', 103),
  ('sérum Colágeno 16', 'videos/d-vichy.mp4', 'videos/d-vichy.jpg', 'skincare', 'Vichy', 104),
  ('protetor labial', 'videos/d-bepantol.mp4', 'videos/d-bepantol.jpg', 'skincare', 'Bepantol', 105),
  ('hidratante corporal', 'videos/d-peach-up.mp4', 'videos/d-peach-up.jpg', 'skincare', 'Peach Up', 106),
  ('creme corporal', 'videos/s-peach-up-2.mp4', 'videos/s-peach-up-2.jpg', 'skincare', 'Peach Up', 107),
  ('produtos de cuidado íntimo', 'videos/d-rosa-selvagem.mp4', 'videos/d-rosa-selvagem.jpg', 'skincare', 'Rosa Selvagem', 108),
  ('desodorante', 'videos/d-rexona.mp4', 'videos/d-rexona.jpg', 'skincare', 'Rexona', 109),
  ('produto usado no treino', 'videos/d-secrets.mp4', 'videos/d-secrets.jpg', 'skincare', 'Secrets', 110),
  ('unboxing de kit', 'videos/d-ziva.mp4', 'videos/d-ziva.jpg', 'skincare', 'ZIVA', 111),
  ('kit sensual para casal', 'videos/provoke-me.mp4', 'videos/provoke-me.jpg', 'skincare', 'Provoke-me', 112),
  ('treino na unidade', 'videos/s3-tonus-gym-indianapolis.mp4', 'videos/s3-tonus-gym-indianapolis.jpg', 'experiencias', 'Tônus Gym Indianápolis', 113),
  ('evento de treino e recuperação', 'videos/d-ato.mp4', 'videos/d-ato.jpg', 'experiencias', 'ATO', 114),
  ('cabelo no salão', 'videos/d-studio-gabriel-paldim.mp4', 'videos/d-studio-gabriel-paldim.jpg', 'experiencias', 'Studio Gabriel Paldim', 115),
  ('no salão de cabelo', 'videos/d-bbeauty.mp4', 'videos/d-bbeauty.jpg', 'experiencias', 'BBeauty', 116),
  ('noite na suíte', 'videos/swing-motel.mp4', 'videos/swing-motel.jpg', 'experiencias', 'Swing Motel', 117),
  ('noite no motel', 'videos/d-nuu-motel.mp4', 'videos/d-nuu-motel.jpg', 'experiencias', 'NUU Motel', 118),
  ('evento da marca', 'videos/d-usaflex.mp4', 'videos/d-usaflex.jpg', 'experiencias', 'Usaflex', 119),
  ('ação na rua com sofá', 'videos/d-zap-imoveis.mp4', 'videos/d-zap-imoveis.jpg', 'experiencias', 'ZAP Imóveis', 120),
  ('lavanderia de tênis', 'videos/s-mawash-lavanderia-especializada-em-tenis.mp4', 'videos/s-mawash-lavanderia-especializada-em-tenis.jpg', 'experiencias', 'Mawash', 121),
  ('colocando piercing', 'videos/d-klan-tattoo.mp4', 'videos/d-klan-tattoo.jpg', 'tattoo', 'Klan Tattoo', 122),
  ('no festival de tattoo', 'videos/d-tattoo-week.mp4', 'videos/d-tattoo-week.jpg', 'lifestyle', 'Tattoo Week', 123),
  ('no estúdio de tatuagem', 'videos/d-klan-tattoo-2.mp4', 'videos/d-klan-tattoo-2.jpg', 'tattoo', 'Klan Tattoo', 124),
  ('fazendo tatuagem', 'videos/d-vlog-tattoo.mp4', 'videos/d-vlog-tattoo.jpg', 'tattoo', 'Vlog Tattoo', 125),
  ('tatuagem sendo finalizada', 'videos/s-angel-tatuadora-finalizando-a-arte.mp4', 'videos/s-angel-tatuadora-finalizando-a-arte.jpg', 'tattoo', 'Angel Tatuadora', 126),
  ('do desenho à tatuagem', 'videos/s-angel-tatuadora.mp4', 'videos/s-angel-tatuadora.jpg', 'tattoo', 'Angel Tatuadora', 127),
  ('vlog fazendo tatuagem', 'videos/s-vlog-tattoo.mp4', 'videos/s-vlog-tattoo.jpg', 'tattoo', 'Vlog Tattoo', 128),
  ('bastidores de ensaio', 'videos/d-ivan-filho-fotografo.mp4', 'videos/d-ivan-filho-fotografo.jpg', 'lifestyle', 'Ivan Filho Fotógrafo', 129),
  ('anúncio do festival', 'videos/d-tattoo-week-ads.mp4', 'videos/d-tattoo-week-ads.jpg', 'lifestyle', 'Tattoo Week ADS', 130),
  ('anúncio do festival', 'videos/d-tattoo-week-ads-1.mp4', 'videos/d-tattoo-week-ads-1.jpg', 'lifestyle', 'Tattoo Week ADS', 131),
  ('bebida Waves e looks', 'videos/s-waves-lifestyle.mp4', 'videos/s-waves-lifestyle.jpg', 'lifestyle', 'Waves', 132),
  ('pole e tecido com roupa fitness', 'videos/d-arara-sport.mp4', 'videos/d-arara-sport.jpg', 'lifestyle', 'Arara Sport', 133),
  ('aula de pole dance', 'videos/d-studio-deborah-rizzo.mp4', 'videos/d-studio-deborah-rizzo.jpg', 'lifestyle', 'Studio Deborah Rizzo', 134),
  ('aula de flexibilidade', 'videos/d-scarceli-arte-movimento.mp4', 'videos/d-scarceli-arte-movimento.jpg', 'lifestyle', 'Scarceli Arte & Movimento', 135),
  ('lyra com roupa fitness', 'videos/d-bonafide.mp4', 'videos/d-bonafide.jpg', 'lifestyle', 'Bonafide', 136),
  ('bastidores de creator', 'videos/ugc-control.mp4', 'videos/ugc-control.jpg', 'tech', 'UGC Control', 137),
  ('trabalhando no notebook', 'videos/d-ugc-control.mp4', 'videos/d-ugc-control.jpg', 'tech', 'UGC Control', 138),
  ('compras pelo app', 'videos/s-mercado-livre.mp4', 'videos/s-mercado-livre.jpg', 'tech', 'Mercado Livre', 139),
  ('Galaxy na loja Samsung', 'videos/s3-samsung.mp4', 'videos/s3-samsung.jpg', 'tech', 'Samsung', 140),
  ('compras e minha vitrine no app', 'videos/s3-shopee.mp4', 'videos/s3-shopee.jpg', 'tech', 'Shopee', 141)
) as t (titulo, link, capa, nicho, marca, ordem)
where not exists (select 1 from public.videos where exemplo = false);


-- ---------------------------------------------------------------------
-- 14. CONFERÊNCIA
-- Mostra cada tabela e se a tranca está ligada. Na coluna "tranca_ligada"
-- tem que aparecer "true" nas 6 linhas.
-- ---------------------------------------------------------------------
select tablename as tabela, rowsecurity as tranca_ligada
from pg_tables
where schemaname = 'public'
  and tablename in ('videos', 'marcas', 'calendario', 'campanhas', 'marcados', 'visitas')
order by tablename;
