-- Life OS 2027, entrega 1: perfil privado da IA, momentos do dia, metas, eventos, ocorrências e cor da semana.
-- Os textos pessoais (perfil, rotina, metas) entram direto no banco e não ficam neste repositório.

-- 1) perfil usado pelas funções de IA: fica em app.config, só o service_role lê
create or replace function public.ia_perfil() returns text
language sql stable security definer set search_path to '' as $$
  select coalesce(app.cfg('perfil_ia'), '')
$$;
revoke all on function public.ia_perfil() from public, anon, authenticated;
grant execute on function public.ia_perfil() to service_role;

-- 2) configuração do dia (docs rotina/vida)
create or replace function app.vida() returns jsonb
language sql stable set search_path to '' as $$
  select coalesce((select data from app.docs where col = 'rotina' and id = 'vida'), '{}'::jsonb)
$$;

create or replace function app.aulas_do_dia(p_dia date) returns jsonb
language sql stable set search_path to '' as $function$
 select case when p_dia >= date '2026-12-19' then
    case when p_dia >= coalesce(nullif(app.vida()->>'aulasDe','')::date, date '2027-02-11')
      then coalesce(app.vida()->'grade'->(extract(isodow from p_dia)::int::text), '[]'::jsonb) else '[]'::jsonb end
  else case extract(isodow from p_dia)::int
  when 1 then '["Disciplinar","Educação Física"]' when 2 then '["Inglês","PLE · Leitura e Escrita"]'
  when 3 then '["Artes","Disciplinar","Educação Física","Informática"]' when 4 then '["Português"]' when 5 then '["Matemática"]' else '[]' end::jsonb end $function$;

create or replace function app.proximo_dia_letivo(p_dia date) returns date
language sql stable set search_path to '' as $function$
 with a as (select coalesce(nullif(app.vida()->>'aulasDe','')::date, date '2027-02-11') volta)
 select d::date from a, generate_series(case when p_dia >= date '2026-12-18' and p_dia < a.volta then a.volta::timestamp else (p_dia + 1)::timestamp end, (greatest(p_dia, a.volta) + 14)::timestamp, interval '1 day') d
 where extract(isodow from d) between 1 and 5
   and d::date not in ('2026-11-20','2026-12-25','2027-01-01','2027-02-08','2027-02-09','2027-03-26','2027-04-21','2027-05-01','2027-05-27','2027-09-07','2027-10-12','2027-11-02','2027-11-15')
 order by d limit 1 $function$;

-- 3) ocorrências: não se apaga nem se reescreve, só se complementa
create or replace function app.trg_ocorrencias() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Ocorrência não se apaga. Acrescente um complemento.'; end if;
  if new.col is distinct from old.col or new.id is distinct from old.id or (new.data - 'complementos') is distinct from (old.data - 'complementos') then
    raise exception 'Ocorrência não se altera. Acrescente um complemento.'; end if;
  if jsonb_array_length(coalesce(new.data->'complementos','[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'complementos','[]'::jsonb))
    or exists (select 1 from jsonb_array_elements(coalesce(old.data->'complementos','[]'::jsonb)) with ordinality o(x, i)
               where new.data->'complementos'->((i-1)::int) is distinct from o.x) then
    raise exception 'Os complementos já gravados não se alteram.'; end if;
  return new;
end $$;
drop trigger if exists ocorrencias_fixas on app.docs;
create trigger ocorrencias_fixas before update or delete on app.docs
  for each row when (old.col = 'ocorrencias') execute function app.trg_ocorrencias();

-- 4) aprovar a semana no plano libera as atividades dela
create or replace function app.trg_plano_aprovado() returns trigger
language plpgsql set search_path to '' as $$
begin
  if coalesce(new.data->>'aprovado','') = 'true' then
    update app.provas p set conteudo = p.conteudo || '{"arquivada":false}'::jsonb
     where p.id in (select i->>'provaId' from jsonb_array_elements(coalesce(new.data->'itens','[]'::jsonb)) i) and p.arquivada
       and coalesce((p.conteudo->>'aguardaAprovacao')::boolean, false);
  end if;
  return new;
end $$;
drop trigger if exists plano_aprovado on app.docs;
create trigger plano_aprovado after insert or update on app.docs
  for each row when (new.col = 'plano') execute function app.trg_plano_aprovado();

-- 5) o que a tela dela recebe
do $$ declare d text; begin
  d := pg_get_functiondef('app.inicio_aluna()'::regprocedure);
  if position('inicio_aluna_base() || jsonb_build_object(' in d) = 0 then raise exception 'inicio_aluna mudou'; end if;
  if position('''vida''' in d) = 0 then
    execute replace(d, 'inicio_aluna_base() || jsonb_build_object(', $x$inicio_aluna_base() || jsonb_build_object(
    'vida', (select data from app.docs where col = 'rotina' and id = 'vida'),
    'metasIsa', coalesce((select jsonb_agg(data || jsonb_build_object('id', id) order by (data->>'ordem')::int nulls last, id) from app.docs where col = 'metas_isa' and coalesce(data->>'ativo','true') = 'true'), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data->>'data', 'hora', data->>'hora', 'titulo', data->>'titulo', 'tipo', data->>'tipo', 'levar', data->>'levar', 'repete', data->>'repete', 'ate', data->>'ate') order by data->>'data', data->>'hora')
       from app.docs where col = 'eventos' and coalesce(data->>'soAdultos','false') <> 'true'
        and (coalesce(data->>'repete','') <> '' or (data->>'data')::date between (now() at time zone 'America/Sao_Paulo')::date - 7 and (now() at time zone 'America/Sao_Paulo')::date + 60)), '[]'::jsonb),
    'corSemana', (select data->>'cor' from app.docs where col = 'semanas' and id <= to_char((now() at time zone 'America/Sao_Paulo')::date,'YYYY-MM-DD') and coalesce(data->>'cor','') <> '' order by id desc limit 1),
    -- semana ainda não aprovada: só entram as revisões já validadas
    'plano', coalesce((select jsonb_agg((case when p.data->>'aprovado' = 'false' then p.data || jsonb_build_object('itens',
           coalesce((select jsonb_agg(i order by o) from jsonb_array_elements(p.data->'itens') with ordinality z(i, o) where i->>'validado' = 'true'), '[]'::jsonb)) else p.data end) || jsonb_build_object('_id', p.id) order by p.id)
       from app.docs p, (select (now() at time zone 'America/Sao_Paulo')::date h) t where p.col = 'plano' and p.id between to_char(t.h - 60,'YYYY-MM-DD') and to_char(t.h + 10,'YYYY-MM-DD')), '[]'::jsonb),$x$);
  end if;
