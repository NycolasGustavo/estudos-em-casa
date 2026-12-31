# Formato de prova

Cada prova é um JSON gravado em `app.provas.conteudo` no Supabase. O gabarito fica no banco e nunca vai para a tela da aluna: a função `public.api` remove `correta`, `aceitas`, `criterio`, `explicacao` e `tolerancia` antes de enviar a prova.

```json
{
  "id": "2026-10-20-mat-divisao",        // único; sugestão: data-matéria-tema
  "titulo": "Divisão com resto",
  "materia": "Matemática",               // Português, Matemática, PLE, Inglês, Disciplinar, Artes, Informática, Educação Física
  "tipo": "prova",                       // prova | simulado | atividade | reforco
  "criadaEm": "2026-10-20",
  "liberarEm": "2026-10-21",             // opcional: só aparece a partir desta data
  "prazo": "2026-10-23",                 // opcional
  "minutos": 40,                         // tempo sugerido
  "tentativas": 1,                       // opcional (padrão 1)
  "arquivada": false,                    // opcional: some da lista dela
  "instrucoes": "…", "dica": "…",
  "blocos": [
    {
      "titulo": "Parte 1",               // opcional
      "lead": "Leia o texto para responder às questões 1 a 3.",
      "texto": { … },                    // opcional; ver tipos abaixo (pode ser uma lista)
      "questoes": [ … ]
    }
  ]
}
```

## Tipos de texto de apoio

| tipo | campos |
|---|---|
| `prosa` (padrão) | `titulo`, `paragrafos[]` (parágrafo começando com `**` sai em negrito), `credito` |
| `poema` | `titulo`, `estrofes[[versos]]`, `credito` |
| `cartaz` | `linhas[{t, estilo: grande \| destaque}]` |
| `tirinha` | `personagens[a, b]` (vovo, menino, menina, adulto), `quadros[{fala, quem: 0\|1, objeto}]` |
| `imagem` | `svg` (SVG em texto) |
| `html` | `html` (conteúdo livre) |

## Tipos de questão

Todas aceitam `enunciado`, `habilidade`, `assunto`, `bncc`, `pontos` (padrão 1), `explicacao` (aparece na revisão), `apoio` (texto de apoio só da questão) e `falar` + `lang` (mostra o botão Ouvir; `lang: "en-US"` para inglês).

O `ditado` compara o texto exato (sem diferenciar maiúsculas). **Colher de chá do til (desde 21/10):** em `ditado` e `curta`, a palavra certa escrita só sem o til (ã, õ) conta como certa, mas a resposta recebe o comentário "Faltou o til. O certo é: …", que aparece no resultado, na revisão e no caderno de erros. Outros acentos continuam valendo; para aceitá-los, use `curta` com `ignorarAcentos: true`. **Número escrito em frase (desde 22/10):** em `numero`, se a resposta não for só o número, vale o último número escrito ("Tem 33 alunos", "128 - 95 = 33"); conta como certa com o comentário "Resposta certa! Da próxima vez, escreva só o número". O "Faça junto" da lição segue a mesma regra e também aceita a falta do til.

Trava contra chute: em cada bloco, o botão de seguir só libera depois de 15 s por questão (20 s em prova e simulado; mude com `segundosPorQuestao`), e cada parte da lição pede 10 s. Atividade que não vale nota feita com 30 s ou menos por questão (contando a lição) volta uma vez para ela refazer. **Desde 22/10:** a nova tentativa só é liberada se, além de rápida (≤ 30 s por questão), a nota ficar abaixo de 8. Rápida com nota boa vale normalmente; o painel continua marcando com ⚡.

| tipo | correção | campos |
|---|---|---|
| `mc` | automática | `opcoes[]`, `correta` (letra) |
| `numero` | automática | `correta` (número), `tolerancia`, `unidade` |
| `curta` | automática | `aceitas[]`, `ignorarAcentos` |
| `aberta` | adulto corrige no site | `criterio`, `linhas` |

A `habilidade` é o que alimenta o mapa de habilidades. Use sempre o mesmo nome para a mesma habilidade.

## Atividades com lição (`licao`)

Antes das questões, uma atividade pode ter uma lição em partes (`licao: [...]`). Cada parte tem `tipo` e `titulo`, e pode ter `paragrafos`, `html` (visual) e `destaque`. Todas as partes, menos o jogo, têm botão **Ouvir** (voz do navegador; `lang: "en-US"` para inglês). As questões finais (`blocos`) nunca têm áudio, exceto o ditado.

