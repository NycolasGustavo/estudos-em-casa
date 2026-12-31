// Life OS 2027: tela Hoje por momentos, metas, check-in, Lumi (Me ajuda / Desabafo), notas com nome e a aba dos adultos.
// Rodar com: HOJE=2026-12-31 LUMI_APRESENTOU=1 node teste/server.js   (em outro terminal: node teste/e2e-vida.js)
const { chromium } = require('playwright');
const U = 'http://localhost:8787/', H = '2026-12-31', FOTOS = process.env.FOTOS || 'teste';
const it = (id, titulo, dias) => Object.assign({ id, titulo }, dias ? { dias } : {});
const VIDA = { inicio: H, aulasDe: '2027-02-11', conversaHora: '14:00', clima: { lat: -27.6, lon: -48.6 }, escola: {}, grade: {}, modelos: {
  ferias: [{ id: 'acordar', hora: '08:00', titulo: 'Acordar e me arrumar', tipo: 'Casa', itens: [it('roupa', 'Trocar a roupa'), it('rosto', 'Lavar o rosto')] },
    { id: 'estudo', hora: '09:15', titulo: 'Hora do estudo', tipo: 'Estudo', estudo: true, dias: [1, 2, 3, 4, 5], itens: [it('agua', 'Tomar água')] },
    { id: 'casa', hora: '10:15', titulo: 'Cuidar da casa', tipo: 'Casa', itens: [it('lixo', 'Recolher o lixo'), it('mop', 'Passar o pano', [6])] },
    { id: 'noite', hora: '17:45', titulo: 'Fim do dia', tipo: 'Casa', itens: [it('banho', 'Tomar banho')] }],
  aula: [{ id: 'estudo', hora: '14:00', titulo: 'Conversa, dever e estudo', tipo: 'Estudo', estudo: true, itens: [it('dever', 'Fazer o dever')] }] } };
