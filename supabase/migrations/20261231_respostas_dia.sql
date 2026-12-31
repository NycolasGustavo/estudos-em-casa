-- Painel dos adultos: acerto por dia, matéria e habilidade, para comparar o período escolhido com o anterior.
-- Só leitura e só na resposta de painel_adulto() (exige PIN de adulto). Não muda o que a aluna recebe.
create or replace function app.respostas_dia()
returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('data', to_char(x.data, 'YYYY-MM-DD'), 'materia', x.materia, 'habilidade', x.habilidade,
           'certas', x.certas, 'total', x.total) order by x.data), '[]'::jsonb)
  from (select r.data, r.materia, r.habilidade, sum(r.pontos) as certas, sum(r.max) as total
          from app.respostas r
         where r.status = 'corrigida' and coalesce(r.habilidade, '') <> '' and r.max > 0
         group by 1, 2, 3) x;
$$;
revoke all on function app.respostas_dia() from public, anon, authenticated;

create or replace function app.painel_adulto()
returns jsonb language plpgsql stable set search_path to '' as $function$
begin
  return jsonb_build_object(
    'aluna', coalesce(app.cfg('aluna_nome'),''),
    'provas', coalesce((select jsonb_agg(app.meta_prova(p) || jsonb_build_object('feitas', (select count(*) from app.tentativas t where t.prova_id = p.id),
        'permitidas', app.permitidas(p.id), 'arquivada', p.arquivada) order by p.criada_em desc) from app.provas p), '[]'::jsonb),
    'tentativas', coalesce((select jsonb_agg(app.resumo_tentativa(t) order by t.fim desc) from app.tentativas t), '[]'::jsonb),
    'habilidades', app.habilidades(),
    'respostasDia', app.respostas_dia(),
    'pendentesCorrecao', coalesce((select jsonb_agg(jsonb_build_object('tentativaId', r.tentativa_id, 'provaId', r.prova_id, 'questaoId', r.questao_id,
        'numero', r.numero, 'materia', r.materia, 'habilidade', r.habilidade, 'resposta', r.resposta, 'max', r.max, 'data', to_char(r.data,'YYYY-MM-DD'),
        'enunciado', coalesce(q->>'enunciado',''), 'criterio', coalesce(q->>'criterio','')) order by r.data)
       from app.respostas r join app.provas p on p.id = r.prova_id
       left join lateral (select qq as q from jsonb_array_elements(p.conteudo->'blocos') b, jsonb_array_elements(b->'questoes') qq where qq->>'id' = r.questao_id limit 1) x on true
       where r.status = 'pendente'), '[]'::jsonb),
    'notas', app.notas_json(), 'livros', app.livros_json(), 'diario', app.diario_json(140),
    'metas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'periodo', periodo, 'area', area, 'texto', texto, 'feito', feito) order by periodo desc, ordem, id) from app.metas), '[]'::jsonb),
    'metaLivros', app.meta_livros());
end $function$;
