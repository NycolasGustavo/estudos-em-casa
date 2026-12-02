// Lumi copiloto: apresentação (onboarding), bolinha no canto, conversa por texto e por voz, ação de abrir e modo prova.
// Rodar: node teste/server.js  (em outro terminal; reinicie antes de cada rodada, o estado do Lumi fica na memória)  e  NODE_PATH=$(npm root -g) node teste/e2e-lumi.js
// A voz do navegador é trocada por versões falsas: a fala termina na hora e o "microfone" ouve "oi Lumi".
const { chromium } = require('playwright');
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
const lumi = async p => (await p.request.get('http://localhost:8787/__lumi')).json();
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 }); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    const falso = { speaking: false, pending: false, paused: false, getVoices: () => [], addEventListener() { }, cancel() { }, pause() { }, resume() { },
      speak(u) { window.__falas = (window.__falas || []).concat(u.text); setTimeout(() => { if (u.onboundary) u.onboundary({}); if (u.onend) u.onend({}); }, 30); } };
    Object.defineProperty(window, 'speechSynthesis', { value: falso, configurable: true });
    class SR { start() { setTimeout(() => { const r = [{ transcript: 'oi Lumi' }]; r.isFinal = true; if (this.onresult) this.onresult({ resultIndex: 0, results: [r] }); setTimeout(() => { if (this.onend) this.onend(); }, 50); }, 120); } stop() { } abort() { } }
    window.webkitSpeechRecognition = SR; window.SpeechRecognition = SR;
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('sem microfone no teste'));
  });
  const pin = async v => { await p.waitForSelector('.pad'); for (const k of v) await p.click(`.pad button[data-k="${k}"]`); await p.click('.pad button[data-k="OK"]'); };
  await p.goto('http://localhost:8787/'); await pin('1111');

  // 1. primeira vez: vai para a apresentação
  await p.waitForURL(/#\/lumi-oi/, { timeout: 8000 });
  ok(await p.isVisible('.lo .orbe canvas'), 'apresentação abre com a esfera');
  ok(await p.isHidden('#lumi-dock'), 'bolinha do canto escondida na apresentação');
  await p.waitForSelector('#lo-acorda'); await p.screenshot({ path: 'teste/l-oi-1.png' });
  await p.click('#lo-acorda'); await p.waitForSelector('#lo-ver'); await p.click('#lo-ver');
  await p.waitForSelector('#lo-ent:not([disabled])', { timeout: 15000 }); await p.screenshot({ path: 'teste/l-oi-2.png' });
  ok((await p.$$('.lo-card.on')).length === 6, 'os 6 cartões do que o Lumi faz aparecem');
  await p.click('#lo-ent');
  await p.waitForSelector('.lo-mic'); await p.click('.lo-mic');
  for (const [n, t] of [[1, 'Isa'], [2, 'desenhar'], [3, 'Inglês'], [4, 'Português']]) {
    await p.waitForSelector(`text=Pergunta ${n} de 4`, { timeout: 8000 }); await p.fill('.lo-in', t); await p.click('.lo-ok');
  }
  await p.waitForSelector('#lo-bora', { timeout: 10000 }); await p.screenshot({ path: 'teste/l-oi-3.png' });
  const m1 = await lumi(p);
  ok(m1.apresentou && m1.respostas && m1.respostas.apelido === 'Isa', 'respostas da apresentação foram enviadas');
  await p.click('#lo-bora');

  // 2. bolinha do canto em Hoje
  await p.waitForSelector('#lumi-dock .ld-bola'); ok(await p.isVisible('#lumi-dock .ld-bola'), 'bolinha do Lumi aparece em Hoje');
  await p.click('#lumi-dock .ld-bola'); await p.waitForSelector('.ld-m.ela', { timeout: 5000 });
  ok(/oi Lumi/.test(await p.textContent('.ld-m.ela')), 'tocar na bolinha ouve a voz e envia a fala');
  await p.waitForSelector('.ld-m.lumi'); await p.waitForTimeout(4300);
  // várias mensagens longas: os balões não podem se sobrepor
  for (const t of ['Caio tem o dobro das bolinhas de Davi. Juntos têm 45. Quantas bolinhas Caio tem? Eu acho que é quinze mas não sei', 'Agora tenho outra pergunta bem comprida sobre frações e partes iguais de uma pizza']) {
    await p.fill('.ld-in', t); await p.press('.ld-in', 'Enter'); await p.waitForTimeout(4300);
  }
  const sobre = await p.evaluate(() => { const r = [...document.querySelectorAll('.ld-m')].map(e => e.getBoundingClientRect()); return r.some((a, i) => i && a.top < r[i - 1].bottom - 1); });
  ok(!sobre, 'balões da conversa não se sobrepõem');
  await p.screenshot({ path: 'teste/l-dock.png' });
  const antes = (await lumi(p)).chamadas.length;
  await p.fill('.ld-in', 'Agora tenho outra pergunta bem comprida sobre frações e partes iguais de uma pizza'); await p.press('.ld-in', 'Enter'); await p.waitForTimeout(600);
  ok((await lumi(p)).chamadas.length === antes, 'a mesma fala repetida em seguida não é reenviada');
  await p.waitForTimeout(4300);
  await p.fill('.ld-in', 'O que eu faço agora?'); await p.press('.ld-in', 'Enter');
  await p.waitForURL(/#\/revisar/, { timeout: 8000 }); ok(true, 'ação abrir leva para a tela pedida');
  const m2 = await lumi(p);
  ok(m2.chamadas.some(c => c.tela && c.tela.nome === 'hoje' && 'agora' in c.tela), 'o Lumi recebe a tela e o "agora" da rotina');

  // 3. atividade: o Lumi recebe o texto da tela
  await p.goto('http://localhost:8787/#/hoje'); await p.waitForTimeout(800);
  const href = (await p.evaluate(() => { const a = document.querySelector('a[href^="#/prova/"]'); return a && a.getAttribute('href'); })) || '#/prova/exemplo-mat';
  if (href) {
    await p.goto('http://localhost:8787/' + href); await p.waitForSelector('#comecar');
    ok(await p.isVisible('#lumi-dock .ld-bola'), 'bolinha aparece na atividade');
    if (await p.isHidden('.ld-painel')) await p.click('#lumi-dock .ld-bola');
    await p.keyboard.press('Escape'); await p.click('#comecar'); await p.waitForTimeout(500);
    for (let k = 0; k < 8 && !(await p.$('.q[id^="q-"]')); k++) { const nx = await p.$('#l-prox'); if (!nx) break; await nx.click(); await p.waitForTimeout(250); }
    const temQ = !!(await p.$('.q[id^="q-"]'));
    if (temQ) await p.click('.q[id^="q-"] .q-h');
    if (await p.isHidden('.ld-painel')) await p.click('#lumi-dock .ld-bola');
    await p.waitForTimeout(4300); await p.fill('.ld-in', 'me ajuda nessa'); await p.press('.ld-in', 'Enter'); await p.waitForTimeout(600);
    const m3 = await lumi(p), ult = m3.chamadas[m3.chamadas.length - 1];
    if (temQ) ok(ult.tela && ult.tela.nome === 'atividade' && ult.tela.questao && ult.tela.questao.enunciado && !ult.tela.texto, 'na atividade o Lumi recebe só a questão em foco: ' + JSON.stringify(ult.tela.questao).slice(0, 120));
    else ok(ult.tela && ult.tela.nome === 'atividade' && ult.tela.texto, 'na atividade (sem questão na tela) o Lumi recebe o texto da tela');
    await p.screenshot({ path: 'teste/l-prova.png' });
  } else console.log('(sem atividade no plano de teste: pulei a parte da prova)');

  // 4. celular
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto('http://localhost:8787/#/hoje'); await p.waitForTimeout(800);
  if (await p.isHidden('.ld-painel')) await p.click('#lumi-dock .ld-bola');
  await p.waitForTimeout(500); await p.screenshot({ path: 'teste/l-celular.png' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'sem rolagem lateral no celular');
  ok(!errs.length, 'sem erros de JavaScript: ' + JSON.stringify(errs));
  await b.close();
})();