(async () => {
  const b = await chromium.launch(), errs = [], falhas = [];
  const confere = (ok, m) => { if (!ok) falhas.push(m); console.log(ok ? 'ok  ' : 'FALHOU', m); };
  const nova = async (hora, vp = { width: 1366, height: 900 }) => {
    const c = await b.newContext({ viewport: vp, timezoneId: 'America/Sao_Paulo', deviceScaleFactor: 2 }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route(/open-meteo/, r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { current: { temperature_2m: 26.4, weather_code: 1 }, daily: { precipitation_probability_max: [20] } } }));
    p.setDefaultTimeout(6000);
    if (hora) await p.clock.install({ time: new Date(`${H}T${hora}:00-03:00`) });
    await p.addInitScript(() => { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
    return p;
  };
  const pin = async (p, v) => { await p.goto(U); await p.waitForSelector('.pad'); for (const k of v) await p.click(`.pad button[data-k="${k}"]`); await p.click('.pad button[data-k="OK"]'); };
  const api = (p, acao, dados) => p.evaluate(([acao, dados]) => fetch('/rest/v1/rpc/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, dados: Object.assign({ token: JSON.parse(localStorage.getItem('estudos-sessao')).token }, dados) }) }).then(r => r.json()).then(r => r.dados || r), [acao, dados]);

  let p = await nova('08:10'); await pin(p, '9999'); await p.waitForURL(/painel/);
  const g = (col, id, data) => api(p, 'gravarDoc', { col, id, data });
  await g('rotina', 'vida', VIDA);
  await g('metas_isa', 'notas', { ordem: 1, emoji: '🎯', titulo: 'Tirar 8,5 em tudo', tipo: 'notas', alvo: 8.5, dica: 'Uma atividade por vez.' });
  await g('metas_isa', 'esporte', { ordem: 2, emoji: '🤸', titulo: 'Praticar esportes', tipo: 'contagem', alvo: 3, periodo: 'semana', unidade: 'vezes', dica: 'Que tal patins?' });
  await g('metas_isa', 'livros', { ordem: 3, emoji: '📚', titulo: 'Ler um livro por mês', tipo: 'livros', alvo: 12 });
  await g('eventos', 'volta', { data: '2027-01-10', titulo: 'Passeio no parque', tipo: 'Passeio', hora: '10:00', levar: 'água' });
  await g('eventos', 'seg', { data: '2027-01-02', titulo: 'Surpresa', tipo: 'Família', soAdultos: true });
  await g('plano', '2027-01-04', { data: '2027-01-04', aprovado: false, itens: [{ id: '2027-01-04-tab', acao: 'tabuada', titulo: 'Tabuada', minutos: 2 }] });
  await g('plano', H, { data: H, itens: [] });
  await p.context().close();

  // ela, 08:10
  p = await nova('08:10'); await pin(p, '1111'); await p.waitForSelector('.v-agora'); if (process.env.VER) console.log(await p.innerText('#corpo'));
  confere(/Acordar e me arrumar/.test(await p.textContent('.v-agora')), 'às 08:10 o momento é acordar');
  confere(/Cuidar da casa/.test(await p.textContent('.v-depois')), 'o próximo pula o estudo vazio');
  confere(!/PARA TRÁS|atrasad/i.test(await p.textContent('#app')), 'nada de atraso na tela');
  confere(/08:1\d/.test(await p.textContent('.v-hora')), 'mostra a hora'); await p.waitForFunction(() => /26/.test(document.querySelector('.v-clima').textContent)); confere(true, 'mostra a temperatura');
  confere(/Passeio no parque/.test(await p.textContent('#corpo')) && !/Surpresa/.test(await p.textContent('#corpo')), 'calendário sem o que é só dos adultos');
  confere(/Aquecendo/.test(await p.textContent('.v-metas')), 'meta de notas aquecendo');
  await p.screenshot({ path: FOTOS + '/vida-hoje.png', fullPage: true });
  await p.click('[data-vci="sono:bem"]'); await p.click('[data-vci="humor:animada"]'); await p.click('[data-vci="energia:normal"]'); await p.waitForSelector('.v-ci', { state: 'detached' }); confere(true, 'check-in em três toques');
  await p.click('.v-agora [data-vk="roupa"]'); await p.click('.v-agora [data-vk="rosto"]');
  await p.waitForFunction(() => /Tempo livre/.test(document.querySelector('.v-agora').textContent)); confere(/10:15/.test(await p.textContent('.v-agora')), 'momento completo vira tempo livre até 10:15');
  await p.click('[data-vmeta="esporte"]'); await p.waitForFunction(() => /1 de 3/.test(document.querySelector('.v-metas').textContent)); confere(true, 'meta anotada');
  await p.waitForTimeout(500); const ini = await api(p, 'inicioAluna', {}); confere(!!(ini.feitosInfo || {})[H + '-r-roupa'] || (ini.feitos || []).includes(H + '-r-roupa'), 'marcação salva no banco');
  await p.click('[data-vlumi="desabafo"]'); confere(await p.isVisible('.ld-aviso') && /podem ler/.test(await p.textContent('.ld-aviso')), 'desabafo avisa que os adultos podem ler');
  await p.screenshot({ path: FOTOS + '/vida-desabafo.png' });
  await p.goto(U + '#/notas'); await p.waitForSelector('.nlist'); confere(/Vamos reforçar|Quase lá|Na meta|Brilhou/.test(await p.textContent('.nlist')) && !(await p.$('.s-bad,.s-ok')), 'notas com nome e sem cor de alerta'); await p.screenshot({ path: FOTOS + '/vida-notas.png', fullPage: true });
  await p.goto(U + '#/agenda'); await p.waitForTimeout(400); confere(/11\/02/.test(await p.textContent('#corpo')), 'agenda diz quando as aulas voltam');
  await p.context().close();

  // celular às 13:00: o que passou não cobra
  p = await nova('13:00', { width: 390, height: 844 }); await pin(p, '1111'); await p.waitForSelector('.v-agora'); confere(/Cuidar da casa/.test(await p.textContent('.v-agora')), 'às 13:00 ainda é o último momento aberto');
  confere(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'celular sem rolagem lateral'); await p.screenshot({ path: FOTOS + '/vida-celular.png', fullPage: true });
  // simula dia de aula com o relógio do módulo
  const aula = await p.evaluate(v => { const d = { hoje: '2027-02-15', vida: v, plano: [], feitos: [], feitosInfo: {}, historico: [], videos: [], provas: [], erros: null, eventos: [], agenda: [] }; const s = VIDA.situacao(d, d.hoje, 14 * 60 + 5); return { t: s.atual && s.atual.titulo, i: s.atual && s.atual.estudo.map(x => x.it.acao) }; }, VIDA);
  confere(aula.t === 'Conversa, dever e estudo' && aula.i[0] === 'conversa', 'em dia de aula a conversa vem primeiro');
  await p.context().close();

  // adultos
  p = await nova('19:00'); await pin(p, '9999'); await p.waitForURL(/painel/); await p.click('[data-tab="vida"]'); await p.waitForSelector('[data-pv="aprovar"]');
  await p.screenshot({ path: FOTOS + '/vida-painel-semana.png' });
  await p.click('[data-pv="aprovar"]'); await p.waitForSelector('#pv .pill.good'); confere(true, 'semana aprovada');
  await p.click('[data-k="ocorrencias"]'); await p.check('[name="oc-fato"][value="Mentiu ou escondeu"]'); await p.fill('#oc-obs', 'teste'); await p.click('[data-pv="ocorrencia"]'); await p.waitForSelector('[data-pv="complemento"]');
  await p.fill('[id^="cp-"]', 'mais um fato'); await p.click('[data-pv="complemento"]'); await p.waitForSelector('.pv-comp'); confere(true, 'ocorrência com complemento'); await p.screenshot({ path: FOTOS + '/vida-painel-ocorrencias.png', fullPage: true });
  await p.click('[data-k="reuniao"]'); confere(/Sugestão: Amarela/.test(await p.textContent('#pv')), 'sugere amarela com uma ocorrência');
  await p.check('[name="re-cor"][value="verde"]'); await p.fill('#re-justificativa', 'ela contou a verdade'); await p.screenshot({ path: FOTOS + '/vida-painel-reuniao.png', fullPage: true }); await p.click('[data-pv="reuniao"]'); await p.waitForFunction(() => /Reunião salva/.test((document.getElementById('pv-msg') || {}).textContent)); confere(true, 'reunião salva');
  await p.click('[data-k="calendario"]'); await p.fill('#ev-tit', 'Consulta'); await p.click('[data-pv="evento"]'); await p.waitForFunction(() => /Consulta/.test(document.getElementById('pv').textContent)); confere(true, 'compromisso criado');
  await p.click('[data-k="metas"]'); await p.fill('[data-vmid="esporte"] [data-c="alvo"]', '2'); await p.click('[data-pv="metas"]'); await p.waitForFunction(() => /Metas salvas/.test((document.getElementById('pv-msg') || {}).textContent)); confere(true, 'metas salvas');
  await p.click('[data-k="rotina"]'); const t = p.locator('.pv-mom textarea').first(); await t.fill('Trocar a roupa\nLavar o rosto\nRegar a planta [seg qua]'); await p.click('[data-pv="rotina"]'); await p.waitForFunction(() => /Rotina salva/.test((document.getElementById('pv-msg') || {}).textContent));
  const r = (await api(p, 'docs', {})); const itens = JSON.stringify(((r.docs || r).rotina || []).find ? (r.docs || r).rotina.find(x => x._id === 'vida').modelos.ferias[0].itens : (r.docs || r).rotina);
  confere(/"id":"roupa"/.test(itens) && /"dias":\[1,3\]/.test(itens), 'rotina salva mantém os itens antigos'); await p.screenshot({ path: FOTOS + '/vida-painel-rotina.png' });
  console.log(falhas.length ? 'FALHAS: ' + falhas.join('; ') : 'TUDO CERTO'); console.log('erros de página:', errs); await b.close(); process.exit(falhas.length || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