end $$;

-- 6) coleções novas no painel dos adultos
do $$ declare d text; begin
  d := pg_get_functiondef('app.docs_json()'::regprocedure);
  if position('''ocorrencias''' in d) = 0 then
    if position('''emocional'']' in d) = 0 then raise exception 'docs_json mudou'; end if;
    execute replace(d, '''emocional'']', '''emocional'',''metas_isa'',''eventos'',''ocorrencias'',''semanas'']');
  end if;
end $$;

-- 7) check-in com o sono e conversa da escola no horário configurado
do $$ declare d text; n text; begin
  d := pg_get_functiondef('app.acao_aluna(text,jsonb,text)'::regprocedure);
  n := replace(d, $x$if (now() at time zone 'America/Sao_Paulo')::time < time '17:00' then raise exception 'A conversa abre às 17h, quando você chegar da escola.'; end if;$x$,
    $x$if (now() at time zone 'America/Sao_Paulo')::time < (case when hoje >= coalesce(app.vida()->>'aulasDe','2027-02-11') then coalesce(nullif(app.vida()->>'conversaHora',''),'14:00') else '17:00' end)::time then raise exception 'A conversa abre mais tarde, quando você chegar da escola.'; end if;$x$);
  n := replace(n, $x$'energia', left(coalesce(d->>'energia',''),20), 'respirou'$x$, $x$'energia', left(coalesce(d->>'energia',''),20), 'sono', left(coalesce(d->>'sono',''),20), 'respirou'$x$);
  if n = d and position('''sono''' in d) = 0 then raise exception 'acao_aluna mudou'; end if;
  execute n;
end $$;

-- 8) estrelas de 2027: 8,5 já vale; 9,5 vale mais. O que foi ganho antes não muda.
do $$ declare d text; n text; begin
  d := pg_get_functiondef('app.banco_creditos()'::regprocedure);
  if position('2027-01-01' in d) = 0 then
    n := replace(d, $x$t.nota >= coalesce((p.conteudo->'aprovacao'->>'nota')::numeric, 9)$x$,
      $x$t.nota >= coalesce((p.conteudo->'aprovacao'->>'nota')::numeric, case when (t.fim at time zone 'America/Sao_Paulo')::date >= date '2027-01-01' then 8.5 else 9 end)$x$);
    n := replace(n, $x$(x.data->>'nota')::numeric >= 9
$x$, $x$(x.data->>'nota')::numeric >= case when (x.data->>'data')::date >= date '2027-01-01' then 8.5 else 9 end
$x$);
    n := replace(n, $x$case when nota>=10 then 8 else 6 end$x$, $x$case when nota >= case when d >= date '2027-01-01' then 9.5 else 10 end then 8 else 6 end$x$);
    n := replace(n, $x$case when nota>=10 then 4 else 3 end end
     end)::int q$x$, $x$case when nota >= case when d >= date '2027-01-01' then 9.5 else 10 end then 4 else 3 end end
     end)::int q$x$);
    n := regexp_replace(n, $x$case when \(x\.data->>'nota'\)::numeric>=10 then (8 else 6|15 else 12|10 else 8|6 else 5) end$x$,
      $x$case when (x.data->>'nota')::numeric >= case when (x.data->>'data')::date >= date '2027-01-01' then 9.5 else 10 end then \1 end$x$, 'g');
    if n = d then raise exception 'banco_creditos mudou'; end if;
    execute n;
  end if;
end $$;

-- 9) tarefas marcadas direto no momento (sem "Começar") entram no "Confirmar todas"
do $$ declare d text; n text; begin
  d := pg_get_functiondef('app.rotina_conferir(jsonb,text)'::regprocedure);
  n := replace(d, 'not (c.seg is null or c.seg < 20', 'not ((c.seg is null and c.dia < date ''2026-12-31'') or coalesce(c.seg, 9999) < 20');
  n := replace(n, 'or c.seg < 0.25*', 'or coalesce(c.seg, 99999) < 0.25*');
  if n = d and position('2026-12-31' in d) = 0 then raise exception 'rotina_conferir mudou'; end if;
  execute n;
end $$;

-- 10) coleções novas permitidas em app.docs
alter table app.docs drop constraint docs_col_check;
alter table app.docs add constraint docs_col_check check (col = any (array['avaliacoes','notas','leitura','medicoes','metas','dias','agenda','plano','feitos','gravacoes','videos','assistidos','estrelas','humor','jogos','conversas','conversa_perguntas','rotina','vitrine','resgates','conferencia','notas_pend','deveres','meensina','lumi_conversas','lumi_memoria','lumi_alertas','lumi_config','ferias','emocional','metas_isa','eventos','ocorrencias','semanas']));