| tipo | campos | o que faz |
|---|---|---|
| `explica` | paragrafos, html, destaque | explicação |
| `exemplo` | enunciado, passos[] | exemplo resolvido, um passo por clique |
| `blocos` | numero | peças de centena/dezena/unidade para trocar (empresta um) |
| `fracao` | partes | barra para pintar frações |
| `pratica` | questoes[{enunciado, opcoes, correta:"A"} ou {enunciado, resposta:[...]}, dica, explicacao, falar?, lang?] | "fazer junto" com correção na hora |
| `jogo` | questoes[{p, opcoes, correta: índice}], segundos, instrucao | desafio cronometrado |
| `cartoes` | cartoes[{frente, verso}] | flashcards: vira o cartão, "Eu sabia!" ou "Ainda não" (volta para o fim do monte) |

Questão `ditado` (nos blocos): `{tipo:"ditado", falar:"palavra", correta:"palavra"}`.

`tipo` da prova: `atividade`, `revisao`, `aquecimento`, `reforco` (não valem nota) e `simulado`, `prova` (valem nota e entram no boletim).

## Plano do dia (`app.docs`, col `plano`, id = data)

```json
{"data":"2026-10-16","minutos":45,"itens":[
  {"id":"2026-10-16-tabuada","momento":"aquecimento","titulo":"Tabuada relâmpago","minutos":5,"acao":"tabuada"},
  {"id":"<id da prova>","momento":"frio|quente|missao|prova|simulado|extra","titulo":"...","minutos":10,"provaId":"<id da prova>"},
  {"id":"2026-10-16-gravar","momento":"extra","titulo":"Gravar a leitura","acao":"gravar","texto":"texto para ler"},
  {"id":"2026-10-16-livro","momento":"livro","titulo":"Ler o meu livro","acao":"livro"}]}
```
Momentos: aquecimento, frio, quente, missao, video, ingles, recuperacao, prova, simulado, extra, livro, meensina.

**Tabuada da semana:** o item `acao:"tabuada"` aceita `foco` (a tabuada da semana: 14 das 20 contas são dela), `revisar` (tabuadas já vistas para as outras 6 contas, ex. `[2,3,4,5]`) e `dica` (aparece na tela inicial). O resultado grava `tabuadaFoco` em `medicoes`. Sem `foco`, as contas são sorteadas como antes. Sequência combinada: 6 (22 a 30/10), 7 (3 a 6/11), 8, 9.

**Me ensina:** item `{"id":"AAAA-MM-DD-meensina","acao":"meensina","momento":"meensina","titulo":"Me ensina","minutos":10}` no fim do plano de cada dia de aula, e no documento do plano o campo `meEnsina: [{p, r}]` com a pergunta armadilha do dia e a resposta. A aluna vê "Um adulto marca à tarde" e não consegue marcar sozinha (a API recusa). O adulto marca no visto do café da tarde (linha "Me ensina"), onde aparece a pergunta do dia; ao salvar o dia, o item fica feito. O item não conta nos minutos da manhã, na tigela da Sol nem na ofensiva.
```
```
Aula em vídeo no plano: `{"id":"2026-10-22-video-<yt>","momento":"video","acao":"video","yt":"<id de 11 letras do YouTube>","titulo":"Aula: ...","minutos":8,"materia":"Matemática","descricao":"..."}`. Ela assiste dentro do app (player sem links para o YouTube) e o item fica feito quando ela vê 80% do vídeo; pular partes não conta.

Item com `provaId` fica feito quando ela entrega a prova. Os outros, quando ela marca (ou termina a tabuada / envia a gravação).

## Caderno de erros

Toda questão de correção automática (mc, numero, curta, ditado) que ela errar entra em `app.erros` sozinha (gatilho em `app.respostas`). Volta em 1, 3, 7 e 21 dias; errou, volta no dia seguinte; 4 acertos seguidos e sai do caderno. Em "Hoje" aparece o item "Revisar meus erros" quando há questões do dia. Por isso, escreva `explicacao` nas questões: ela aparece na revisão.

## Café da tarde (visto do dia)

