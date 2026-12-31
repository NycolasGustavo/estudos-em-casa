/* Indicadores: contas e gráficos usados nas duas plataformas. Só recebe dados e devolve número ou HTML; não fala com o banco.
   Regra: cada gráfico responde a uma pergunta, mostra a referência na mesma escala e diz de quantos registros saiu. */
window.IND = (function () {
  "use strict";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const n1 = v => v == null || isNaN(v) ? "–" : (Math.round(v * 10) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const add = (iso, n) => { const x = new Date(iso + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const dow = iso => new Date(iso + "T12:00:00").getDay();
  const seg = iso => add(iso, -((dow(iso) + 6) % 7));
  const dm = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const media = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const mediana = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const pct = (a, b) => b ? a / b * 100 : null;
  // janela que termina hoje e a anterior, do mesmo tamanho
  const janela = (h, n) => ({ de: add(h, -(n - 1)), ate: h, antes: { de: add(h, -(2 * n - 1)), ate: add(h, -n) } });
  const dentro = (j, dia) => !!dia && dia >= j.de && dia <= j.ate;
  function soma(rs, j) { let c = 0, t = 0; rs.forEach(r => { if (dentro(j, r.data)) { c += +r.certas || 0; t += +r.total || 0; } }); return { c, t, pct: pct(c, t) }; }
  function porHabilidade(rs, j) {
    const m = {}; rs.forEach(r => { if (!r.habilidade) return; const k = r.materia + "|" + r.habilidade, o = m[k] = m[k] || { materia: r.materia, habilidade: r.habilidade, c: 0, t: 0, ac: 0, at: 0 };
      if (dentro(j, r.data)) { o.c += +r.certas; o.t += +r.total; } else if (dentro(j.antes, r.data)) { o.ac += +r.certas; o.at += +r.total; } });
    return Object.values(m).filter(o => o.t).map(o => Object.assign(o, { pct: pct(o.c, o.t), antes: o.at >= 3 ? pct(o.ac, o.at) : null }));
  }

  /* ---------- peças ---------- */
  const tile = (rot, val, un, pe, delta = "") => `<div class="i-tile"><span class="i-r">${rot}</span><span class="i-v">${val}${un ? `<small> ${un}</small>` : ""}</span>${delta}<span class="i-f">${pe}</span></div>`;
  // melhor: 1 se subir é bom, -1 se descer é bom, 0 neutro
  function delta(dif, texto, melhor = 1, folga = 0) {
    if (dif == null || isNaN(dif)) return "";
    if (Math.abs(dif) <= folga) return `<span class="i-d">= igual ao período anterior</span>`;
    const bom = melhor && Math.sign(dif) === melhor;
    return `<span class="i-d ${melhor ? bom ? "bom" : "ruim" : ""}">${dif > 0 ? "▲" : "▼"} ${texto(Math.abs(dif))}</span>`;
  }
  const vazio = t => `<div class="i-vazio">${t}</div>`;
  const numeros = (cab, linhas) => `<details class="i-num"><summary>Ver os números</summary><table><thead><tr>${cab.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${linhas.map(l => `<tr>${l.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></details>`;

  // linha do tempo: series [{nome, cor, quad, pts:[{x, y, n, dica}]}] · x é data
  function linha(series, { max = 10, meta = null, metaTxt = "", fmt = n1, passos = [0, 2, 4, 6, 8, 10], rotulo = "Evolução", largura = innerWidth < 600 ? 340 : 520, altura = 230 } = {}) {
    if (innerWidth < 600) { largura = 340; altura = 230; }
    series = series.filter(s => s.pts.length); const xs = [...new Set(series.flatMap(s => s.pts.map(p => p.x)))].sort();
    if (!xs.length) return vazio("Ainda não há registros neste período.");
    const W = largura, H = altura, L = 38, R = 74, T = 14, B = 30, t = x => new Date(x + "T12:00:00").getTime(), t0 = t(xs[0]), t1 = t(xs[xs.length - 1]);
    const X = x => t1 === t0 ? L + (W - L - R) / 2 : L + (t(x) - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - v / max) * (H - T - B);
    let g = passos.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E3ECF8"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}${max === 100 ? "%" : ""}</text>`).join("");
    if (meta != null) g += `<line x1="${L}" x2="${W - R}" y1="${Y(meta)}" y2="${Y(meta)}" stroke="#14264B" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    const q = Math.max(1, Math.ceil(xs.length / (largura < 400 ? 3 : 6))); let ult = -99;
    xs.forEach((x, i) => { if ((xs.length - 1 - i) % q === 0 && X(x) - ult > 38) { ult = X(x); g += `<text x="${X(x)}" y="${H - 8}" text-anchor="middle">${dm(x)}</text>`; } });
    const rot = [];
    if (meta != null) rot.push({ y: Y(meta), txt: metaTxt });
    series.forEach(s => {
      const ps = s.pts.slice().sort((a, b) => a.x.localeCompare(b.x));
      if (ps.length > 1) g += `<path d="${ps.map((p, i) => (i ? "L" : "M") + X(p.x).toFixed(1) + " " + Y(p.y).toFixed(1)).join("")}" fill="none" stroke="${s.cor}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      ps.forEach(p => { const x = X(p.x), y = Y(p.y), d = esc(`${s.nome} · ${p.dica || dm(p.x)}: ${fmt(p.y)}`);
        g += s.quad ? `<rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" rx="2" fill="${s.cor}" stroke="#fff" stroke-width="2"/>` : `<circle cx="${x}" cy="${y}" r="5" fill="${s.cor}" stroke="#fff" stroke-width="2"/>`;
        g += `<circle cx="${x}" cy="${y}" r="14" fill="transparent" data-tip="${d}"><title>${d}</title></circle>`; });
      const u = ps[ps.length - 1]; rot.push({ y: Y(u.y), txt: series.length > 1 ? `${s.curto || s.nome} ${fmt(u.y)}` : fmt(u.y), forte: true });
    });
    rot.sort((a, b) => a.y - b.y); rot.forEach((r, i) => { if (i && r.y - rot[i - 1].y < 16) r.y = rot[i - 1].y + 16; });
    g += rot.map(r => `<text x="${W - R + 9}" y="${r.y + 4}" class="${r.forte ? "f" : ""}">${esc(r.txt)}</text>`).join("");
    return `<svg class="i-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(rotulo)}">${g}</svg>`;
  }
  // agrupa por semana (segunda-feira) e tira a média; ou a proporção quando os registros têm certas/total
  function semanas(rs, val) { const m = {}; rs.forEach(r => (m[seg(r.data)] = m[seg(r.data)] || []).push(r)); return Object.keys(m).sort().map(x => ({ x, y: val(m[x]), n: m[x].length })).filter(p => p.y != null); }

  // quadro de constância: colunas = semanas, linhas = seg a sáb. estado(dia) -> "t" tudo, "p" parte, "z" nada feito, "" sem plano
  function calendario(h, nsem, estado, dica) {
    const ini = add(seg(h), -7 * (nsem - 1)), ws = Array.from({ length: nsem }, (_, i) => add(ini, 7 * i)), D = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"], pula = Math.max(1, Math.ceil(nsem / 6));
    return `<div class="i-cal" style="grid-template-columns:34px repeat(${nsem},minmax(0,1fr))" role="img" aria-label="Plano de estudo cumprido em cada dia">${D.map((n, k) => `<span class="d">${n}</span>${ws.map(w => { const dia = add(w, k), e = dia > h ? "" : estado(dia), tx = esc(`${n}, ${dm(dia)}: ${dia > h ? "ainda não chegou" : dica(dia, e)}`); return `<i class="${e}" data-tip="${tx}" title="${tx}"></i>`; }).join("")}`).join("")}<span></span>${ws.map((w, i) => `<span>${(nsem - 1 - i) % pula ? "" : dm(w)}</span>`).join("")}</div>`;
  }
  const legCal = `<div class="i-leg"><span><i class="t"></i>tudo feito</span><span><i class="p"></i>uma parte</span><span><i class="z"></i>nada feito</span><span><i class="n"></i>sem plano</span></div>`;

  return { esc, n1, add, dow, seg, dm, media, mediana, pct, janela, dentro, soma, porHabilidade, tile, delta, vazio, numeros, linha, semanas, calendario, legCal };
})();
