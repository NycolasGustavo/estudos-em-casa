/* Ponte com o Obsidian: grava na pasta do cofre, direto do navegador do adulto, o que o Lumi anotou sobre a Isa.
   Cada nota tem um trecho automático entre MARCA_I e MARCA_F; tudo o que for escrito fora dele é preservado.
   Só funciona no Chrome/Edge do computador (File System Access API). Nada passa por servidor. */
window.OBSIDIAN = (function () {
  "use strict";
  const CAMINHO = ["Projects", "Projeto LifeOS"], SUB = "Isa";
  const MARCA_I = "%% lumi:inicio (trecho automático, escreva fora dele) %%", MARCA_F = "%% lumi:fim %%";
  const CATS = [["como_aprende", "Como aprende"], ["dificuldade", "Dificuldades"], ["conquista", "Conquistas"], ["interesse", "Interesses"],
    ["preferencia", "Preferências"], ["sentimentos", "Sentimentos"], ["vida", "Vida"], ["outro", "Outras anotações"]];
  const GRAV = { alta: "Importante", media: "Atenção" };

  // ---------- notas (sem navegador: recebe os dados, devolve [{nome, corpo}]) ----------
  const limpa = s => String(s ?? "").replace(/\s+/g, " ").replace(/%%/g, "%").replace(/\[\[|\]\]/g, "").replace(/</g, "&lt;").trim();
  const br = s => s ? String(s).slice(0, 10).split("-").reverse().join("/") : "";
  const recentes = (a, b) => String(b.em || b.dia || "").localeCompare(String(a.em || a.dia || ""));
  const item = (txt, dia) => `- ${txt}${dia ? ` *(${br(dia)})*` : ""}`;
  function unicos(lista, campo) {
    const vistos = new Set();
    return lista.filter(x => { const k = limpa(x[campo]).toLowerCase(); if (!k || vistos.has(k)) return false; vistos.add(k); return true; });
  }
  function notas({ memoria = [], alertas = [], conversas = [] }) {
    const conhecidas = new Set(CATS.map(c => c[0])), out = [], topo = "Parte de [[Isa]].";
    const M = unicos(memoria.slice().sort(recentes), "fato");
    CATS.forEach(([id, nome]) => {
      const l = M.filter(m => (conhecidas.has(m.categoria) ? m.categoria : "outro") === id);
      out.push({ nome: `Isa - ${nome}`, rotulo: nome, n: l.length, dia: (l[0] || {}).dia, corpo: `${topo}\n\n` + (l.map(m => item(limpa(m.fato), m.dia)).join("\n") || "Nada anotado no momento.") });
    });
    const A = unicos(alertas.filter(a => GRAV[a.gravidade]).sort(recentes), "motivo");
    out.push({ nome: "Isa - Avisos", rotulo: "Avisos", n: A.length, dia: (A[0] || {}).dia, corpo: `${topo} Só os avisos de atenção ou importantes.\n\n` + (A.map(a => item(`**${GRAV[a.gravidade]}:** ${limpa(a.motivo)}`, a.dia)).join("\n") || "Nenhum aviso.") });
    const C = conversas.filter(c => limpa(c.resumo)).sort((a, b) => String(b._id).localeCompare(String(a._id)));
    out.push({ nome: "Isa - Conversas", rotulo: "Conversas", n: C.length, dia: (C[0] || {})._id, corpo: `${topo} Resumos dos 60 dias de conversa mais recentes.\n\n` + (C.map(c => `### ${br(c._id)}\n${limpa(c.resumo)}`).join("\n\n") || "Nenhum resumo ainda.") });
    const cheias = out.filter(n => n.n);
    const hub = { nome: "Isa", corpo: "Projeto: [[Projeto LifeOS]]\n\nO que o Lumi, copiloto de estudos, anotou sobre a Isa.\n\n" +
      (cheias.map(n => `- [[${n.nome}|${n.rotulo}]]: ${n.n}${n.dia ? `, última em ${br(n.dia)}` : ""}`).join("\n") || "Nada anotado ainda.") };
    return [hub, ...out.map(({ nome, corpo, n }) => ({ nome, corpo, vazia: !n }))];
  }
  // junta o trecho automático ao que já existe no arquivo, sem tocar no que a pessoa escreveu
  function mescla(atual, corpo) {
    const bloco = `${MARCA_I}\n${corpo}\n${MARCA_F}`;
    if (atual == null) return `---\ntags:\n  - isa\n  - lumi\n---\n\n${bloco}\n\n## Minhas anotações\n\n`;
    const i = atual.indexOf(MARCA_I), f = i < 0 ? -1 : atual.indexOf(MARCA_F, i);
    if (f < 0) return `${atual.replace(/\s*$/, "")}\n\n${bloco}\n`;
    return atual.slice(0, i) + bloco + atual.slice(f + MARCA_F.length);
  }

  // ---------- pasta escolhida (fica guardada neste navegador) ----------
  function banco(modo, fn) {
    return new Promise((ok, erro) => {
      const a = indexedDB.open("estudos-obsidian", 1);
      a.onupgradeneeded = () => a.result.createObjectStore("h");
      a.onerror = () => erro(a.error);
      a.onsuccess = () => { const t = a.result.transaction("h", modo), r = fn(t.objectStore("h"));
        t.oncomplete = () => { a.result.close(); ok(r.result); }; t.onerror = () => { a.result.close(); erro(t.error); }; };
    });
  }
  const filho = async (dir, nome) => { try { return await dir.getDirectoryHandle(nome); } catch (e) { if (e.name === "NotFoundError") return null; throw e; } };
  // aceita a raiz do cofre, a pasta Projects ou a própria Projeto LifeOS; nunca cria esse caminho em outro lugar
  async function acha(dir) {
    if (dir.name === CAMINHO[1]) return dir;
    const p = dir.name === CAMINHO[0] ? dir : await filho(dir, CAMINHO[0]);
    return p ? filho(p, CAMINHO[1]) : null;
  }
  async function le(dir, arq) {
    try { return await (await (await dir.getFileHandle(arq)).getFile()).text(); } catch (e) { if (e.name === "NotFoundError") return null; throw e; }
  }
  async function grava(base, lista) {
    const dir = await base.getDirectoryHandle(SUB, { create: true }); let n = 0;
    for (const x of lista) {
      const arq = x.nome + ".md", atual = await le(dir, arq);
      if (atual == null && x.vazia) continue;
      const novo = mescla(atual, x.corpo); if (novo === atual) continue;
      const w = await (await dir.getFileHandle(arq, { create: true })).createWritable();
      await w.write(novo); await w.close(); n++;
    }
    return n;
  }

  // ---------- cartão na aba Lumi ----------
  let C = null, pasta = null, estado = "carregando", msg = "", fila = Promise.resolve();
  const suporta = () => typeof window.showDirectoryPicker === "function";
  function pinta() {
    const el = document.getElementById("lu-obs"); if (!el) return;
    const P = { ligado: ["good", "conectado"], pausado: ["warn", "precisa reconectar"], desligado: ["na", "não conectado"] }[estado] || ["na", "…"];
    const botao = (a, t, c) => `<button class="btn ${c || ""}" type="button" data-obs="${a}">${t}</button>`;
    el.innerHTML = `<div class="card-h"><h2>Obsidian</h2><span class="pill ${P[0]}">${P[1]}</span></div>` + (!suporta()
      ? '<p class="tag">Abra este painel no Chrome ou no Edge do computador em que está o cofre do Obsidian para conectar.</p>'
      : `<p class="tag" style="margin:0 0 8px">Leva as anotações do Lumi para <b>${CAMINHO.join("/")}/${SUB}</b>, em notas ligadas entre si. Atualiza sempre que o painel é aberto. O que você escrever fora do trecho automático é preservado. As notas contêm informações pessoais dela: confira com quem o cofre é compartilhado.</p>
        <div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">${estado === "desligado" ? botao("conectar", "Conectar pasta do cofre") : estado === "pausado" ? botao("reconectar", "Reconectar") + botao("desligar", "Desconectar", "ghost") : estado === "ligado" ? botao("agora", "Atualizar agora") + botao("desligar", "Desconectar", "ghost") : ""}</div>`) +
      '<p class="tag" id="lu-obs-msg" role="status" style="margin:8px 0 0"></p>';
    document.getElementById("lu-obs-msg").textContent = msg;
  }
  // uma gravação por vez: o painel se atualiza a cada ajuste salvo
  function sincroniza() {
    return fila = fila.then(async () => {
      if (!pasta || estado !== "ligado") return;
      try {
        const [d, conversas] = await Promise.all([C.api("docs"), C.api("lumiConversas", { dias: 60 })]);
        if (!pasta || estado !== "ligado") return;
        const n = await grava(pasta, notas({ memoria: d.lumi_memoria || [], alertas: d.lumi_alertas || [], conversas: conversas || [] }));
        msg = (n ? `${n} nota(s) atualizada(s)` : "Tudo em dia") + " às " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + ".";
      } catch (e) {
        if (e.name === "NotAllowedError") { estado = "pausado"; msg = "O navegador pediu a permissão da pasta de novo."; }
        else msg = e.name === "NotFoundError" ? "A pasta não foi encontrada. Desconecte e conecte de novo." : "Não foi possível atualizar: " + e.message;
      }
      pinta();
    });
  }
  async function clique(acao) {
    if (acao === "conectar") {
      let dir; try { dir = await window.showDirectoryPicker({ id: "obsidian", mode: "readwrite" }); } catch (e) { if (e.name === "AbortError") return; throw e; }
      const alvo = await acha(dir);
      if (!alvo) { msg = `Não encontrei ${CAMINHO.join("/")} em “${dir.name}”. Escolha a pasta principal do cofre ou a própria ${CAMINHO[1]}.`; return pinta(); }
      pasta = alvo; estado = "ligado"; await banco("readwrite", s => s.put(alvo, "pasta"));
    } else if (acao === "reconectar") {
      if (await pasta.requestPermission({ mode: "readwrite" }) !== "granted") { msg = "Sem permissão para gravar na pasta."; return pinta(); }
      estado = "ligado";
    } else if (acao === "desligar") {
      await banco("readwrite", s => s.delete("pasta")); pasta = null; estado = "desligado"; msg = "Desconectado. As notas já gravadas continuam no cofre."; return pinta();
    }
    msg = "Atualizando…"; pinta(); await sincroniza();
  }
  async function init(ctx) {
    C = ctx;
    document.addEventListener("click", e => { const b = e.target.closest("[data-obs]"); if (!b) return; b.disabled = true;
      clique(b.dataset.obs).catch(err => { msg = "Não foi possível: " + err.message; pinta(); }).finally(() => { b.disabled = false; }); });
    try { pasta = suporta() ? await banco("readonly", s => s.get("pasta")) : null; } catch (e) { pasta = null; }
    estado = !pasta ? "desligado" : "pausado";
    try { if (pasta && await pasta.queryPermission({ mode: "readwrite" }) === "granted") estado = "ligado"; } catch (e) { /* fica pausado */ }
    pinta(); await sincroniza();
  }
  return { init, sincroniza, notas, mescla };
})();
