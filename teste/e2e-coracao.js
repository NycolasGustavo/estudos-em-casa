// Coração da Isa: motivo do termômetro, Me ensina das férias (jogo + pergunta 💛) e a aba "Como ela está" do painel.
// Rodar com: HOJE=$(date +%F) LUMI_APRESENTOU=1 node teste/server.js  (o painel usa a data do navegador: HOJE tem de ser hoje)  (em outro terminal: node teste/e2e-coracao.js)
const { chromium } = require('playwright');
const U = 'http://localhost:8787/';
const dia = n => { const d = new Date(Date.now() + n * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const H = dia(0);
(async () => {
  const b = await chromium.launch(); const errs = []; const falhas = [];
  const confere = (ok, msg) => { if (!ok) falhas.push(msg); console.log(ok ? 'ok  ' : 'FALHOU', msg); };
  const nova = async (vp = { width: 1366, height: 900 }) => {
    const p = await b.newPage({ viewport: vp }); p.on('pageerror', e => errs.push(e.message));
    // sem voz no teste: ela escreve
    await p.addInitScript(() => { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
    return p;
  };
  const pin = async (p, v) => { await p.goto(U); await p.waitForSelector('.pad'); for (const k of v) await p.click(`.pad button[data-k="${k}"]`); await p.click('.pad button[data-k="OK"]'); };
  const apiAdulto = (p, acao, dados) => p.evaluate(([acao, dados]) => { const tok = JSON.parse(localStorage.getItem('estudos-sessao')).token;
    return fetch('/rest/v1/rpc/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, dados: Object.assign({ token: tok }, dados) }) }).then(r => r.json()); }, [acao, dados]);

  let p = await nova(); await pin(p, '9999'); await p.waitForURL(/painel/);
  await apiAdulto(p, 'gravarDoc', { col: 'ferias', id: '2026-2027', data: { inicio: '2026-12-08', fim: '2027-01-29', semConversa: true, pausas: [], missoes: [],
    ilhas: [{ id: 'largada', nome: 'Ilha da Largada', emoji: '🚩', de: '2026-12-08', ate: '2026-12-11', habilidades: ['Plural'] }] } });
  await apiAdulto(p, 'gravarDoc', { col: 'plano', id: H, data: { data: H, ilha: 'largada', itens: [
    { id: H + '-f1', titulo: 'Cerca e Tapete', minutos: 12, momento: 'fase1' },
    { id: H + '-meensina', acao: 'meensina', titulo: 'Me ensina · à tarde, com um adulto', minutos: 5, momento: 'meensina' }],
    meEnsina: [{ p: 'Quantos metros tem 3 km? Por quê?', r: '3.000 m' }, { p: '💛 Qual foi a melhor parte do seu dia hoje?', r: 'Escute até o fim.' }] } });
  // dias anteriores difíceis, para a regra de aviso
  for (const d of [dia(-1), dia(-2)]) await apiAdulto(p, 'gravarDoc', { col: 'humor', id: d, data: { data: d, humor: 'triste', energia: 'cansada', motivos: ['saudade'], motivoVisto: true } });
  await p.close();

  // 1) termômetro + motivo
  p = await nova(); await pin(p, '1111'); await p.waitForSelector('.humor-op');
  await p.click('[data-humor="triste"]'); await p.click('[data-energia="cansada"]');
  await p.waitForSelector('#resp-pular'); await p.click('#resp-pular');
  await p.waitForSelector('#motivo-c'); confere(/motivo/.test(await p.textContent('#motivo-c')), 'depois do termômetro pergunta o motivo (opcional)');
  confere(!!(await p.$('[data-motivo-fim="nao"]')), 'tem o botão "Agora não"');
  await p.click('[data-motivo="saudade"]'); await p.fill('#motivo-txt', 'minha prima foi embora');
  await p.click('[data-motivo-fim="ok"]'); await p.waitForSelector('#motivo-c', { state: 'detached' });
  confere(true, 'motivo salvo e o cartão some');
  await p.screenshot({ path: 'teste/co-hoje.png', fullPage: true });

  // 2) Me ensina das férias: explicar o jogo (nota) e a pergunta 💛 (sem nota)
  await p.goto(U + '#/meensina/' + H + '-meensina'); await p.waitForSelector('#me-ir');
  confere(/ensinar o jogo do dia/.test(await p.textContent('#app')) && !/aprendeu na aula/.test(await p.textContent('#app')), 'nas férias não pergunta da aula');
  await p.click('#me-ir'); await p.click('#me-pular'); await p.waitForSelector('#cv-edit', { timeout: 15000 });
  await p.fill('#cv-edit', 'São 3000 metros porque cada quilômetro tem mil metros'); await p.click('#me-enviar');
  await p.waitForSelector('#me-prox'); await p.click('#me-prox');
  await p.waitForSelector('#me-pular'); confere(/Do coração/.test(await p.textContent('#app')), 'segunda pergunta é a do coração 💛');
  await p.click('#me-pular'); await p.waitForSelector('#cv-edit', { timeout: 15000 });
  confere(/Prefiro não falar hoje/.test(await p.textContent('#app')), 'tem "Prefiro não falar hoje" no lugar de "Não sei"');
  await p.fill('#cv-edit', 'A melhor parte foi brincar com a Lua'); await p.click('#me-enviar');
  await p.waitForSelector('#me-prox'); confere(/Guardado com carinho/.test(await p.textContent('#app')) && !/de 10/.test(await p.textContent('#me-corpo')), 'coração sem nota e com aviso de que os adultos leem');
  await p.click('#me-prox'); await p.waitForSelector('a.btn[href="#/hoje"]');
  confere(/Obrigado por contar/.test(await p.textContent('#app')), 'fim mostra o agradecimento');
  const me = await p.evaluate(() => fetch('/__me').then(r => r.json()));
  confere(me.chamadas.some(c => c.modo === 'plano' && c.n === 0) && me.chamadas.some(c => c.modo === 'coracao' && c.n === 1), 'manda modo plano para o jogo e coracao para a 💛');
  await p.screenshot({ path: 'teste/co-meensina.png', fullPage: true });
  await p.close();

  // 3) painel: Como ela está
  p = await nova(); await pin(p, '9999'); await p.waitForURL(/painel/); await p.waitForFunction(() => /sincronizados/.test(document.getElementById('status').textContent));
  await p.click('[data-tab="coracao"]'); await p.waitForSelector('#co-linha table');
  const linha = await p.textContent('#co-linha');
  confere(/brincar com a Lua/.test(linha) && /prima foi embora/.test(linha) && /saudade/.test(linha), 'linha do tempo junta termômetro, motivo e 💛');
  confere(/triste ou irritada em 3/.test(await p.textContent('#co-alertas')), 'aviso: 3 dias tristes');
  confere(/saudade/.test(await p.textContent('#co-alertas')), 'aviso: mesmo motivo repetido');
  confere(await p.isVisible('#b-cor'), 'aba mostra o contador de avisos');
  await p.fill('#co-contou', 'Contou que sente falta da prima'); await p.click('[data-co-tag="saudade"]');
  await p.fill('#co-ev', 'Prima voltou para casa'); await p.click('#co-ev-add'); await p.click('#co-form [type=submit]');
  await p.waitForFunction(() => /sente falta da prima/.test(document.getElementById('co-linha').textContent));
  confere(/Prima voltou para casa/.test(await p.textContent('#co-linha')), 'registro do adulto e acontecimento aparecem na linha do tempo');
  await p.screenshot({ path: 'teste/co-painel.png', fullPage: true });
  console.log('erros de página:', errs); await b.close();
  if (falhas.length || errs.length) process.exit(1);
})();
