// Dados FICTÍCIOS para ver as telas cheias. Entram por cima da resposta do servidor de teste (page.route); nada disto é real.
const add = (iso, n) => { const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dow = iso => new Date(iso + 'T12:00:00Z').getUTCDay();
function demo(H) {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const HAB = [['Matemática', 'Conversão m, cm e km', .55, .7], ['Matemática', 'Problemas de dois passos', .5, .62], ['Matemática', 'Divisão com resto', .6, .93], ['Matemática', 'Perímetro', .7, .8], ['Inglês', 'Vocabulário: números', .6, .72], ['Inglês', 'Compreensão oral (listening)', .8, .7], ['Português', 'Plural em -ão', .7, .86], ['Português', 'Adjetivo', .85, .97], ['Português', 'Acentuação', .8, .6]];
  const tentativas = [], respostasDia = [], plano = [], feitos = [], humor = [], medicoes = [], feitosInfo = {}, provas = [];
  for (let i = 84; i >= 0; i--) {
    const dia = add(H, -i), w = dow(dia); if (w === 0 || w === 6) continue;
    const itens = [], vai = r() < (w === 3 ? .45 : .8), rec = i < 28;
    for (let k = 0; k < 4; k++) {
      const [mat, hab, antes, agora] = HAB[Math.floor(r() * HAB.length)], id = `${dia}-demo-${k}`;
      itens.push({ id, provaId: id, titulo: hab, materia: mat, minutos: 10 }); provas.push({ id, titulo: hab, materia: mat, tipo: 'atividade', feitas: 0, permitidas: 1, liberarEm: dia, totalQuestoes: 6 });
      if (vai && i > 0 && r() < .85) { let c = 0; for (let q = 0; q < 6; q++) if (r() < (rec ? agora : antes)) c++;
        respostasDia.push({ data: dia, materia: mat, habilidade: hab, certas: c, total: 6 }); provas[provas.length - 1].feitas = 1; provas[provas.length - 1].feita = true;
        tentativas.push({ id: 't' + id, provaId: id, titulo: hab, materia: mat, tipo: k === 3 && w === 5 ? 'prova' : 'atividade', data: dia, fim: dia + 'T10:00:00', minutos: 6 + Math.floor(r() * 9), pontos: c, max: 6, nota: Math.round(c / 6 * 100) / 10, status: 'corrigida', assuntos: [hab] }); }
    }
    plano.push({ _id: dia, data: dia, minutos: 40, itens });
    if (vai) { humor.push({ _id: dia, data: dia, humor: ['animada', 'bem', 'bem', 'animada', 'maisoumenos', 'triste'][Math.floor(r() * 6)], energia: ['normal', 'eletrica', 'cansada'][Math.floor(r() * 3)], sono: ['bem', 'bem', 'mais', 'mal'][Math.floor(r() * 4)] }); medicoes.push({ _id: 'md' + dia, data: dia, origem: 'tabuada relâmpago', tabuadaSeg: 8, tabuadaTotal: 20, tabuadaAcertos: Math.min(20, Math.round(17 - i / 10 + r() * 3)) }); }
  }
  tentativas.reverse();
  const hs = {}; respostasDia.forEach(x => { const k = x.materia + x.habilidade, o = hs[k] = hs[k] || { materia: x.materia, habilidade: x.habilidade, certas: 0, total: 0 }; o.certas += x.certas; o.total += x.total; });
  const habilidades = Object.values(hs).map(o => Object.assign(o, { pct: Math.round(o.certas / o.total * 100) }));
  const avaliacoes = [['Matemática', 7.2, 70], ['Português', 8.8, 62], ['Inglês', 8, 55], ['Matemática', 7.8, 40], ['Português', 9.2, 33], ['Matemática', 8.4, 20], ['Inglês', 9, 15], ['Português', 8.6, 9]].map(([materia, nota, i], n) => ({ _id: 'av' + n, id: 'av' + n, data: add(H, -i), materia, tipo: n % 2 ? 'Prova (escola)' : 'Tarefa de casa (escola)', titulo: 'Avaliação ' + (n + 1), nota, comentario: '' }));
  const erros = { devidos: 5, fila: 9, ativos: 23, vencidos: 40, arquivados: 0, porHabilidade: HAB.slice(0, 5).map((x, i) => ({ materia: x[0], habilidade: x[1], ativos: 7 - i, devidos: 1 })) };
  const leitura = [{ _id: 'l1', id: 'l1', titulo: 'O livro de exemplo', autor: 'Autora', inicio: add(H, -20), fim: '', status: 'lendo' }, { _id: 'l0', id: 'l0', titulo: 'Outro livro', autor: 'Autor', inicio: add(H, -60), fim: add(H, -25), status: 'lido' }];
  return { painel: { tentativas, habilidades, respostasDia, provas, erros }, docs: { plano, humor, medicoes, leitura, avaliacoes }, inicio: { historico: tentativas, habilidades, plano, avaliacoes, erros, livros: leitura, provas, medicoes } };
}
// liga os dados numa página do Playwright
async function liga(p, H) {
  const X = demo(H);
  await p.route('**/rest/v1/rpc/api', async rota => {
    let j = {}; try { j = JSON.parse(rota.request().postData() || '{}'); } catch (e) { }
    const res = await rota.fetch(), o = await res.json();
    if (o.ok && j.acao === 'painelAdulto') Object.assign(o.dados, X.painel);
    if (o.ok && j.acao === 'docs') Object.keys(X.docs).forEach(c => { o.dados[c] = X.docs[c].concat((o.dados[c] || []).filter(x => c === 'plano' ? x._id > H : false)); });
    if (o.ok && j.acao === 'inicioAluna') { const pf = (o.dados.plano || []).filter(x => x._id > H); Object.assign(o.dados, X.inicio, { plano: X.inicio.plano.concat(pf) }); }
    await rota.fulfill({ response: res, json: o });
  });
  return X;
}
module.exports = { demo, liga };