Documento em `app.docs` col `dias`, id = data: `{data, cor, folga, itens:{caderno,sala,deveres,agenda,aula,estudo,ontem}, devendo:[lembretes], deveres:[textos], escondeu, branco, estrelas, obs, combinado, notasEscola, quem}`. A cor é automática: tudo feito = verde, 1–2 faltando = amarelo, 3+ = vermelho, escondeu exercício em branco = preto. `devendo` e `deveres` aparecem para ela no dia seguinte.

## Aulas em vídeo (`app.docs`, col `videos`, id = id do YouTube)

`{titulo, canal, materia, assunto, minutos, ordem, porque, oculto?}`. Aparecem na aba **Aprender** do app, agrupadas por matéria. Antes de cadastrar, confira que o vídeo permite incorporação (`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=<id>&format=json` responde 200). O player usa o host youtube.com (o youtube-nocookie devolve erro 150 nesses vídeos). Vídeos monetizados podem mostrar propaganda antes da aula.
O quanto ela assistiu fica em col `assistidos` (id = id do vídeo): `{pct, duracao, vistos, posicao, data, vezes}`.

## Funções executivas (desde 22/10/2026)

Objetivo: exercitar atenção, planejamento e memória. Plano completo em `claude/funcoes-executivas-plano.md` no projeto.

- **`pense` nas questões de problema:** `{"correta": "comparar" | ["tirar","comparar"], "conta": true, "dica": "..."}`. Tipos: `juntar`, `tirar`, `comparar`, `repartir`, `vezes` (ou `opcoes` própria). As alternativas só aparecem depois que ela acerta o tipo (conferido no servidor, `api('conferir', {modo:'pense'})`) e escreve a conta, se `conta: true`. `sem_gabarito` esconde `pense.correta`. Vale em treinos e provas. Use em todo problema com enunciado; não use em cálculo puro nem em Português.
  - **`pense.tipo: "medida"`** (perímetro ou área): opções `perimetro` ("a volta") e `area` ("o de dentro"). `conta: true` quando há medidas para somar/multiplicar; `false` em figuras de quadradinhos.
  - **`pense.tipo: "classe"`** (substantivo ou adjetivo, Português): `{"tipo":"classe","palavra":"azul","opcoes":["sim","nao"],"correta":"sim"}`. Pergunta "dá para dizer *muito azul*?"; depois mostra a regra (dá → adjetivo; não dá → substantivo). Uma palavra por questão, opções `["substantivo (é nome)","adjetivo (diz como é)"]`. **Até nova ordem, não fazer múltipla escolha de substantivo/adjetivo sem este pense.**
- **Realce automático** no enunciado (treino, prova e caderno): "não", "a mais", "a menos", "diferença", "quanto falta", "mais que", "menos que".
- **Caderno de erros:** no máximo 8 por dia, até 3 por habilidade, agrupados, com a regra curta antes do primeiro cartão do grupo (`REGRAS` em `app.js`). Cada cartão mostra, quando existe, uma **questão diferente da mesma habilidade** (já liberada; evita questões que dependem de figura da lição); a correção usa a questão mostrada. Habilidades dominadas podem ser arquivadas (`app.erros.arquivado = true`, conta à parte de "vencidos").
- **Treinos** (tudo que não é `prova`/`simulado`): uma questão por tela, botão **Conferir** (`api('conferir')`), retorno imediato. A **primeira** resposta conferida é a que vale nota; a segunda tentativa só ensina. A explicação aparece depois da 2ª tentativa. Provas continuam com todas as questões na tela e sem retorno.
  - **Depois do 1º erro (desde 03/11):** o servidor não devolve a explicação (`conferir` recebe `n`; explicação só se acertou ou `n >= 2`) e devolve `dica` de `app.dica_erro(q, resposta)`: `q.dica` se existir; em divisão (`habilidade ~ divis`, enunciado `A ÷ B`) faz a **prova real com a resposta dela** ("282 × 8 = 2.256. Era para dar 1.056"); senão, dica genérica por tipo. O app mostra a dica + a regra da habilidade (`REGRAS`). O "Conferir de novo" fica travado **20 s**; a mesma resposta é aceita e conta como erro (decisão do Nycolas: ela precisa perceber sozinha que não é a certa). "Próxima" fica livre.
  - `__raciocinio[q].seg` = segundos entre um envio e o reenvio. O painel (Ver respostas) marca **"repetiu a mesma resposta errada"** e **"reenviou em menos de 20 s"**.
