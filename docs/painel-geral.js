/* Visão geral dos adultos: o que os dados do período dizem, onde atacar, o que mudar e o que manter.
   Toda frase sai de uma regra escrita aqui e mostra a evidência; sem registros suficientes, a tela diz isso. */
window.PAINEL_GERAL = (function () {
  "use strict";
  const I = window.IND, esc = I.esc, PERS = [[7, "7 dias"], [14, "14 dias"], [28, "4 semanas"], [84, "12 semanas"]];
  let C = null, n = 28; try { const g = +localStorage.getItem("periodo"); if (PERS.some(p => p[0] === g)) n = g; } catch (e) { }
  const META = 8.5, MIN_Q = 4; // menos de 4 questões não sustenta conclusão sobre uma habilidade
  const pc = v => v == null ? "–" : Math.round(v) + "%";
  const pl = (q, um, mais) => `${q} ${q === 1 ? um : mais}`;
  const ult = r => (/semanas/.test(r) ? "nas últimas " : "nos últimos ") + r;
  const DN = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

  // sugestão prática por tipo de habilidade (a primeira que combinar)
  const DICAS = [
    [/convers|medida|comprimento|massa|capacidade/i, "Medir coisas de casa juntos (a mesa em cm e em m, 500 g de arroz) antes da próxima atividade."],
    [/dois passos|problema|compara/i, "Pedir que ela conte a história com as palavras dela e diga qual é a primeira conta, antes de escrever."],
    [/listening|oral/i, "Ouvir 5 palavras em voz alta no app e repetir, por 3 minutos, em dias alternados."],
    [/vocabul|ingl/i, "Usar as palavras no dia a dia: contar os degraus ou dizer as horas em inglês."],
    [/divis/i, "Uma divisão por dia no papel, com a prova real (resultado vezes divisor, mais o resto)."],
    [/tabuada|multiplica/i, "Manter os 2 minutos de tabuada todos os dias, sem aumentar o tempo."],
    [/acent|ortograf|plural|til/i, "Ditado de 5 palavras, corrigido por ela mesma com o dicionário."],
    [/fra[cç]/i, "Dividir algo de verdade (pizza, chocolate) e nomear cada parte."],
    [/decimal|décim|centés|dinheiro|troco/i, "Deixar que ela confira o troco ou some a compra de poucos itens."],
    [/área|perímetro/i, "Medir um cômodo: o contorno é o perímetro, os quadrados do piso são a área."],
    [/texto|interpreta|leitura/i, "Depois de ler, pedir que ela mostre no texto a frase que prova a resposta."]
  ];
  const dica = h => (DICAS.find(d => d[0].test(h)) || [0, "Uma atividade curta sobre isso e, no dia seguinte, a revisão dos erros."])[1];

  function calcula(per) {
    const h = C.hoje(), s = C.state, x = C.extra(), j = I.janela(h, per), RD = x.respostasDia || null;
    const tent = (x.tentativas || []).filter(t => t.data), dias = s.plano.map(p => ({ dia: p._id, its: p.aprovado === false ? [] : (p.itens || []).filter(i => !C.foraDoPlano(i)) })).filter(p => p.its.length);
    const est = {}; dias.forEach(p => { const f = p.its.filter(i => C.feito(i)).length; est[p.dia] = { f, t: p.its.length, e: f === 0 ? "z" : f === p.its.length ? "t" : "p" }; });
    const plano = q => { let f = 0, t = 0, zero = 0, nd = 0; Object.keys(est).filter(d => I.dentro(q, d) && d < h || d === h && est[d].f && I.dentro(q, d)).forEach(d => { f += est[d].f; t += est[d].t; nd++; if (!est[d].f) zero++; }); return { f, t, nd, zero, pct: I.pct(f, t) }; };
    const feitoNoDia = q => { const D = new Set(); tent.forEach(t => I.dentro(q, t.data) && D.add(t.data)); s.medicoes.forEach(m => /tabuada/i.test(m.origem || "") && I.dentro(q, m.data) && D.add(m.data)); return D; };
    const tempo = q => { const m = {}; tent.forEach(t => { if (I.dentro(q, t.data)) m[t.data] = (m[t.data] || 0) + Math.min(45, +t.minutos || 0); }); return Object.values(m); };
    const notas = C.regs().map(r => Object.assign({}, r, { casa: r.grupo === "casa" })), esco = q => notas.filter(r => !r.casa && I.dentro(q, r.data));
    const tab = q => s.medicoes.filter(m => /tabuada/i.test(m.origem || "") && +m.tabuadaTotal && I.dentro(q, m.data)).map(m => +m.tabuadaAcertos / +m.tabuadaTotal * 20);
    const semRD = !RD, rs = RD || [];
    const fila = {}; ((x.erros || {}).porHabilidade || []).forEach(e => fila[e.materia + "|" + e.habilidade] = +e.ativos || 0);
    let habs = I.porHabilidade(rs, j); if (semRD) habs = (x.habilidades || []).map(o => ({ materia: o.materia, habilidade: o.habilidade, c: +o.certas, t: +o.total, pct: +o.pct, antes: null }));
    habs.forEach(o => o.fila = fila[o.materia + "|" + o.habilidade] || 0);
    return { h, j, s, x, est, semRD, habs, fila, notas, rs, tent, P: plano(j), Pa: plano(j.antes), A: I.soma(rs, j), Aa: I.soma(rs, j.antes), D: feitoNoDia(j).size, Da: feitoNoDia(j.antes).size,
      T: tempo(j), Ta: tempo(j.antes), E: esco(j), Ea: esco(j.antes), B: tab(j), Ba: tab(j.antes) };
  }

  /* ---------- regras ---------- */
  function prioridades(K) { // pesa quanto erra, quantas questões sustentam e quantas estão no caderno
    return K.habs.filter(o => o.t >= MIN_Q && o.pct < 85).map(o => Object.assign(o, { peso: (100 - o.pct) * Math.log(o.t + 1) + o.fila * 6 })).sort((a, b) => b.peso - a.peso);
  }
  function manchete(K) {
    const p = K.P.pct, a = K.A.pct;
    if (!K.P.t && !K.A.t) return ["Ainda não há estudo registrado neste período.", "Escolha um período maior para ver a evolução, ou aprove a próxima semana de estudo."];
    if (K.A.t < 10) return [K.P.t ? `Foram feitas ${K.P.f} de ${pl(K.P.t, "atividade planejada", "atividades planejadas")}.` : "Há poucas questões feitas neste período.", "Com menos de 10 questões corrigidas, ainda não dá para concluir sobre o conteúdo."];
    const fz = `${K.P.f} de ${K.P.t} atividades planejadas foram feitas`;
    if (p != null && p < 70 && a >= 80) return [`Quando estuda, ela acerta ${pc(a)}. O que falta é constância.`, `No período, ${fz}. O conteúdo não é o principal problema: a rotina é.`];
    if (a < 70) return [`O conteúdo está difícil: ela acerta ${pc(a)} das questões.`, `${p != null ? `No período, ${fz}. ` : ""}Vale reduzir o conteúdo novo e reforçar a base antes de avançar.`];
    if (p != null && p < 70) return [`Faltam constância e reforço: ${pc(p)} do plano feito, ${pc(a)} de acerto.`, "Comecem pela rotina: poucas atividades por dia, em mais dias da semana. Depois, as habilidades de “Onde atacar”."];
    if (a >= 85) return [`Bom período: ${pc(a)} de acerto${p != null ? ` e ${pc(p)} do plano feito` : ""}.`, "Dá para manter o ritmo e avançar no conteúdo novo."];
    return [`Está no caminho: ${pc(a)} de acerto${p != null ? ` e ${pc(p)} do plano feito` : ""}.`, "O ganho agora vem das habilidades listadas em “Onde atacar”."];
  }
  // dia da semana com pelo menos 3 semanas observadas e 15 pontos abaixo do geral
  function diaFraco(K) {
    const ds = Object.keys(K.est).filter(d => I.dentro(K.j, d) && d < K.h), est = K.est;
    const w = {}; ds.forEach(d => { const o = w[I.dow(d)] = w[I.dow(d)] || { f: 0, t: 0, n: 0 }; o.f += est[d].f; o.t += est[d].t; o.n++; });
    const f = Object.entries(w).filter(([, o]) => o.n >= 3).map(([d, o]) => ({ d: +d, p: o.f / o.t * 100, o })).sort((a, b) => a.p - b.p)[0];
    return f && K.P.pct - f.p >= 15 ? f : null;
  }
  function mudancas(K) {
    const L = [], { j, est } = K, ds = Object.keys(est).filter(d => I.dentro(j, d) && d < K.h);
    if (K.P.zero >= 2) L.push([`${K.P.zero} dias tinham plano e ficaram sem nenhuma atividade`, `São ${K.P.zero} de ${K.P.nd} dias planejados.`, "Combinar um horário fixo de início e um plano mínimo para dias difíceis: só a tabuada e uma atividade."]);
    const m = I.media(ds.map(d => est[d].t)); if (m > 4.5 && K.P.pct < 80) L.push([`O plano pede ${I.n1(m)} atividades por dia`, `Ela conclui ${I.n1(K.P.f / Math.max(1, K.P.nd))} por dia, em média.`, "Baixar para 3 atividades por dia, como foi combinado para 2027."]);
    const f = diaFraco(K);
    if (f) L.push([`${DN[f.d][0].toUpperCase() + DN[f.d].slice(1)} é o dia que mais falha`, `${pc(f.p)} do plano feito nesse dia, contra ${pc(K.P.pct)} no geral (${f.o.n} dias observados).`, "Deixar esse dia mais leve ou mudar o horário do estudo."]);
    const hu = K.s.humor.filter(x => I.dentro(j, x.data || x._id)), mal = hu.filter(x => x.sono === "mal").length;
    if (mal >= 3) L.push([`Ela disse que dormiu mal em ${mal} dias`, `De ${hu.filter(x => x.sono).length} respostas sobre o sono.`, "Conversar sobre a hora de dormir e observar por uma semana."]);
    const com = {}; hu.forEach(x => com[x.humor] = (com[x.humor] || 0) + 1); const mx = Math.max(0, ...Object.values(com));
    if (hu.length >= 10 && mx / hu.length >= .95) L.push(["O check-in de humor quase não varia", `A mesma resposta em ${mx} de ${hu.length} dias.`, "Pode ser um toque automático. Perguntem pessoalmente de vez em quando, sem depender só do app."]);
    if (!K.E.length && K.h >= "2027-02-11" ) L.push(["Nenhuma nota da escola no período", "Sem ela, não dá para saber se o estudo de casa chega à escola.", "Lançar as provas e os trabalhos corrigidos em Matérias e notas."]);
    return L.slice(0, 3);
  }
  function mantem(K) {
    const L = [], sub = K.habs.filter(o => o.t >= MIN_Q && o.antes != null && o.pct - o.antes >= 10 && o.pct >= 70).sort((a, b) => (b.pct - b.antes) - (a.pct - a.antes)).slice(0, 2);
    sub.forEach(o => L.push([o.habilidade, `Subiu de ${pc(o.antes)} para ${pc(o.pct)} (${o.t} questões).`]));
    const f = K.habs.filter(o => o.t >= 5 && o.pct >= 90 && !sub.includes(o)).sort((a, b) => b.t - a.t).slice(0, 3);
    if (f.length) L.push(["Já está firme", f.map(o => `${o.habilidade} (${pc(o.pct)})`).join(", ") + ". Basta uma revisão de vez em quando."]);
    if (K.P.pct != null && K.Pa.pct != null && K.P.pct - K.Pa.pct >= 5) L.push(["A constância melhorou", `De ${pc(K.Pa.pct)} para ${pc(K.P.pct)} do plano feito. Vale um elogio na reunião de domingo.`]);
    return L.slice(0, 4);
  }

  /* ---------- tela ---------- */
  const bloco = (t, sub, corpo) => `<section class="i-g"><h2>${t}</h2><p class="i-sub">${sub}</p>${corpo}</section>`;
  function materias(K) {
    const ms = [...new Set(K.notas.filter(r => I.dentro(K.j, r.data)).map(r => r.materia))].map(m => { const f = c => I.media(K.notas.filter(r => r.materia === m && r.casa === c && I.dentro(K.j, r.data)).map(r => r.nota)); return { m, e: f(false), c: f(true) }; }).sort((a, b) => (a.e ?? a.c) - (b.e ?? b.c));
    if (!ms.length) return I.vazio("Nenhuma nota no período. Escolha um período maior ou lance as notas em Matérias e notas.");
    return `<div class="i-leg"><span><i style="--c:var(--n-escola)"></i>Escola</span><span><i class="quad" style="--c:var(--n-casa)"></i>Provas de casa</span><span><i class="m" style="--c:#14264B"></i>Meta 8,5</span></div><div>${ms.map(o => { const v = o.e ?? o.c, d = v - META;
      return `<div class="i-l"><b>${esc(o.m)}</b><div class="i-t" role="img" aria-label="Escola ${I.n1(o.e)}, casa ${I.n1(o.c)}, meta 8,5"><span class="mt" style="left:85%"></span>${o.c != null ? `<span class="pt c" style="left:${o.c * 10}%" data-tip="Provas de casa: ${I.n1(o.c)}"></span>` : ""}${o.e != null ? `<span class="pt e" style="left:${o.e * 10}%" data-tip="Escola: ${I.n1(o.e)}"></span>` : ""}</div><span class="i-n">${I.n1(v)}<small>${o.e == null ? "só casa · " : ""}${d >= -.04 ? "na meta" : `faltam ${I.n1(-d)}`}</small></span></div>`; }).join("")}</div>`;
  }
  function habilidades(K) {
    const L = K.habs.filter(o => o.t >= MIN_Q).sort((a, b) => a.pct - b.pct).slice(0, 8), fora = K.habs.filter(o => o.t < MIN_Q).length;
    if (!L.length) return I.vazio("Ainda não há habilidades com 4 questões ou mais neste período.");
    return `<div class="i-leg"><span><i style="--c:var(--azul)"></i>${K.semRD ? "Desde o início" : "Neste período"}</span>${K.semRD ? "" : `<span><i class="v" style="--c:#6E88B5"></i>Período anterior</span>`}</div><div>${L.map(o => { const a = o.antes, lo = a == null ? 0 : Math.min(a, o.pct), hi = a == null ? 0 : Math.max(a, o.pct);
      return `<div class="i-l"><b>${esc(o.habilidade)}<span class="i-m">${esc(o.materia)} · ${o.t} questões${o.fila ? ` · ${o.fila} no caderno de erros` : ""}</span></b><div class="i-t" role="img" aria-label="${pc(o.pct)}${a != null ? `, antes ${pc(a)}` : ""}">${a != null ? `<span class="fx" style="left:${lo}%;width:${hi - lo}%"></span><span class="pt v" style="left:${a}%" data-tip="Antes: ${pc(a)}"></span>` : ""}<span class="pt" style="left:${o.pct}%" data-tip="${o.c} certas de ${o.t}"></span></div><span class="i-n">${pc(o.pct)}<small>${a == null ? "sem comparação" : Math.round(o.pct) === Math.round(a) ? "igual" : `${o.pct > a ? "▲" : "▼"} ${Math.abs(Math.round(o.pct) - Math.round(a))} p.p.`}</small></span></div>`; }).join("")}</div>${fora ? `<p class="i-sub" style="margin:0">${pl(fora, "habilidade ficou", "habilidades ficaram")} de fora por ter menos de 4 questões.</p>` : ""}`;
  }
  function bem(K) {
    const hu = K.s.humor.filter(x => I.dentro(K.j, x.data || x._id));
    if (!hu.length) return I.vazio("Nenhum check-in neste período.");
    const G = [["Sono", "sono", [["bem", "Bem"], ["mais", "Mais ou menos"], ["mal", "Mal"]]], ["Humor", "humor", [["animada", "Animada"], ["bem", "Bem"], ["maisoumenos", "Mais ou menos"], ["triste", "Triste ou preocupada"], ["irritada", "Irritada"], ["nao_disse", "Preferiu não dizer"]]], ["Energia", "energia", [["eletrica", "Elétrica"], ["normal", "Normal"], ["cansada", "Cansada"]]]];
    return `<div class="i-3">` + G.map(([t, k, ops]) => { const v = hu.filter(x => x[k]), N = v.length; return `<div><h3 style="font-size:16px;margin:4px 0 2px">${t}</h3>${N ? ops.map(([c, r]) => [r, v.filter(x => x[k] === c).length]).filter(o => o[1]).map(([r, q]) => `<div class="i-l" style="padding:5px 0;border:0"><span>${r}</span><div class="i-b"><i style="width:${q / N * 100}%"></i></div><span class="i-n" style="font-size:16px">${q}</span></div>`).join("") : `<span class="i-sub">Sem respostas.</span>`}</div>`; }).join("") + "</div>";
  }
  function render() {
    const el = document.getElementById("g-ind"); if (!el || !C) return;
    const K = calcula(n), [t, s] = manchete(K), pri = prioridades(K), mu = mudancas(K), ma = mantem(K), nome = PERS.find(p => p[0] === n)[1];
    const pp = q => `${Math.round(q)} p.p.`, dif = (a, b) => a == null || b == null ? null : a - b, S = Math.max(5, Math.min(12, Math.ceil(n / 7) + 1)), J12 = I.janela(K.h, 84);
    const ac = I.semanas(K.rs.filter(r => I.dentro(J12, r.data)), a => { const T = a.reduce((q, r) => q + +r.total, 0); return T >= 5 ? a.reduce((q, r) => q + +r.certas, 0) / T * 100 : null; }).map(p => Object.assign(p, { dica: "semana de " + I.dm(p.x) }));
    const mT = I.media(K.T), mTa = I.media(K.Ta), mE = I.media(K.E.map(r => r.nota)), mEa = I.media(K.Ea.map(r => r.nota)), b = I.mediana(K.B), ba = I.mediana(K.Ba);
    const fr = diaFraco(K), dA = dif(K.A.pct, K.Aa.pct), tAc = dA == null || K.A.t < 10 || K.Aa.t < 10 ? "Ela está acertando mais?" : Math.abs(dA) < 3 ? `O acerto está estável, em ${pc(K.A.pct)}` : `O acerto ${dA > 0 ? "subiu" : "caiu"} de ${pc(K.Aa.pct)} para ${pc(K.A.pct)}`;
    el.innerHTML = `<section class="i-hero"><div style="flex:1 1 420px"><p class="i-k">Leitura do período · ${I.dm(K.j.de)} a ${I.dm(K.j.ate)}</p><h2>${t}</h2><p>${s}</p></div><div class="i-per" role="group" aria-label="Período">${PERS.map(([k, r]) => `<button type="button" data-per="${k}" aria-pressed="${k === n}">${r}</button>`).join("")}</div></section>
    <section class="i-tiles ${K.semRD ? "" : "n6"}" aria-label="Indicadores do período">
      ${I.tile("Plano cumprido", K.P.t ? pc(K.P.pct) : "–", "", K.P.t ? `${K.P.f} de ${K.P.t} atividades` : "sem plano no período", I.delta(dif(K.P.pct, K.Pa.pct), pp, 1, .5))}
      ${I.tile("Dias com estudo", K.D, K.D === 1 ? "dia" : "dias", K.P.nd ? `${K.P.nd} dias tinham plano` : "sem plano no período", K.D || K.Da ? I.delta(K.D - K.Da, q => pl(q, "dia", "dias")) : "")}
      ${K.semRD ? "" : I.tile("Acerto nas questões", pc(K.A.pct), "", `${K.A.c} de ${K.A.t} questões`, I.delta(dif(K.A.pct, K.Aa.pct), pp, 1, .5))}
      ${I.tile("Notas da escola", I.n1(mE), "", mE == null ? "nenhuma nota no período" : `${pl(K.E.length, "nota", "notas")} · ${mE >= META - .04 ? "na meta de 8,5" : `faltam ${I.n1(META - mE)} para 8,5`}`, I.delta(dif(mE, mEa), I.n1, 1, .05))}
      ${I.tile("Tempo por dia de estudo", mT == null ? "–" : Math.round(mT), mT == null ? "" : "min", mT == null ? "sem atividades" : "o combinado é até 45 min", I.delta(dif(mT, mTa), q => `${Math.round(q)} min`, 0, .5))}
      ${I.tile("Tabuada em 2 minutos", b == null ? "–" : Math.round(b), b == null ? "" : "de 20", b == null ? "nenhum treino no período" : `mediana de ${pl(K.B.length, "treino", "treinos")}`, I.delta(dif(b, ba), q => pl(Math.round(q), "conta", "contas"), 1, .49))}
    </section>
    <div class="i-3">
      <section class="i-g"><h2>Onde atacar</h2><p class="i-sub">Em ordem de prioridade: quanto ela erra e quantas questões sustentam</p>${pri.length ? `<div class="i-ac">${pri.slice(0, 3).map(o => `<div><b>${esc(o.habilidade)}</b><span class="ev">${esc(o.materia)} · acertou ${o.c} de ${o.t} (${pc(o.pct)})${o.antes != null ? `, antes ${pc(o.antes)}` : ""}${o.fila ? ` · ${o.fila} no caderno de erros` : ""}</span><span class="fz"><b style="font-size:15px">O que fazer:</b> ${dica(o.habilidade)}</span></div>`).join("")}</div>` : I.vazio(K.A.t ? "Nenhuma habilidade com 4 questões ou mais ficou abaixo de 85%." : "Sem questões suficientes para apontar prioridades.")}</section>
      <section class="i-g"><h2>O que mudar</h2><p class="i-sub">Rotina e registro, ${ult(nome)}</p>${mu.length ? `<div class="i-ac">${mu.map(([a, e, f]) => `<div><b>${a}</b><span class="ev">${e}</span><span class="fz"><b style="font-size:15px">Sugestão:</b> ${f}</span></div>`).join("")}</div>` : I.vazio("Nada na rotina pede mudança neste período.")}</section>
      <section class="i-g"><h2>O que manter</h2><p class="i-sub">Para elogiar e não mexer</p>${ma.length ? `<div class="i-ac">${ma.map(([a, e]) => `<div><b>${esc(a)}</b><span class="ev">${esc(e)}</span></div>`).join("")}</div>` : I.vazio("Ainda não há avanço com questões suficientes para afirmar.")}</section>
    </div>
    <div class="${K.semRD ? "" : "i-2"}">
      ${K.semRD ? "" : bloco(tAc, "Acerto nas questões de casa, por semana, nas últimas 12 semanas. Semanas com menos de 5 questões ficam de fora", I.linha([{ nome: "Acerto", cor: "#1D5FD1", pts: ac }], { max: 100, passos: [0, 25, 50, 75, 100], fmt: pc, rotulo: tAc }) + (ac.length ? I.numeros(["Semana de", "Acerto"], ac.map(p => [I.dm(p.x), pc(p.y)])) : ""))}
      ${bloco(fr ? `O plano falha mais ${fr.d % 6 ? "às " + DN[fr.d] + "s" : "aos " + DN[fr.d] + "s"}` : "Em que dias o plano falha?", `Cada quadrado é um dia, nas últimas ${S} semanas`, I.calendario(K.h, S, d => d === K.h && K.est[d] && !K.est[d].f ? "" : (K.est[d] || {}).e || "", (d, e) => K.est[d] ? `${K.est[d].f} de ${K.est[d].t} atividades` : "sem plano") + I.legCal)}
    </div>
    ${bloco("O que melhorou e o que piorou?", K.semRD ? "Acerto por habilidade desde o início, da mais fraca para a mais forte" : `Acerto por habilidade, da mais fraca para a mais forte: ${ult(nome).slice(4)} em comparação com o período anterior, de mesmo tamanho`, habilidades(K))}
    ${bloco("Quanto falta para a meta em cada matéria?", `Média das notas de 0 a 10, ${ult(nome)}`, materias(K))}
    ${bloco("Como ela chegou para estudar?", `Dias de cada resposta no check-in, ${ult(nome)}. A resposta é dela e não vale como nota`, bem(K))}`;
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-per]"); if (!b) return; n = +b.dataset.per; try { localStorage.setItem("periodo", n); } catch (x) { } render(); const q = document.querySelector(`[data-per="${n}"]`); if (q) q.focus({ preventScroll: true }); });
  return { init: c => { C = c; }, render, calcula, manchete, prioridades, mudancas, mantem };
})();
