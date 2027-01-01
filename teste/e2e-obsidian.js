// Ponte com o Obsidian: node teste/server.js & depois NODE_PATH=$(npm root -g) node teste/e2e-obsidian.js
// O "cofre" é uma pasta do OPFS do navegador (mesma API de arquivos), porque o seletor de pasta não abre sem janela.
const { chromium } = require('playwright'), assert = require('assert');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const dados = { lumi_memoria: [
    { _id: '1', fato: 'Entende melhor com desenho', categoria: 'como_aprende', dia: '2026-12-03', em: '2026-12-03T10:00:00Z' },
    { _id: '2', fato: 'entende melhor com desenho', categoria: 'como_aprende', dia: '2026-12-02', em: '2026-12-02T10:00:00Z' },
    { _id: '3', fato: 'Gosta de $& [[gatos]] %% fim', categoria: 'interesse', dia: '2026-12-03', em: '2026-12-03T11:00:00Z' }],
    lumi_alertas: [{ _id: 'a', motivo: 'Cansada hoje', fala: 'FALA-LITERAL', gravidade: 'media', dia: '2026-12-03' }, { _id: 'b', motivo: 'Rotineiro', gravidade: 'baixa', dia: '2026-12-03' }] };
  await p.route('**/rest/v1/rpc/api', async r => {
    const acao = r.request().postDataJSON().acao;
    if (acao === 'lumiConversas') return r.fulfill({ json: { ok: true, dados: [{ _id: '2026-12-03', resumo: 'Falou da escola.', turnos: [] }] } });
    const res = await r.fetch(); if (acao !== 'docs') return r.fulfill({ response: res });
    const j = await res.json(); Object.assign(j.dados, dados); return r.fulfill({ response: res, json: j });
  });
  await p.addInitScript(() => { window.__raiz = 'Cofre'; window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(window.__raiz, { create: true });
    FileSystemHandle.prototype.queryPermission = async () => 'granted'; });
  const arq = (nome, texto) => p.evaluate(async ([nome, texto]) => {
    let d = await navigator.storage.getDirectory(); for (const x of ['Cofre', 'Projects', 'Projeto LifeOS', 'Isa']) d = await d.getDirectoryHandle(x);
    if (nome === '*') { const l = []; for await (const k of d.keys()) l.push(k); return l.sort(); }
    const h = await d.getFileHandle(nome); if (texto != null) { const w = await h.createWritable(); await w.write(texto); await w.close(); }
    return (await h.getFile()).text(); }, [nome, texto]);
  const msg = re => p.waitForFunction(s => new RegExp(s).test((document.getElementById('lu-obs-msg') || {}).textContent || ''), re);

  await p.goto('http://localhost:8787/'); await p.waitForSelector('.pad');
  for (const k of '9999') await p.click(`.pad button[data-k="${k}"]`); await p.click('.pad button[data-k="OK"]');
  await p.waitForURL(/painel\.html/); await p.waitForSelector('[data-obs="conectar"]', { state: 'attached' });
  await p.click('nav.tabs button[data-tab="lumi"]');
  // pasta errada: avisa e não cria nada
  await p.click('[data-obs="conectar"]'); await msg('Não encontrei');
  await p.evaluate(async () => { let d = await navigator.storage.getDirectory(); for (const x of ['Cofre', 'Projects', 'Projeto LifeOS']) d = await d.getDirectoryHandle(x, { create: true }); });
  await p.click('[data-obs="conectar"]'); await msg('5 nota');
  assert.deepEqual(await arq('*'), ['Isa - Avisos.md', 'Isa - Como aprende.md', 'Isa - Conversas.md', 'Isa - Interesses.md', 'Isa.md']);
  const hub = await arq('Isa.md'); assert(hub.includes('[[Projeto LifeOS]]') && hub.includes('[[Isa - Como aprende|Como aprende]]: 1'));
  const av = await arq('Isa - Avisos.md'); assert(av.includes('Cansada hoje') && !av.includes('Rotineiro') && !av.includes('FALA-LITERAL'));
  assert((await arq('Isa - Interesses.md')).includes('Gosta de $& gatos % fim'));
  await p.screenshot({ path: 'teste/p-obsidian.png' });
  // o que a pessoa escreveu fica; o que o Lumi esqueceu sai; a pasta continua conectada ao reabrir
  await arq('Isa - Como aprende.md', (await arq('Isa - Como aprende.md')) + 'Minha nota\n'); dados.lumi_memoria.splice(0, 2);
  await p.reload(); await msg('2 nota');
  const ca = await arq('Isa - Como aprende.md'); assert(ca.includes('Minha nota') && !ca.includes('desenho') && ca.split('lumi:inicio').length === 2);
  await p.click('nav.tabs button[data-tab="lumi"]'); await p.click('[data-obs="agora"]'); await msg('Tudo em dia');
  await p.click('[data-obs="desligar"]'); await msg('Desconectado'); assert((await arq('*')).length === 5);
  assert.deepEqual(errs, []); await b.close(); console.log('ok obsidian');
})().catch(e => { console.error(e); process.exit(1); });