- **Caderno de erros e a mesma questão:** o erro volta no dia seguinte como **variante** (outra questão da mesma habilidade). Na **etapa 1** (depois de acertar a variante, cerca de 4 dias depois do erro), volta a **questão original**, com os mesmos números. Nas etapas 2 e 3, variantes de novo. Errou: volta à etapa 0.
- **Entrega:** checklist de 3 itens obrigatório. A entrega envia `__raciocinio` (por questão: tipo escolhido, acertou de primeira, conta, tentativas), `__adulto` (marcou "estou com um adulto") e `__checklist`. O raciocínio fica em `app.respostas.raciocinio` e aparece no painel em "Ver respostas".
- **Itens de plano:** `acao: "pausa"` (5 min, os itens seguintes ficam travados até a pausa terminar; entra depois de ~30 min de estudo) e `acao: "pare"` (jogo Pare! de ir/não ir, 3 min, logo depois da tabuada; nível sobe sozinho; grava em `jogos`).
- **Estrelas de foco** (`docs` col `estrelas`, dadas só pelo servidor): +1 pense certo de primeira, +1 conta mostrada, +1 checklist, +2 feito com calma (sem cair na trava), +2 caderno de erros do dia, +1 jogo Pare!. Troca: preço em estrelas na recompensa (visto do café da tarde); o adulto desconta no painel.
- **Termômetro** (`humor`, um por dia): carinha + energia ao abrir "Hoje". Triste ou irritada abre 1 minuto de respiração guiada.
- **Me ensina gravado:** `#/ensina?item=...` usa o gravador (tipo `meensina`); o adulto assiste em Plano › Gravações.
- **Painel › Foco e autocontrole:** `app.fe_resumo()` por semana.

## Escada (domínio + rodadas) — nov/2026
- `conteudo.dominio` (ex.: 8): a atividade só conta como **feita** quando a melhor nota ≥ domínio, ou quando acabam as tentativas (`provas.tentativas`, ex.: 3).
- `conteudo.rodadas`: lista de `blocos` alternativos. 1ª tentativa usa `blocos`; a 2ª usa `rodadas[0]`; a 3ª `rodadas[1]` (`app.conteudo_da_vez`). IDs de questão diferentes por rodada (a1…, b1…, c1…). `questao_completa` procura em todas.
- Item de plano com `requer: "<provaId>"`: fica trancado até a prova exigida estar feita (domínio atingido).
- `momento: "escada"` = "Escada da divisão · reforço". Gerador no servidor: `app.montar_escada(pid, nivel, nome, dia, dica, pares int[38])` (18 contas + 1 exemplo; explicações por `app.passos_div`).
- Tabuada: `#/tabuada/livre-N` é treino extra (não salva nem conta como o do dia); aparece no fim da tabuada do dia.

## Personagens: Sol e mini Isabella (desde 09/11)
- `isaSVG(humor, tam)` desenha a mini Isabella (rabo de cavalo, óculos redondos dourados, camisa do uniforme). Humores: `feliz`, `oi`, `dica`, `pensando`, `torcendo`, `preocupada`.
- Ela ajuda nas tarefas: balão na lição (`renderSecao`), dica no 1º erro (`fbConf`), comemoração no acerto, regra no caderno.
- Boas-vindas: se o último estudo foi há 3 dias ou mais, a Isabella dá boas-vindas e a Sol fica feliz (`falaIsa`, `humorSol`).
- Valores: `VALORES` em `app.js`, por momento: `papo` (cartão da Sol, conversa do dia), `intro`/`introProva` (antes de começar), `entrega` (checklist), `alta`/`media`/`baixa`/`rapido` (resultado), `pausa`, `ensina`, `erros`, `tabuada`. Uma fala por dia por momento (`sorteioDia`), com botão Ouvir. Temas: por que estudar, atenção, pensar devagar, respeito aos pais e à professora, honestidade, responsabilidade, gratidão, persistência, calma, pedir ajuda.

