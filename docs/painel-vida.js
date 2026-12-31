/* Life OS 2027 — painel dos adultos: semana a aprovar, calendário, metas, ocorrências, reunião de domingo e rotina.
   As ocorrências só recebem complementos: o banco recusa alterar ou apagar. */
window.PAINEL_VIDA = (function () {
  "use strict";
  let C = null, D = {}, sub = "semana";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const br = s => s ? s.slice(0, 10).split("-").reverse().join("/") : "";
  const add = (iso, n) => { const x = new Date(iso + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const segunda = iso => add(iso, -((new Date(iso + "T12:00:00").getDay() + 6) % 7));
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const dsem = iso => DIAS[new Date(iso + "T12:00:00").getDay()];
  const lista = c => D[c] || [];
  const SUBS = [["semana", "Semana de estudo"], ["calendario", "Calendário"], ["metas", "Metas dela"], ["ocorrencias", "Ocorrências"], ["reuniao", "Reunião de domingo"], ["rotina", "Rotina do dia"]];
  const val = id => ($(id) || {}).value || "";
  const marcados = nome => [...document.querySelectorAll(`[name="${nome}"]:checked`)].map(x => x.value);
  const opc = (nome, ops, tipo = "checkbox") => `<div class="chips">${ops.map(o => `<label class="pv-op"><input type="${tipo}" name="${nome}" value="${esc(o)}"> ${esc(o)}</label>`).join("")}</div>`;

  /* ---------- semana de estudo ---------- */
  function semana() {
    const h = C.hoje(), dias = lista("plano").filter(p => p._id >= h && p._id <= add(h, 21)).sort((a, b) => a._id.localeCompare(b._id));
    if (!dias.length) return `<div class="panel"><h2>Semana de estudo</h2><p class="tag">Nenhuma atividade montada para as próximas semanas.</p></div>`;
    const por = {}; dias.forEach(p => (por[segunda(p._id)] = por[segunda(p._id)] || []).push(p));
    return Object.entries(por).map(([s, ps]) => { const falta = ps.filter(p => p.aprovado === false);
      return `<div class="panel"><div class="card-h"><h2>Semana de ${br(s).slice(0, 5)}</h2>${falta.length ? `<button class="btn" data-pv="aprovar" data-s="${s}">Aprovar esta semana</button>` : `<span class="pill good">aprovada</span>`}</div>
        ${falta.length ? `<p class="tag">Ela só vê estas atividades depois da aprovação. Abra cada uma para conferir as perguntas e o vídeo.</p>` : ""}
        ${ps.map(p => `<h3 style="margin:14px 0 4px">${dsem(p._id)}, ${br(p._id).slice(0, 5)}</h3>${(p.itens || []).map(i => `<div class="pv-l"><span>${esc(i.titulo)} <span class="tag">${i.minutos ? i.minutos + " min" : ""}${i.materia ? " · " + esc(i.materia) : ""}</span></span><span>${i.yt ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${esc(i.yt)}">Ver vídeo</a>` : ""}${i.provaId ? `<a class="btn ghost" href="index.html#/adulto/ver/${encodeURIComponent(i.provaId)}">Ver perguntas</a>` : ""}${p.aprovado === false ? `<button class="btn ghost" data-pv="tirar" data-dia="${p._id}" data-id="${esc(i.id)}">Tirar</button>` : ""}</span></div>`).join("")}`).join("")}</div>`; }).join("");
  }
  /* ---------- calendário ---------- */
  function calendario() {
    const h = C.hoje(), ev = lista("eventos").filter(e => e.data >= h || (e.repete && (!e.ate || e.ate >= h))).sort((a, b) => a.data.localeCompare(b.data) || String(a.hora).localeCompare(String(b.hora)));
    return `<div class="grid2"><div class="panel"><h2>Novo compromisso</h2><div class="entry">
        <label>O que é<input id="ev-tit" maxlength="120" placeholder="Ex.: visita, consulta, passeio"></label><label>Dia<input id="ev-data" type="date" value="${h}"></label><label>Hora<input id="ev-hora" type="time"></label>
        <label>Tipo<select id="ev-tipo">${["Família", "Escola", "Esporte", "Saúde", "Passeio", "Outro"].map(t => `<option>${t}</option>`).join("")}</select></label><label>O que levar<input id="ev-levar" maxlength="160"></label>
        <label>Repete<select id="ev-rep"><option value="">Não repete</option><option value="semanal">Toda semana</option></select></label><label>Até (se repete)<input id="ev-ate" type="date"></label>
        <label class="pv-op"><input id="ev-ad" type="checkbox"> Só os adultos veem</label></div><button class="btn" data-pv="evento">Guardar compromisso</button> <span class="msg" id="pv-msg" role="status"></span></div>
      <div class="panel"><h2>Próximos</h2>${ev.map(e => `<div class="pv-l"><span><b>${br(e.data)}${e.hora ? " às " + esc(e.hora) : ""}</b> ${esc(e.titulo)} <span class="tag">${esc(e.tipo || "")}${e.repete ? ` · toda ${dsem(e.data).toLowerCase()}${e.ate ? " até " + br(e.ate) : ""}` : ""}${e.soAdultos ? " · só adultos" : ""}</span></span>${C.del("eventos", e._id)}</div>`).join("") || `<p class="tag">Nenhum compromisso marcado.</p>`}<p class="tag">A ligação com o Google Agenda ainda não está ativa: por enquanto, o que for criado aqui aparece só no app.</p></div></div>`;
  }
  /* ---------- metas ---------- */
  function metas() {
    const ms = lista("metas_isa").slice().sort((a, b) => (a.ordem || 99) - (b.ordem || 99));
    return `<div class="panel"><h2>Metas que ela vê na tela Hoje</h2><p class="tag">A frase de ajuda aparece quando a meta precisa de atenção.</p>
      ${ms.map(m => `<div class="entry pv-meta" data-vmid="${esc(m._id)}"><label style="flex:3">Meta<input data-c="titulo" value="${esc(m.titulo)}"></label><label>Alvo<input data-c="alvo" type="number" step="0.5" min="0" value="${esc(m.alvo)}"></label>
        ${m.tipo === "contagem" ? `<label>Período<select data-c="periodo">${[["semana", "por semana"], ["mes", "por mês"]].map(([k, t]) => `<option value="${k}" ${m.periodo === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>` : ""}
        <label style="flex:3">Ajuda<input data-c="dica" value="${esc(m.dica || "")}"></label><label class="pv-op"><input data-c="ativo" type="checkbox" ${m.ativo === false ? "" : "checked"}> Mostrar</label></div>`).join("")}
      <button class="btn" data-pv="metas">Salvar metas</button> <button class="btn ghost" data-pv="nova-meta">Acrescentar meta</button> <span class="msg" id="pv-msg" role="status"></span></div>`;
  }
  /* ---------- ocorrências ---------- */
  const FATOS = { ruim: ["Mentiu ou escondeu", "Desrespeitou um adulto", "Desobedeceu a um combinado", "Pegou algo sem pedir", "Brigou ou machucou alguém", "Usou tela fora da regra", "Problema na escola", "Outro"],
    bom: ["Contou a verdade", "Ajudou sem pedir", "Cumpriu um combinado difícil", "Cuidou de alguém", "Pediu desculpas", "Teve coragem", "Outro"] };
  const LUGAR = ["Em casa", "Na escola", "Na casa de parentes", "Na rua ou passeio", "Na internet"];
  const MEDIDA = ["Conversa", "Reparou o que fez", "Sem telas", "Sem jogos", "Semana amarela", "Semana vermelha", "Elogio", "Nenhuma"];
  let tom = "ruim";
  function ocorrencias() {
    const os = lista("ocorrencias").slice().sort((a, b) => String(b.em).localeCompare(String(a.em)));
    return `<div class="panel"><h2>Registrar</h2><div class="chips"><button class="${tom === "ruim" ? "on" : ""}" data-pv="tom" data-t="ruim">Ocorrência</button><button class="${tom === "bom" ? "on" : ""}" data-pv="tom" data-t="bom">Momento bom</button></div>
      <div class="entry" style="margin-top:12px"><label>Dia<input id="oc-data" type="date" value="${C.hoje()}" max="${C.hoje()}"></label><label>Hora<input id="oc-hora" type="time"></label></div>
      <p><b>O que aconteceu</b></p>${opc("oc-fato", FATOS[tom])}<p><b>Onde</b></p>${opc("oc-lugar", LUGAR, "radio")}<p><b>O que fizemos</b></p>${opc("oc-medida", MEDIDA)}
      <div class="entry" style="margin-top:12px"><label>Duração da medida<input id="oc-dur" maxlength="80" placeholder="Ex.: 3 dias"></label></div>
      <label class="pv-t">Observações: o fato, o que veio antes e o que foi dito<textarea id="oc-obs" rows="4" maxlength="4000"></textarea></label>
      <label class="pv-t">Como terminou<textarea id="oc-fim" rows="2" maxlength="1500"></textarea></label>
      <p class="tag">Depois de salvo, o registro não pode ser alterado nem apagado. Dá para acrescentar complementos. Ela não vê esta aba.</p>
      <button class="btn" data-pv="ocorrencia">Salvar registro</button> <span class="msg" id="pv-msg" role="status"></span></div>
      ${os.map(o => `<div class="panel"><div class="card-h"><h2>${br(o.data)}${o.hora ? " às " + esc(o.hora) : ""}</h2><span class="pill ${o.tom === "bom" ? "good" : "na"}">${o.tom === "bom" ? "momento bom" : "ocorrência"}</span></div>
        <p><b>${esc((o.fatos || []).join(", "))}</b>${o.lugar ? ` · ${esc(o.lugar)}` : ""}</p>${o.obs ? `<p style="white-space:pre-wrap">${esc(o.obs)}</p>` : ""}${(o.medidas || []).length ? `<p><b>O que fizemos:</b> ${esc(o.medidas.join(", "))}${o.duracao ? ` (${esc(o.duracao)})` : ""}</p>` : ""}${o.fim ? `<p><b>Como terminou:</b> ${esc(o.fim)}</p>` : ""}
        ${(o.complementos || []).map(c => `<p class="pv-comp"><span class="tag">${br(c.em)} · ${esc(c.quem)}</span><br>${esc(c.texto)}</p>`).join("")}
        <p class="tag">Registrado por ${esc(o.quem)} em ${new Date(o.em).toLocaleString("pt-BR")}</p>
        <div class="entry"><label style="flex:1">Complemento<input id="cp-${esc(o._id)}" maxlength="1500"></label><button class="btn ghost" data-pv="complemento" data-id="${esc(o._id)}">Acrescentar</button></div></div>`).join("")}`;
  }
  /* ---------- reunião de domingo ---------- */
  const COR = { verde: "Verde", amarelo: "Amarela", vermelho: "Vermelha" };
  const ROTEIRO = [["elogios", "1. Elogio para cada um", "Cada pessoa faz um elogio para as outras."], ["funcionou", "2. O que funcionou"], ["melhorar", "3. O que melhorar", "Uma coisa só, combinada juntos."], ["eventos", "4. Eventos e recados da semana"], ["justificativa", "5. Por que esta cor", "Só comportamento conta. Notas, humor, saúde e tarefa esquecida não entram."], ["fim", "6. Recados finais e abraço"]];
  function sugestao(s) {
    const h = C.hoje(), ruins = lista("ocorrencias").filter(o => o.tom !== "bom").sort((a, b) => b.data.localeCompare(a.data)), sem = lista("semanas").filter(x => x.cor && x._id < s).sort((a, b) => b._id.localeCompare(a._id))[0];
    const dias = ruins.length ? Math.round((new Date(h) - new Date(ruins[0].data)) / 864e5) : 999, n = ruins.filter(o => o.data >= add(h, -6)).length, ant = sem ? sem.cor : "verde";
    if (n >= 3) return ["vermelho", `${n} ocorrências em 7 dias.`];
    if (ant === "vermelho") return dias >= 3 ? ["amarelo", `${dias} dias sem ocorrência: pode passar para amarela.`] : ["vermelho", "Ainda não passaram 3 dias sem ocorrência."];
    if (n) return ["amarelo", `${n} ${n === 1 ? "ocorrência" : "ocorrências"} em 7 dias.`];
    return ["verde", ant === "amarelo" ? "Uma semana sem ocorrência: volta para verde." : "Nenhuma ocorrência na semana."];
  }
  function reuniao() {
    const h = C.hoje(), s = new Date(h + "T12:00:00").getDay() === 0 ? add(h, 1) : segunda(h), r = lista("semanas").find(x => x._id === s) || {}, ini = add(s, -7);
    const [cor, por] = sugestao(s), f = lista("feitos").filter(x => x.data >= ini && x.data < s), hum = lista("humor").filter(x => x.data >= ini && x.data < s);
    const pl = lista("plano").filter(p => p._id >= ini && p._id < s && p.aprovado !== false).flatMap(p => p.itens || []), ft = new Set(f.map(x => x._id)), tent = (C.extra().tentativas || []);
    const feitas = pl.filter(i => ft.has(i.id) || (i.provaId && tent.some(t => t.provaId === i.provaId))).length, al = lista("lumi_alertas").filter(a => a.dia >= ini && a.dia < s), oc = lista("ocorrencias").filter(o => o.data >= ini && o.data < s);
    const cont = (c, m) => Object.entries(hum.reduce((o, x) => { if (x[c]) o[x[c]] = (o[x[c]] || 0) + 1; return o; }, {})).map(([k, n]) => `${m[k] || k}: ${n}`).join(", ") || "sem registro";
    return `<div class="panel"><h2>Resumo de ${br(ini).slice(0, 5)} a ${br(add(s, -1)).slice(0, 5)}</h2><div class="pv-res">
        <div><b>${feitas} de ${pl.length}</b><span>atividades de estudo</span></div><div><b>${f.filter(x => /-r-/.test(x._id)).length}</b><span>itens da rotina feitos</span></div><div><b>${oc.filter(o => o.tom === "bom").length}</b><span>momentos bons</span></div><div><b>${oc.filter(o => o.tom !== "bom").length}</b><span>ocorrências</span></div></div>
        <p><b>Sono:</b> ${esc(cont("sono", { bem: "bem", mais: "mais ou menos", mal: "mal" }))}<br><b>Humor:</b> ${esc(cont("humor", { animada: "animada", bem: "bem", maisoumenos: "mais ou menos", triste: "triste ou preocupada", irritada: "irritada", nao_disse: "preferiu não dizer" }))}</p>
        ${al.length ? `<details><summary>${al.length} avisos do Lumi na semana</summary>${al.slice().sort((a, b) => "alta media baixa".indexOf(a.gravidade) - "alta media baixa".indexOf(b.gravidade)).slice(0, 12).map(a => `<p class="tag">${br(a.dia).slice(0, 5)} · ${esc(a.motivo)}</p>`).join("")}</details>` : ""}</div>
      <div class="panel"><h2>Reunião em família · 20 minutos</h2>${ROTEIRO.slice(0, 4).map(([k, t, a]) => campo(k, t, a, r)).join("")}
        <p><b>Cor da semana de ${br(s).slice(0, 5)}</b></p><p class="tag">Sugestão: <b>${COR[cor]}</b>. ${esc(por)} Quem decide são vocês.</p><div class="chips">${Object.entries(COR).map(([k, t]) => `<label class="pv-op"><input type="radio" name="re-cor" value="${k}" ${r.cor === k ? "checked" : ""}> ${t}</label>`).join("")}</div>
        <p class="tag">Em qualquer cor ela continua nas refeições, nas conversas e na leitura com vocês.</p>${ROTEIRO.slice(4).map(([k, t, a]) => campo(k, t, a, r)).join("")}
        <button class="btn" data-pv="reuniao" data-s="${s}">Salvar reunião</button> <span class="msg" id="pv-msg" role="status"></span></div>`;
  }
  const campo = (k, t, a, r) => `<label class="pv-t"><b>${t}</b>${a ? `<span class="tag">${a}</span>` : ""}<textarea id="re-${k}" rows="2" maxlength="2000">${esc(r[k] || "")}</textarea></label>`;
  /* ---------- rotina ---------- */
  let modelo = "ferias";
  const vida = () => lista("rotina").find(x => x._id === "vida");
  function rotina() {
    const v = vida(); if (!v) return `<div class="panel"><p class="tag">A rotina de 2027 ainda não foi configurada.</p></div>`;
    return `<div class="panel"><div class="card-h"><h2>Momentos do dia</h2><div class="chips">${[["ferias", "Férias e fim de semana"], ["aula", "Dia de aula"]].map(([k, t]) => `<button class="${modelo === k ? "on" : ""}" data-pv="modelo" data-m="${k}">${t}</button>`).join("")}</div></div>
      <p class="tag">Um item por linha, até 5 por dia. Para valer só em alguns dias, termine com os dias entre colchetes: [seg qua].</p>
      ${(v.modelos[modelo] || []).map((m, k) => `<div class="entry pv-mom" data-k="${k}"><label>Hora<input type="time" data-c="hora" value="${esc(m.hora)}"></label><label style="flex:2">Momento<input data-c="titulo" value="${esc(m.titulo)}"></label><label style="flex:4">Itens<textarea data-c="itens" rows="${Math.max(2, (m.itens || []).length)}">${esc((m.itens || []).map(i => i.titulo + ((i.dias || []).length ? ` [${i.dias.map(d => SIG[d]).join(" ")}]` : "")).join("\n"))}</textarea></label></div>`).join("")}
      <div class="entry"><label>Conversa da escola abre às<input id="ro-conv" type="time" value="${esc(v.conversaHora || "14:00")}"></label><label>Primeiro dia de aula<input id="ro-aulas" type="date" value="${esc(v.aulasDe || "")}"></label></div>
      <button class="btn" data-pv="rotina">Salvar rotina</button> <span class="msg" id="pv-msg" role="status"></span></div>`;
  }
  const SIG = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
  const sem = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function lerItens(texto, antigos) {
    const usados = new Set();
    return texto.split("\n").map(l => l.trim()).filter(Boolean).map((l, k) => {
      const m = l.match(/^(.*?)\s*\[([^\]]+)\]$/), titulo = (m ? m[1] : l).slice(0, 90), dias = m ? sem(m[2]).split(/[\s,]+/).map(x => SIG.indexOf(x.slice(0, 3))).filter(x => x >= 0) : [];
      const a = antigos.find(i => sem(i.titulo) === sem(titulo) && !usados.has(i.id)) || (antigos[k] && !usados.has(antigos[k].id) && !texto.includes(antigos[k].titulo) ? antigos[k] : null);
      let id = a ? a.id : sem(titulo).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "item"; while (usados.has(id)) id += "2"; usados.add(id);
      return Object.assign({ id, titulo }, dias.length ? { dias } : {});
    });
  }

  function render() {
    const el = $("pv"); if (!el) return;
    if (el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; // não apaga o que está sendo escrito
    desenha();
  }
  const desenha = () => { const el = $("pv"); el.innerHTML = `<div class="chips" role="tablist">${SUBS.map(([k, t]) => `<button class="${sub === k ? "on" : ""}" data-pv="sub" data-k="${k}">${t}</button>`).join("")}</div>` + { semana, calendario, metas, ocorrencias, reuniao, rotina }[sub](); };
  const msg = (t, ok) => { const m = $("pv-msg"); if (m) { m.textContent = t; m.className = "msg " + (ok ? "ok" : "err"); } };
  async function grava(col, id, data, merge, texto) { await C.api("gravarDoc", Object.assign({ col, data, merge: !!merge }, id ? { id } : {})); await C.refresh(); desenha(); msg(texto || "Salvo.", true); }
  const limpo = o => { const x = Object.assign({}, o); delete x._id; return x; };
  async function acao(b) {
    const k = b.dataset.pv;
    if (k === "sub") { sub = b.dataset.k; return desenha(); }
    if (k === "tom") { tom = b.dataset.t; return desenha(); }
    if (k === "modelo") { modelo = b.dataset.m; return desenha(); }
    b.disabled = true;
    try {
      if (k === "aprovar") { for (const p of lista("plano").filter(p => p.aprovado === false && segunda(p._id) === b.dataset.s)) await C.api("gravarDoc", { col: "plano", id: p._id, data: { aprovado: true, aprovadoPor: C.nome(), aprovadoEm: new Date().toISOString() }, merge: true }); await C.refresh(); return desenha(); }
      if (k === "tirar") { const p = lista("plano").find(x => x._id === b.dataset.dia); return await grava("plano", p._id, { itens: p.itens.filter(i => i.id !== b.dataset.id) }, true); }
      if (k === "evento") { const t = val("ev-tit").trim(), data = val("ev-data"); if (!t || !data) throw new Error("Escreva o que é e escolha o dia."); return await grava("eventos", "", { titulo: t, data, hora: val("ev-hora"), tipo: val("ev-tipo"), levar: val("ev-levar").trim(), repete: val("ev-rep"), ate: val("ev-ate"), soAdultos: $("ev-ad").checked, quem: C.nome(), em: new Date().toISOString() }, false, "Compromisso guardado."); }
      if (k === "metas") { for (const e of document.querySelectorAll("[data-vmid]")) { const o = {}; e.querySelectorAll("[data-c]").forEach(i => { o[i.dataset.c] = i.type === "checkbox" ? i.checked : i.type === "number" ? Number(i.value) : i.value.trim(); }); if (!o.titulo) throw new Error("Toda meta precisa de um nome."); await C.api("gravarDoc", { col: "metas_isa", id: e.dataset.vmid, data: o, merge: true }); } await C.refresh(); desenha(); return msg("Metas salvas.", true); }
      if (k === "nova-meta") return await grava("metas_isa", "", { ordem: lista("metas_isa").length + 1, emoji: "⭐", titulo: "Nova meta", tipo: "contagem", alvo: 1, periodo: "semana", unidade: "vezes", dica: "", ativo: false }, false, "Escreva a meta, marque Mostrar e salve.");
      if (k === "ocorrencia") { const fatos = marcados("oc-fato"); if (!fatos.length) throw new Error("Marque o que aconteceu."); if (!val("oc-data")) throw new Error("Escolha o dia."); if (fatos.includes("Outro") && !val("oc-obs").trim()) throw new Error("Em Outro, conte o que foi nas observações."); return await grava("ocorrencias", "", { tom, data: val("oc-data"), hora: val("oc-hora"), fatos, lugar: marcados("oc-lugar")[0] || "", medidas: marcados("oc-medida"), duracao: val("oc-dur").trim(), obs: val("oc-obs").trim(), fim: val("oc-fim").trim(), quem: C.nome(), em: new Date().toISOString(), complementos: [] }, false, "Registro salvo."); }
      if (k === "complemento") { const id = b.dataset.id, t = val("cp-" + id).trim(); if (!t) throw new Error("Escreva o complemento."); const o = lista("ocorrencias").find(x => x._id === id); return await grava("ocorrencias", id, { complementos: (o.complementos || []).concat({ texto: t, quem: C.nome(), em: new Date().toISOString() }) }, true, "Complemento salvo."); }
      if (k === "reuniao") { const cor = marcados("re-cor")[0]; if (!cor) throw new Error("Escolha a cor da semana."); if (!val("re-justificativa").trim()) throw new Error("Escreva por que esta cor."); const o = { cor, quem: C.nome(), em: new Date().toISOString() }; ROTEIRO.forEach(([c]) => { o[c] = val("re-" + c).trim(); }); return await grava("semanas", b.dataset.s, o, true, "Reunião salva."); }
      if (k === "rotina") { const v = JSON.parse(JSON.stringify(limpo(vida()))), ms = v.modelos[modelo];
        document.querySelectorAll(".pv-mom").forEach(e => { const m = ms[+e.dataset.k]; e.querySelectorAll("[data-c]").forEach(i => { if (i.dataset.c === "itens") m.itens = lerItens(i.value, m.itens || []); else m[i.dataset.c] = i.value.trim(); }); if (!m.hora || !m.titulo) throw new Error("Todo momento precisa de hora e nome."); for (let d = 0; d < 7; d++) if (m.itens.filter(i => !(i.dias || []).length || i.dias.includes(d)).length > 5) throw new Error(`${m.titulo}: no máximo 5 itens por dia.`); });
        const ids = ms.flatMap(m => m.itens.map(i => i.id)), rep = ids.find((x, i) => ids.indexOf(x) !== i); if (rep) throw new Error("Há um item repetido em dois momentos. Mude o nome de um deles.");
        ms.sort((a, b2) => a.hora.localeCompare(b2.hora)); v.conversaHora = val("ro-conv") || "14:00"; v.aulasDe = val("ro-aulas") || v.aulasDe; return await grava("rotina", "vida", v, false, "Rotina salva."); }
    } catch (e) { b.disabled = false; msg(e.message, false); if (!$("pv-msg")) alert(e.message); }
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-pv]"); if (b) acao(b); });
  return { init: c => { C = c; }, dados: d => { D = d; render(); }, sugestao, lerItens };
})();
