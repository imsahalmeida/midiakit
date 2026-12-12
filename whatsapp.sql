-- =====================================================================
-- CLIQUES NO WHATSAPP
-- Libera o site a anotar quando alguém clica num botão do WhatsApp.
--
-- ONDE COLAR: Supabase, SQL Editor, New query. Cole tudo e clique em Run.
-- Não apaga nada. Pode rodar mais de uma vez.
-- =====================================================================

-- A mesma tranca de antes, com o tipo 'whatsapp' a mais na lista.
-- Quem é de fora continua podendo só INSERIR. Ler, só você.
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


-- CONFERÊNCIA: tem que aparecer "true" nas duas colunas.
select c.relrowsecurity as tranca_ligada,
       exists (select 1 from pg_policies
               where schemaname = 'public' and tablename = 'visitas'
                 and policyname = 'registrar visita'
                 and with_check like '%whatsapp%') as whatsapp_liberado
from pg_class c
where c.oid = 'public.visitas'::regclass;
