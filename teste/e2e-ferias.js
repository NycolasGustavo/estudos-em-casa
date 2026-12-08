// Modo Férias: fases no plano, Revanche (caderno filtrado), baú do dia, mapa das ilhas e pausa sem conversa.
// Rodar com: HOJE=2026-12-10 node teste/server.js  (em outro terminal: node teste/e2e-ferias.js)
const { chromium } = require('playwright');
const U = 'http://localhost:8787/';
(async () => {
  const b = await chromium.launch(); const errs = []; const falhas = [];
  const confere = (ok, msg) => { if (!ok) falhas.push(msg); console.log(ok ? 'ok  ' : 'FALHOU', msg); };
  const nova = async (vp = { width: 1366, height: 900 }) => { const p = await b.newPage({ viewport: vp }); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); }); return p; };
  const pin = async (p, v) => { await p.goto(U); await p.waitForSelector('.pad'); for (const k of v) await p.click(`.pad button[data-k="${k}"]`); await p.click('.pad button[data-k="OK"]'); };
  // adulto grava a configuração e o plano do dia (como o Claude faz no banco)
  let p = await nova(); await pin(p, '9999'); await p.waitForURL(/painel/);
  await p.evaluate(async () => {
    const tok = JSON.parse(localStorage.getItem('estudos-sessao')).token;
    const api = (acao, dados) => fetch('/rest/v1/rpc/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, dados: Object.assign({ token: tok }, dados) }) }).then(r => r.json());
    const cfg = { inicio: '2026-12-09', fim: '2027-01-29', semConversa: true, pausas: [{ de: '2026-12-24', ate: '2027-01-03', nome: 'Pausa de Natal e Ano-Novo' }],
      missoes: [{ id: 'acertos1', titulo: 'Acertar 5 de primeira', meta: 5 }, { id: 'pense', titulo: 'Usar o pense em 3 problemas', meta: 3 }, { id: 'ouvir', titulo: 'Ouvir 1 explicação', meta: 1 }],
      ilhas: [{ id: 'largada', nome: 'Ilha da Largada', emoji: '🚩', de: '2026-12-09', ate: '2026-12-11', habilidades: ['Plural'], chefaoProvaId: null },
        { id: 'maquina', nome: 'Ilha da Máquina Maluca', emoji: '⚙️', de: '2026-12-14', ate: '2026-12-18', habilidades: ['Tempos verbais'], chefaoProvaId: '2026-12-18-chefao-maquina' },
        { id: 'construtor', nome: 'Ilha do Construtor', emoji: '🧱', de: '2027-01-04', ate: '2027-01-08', habilidades: [], chefaoProvaId: 'x' }] };
    await api('gravarDoc', { col: 'ferias', id: '2026-2027', data: cfg });
    await api('gravarDoc', { col: 'plano', id: '2026-12-10', data: { data: '2026-12-10', ilha: 'largada', minutos: 30, itens: [
      { id: '2026-12-10-f1', titulo: 'Cerca e Tapete', minutos: 12, momento: 'fase1' },
      { id: '2026-12-10-f2', titulo: 'Bingo dos Números', minutos: 8, momento: 'fase2' },
      { id: '2026-12-10-meensina', acao: 'meensina', titulo: 'Me ensina', minutos: 5, momento: 'meensina' }] } });
  });
  await p.close();
  // Isabella: Hoje
  p = await nova(); await pin(p, '1111'); await p.waitForSelector('.fe-card');
  const itens = await p.$$eval('#estudo-hoje .item', a => a.map(x => x.querySelector('.mom').textContent + ' | ' + x.querySelector('b').textContent));
  console.log(itens);
  confere(itens.some(t => /Fase 1/.test(t)) && itens.some(t => /Fase 2/.test(t)), 'fases 1 e 2 aparecem com o nome');
  confere(itens.some(t => /Revanche/.test(t)), 'Revanche no lugar de "Revisar meus erros"');
  confere(!itens.some(t => /escola hoje/.test(t)), 'sem a conversa da escola nas férias');
  const iBau = itens.findIndex(t => /Baú/.test(t)), iRev = itens.findIndex(t => /Revanche/.test(t)), iMe = itens.findIndex(t => /Me ensina/.test(t));
  confere(iRev < iBau && iBau < iMe, 'ordem: fases, Revanche, baú, Me ensina');
  confere(/Termine as fases/.test(await p.textContent('#estudo-hoje')), 'baú trancado antes das fases');
  await p.screenshot({ path: 'teste/fe-hoje.png', fullPage: true });
  // Revanche filtrada: só "Plural"
  await p.click('a[href="#/revisar?revanche=1"]'); await p.waitForSelector('.opts, .tab-card');
  const rv = await p.textContent('#app'); confere(/pão/.test(rv), 'Revanche mostra o erro de plural da ilha');
  await p.goto(U + '#/hoje'); await p.waitForSelector('[data-feito="2026-12-10-f1"]');
  await p.click('[data-feito="2026-12-10-f1"]'); await p.waitForSelector('[data-feito="2026-12-10-f2"]'); await p.click('[data-feito="2026-12-10-f2"]');
  await p.waitForSelector('a[href="#/bau/2026-12-10"]'); confere(true, 'baú abre depois das fases');
  await p.click('a[href="#/bau/2026-12-10"]'); await p.waitForSelector('#fe-abrir'); await p.click('#fe-abrir'); await p.waitForTimeout(900);
  confere(await p.isVisible('#fe-premio'), 'prêmio do baú aparece'); confere(await p.$$eval('.fe-missoes li', a => a.length) === 3, '3 missões do dia');
  await p.screenshot({ path: 'teste/fe-bau.png', fullPage: true });
  await p.goto(U + '#/ilhas'); await p.waitForSelector('.fe-ilha');
  confere((await p.$$('.fe-ilha')).length === 3 && !!(await p.$('.fe-pausa')), 'mapa: 3 ilhas e a pausa de Natal entre elas');
  confere(!!(await p.$('.fe-ilha.atual')), 'ilha atual marcada');
  await p.screenshot({ path: 'teste/fe-mapa.png', fullPage: true });
  await p.close();
  // celular
  p = await nova({ width: 390, height: 844 }); await pin(p, '1111'); await p.waitForSelector('.fe-card'); await p.goto(U + '#/ilhas'); await p.waitForSelector('.fe-ilha');
  await p.screenshot({ path: 'teste/fe-mapa-celular.png', fullPage: true });
  confere(await p.evaluate(() => document.documentElement.scrollWidth <= 390 + 1), 'mapa cabe no celular');
  await p.close();
  // painel dos adultos: cartão das férias na visão geral
  p = await nova(); await pin(p, '9999'); await p.waitForURL(/painel/); await p.waitForFunction(() => /sincronizados/.test(document.getElementById('status').textContent));
  await p.click('[data-tab="geral"]'); await p.waitForTimeout(400);
  confere(await p.isVisible('#g-ferias') && /Ilha da Largada/.test(await p.textContent('#g-ferias')), 'painel mostra as ilhas');
  await p.screenshot({ path: 'teste/fe-painel.png' });
  console.log('erros de página:', errs); await b.close();
  if (falhas.length || errs.length) process.exit(1);
})();
