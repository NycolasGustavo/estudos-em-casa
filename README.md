# Estudos em Casa

Provas, notas e acompanhamento de estudos em casa.

- `docs/`: o site (GitHub Pages). HTML, CSS e JS puros, sem build.
- Banco de dados: **Supabase** (projeto `estudos-em-casa`). Tabelas no esquema privado `app`, que não é exposto pela API.
  O site só conversa com uma função, `public.api(acao, dados)`, que confere o PIN/sessão de cada pessoa e faz a correção.
  O gabarito nunca vai para o navegador da aluna.
- `FORMATO-PROVA.md`: o formato das provas (gravadas na tabela `app.provas`, coluna `conteudo`).
- `teste/`: servidor local que imita a API do banco (e a função do Lumi) e testes de ponta a ponta do site.
- `supabase/functions/`: Edge Functions. `lumi` (o copiloto), `avaliar-meensina`, `analisar-conversa` e `gravacoes`.
  A chave do Claude fica só nos segredos do Supabase (`ANTHROPIC_API_KEY`); o modelo do Lumi vem de `MODELO_LUMI` (padrão `claude-haiku-5-5`).
- `supabase/snapshot/`: cópia das funções do banco usadas pelas Edge Functions de IA (só para versionar).

## Lumi, o copiloto de estudos

Uma esfera de luz no canto de todas as telas da Isabella (menos nas que já têm voz própria e nos jogos com tempo).
Ela toca na esfera e fala, ou escreve. O Lumi responde por voz com o que sabe do dia: plano, rotina, erros para revisar, humor,
notas recentes, deveres e o que lembra das conversas anteriores.

- **Na prova** (atividade que vale nota) ele só faz perguntas que ajudam a pensar, nunca dá a resposta, e a conversa fica marcada como "ajuda em prova".
- **Iniciativa moderada:** cumprimenta ao abrir o app, comemora quando ela termina algo da rotina, acolhe o humor e convida para a conversa das 17h.
  No máximo uma fala a cada 15 minutos, nunca durante prova nem no horário de silêncio.
- **Primeira vez:** uma apresentação guiada (`#/lumi-oi`) explica o que ele faz, testa o microfone e faz 4 perguntas que viram memória.
- **Adultos:** aba **Lumi** no painel com avisos (alertas), conversas por dia, o que ele lembra (dá para apagar) e ajustes. No login do adulto, nada do Lumi é gravado.
- **Obsidian:** na aba Lumi do painel, "Conectar pasta do cofre" grava as anotações dele em `Projects/Projeto LifeOS/Isa`, em notas ligadas a partir de `Isa.md`
  (`docs/obsidian.js`; só Chrome/Edge no computador). Vai do navegador direto para o disco e atualiza a cada abertura do painel; o que a pessoa escreve fora do trecho automático é preservado.
- Banco: coleções `lumi_conversas`, `lumi_memoria`, `lumi_alertas` e `lumi_config` em `app.docs`; funções `public.ia_contexto_lumi`, `public.ia_gravar_lumi` e `public.ia_lumi_apresentacao` (só a service role executa).
- **v2 (tutor):** escada de ajuda por questão (ler junto → imaginar → um passo → exemplo parecido com outros números → fazer junto → deixar para um adulto),
  só a questão em foco vai para a IA, avisos não se repetem e as falas dela ficam marcadas (entendeu, travou, chutou…).
- **Custo sob controle:** fala repetida ou vazia e curiosidade no meio de uma atividade são respondidas sem IA; curiosidades por dia, orçamento diário em dólares
  e o modelo da tutoria (Haiku ou Sonnet) ficam nos ajustes do painel. Cumprimentos, rotina e curiosidades usam sempre o Haiku.
- **Avaliação:** no painel, "O problema é o modelo ou o prompt?" roda 16 situações reais com prompt antigo/novo e Haiku/Sonnet, e um juiz dá nota.
- **Perfil de aprendizagem (SQL, sem IA):** `app.perfil_habilidade` (acerto recente x antigo, 1ª tentativa, tempo até responder, chutes, cartões)
  e `app.sinais_dia` (plano feito, foco no Pare, tabuada, humor, conversa, revisões, Lumi). Cada cartão revisado fica em `app.revisoes`, com o tempo.

Este repositório não guarda dados pessoais, PINs nem gabaritos: tudo isso fica no banco.

## Como as provas entram

O Claude grava a prova direto no banco, numa conversa:

```sql
insert into app.provas (id, conteudo) values ('2026-10-20-mat-divisao', '{ ...json da prova... }');
```

Um gatilho numera as questões e preenche título, matéria e datas a partir do JSON.

## Teste local

```
node teste/server.js            # http://localhost:8787  (PIN aluna 1111, adulto 9999)
NODE_PATH=$(npm root -g) node teste/e2e.js
NODE_PATH=$(npm root -g) node teste/e2e-lumi.js                 # Lumi: apresentação, esfera do canto, conversa
NODE_PATH=$(npm root -g) node teste/e2e-obsidian.js             # Obsidian: notas gravadas na pasta do cofre
node --experimental-strip-types --test teste/lumi-logica.test.mjs  # lógica do Lumi (sem rede)
```