## Conversa da escola (desde 09/11)
- Item virtual `acao:"conversa"` (`itensDoDia`): todo dia de aula (seg a sex) com plano, a partir de 09/11, antes do "Me ensina". Abre às 17h (`ABRE_CONVERSA`; o servidor também recusa antes das 17h). Não conta para a ofensiva nem para a tigela (`foraManha`); dá 2 estrelas.
- Tela `#/conversa/<item>`: uma pergunta por vez, lida em voz alta; 10 s para pensar; até 60 s falando (reconhecimento de voz do Chrome, `pt-BR`); depois ela confere e corrige o texto. Uma pergunta de acompanhamento por resposta (máx. 3): resposta curta, prova ou dever sem data, "não entendi". Sem microfone ou fora do Chrome, ela escreve.
- Perguntas: `conversa_perguntas/<data>` (`{perguntas:[{pergunta, materia, tipo}], motivo}`), preparadas pela rotina das 18h; sem elas, roteiro pela grade de aulas (`AULAS`).
- Guarda só o texto: `conversas/<data>` com `respostas:[{pergunta, materia, tipo, texto, segundos, palavras, falou, refez, seguimento}]`, `duracao`, `voz`. Refeita: a anterior fica em `anterior`. A rotina acrescenta `analise:{resumo, conteudos[], duvidas[], agenda[], observacoes}`.
- O "Me ensina" deixou de pedir a explicação da aula (fica na conversa).
- Painel: aba Conversas.

## Modo Férias (09/12/2026 a 29/01/2027)
Plano "Férias em jogo": 30 min por dia, de segunda a sexta, em ilhas semanais. Pausa de 24/12 a 03/01 com a ofensiva congelada.

- **Configuração:** `app.docs` col `ferias`, id `2026-2027`:
  `{inicio, fim, semConversa, estrelasLigadas, estrelas:{fasePerfeita, bau, chefao, grandeChefao}, pausas:[{de, ate, nome}], missoes:[{id, titulo, meta}], ilhas:[{id, nome, emoji, de, ate, habilidades[], chefaoProvaId}]}`.
  `habilidades: ["*"]` = todas (Grande Chefão). Vai para a tela dela em `inicioAluna.ferias` e para o painel em `docs`.
- **Plano do dia de férias:** documento do plano com `"ilha": "<id>"`. Momentos novos: `fase1` (Matemática), `fase2` (Português ou Inglês), `revanche`, `bau`, `chefao`.
  Modelo: aquecimento (tabuada ou `pare`, 3 min) → `fase1` (~10 min) → `fase2` (~8 min) → Revanche (5 min) → baú (2 min) → Me ensina opcional.
  - **Revanche:** o app troca o "Revisar meus erros" por "Revanche" depois das fases. `api('errosHoje', {habilidades, limite: 5})` usa `app.erros_revanche`: só os erros devidos das habilidades da ilha atual e das anteriores; sem nenhum, o caderno normal.
  - **Baú:** item virtual (`acao: "bau"`), abre em `#/bau/<data>` quando todos os itens do plano (menos os da tarde) estão feitos. Mostra uma frase, as estrelas de estudo do dia e as 3 missões (`inicioAluna.feriasHoje`: `acertos1`, `pense`; "ouvir" conta no aparelho quando ela aperta um botão Ouvir). Não conta para a ofensiva nem para a tigela.
  - **Conversa da escola:** não aparece nos dias de férias com `semConversa: true`.
- **Ofensiva:** dias dentro de `pausas` são neutros (não acendem nem apagam a chama), no app e no painel.
- **Mapa das ilhas:** `#/ilhas` (cartão "Férias em jogo" no Hoje). Parada acesa = dia completo; medalha = chefão com nota ≥ domínio.
- **Atividades de férias:** `conteudo.ferias = true` e `conteudo.ilha`. Chefão: `conteudo.chefao = "ilha"` ou `"grande"`, com `dominio: 8` e 3 rodadas.
- **Estrelas bônus (só o servidor, em `app.banco_creditos`, com `estrelasLigadas: true`):** fase perfeita (1ª tentativa de atividade de férias com nota 10) +1; baú (todos os itens do plano de férias feitos até o dia) +3; chefão vencido +10; Grande Chefão +30. Valores em `ferias.estrelas`.
- Migration: `supabase/migrations/20261208_ferias.sql`. Teste: `HOJE=2026-12-10 LUMI_APRESENTOU=1 node teste/server.js` e `node teste/e2e-ferias.js`.
- **Me ensina nas férias não é opcional:** o dia só acende a chama com o Me ensina feito (a pergunta 💛 aceita "Prefiro não falar hoje").

