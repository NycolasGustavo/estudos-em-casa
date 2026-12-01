-- Novas regras de estrelas (pedido do Nycolas em 01/12/2026).
-- Até 01/12/2026 continuam os valores antigos; a partir de 02/12/2026 valem os novos.
-- Casa: 1 estrela por tarefa da rotina (campo estrelas do item), no máximo 3 por dia, a confirmar no painel.
-- Estudos em casa (nota 9 ou 10): atividade 3/4, prova ou simulado 6/8.
-- Prova com conteudo.aprovacao {nota, estrelas}: nota >= aprovacao.nota dá aprovacao.estrelas (prova final de 04/12: 7 -> 20).
-- Escola (nota validada 9 ou 10): atividade/dever 5/6, prova ou trabalho 8/10, simulado 12/15, prova de casa lançada 6/8.
-- Passou de ano: avaliação tipo 'Passou de ano' validada = 40 (pendente enquanto está em notas_pend).
-- Cópia da versão anterior: app.backup_semana_20261201 (col funcao, id banco_creditos).
create or replace function app.banco_creditos()
 returns table(ref text, dia date, area text, titulo text, qtd integer, estado text)
 language sql
 stable
 set search_path to ''
as $function$
with est as (
  select distinct on (t.prova_id) t.prova_id, t.titulo, t.tipo, t.nota, (t.fim at time zone 'America/Sao_Paulo')::date d,
    (p.conteudo->'aprovacao'->>'nota')::numeric ap_nota, (p.conteudo->'aprovacao'->>'estrelas')::int ap_est
  from app.tentativas t left join app.provas p on p.id = t.prova_id
  where t.status='corrigida' and t.tipo in ('atividade','revisao','reforco','aquecimento','prova','simulado')
    and t.nota >= coalesce((p.conteudo->'aprovacao'->>'nota')::numeric, 9)
  order by t.prova_id, t.nota desc, t.fim
), a as (
  select 't:'||prova_id r, d, 'estudos'::text ar, titulo tt,
    (case
      when ap_est is not null then ap_est
      when d < date '2026-12-02' then
        case when tipo in ('prova','simulado') then case when nota>=10 then 5 else 4 end else case when nota>=10 then 3 else 2 end end
      else
        case when tipo in ('prova','simulado') then case when nota>=10 then 8 else 6 end else case when nota>=10 then 4 else 3 end end
     end)::int q, 'confirmada'::text es from est
), e as (
  select 'a:'||x.id, (x.data->>'data')::date,
    case when x.data->>'tipo' like 'Prova (casa)%' then 'estudos' else 'escola' end,
    x.data->>'titulo',
    (case when (x.data->>'data')::date < date '2026-12-02' then
       case when x.data->>'tipo' like 'Prova (casa)%' then case when (x.data->>'nota')::numeric>=10 then 5 else 4 end
            when x.data->>'tipo' like 'Simulado%' then case when (x.data->>'nota')::numeric>=10 then 10 else 8 end
            when x.data->>'tipo' like 'Prova%' or x.data->>'tipo' like 'Trabalho%' then case when (x.data->>'nota')::numeric>=10 then 6 else 5 end
            else case when (x.data->>'nota')::numeric>=10 then 4 else 3 end end
     else
       case when x.data->>'tipo' like 'Prova (casa)%' then case when (x.data->>'nota')::numeric>=10 then 8 else 6 end
            when x.data->>'tipo' like 'Simulado%' then case when (x.data->>'nota')::numeric>=10 then 15 else 12 end
            when x.data->>'tipo' like 'Prova%' or x.data->>'tipo' like 'Trabalho%' then case when (x.data->>'nota')::numeric>=10 then 10 else 8 end
            else case when (x.data->>'nota')::numeric>=10 then 6 else 5 end end
     end)::int, 'confirmada'
  from app.docs x where x.col='avaliacoes' and coalesce(x.data->>'validada','sim') <> 'nao' and (x.data->>'nota')::numeric >= 9
    and coalesce(x.data->>'tipo','') <> 'Passou de ano'
), pa as (
  select 'a:'||x.id, (x.data->>'data')::date, 'escola'::text, x.data->>'titulo', 40, 'confirmada'::text
  from app.docs x where x.col='avaliacoes' and x.data->>'tipo' = 'Passou de ano' and x.data->>'validada' = 'sim'
  union all
  select 'np:'||x.id, (x.data->>'data')::date, 'escola'::text, x.data->>'titulo', 40, 'pendente'::text
  from app.docs x where x.col='notas_pend' and x.data->>'tipo' = 'Passou de ano' and x.data->>'estado' = 'pendente'
), c2 as (
  select fid, dia, tit, q, ok, coalesce(sum(q) over (partition by dia order by coalesce(ok='true',false) desc, em, fid rows between unbounded preceding and 1 preceding),0) prev
  from app.banco_casa() where q>0 and coalesce(ok,'')<>'false' and dia >= date '2026-12-02'
), c as (
  select 'c:'||fid, dia, 'casa'::text, tit, least(q, 3-prev)::int, case when ok='true' then 'confirmada' else 'pendente' end from c2 where prev<3
)
select * from a union all select * from e union all select * from pa union all select * from c
$function$;

-- Validar nota sem nota (ex.: Passou de ano) não grava nota null, que o app lia como 0.
create or replace function app.nota_validar(d jsonb, quem text)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare p app.docs; n numeric;
begin
  select * into p from app.docs where col='notas_pend' and id=d->>'id';
  if not found then raise exception 'Nota não encontrada.'; end if;
  if p.data->>'estado' <> 'pendente' then raise exception 'Essa nota já foi analisada.'; end if;
  if coalesce((d->>'aceitar')::boolean,false) then
    n := coalesce(nullif(d->>'nota','')::numeric, (p.data->>'nota')::numeric);
    insert into app.docs(col,id,data) values ('avaliacoes', p.id, jsonb_strip_nulls(jsonb_build_object('data',p.data->>'data','nota',n,'tipo',p.data->>'tipo','titulo',p.data->>'titulo','materia',p.data->>'materia','area',p.data->>'materia','origem','isabella','validada','sim','validadaPor',quem)))
    on conflict (col,id) do update set data=excluded.data, atualizado_em=now();
    update app.docs set data = data || jsonb_strip_nulls(jsonb_build_object('estado','validada','nota',n,'por',quem,'analisada_em',now())), atualizado_em=now() where col='notas_pend' and id=p.id;
  else
    update app.docs set data = data || jsonb_build_object('estado','recusada','por',quem,'analisada_em',now()), atualizado_em=now() where col='notas_pend' and id=p.id;
  end if;
  return jsonb_build_object('ok', true);
end
$function$;
