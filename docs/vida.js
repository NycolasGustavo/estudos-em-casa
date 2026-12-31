/* Life OS 2027 — a tela Hoje da Isabella: agora, depois, momentos do dia, metas e calendário.
   Recebe do app.js as funções que já existem (ctx) e não fala direto com o banco. Sem cor de alerta e sem contagem de atraso. */
window.VIDA = (function () {
  "use strict";
  let C = null;
  const min = h => { const [a, b] = String(h || "0:0").split(":"); return (+a || 0) * 60 + (+b || 0); };
  const agoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const hhmm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const ativa = (d, dia) => !!(d && d.vida && d.vida.modelos && (dia || d.hoje) >= (d.vida.inicio || "9999"));
  const temAula = (d, dia) => { const v = d.vida || {}, s = C.diaSem(dia); return dia >= (v.aulasDe || "2027-02-11") && s >= 1 && s <= 5 && !C.ehFeriado(dia); };
  const valeNoDia = (x, dia) => !(x.dias || []).length || x.dias.includes(C.diaSem(dia));

  /* ---------- momentos ---------- */
  function momentos(d, dia) {
    const M = d.vida.modelos, lista = (temAula(d, dia) ? M.aula : M.ferias) || M.ferias || [];
    const plano = C.itensDoDia(d, dia).filter(it => !C.descartado(d, it));
    return lista.filter(m => valeNoDia(m, dia)).map(m => {
      const itens = (m.itens || []).filter(i => valeNoDia(i, dia)).slice(0, 5).map(i => ({ id: i.id, titulo: i.titulo, feito: !!(d.feitosInfo || {})[`${dia}-r-${i.id}`] }));
      const estudo = m.estudo ? plano.map(it => ({ it, feito: C.itemFeito(d, null, it) })) : [];
      const total = itens.length + estudo.length, feitos = itens.filter(i => i.feito).length + estudo.filter(i => i.feito).length;
      return Object.assign({}, m, { itens, estudo, total, feitos, completo: total > 0 && feitos === total });
    }).filter(m => m.total && !(m.tipo === "Estudo" && !m.estudo.length && !temAula(d, dia))).sort((a, b) => min(a.hora) - min(b.hora)).slice(0, 6);
  }
  // o momento de agora: vale o relógio; o que passou não cobra nada, só o estudo começado continua na tela
  function situacao(d, dia, t = agoraMin()) {
    const ms = momentos(d, dia); let i = -1;
    ms.forEach((m, k) => { if (min(m.hora) <= t) i = k; });
    const ant = ms[i - 1];
    if (ant && ant.tipo === "Estudo" && ant.estudo.some(x => x.feito) && !ant.completo && t < min(ant.hora) + 150) i--;
    const cur = ms[i] || null, atual = cur && !cur.completo ? cur : null;
    const depois = ms.slice(i + 1).find(m => !m.completo) || null;
    // tempo livre: se sobrou estudo ou casa, só um convite
    const adiantar = atual ? null : ms.slice(0, Math.max(0, i)).find(m => !m.completo && (m.tipo === "Estudo" || m.movel || m.id === "casa")) || null;
    return { ms, atual, depois, adiantar, tudo: ms.length > 0 && ms.every(m => m.completo) };
  }
  const caixa = (i, trava) => `<button type="button" class="vk ${i.feito ? "ok" : ""}" data-vk="${C.esc(i.id)}" aria-pressed="${i.feito}" ${i.feito ? "disabled" : trava ? `aria-disabled="true"` : ""}><span class="vk-q">${i.feito ? C.ico("check", 20) : ""}</span><span>${C.esc(i.titulo)}</span></button>`;
  function conteudo(d, dia, m, trava) {
    const prox = m.estudo.findIndex(x => !x.feito);
    return `${m.estudo.length ? `<div class="itens">${m.estudo.map((x, k) => C.linhaItem(d, dia, x.it, k, k === prox)).join("")}</div>` : ""}
      ${m.itens.length ? `<div class="vks">${m.itens.map(i => caixa(i, trava)).join("")}</div>` : ""}`;
  }
  const chipTipo = t => `<span class="v-tipo t-${C.esc(String(t || "Casa").toLowerCase())}">${C.esc(t || "Casa")}</span>`;
  const barra = (a, b) => `<div class="v-bar" role="img" aria-label="${a} de ${b} feitos"><i style="width:${b ? Math.round(a / b * 100) : 0}%"></i></div>`;

  function cardAgora(d, dia) {
    const s = situacao(d, dia), adulto = C.adulto();
    let corpo;
    if (s.atual) { const m = s.atual;
      corpo = `<div class="v-cab"><span class="v-k">Agora · ${C.esc(m.hora)}</span>${chipTipo(m.tipo)}</div><h2>${C.esc(m.titulo)}</h2>${barra(m.feitos, m.total)}${conteudo(d, dia, m, adulto)}`;
    } else if (s.tudo) corpo = `<span class="v-k">Agora</span><h2>Seu dia está completo!</h2><p>Você cuidou de tudo. O resto do dia é seu.</p>`;
    else if (!s.ms.length) corpo = `<span class="v-k">Agora</span><h2>Tempo livre</h2>`;
    else corpo = `<span class="v-k">Agora</span><h2>Tempo livre</h2><p>${s.depois ? `${C.esc(s.depois.titulo)} começa às <b>${C.esc(s.depois.hora)}</b>.` : "Nada marcado até o fim do dia."}</p>
      ${s.adiantar ? `<details class="v-ad"><summary>Se quiser, dá para fazer: ${C.esc(s.adiantar.titulo)}</summary>${conteudo(d, dia, s.adiantar, adulto)}</details>` : ""}`;
    const dp = s.depois;
    return `<section class="v-agora" id="estudo-hoje">${corpo}</section>
      ${dp ? `<section class="v-depois"><span class="v-k">Depois · ${C.esc(dp.hora)}</span><b>${C.esc(dp.titulo)}</b></section>` : ""}`;
  }
  // o momento aberto em "Meu dia" continua aberto depois de cada check
  const abertos = new Set();
  document.addEventListener("toggle", e => { const x = e.target; if (x.matches && x.matches("details[data-mom]") && x.isConnected) abertos[x.open ? "add" : "delete"](x.dataset.mom); }, true);
  function cardDia(d, dia) {
    const s = situacao(d, dia), t = agoraMin(), adulto = C.adulto();
    return `<section class="panel stack"><h3>Meu dia</h3><div class="v-dia">${s.ms.map(m => {
      const abre = min(m.hora) <= t + 30, cls = m.completo ? "ok" : m === s.atual ? "agora" : "";
      const linha = `<span class="v-h">${C.esc(m.hora)}</span><b>${C.esc(m.titulo)}</b>${m.completo ? `<span class="v-ok">${C.ico("check", 18)}</span>` : m === s.atual ? `<span class="v-ag">agora</span>` : ""}`;
      return abre && m !== s.atual && !m.completo ? `<details class="v-m ${cls}" data-mom="${C.esc(m.id)}" ${abertos.has(m.id) ? "open" : ""}><summary>${linha}<span class="v-abre">${m.itens.some(i => !i.feito) && !adulto ? "Marcar" : "Ver"}</span></summary>${conteudo(d, dia, m, adulto)}</details>` : `<div class="v-m ${cls}">${linha}</div>`;
    }).join("")}</div></section>`;
  }

  /* ---------- metas ---------- */
  const TRI = [["2027-02-10", "2027-05-14"], ["2027-05-17", "2027-09-03"], ["2027-09-06", "2027-12-14"]];
  const nomeNota = n => n >= 9.5 ? "Brilhou" : n >= 8.5 ? "Na meta" : n >= 7 ? "Quase lá" : "Vamos reforçar";
  const media = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const inicioPer = (p, h) => p === "mes" ? h.slice(0, 8) + "01" : p === "ano" ? h.slice(0, 4) + "-01-01" : C.segundaDe(h);
  function fracao(p, h) { const dia = new Date(h + "T12:00:00"); if (p === "mes") return dia.getDate() / new Date(dia.getFullYear(), dia.getMonth() + 1, 0).getDate(); return ((dia.getDay() + 6) % 7 + 1) / 7; }
  function estadoMeta(d, m) {
    const h = d.hoje, base = { pct: 0, txt: "", chip: "Começando", bem: null, dica: m.dica || "" };
    if (m.tipo === "notas") {
      const tri = TRI.find(t => h >= t[0] && h <= t[1]), notas = C.todasNotas(d), alvo = Number(m.alvo) || 8.5;
      const esc = tri ? notas.filter(n => n.origem === "escola" && n.data >= tri[0] && n.data <= tri[1]) : [];
      if (!esc.length) { const casa = media(notas.filter(n => n.origem === "casa" && n.data >= "2027-01-01").slice(0, 6).map(n => n.nota)); return Object.assign(base, { chip: "Aquecendo", pct: casa ? Math.min(100, casa / alvo * 100) : 0, txt: casa ? `Nos treinos de casa: ${C.fmtN(casa)}` : "As notas da escola começam em fevereiro." }); }
      const por = {}; esc.forEach(n => (por[n.materia] = por[n.materia] || []).push(n.nota));
      const ms = Object.entries(por).map(([k, v]) => ({ k, m: media(v) })).sort((a, b) => a.m - b.m), ok = ms.filter(x => x.m >= alvo).length, menor = ms[0];
      return Object.assign(base, { pct: ok / ms.length * 100, bem: ok === ms.length, chip: ok === ms.length ? "Indo muito bem" : "Precisa de carinho", txt: `${ok} de ${ms.length} matérias na meta`,
        dica: ok === ms.length ? "Continue assim!" : `Próximo passo: revisar ${menor.k} (${C.fmtN(menor.m)}, ${nomeNota(menor.m).toLowerCase()}).` });
    }
    if (m.tipo === "livros") {
      const ano = "2027", lidos = (d.livros || []).filter(l => l.status === "lido" && String(l.fim).startsWith(ano)).length, lendo = (d.livros || []).find(l => l.status === "lendo");
      const esper = h < "2027" ? 0 : +h.slice(5, 7) - 1, bem = lidos >= esper;
      return Object.assign(base, { pct: lidos / (m.alvo || 12) * 100, bem: esper || lidos ? bem : null, chip: !esper && !lidos ? "Começando" : bem ? "Indo muito bem" : "Precisa de carinho", txt: `${lidos} de ${m.alvo || 12} livros no ano`, dica: lendo ? `Continue ${lendo.titulo}: 15 minutos hoje.` : "Escolha o livro deste mês com um adulto." });
    }
    const per = m.periodo || "semana", ini = inicioPer(per, h), alvo = Number(m.alvo) || 1;
    const n = Object.keys(d.feitosInfo || {}).filter(k => k.endsWith("-meta-" + m.id) && k.slice(0, 10) >= ini && k.slice(0, 10) <= h).length;
    const nome = per === "mes" ? "neste mês" : per === "ano" ? "neste ano" : "nesta semana", feitoHoje = !!(d.feitosInfo || {})[`${h}-meta-${m.id}`];
    const ok = n >= alvo, ritmo = ini < "2027-01-01" || n / alvo >= fracao(per, h) - .35; // as metas são de 2027: antes disso ninguém está devendo
    return Object.assign(base, { pct: Math.min(100, n / alvo * 100), bem: ok || ritmo, chip: ok ? "Conseguiu!" : n && ritmo ? "Indo muito bem" : ritmo ? "Começando" : "Precisa de carinho", txt: `${n} de ${alvo} ${m.unidade || "vezes"} ${nome}`, dica: ok ? "Continue assim!" : m.dica || "", conta: true, feitoHoje });
  }
  function cardMetas(d) {
    const ms = (d.metasIsa || []).map(m => ({ m, e: estadoMeta(d, m) })); if (!ms.length) return "";
    const foco = ms.find(x => x.e.bem === false) || ms[0];
    return `<section class="panel stack v-metas"><div class="row between"><h2>Minhas metas de 2027</h2></div>
      <p class="v-passo">${C.esc(foco.m.emoji || "🎯")} <b>${C.esc(foco.m.titulo)}</b><br>${C.esc(foco.e.dica)}</p>
      <div class="v-mg">${ms.map(({ m, e }) => `<div class="v-meta"><div class="v-mt"><span class="v-e" aria-hidden="true">${C.esc(m.emoji || "🎯")}</span><b>${C.esc(m.titulo)}</b></div>${m.detalhe ? `<span class="muted small">${C.esc(m.detalhe)}</span>` : ""}
        ${barra(Math.round(e.pct), 100)}<div class="row between" style="gap:6px"><span class="muted small">${C.esc(e.txt)}</span><span class="v-chip ${e.bem === false ? "c" : ""}">${C.esc(e.chip)}</span></div>
        ${e.conta && !C.adulto() ? `<button type="button" class="ghost mini" data-vmeta="${C.esc(m.id)}" ${e.feitoHoje ? "disabled" : ""}>${e.feitoHoje ? "Anotado hoje" : "Fiz hoje"}</button>` : ""}</div>`).join("")}</div></section>`;
  }

  /* ---------- calendário ---------- */
  function eventosEm(d, dia) {
    return (d.eventos || []).filter(e => e.data === dia || (e.repete === "semanal" && dia > e.data && (!e.ate || dia <= e.ate) && C.diaSem(e.data) === C.diaSem(dia)))
      .concat((d.agenda || []).filter(a => a.data === dia).map(a => ({ id: a.id, data: a.data, hora: "", titulo: `${a.tipo}${a.materia && a.materia !== "Geral" ? " de " + a.materia : ""}${a.conteudo ? ": " + a.conteudo : ""}`, tipo: "Escola" })))
      .sort((a, b) => String(a.hora || "").localeCompare(String(b.hora || "")));
  }
  function cardEventos(d) {
    const h = d.hoje, dias = []; for (let i = 0; i <= 45 && dias.length < 4; i++) { const x = C.addDias(h, i), ev = eventosEm(d, x); if (ev.length) dias.push([x, ev]); }
    const hojeTem = dias.length && dias[0][0] === h;
    return `<section class="panel stack"><h3>Calendário</h3>${hojeTem ? "" : `<span class="muted">Hoje não tem compromisso marcado.</span>`}
      ${dias.map(([x, ev]) => `<div class="v-ev"><span class="v-ed"><b>${x === h ? "Hoje" : x === C.addDias(h, 1) ? "Amanhã" : C.DIAS[C.diaSem(x)].slice(0, 3)}</b><small>${C.dataBR(x)}</small></span><div>${ev.map(e => `<div><b>${e.hora ? C.esc(e.hora) + " · " : ""}${C.esc(e.titulo)}</b>${e.levar ? `<span class="muted small"> Levar: ${C.esc(e.levar)}</span>` : ""}</div>`).join("")}</div></div>`).join("")}</section>`;
  }

  /* ---------- check-in ---------- */
  const ci = {};
  const PERG = [["sono", "Como você dormiu?", [["bem", "😴 Bem"], ["mais", "😐 Mais ou menos"], ["mal", "🥱 Mal"]]],
    ["humor", "Como você está se sentindo?", [["animada", "😄 Animada"], ["bem", "🙂 Bem"], ["maisoumenos", "😐 Mais ou menos"], ["triste", "😟 Triste ou preocupada"], ["irritada", "😠 Irritada"]]],
    ["energia", "E a sua energia?", [["cansada", "🪫 Cansada"], ["normal", "🔋 Normal"], ["eletrica", "⚡ Elétrica"]]]];
  function cardCheckin(d) {
    if (d.humorHoje) return ["triste", "irritada", "maisoumenos"].includes(d.humorHoje.humor) ? C.cardMotivo(d) : ""; // se está bem, não prolonga
    if (C.adulto()) return "";
    const p = PERG.find(x => !ci[x[0]]) || PERG[2];
    return `<section class="panel stack v-ci"><h3>${p[1]}</h3><div class="v-ops">${p[2].map(([k, t]) => `<button type="button" class="ghost" data-vci="${p[0]}:${k}">${t}</button>`).join("")}</div><button type="button" class="v-link" data-vci="nao">Prefiro não dizer</button></section>`;
  }

  /* ---------- hora e tempo ---------- */
  const ceu = c => c === 0 ? "☀️" : c <= 2 ? "🌤️" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 82 && c >= 51 ? "🌧️" : c >= 95 ? "⛈️" : "☁️";
  const climaTxt = () => { const c = C.store.get("clima", null); return c && Date.now() - c.em < 3 * 3600e3 ? `${ceu(c.cod)} ${Math.round(c.t)}°` : ""; };
  async function buscaClima(d) {
    const l = d.vida && d.vida.clima, c = C.store.get("clima", null);
    if (!l || l.lat == null || (c && Date.now() - c.em < 30 * 60e3)) return;
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${+l.lat}&longitude=${+l.lon}&current=temperature_2m,weather_code&daily=precipitation_probability_max&forecast_days=1&timezone=America%2FSao_Paulo`);
      const j = await r.json(); if (!j.current) return;
      C.store.set("clima", { t: j.current.temperature_2m, cod: j.current.weather_code, chuva: (j.daily && j.daily.precipitation_probability_max || [])[0] || 0, em: Date.now() });
      document.querySelectorAll(".v-clima").forEach(e => { e.textContent = climaTxt(); });
    } catch (e) { } // sem previsão a tela segue igual
  }
  const relogio = () => `<div class="v-topo"><b class="v-hora">${hhmm()}</b><span class="v-clima">${climaTxt()}</span></div>`;
  setInterval(() => { document.querySelectorAll(".v-hora").forEach(e => { if (e.textContent !== hhmm()) e.textContent = hhmm(); }); }, 5000);

  const saud = () => { const x = new Date().getHours(); return x < 12 ? "Bom dia" : x < 18 ? "Boa tarde" : "Boa noite"; };
  /* ---------- meus números da semana: só o que já foi conquistado, sem comparar nem cobrar ---------- */
  function cardSemana(d, h) {
    if (!window.IND) return "";
    const ini = C.segundaDe(h), dias = [1, 2, 3, 4, 5].map((_, i) => C.addDias(ini, i)), na = x => x && x >= ini && x <= h, F = d.feitosInfo || {};
    const hist = (d.historico || []).filter(x => na(x.data)), its = (d.plano || []).filter(p => p._id >= ini && p._id <= C.addDias(ini, 6)).flatMap(p => (p.itens || []).filter(i => !C.descartado(d, i)));
    const feitas = its.filter(i => C.itemFeito(d, null, i)).length, estudou = new Set(hist.map(x => x.data).concat(its.filter(i => F[i.id] && na(F[i.id].data)).map(i => F[i.id].data)));
    const ce = hist.reduce((s, x) => s + (+x.pontos || 0), 0), to = hist.reduce((s, x) => s + (+x.max || 0), 0);
    const lidos = (d.livros || []).filter(l => l.status === "lido" && String(l.fim).startsWith(h.slice(0, 4))).length, lendo = (d.livros || []).find(l => l.status === "lendo");
    const dots = `<span class="v-dots">${dias.map((x, i) => `<span class="${estudou.has(x) ? "on" : ""} ${x === h ? "hj" : ""}"><i>${estudou.has(x) ? C.ico("check", 15) : ""}</i>${["S", "T", "Q", "Q", "S"][i]}</span>`).join("")}</span>`;
    return `<section class="v-sem"><h2>Minha semana em números</h2><div class="i-tiles n2">
      <div class="i-tile"><span class="i-r">Dias em que estudei</span>${dots}<span class="i-f">${estudou.size ? `${estudou.size} ${estudou.size === 1 ? "dia" : "dias"} nesta semana` : "A semana está começando"}</span></div>
      ${IND.tile("Atividades prontas", feitas, its.length ? `de ${its.length}` : "", its.length ? "nesta semana" : "Nenhuma marcada nesta semana")}
      ${IND.tile("Perguntas que acertei", ce, to ? `de ${to}` : "", to ? "nas atividades da semana" : "Aparece depois da primeira atividade")}
      ${IND.tile("Livros que terminei", lidos, "neste ano", lendo ? `Lendo: ${C.esc(lendo.titulo)}` : "Escolha o próximo com um adulto")}</div></section>`;
  }

  const COR = { verde: "verde", amarelo: "amarela", vermelho: "vermelha" };
  function home(d) {
    const h = d.hoje, s = situacao(d, h), falta = s.ms.filter(m => !m.completo).length, ev = eventosEm(d, h).length, atv = s.ms.reduce((n, m) => n + m.estudo.length, 0);
    setTimeout(() => buscaClima(d), 50);
    const resumo = [s.ms.length ? (falta ? `${falta} ${falta === 1 ? "momento" : "momentos"} pela frente` : "dia completo") : "dia livre", atv ? `${atv} ${atv === 1 ? "atividade" : "atividades"} de estudo` : "sem estudo hoje", ev ? `${ev} ${ev === 1 ? "compromisso" : "compromissos"}` : ""].filter(Boolean).join(" · ");
    const feitos = s.ms.filter(m => m.completo).length, tot = s.ms.length, r = 46, c = 2 * Math.PI * r;
    return `<section class="i-hero v-hero"><div><p class="i-k">${C.DIAS[C.diaSem(h)]}, ${C.dataBR(h)}</p><h1>${saud()}, ${C.esc((d.nome || "").split(" ")[0] || "Isabella")}!</h1><p>${resumo[0].toUpperCase() + resumo.slice(1)}</p>${d.corSemana && COR[d.corSemana] ? `<span class="v-cor ${d.corSemana}">Semana ${COR[d.corSemana]}</span>` : ""}</div>
      <div class="v-dir">${tot ? `<div class="v-anel" role="img" aria-label="${feitos} de ${tot} momentos do dia completos"><svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="${r}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="9"/>${feitos ? `<circle cx="52" cy="52" r="${r}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-dasharray="${c * feitos / tot} ${c}" transform="rotate(-90 52 52)"/>` : ""}</svg><div>${feitos}/${tot}<small>do dia</small></div></div>` : ""}${relogio()}</div></section>
      <div class="v-lay"><div class="stack">${cardCheckin(d)}${cardAgora(d, h)}${cardDeveres(d)}${cardSemana(d, h)}${cardMetas(d)}</div>
      <aside class="stack">${C.adulto() ? "" : `<section class="v-lumi"><button type="button" data-vlumi="ajuda">Me ajuda<small>tirar uma dúvida com o Lumi</small></button><button type="button" class="des" data-vlumi="desabafo">Desabafo<small>contar o que estou sentindo</small></button></section>`}
        ${cardDia(d, h)}${cardEventos(d)}${C.cardEstrelas(d)}</aside></div>`;
  }
  function cardDeveres(d) {
    const ds = (d.deveres || []).filter(x => x.estado === "aberto"); if (!ds.length) return "";
    return `<section class="panel stack"><h3>Deveres da escola</h3>${ds.map(x => `<div class="row between" style="gap:10px"><span>${C.esc(x.texto || "")}</span><button class="mini" data-dever="${C.esc(x.id)}">Já fiz</button></div>`).join("")}</section>`;
  }

  /* ---------- cliques ---------- */
  function clique(b, d, redesenha) {
    const h = d.hoje, marca = (id, msg) => {
      if (C.adulto()) return C.toast("Só a Isabella marca, no login dela. Aqui é só para ver.");
      d.feitosInfo = d.feitosInfo || {}; if (d.feitosInfo[id]) return;
      const antes = situacao(d, h).ms.filter(m => m.completo).length;
      d.feitosInfo[id] = { data: h, em: new Date().toISOString() }; d.feitos.push(id); redesenha();
      if (msg) C.toast(msg);
      const fechou = situacao(d, h).ms.filter(m => m.completo).length > antes;
      if (fechou) C.toast("Momento completo! Muito bem!");
      C.api("marcarFeito", { item: id }).then(() => { if (fechou) C.lumiEvento("terminei"); }).catch(e => { delete d.feitosInfo[id]; d.feitos = d.feitos.filter(x => x !== id); redesenha(); C.toast(e.message); });
    };
    if (b.dataset.vk) { marca(`${h}-r-${b.dataset.vk}`); return true; }
    if (b.dataset.vmeta) { marca(`${h}-meta-${b.dataset.vmeta}`, "Anotado na sua meta!"); return true; }
    if (b.dataset.vlumi) { C.lumiAbrir(b.dataset.vlumi); return true; }
    if (b.dataset.vci) {
      if (b.dataset.vci !== "nao") { const [k, v] = b.dataset.vci.split(":"); ci[k] = v; if (k !== "energia") { redesenha(); return true; } }
      const nao = b.dataset.vci === "nao", dados = { sono: ci.sono || "", humor: nao ? ci.humor || "nao_disse" : ci.humor, energia: ci.energia || "" }; b.disabled = true;
      const salva = respirou => C.api("registrarHumor", Object.assign({ respirou }, dados)).then(() => { Object.keys(ci).forEach(k => delete ci[k]); d.humorHoje = Object.assign({ data: h }, dados); redesenha(); }).catch(e => { b.disabled = false; C.toast(e.message); });
      if (!nao && (dados.humor === "triste" || dados.humor === "irritada")) { C.toast("Obrigada por contar. Vamos respirar 1 minuto."); C.respiracao(salva); } else salva(false);
      return true;
    }
    return false;
  }
  // troca o momento na virada do relógio, sem recarregar
  let ult = "";
  const mudou = d => { const s = situacao(d, d.hoje), k = `${s.atual && s.atual.id}|${s.depois && s.depois.id}`; const m = ult && ult !== k; ult = k; return m; };
  return { init: c => { C = c; }, ativa, temAula, home, clique, relogio, mudou, nomeNota, momentos, situacao, eventosEm, estadoMeta };
})();