## Coração da Isa (registro emocional e "segundo cérebro" do Lumi)
Combinados: responder é sempre opcional, não vale estrela, nunca vira bronca e ela sabe que os adultos leem. No máximo uma pergunta 💛 por dia.
- **Termômetro:** depois da carinha e da energia, o app pergunta "Quer me contar o motivo?" com chips (família, amigos, brincadeira, a Lua, sono, corpo, saudade, medo, estudos, outra coisa) e um campo de texto. Tem "Agora não". Ação `humorMotivo` {motivos[], texto} ou {agoraNao:true}; grava em `humor` (`motivos`, `motivoTexto`, `motivoVisto`, `agoraNao`).
- **Pergunta 💛 do Me ensina:** item de `meEnsina` cujo `p` começa com 💛 (ou `tipo: "coracao"`). Nas férias o Me ensina usa as perguntas do plano (explicar o jogo, com nota; depois a 💛, sem nota). O `r` é o guia para o adulto, não gabarito. A função `avaliar-meensina` (modo `coracao`, modelo `MODELO_CORACAO`, padrão Sonnet) devolve um acolhimento de 1 a 2 frases e grava em `emocional/<dia>.coracao` {fala, pulou, tom, temas, paraAdultos}; fato duradouro vira memória do Lumi (`lumi_memoria`, categoria `sentimentos`); sinal sério vira aviso (`lumi_alertas`, `fonte: "coracao"`).
- **Registro dos adultos (painel, aba "Como ela está"):** `emocional/<dia>` com `adulto` {contou, tags[], quem, em} e `eventos` [{texto, quem, em}]. A aba mostra avisos por regra (3 de 5 termômetros tristes/irritados; "cansada" 4 de 7; 3 respostas 💛 difíceis em 7 dias; mesmo motivo em 3 dias difíceis em 14; 3 "prefiro não falar" seguidos; aviso do Lumi), linha do tempo de 30 dias, temas e a memória emocional do Lumi.
- **Lumi:** `ia_contexto_lumi` traz `coracao` (14 dias: termômetro e motivos, resposta 💛, o que os adultos anotaram, acontecimentos). A persona usa isso com delicadeza: nunca cita o que os adultos anotaram, não faz interrogatório, nunca promete segredo, guarda o que é duradouro em `sentimentos` e avisa os adultos quando algo se repete ou é sério.
- **Banco de perguntas 💛 (rodízio, leves → fundas):** melhor e pior parte do dia; o dia como um tempo (sol, nublado, chuva, tempestade); quem fez sorrir / quem chateou; algo ocupando a cabeça; uma hora em que se sentiu sozinha; algo que queria diferente em casa; do que sente saudade; o que mudaria na semana.
- Migration: `supabase/migrations/20261208_coracao.sql`. Teste: `HOJE=$(date +%F) LUMI_APRESENTOU=1 node teste/server.js` e `node teste/e2e-coracao.js`.

## Vida 2027 (desde 31/12/2026)
- **Tela Hoje** (`docs/vida.js`): usa `app.docs` col `rotina`, id `vida`: `{inicio, aulasDe, conversaHora, clima:{lat,lon}, grade, modelos:{ferias:[…], aula:[…]}}`. Momento: `{id, hora, titulo, tipo: Escola|Estudo|Casa, dias?, estudo?, itens:[{id, titulo, dias?}]}`; até 6 por dia e 5 itens cada. Item feito: `<data>-r-<id>`. O id não muda quando o título muda, porque é ele que dá as estrelas da casa.
- **Semana de estudo:** plano com `aprovado: false` só mostra a ela os itens com `validado: true` (tabuada e revisão de erros). As provas entram com `arquivada: true` e `aguardaAprovacao: true` (coluna e conteúdo); aprovar a semana no painel libera sozinho.
- **Metas dela:** col `metas_isa`, tipos `notas`, `contagem` (marca `<data>-meta-<id>`) e `livros`.
- **Calendário:** col `eventos` (`soAdultos: true` nunca chega a ela). **Cor da semana:** col `semanas`, id = segunda-feira.
- **Ocorrências:** col `ocorrencias`, só acrescenta complementos (o banco recusa alterar ou apagar) e nunca sai na API dela.
- **Perfil para a IA:** fica só no banco (`app.config`, chave `perfil_ia`), nunca no código.
