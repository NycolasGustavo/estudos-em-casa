// Testes da lógica pura do Lumi (supabase/functions/lumi/logica.ts).
// Rodar: node --experimental-strip-types --test teste/lumi-logica.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { ESQUEMA, PERSONA, contextoParaModelo, descreveTela, montaMensagens, normaliza } from "../supabase/functions/lumi/logica.ts";

const ctx = {
  dia: "2026-12-02", config: { ligado: true },
  plano_hoje: { tema: "Simulados", itens: [{ id: "2026-12-02-tabuada", titulo: "Tabuada", acao: "tabuada", feito: false }] },
  hoje: { turnos: [{ quem: "lumi", texto: "Oi, Isa!" }, { quem: "ela", texto: "oi" }, { quem: "ela", texto: "tudo bem" }, { quem: "app", texto: "evento: terminei" }], uso: { turnos: 2 } },
  memoria: [{ fato: "Gosta de tubarões" }],
};
const resp = (o = {}) => Object.assign({ fala: "Oi!", estado: "oi", acao: { tipo: "nenhuma", destino: "" }, lembrar: [], alerta: { gravidade: "nenhum", motivo: "" }, ajuda_na_prova: false, resumo_do_dia: "" }, o);

test("mensagens alternam papéis, começam pela aluna e terminam com a fala atual", () => {
  const m = montaMensagens(ctx, "quanto é 7 vezes 8?", { nome: "hoje" }, undefined);
  assert.equal(m[0].role, "user");
  for (let i = 1; i < m.length; i++) assert.notEqual(m[i].role, m[i - 1].role);
  assert.equal(m.at(-1).role, "user");
  assert.match(m.at(-1).content, /quanto é 7 vezes 8/);
  assert.match(m.map(x => x.content).join("\n"), /\[evento: terminei\]/);
});

test("gatilho vira evento do app e gatilho desconhecido é ignorado", () => {
  assert.match(montaMensagens(ctx, "", {}, "abrir").at(-1).content, /Evento do app/);
  assert.doesNotMatch(montaMensagens(ctx, "oi", {}, "hackear").at(-1).content, /Evento do app/);
});

test("modo prova aparece na descrição da tela", () => {
  assert.match(descreveTela({ nome: "prova", modo: "prova", titulo: "Simulado", texto: "Quanto é 12 ÷ 4?" }), /MODO PROVA/);
});

test("contexto para o modelo não leva a conversa de hoje nem a config", () => {
  const c = JSON.parse(contextoParaModelo(ctx));
  assert.equal(c.hoje, undefined); assert.equal(c.config, undefined); assert.ok(c.plano_hoje);
});

test("ação abrir só aceita destinos conhecidos e itens do plano, e nunca na prova", () => {
  assert.deepEqual(normaliza(resp({ acao: { tipo: "abrir", destino: "revisar" } }), ctx).acao, { tipo: "abrir", destino: "revisar" });
  assert.deepEqual(normaliza(resp({ acao: { tipo: "abrir", destino: "item:2026-12-02-tabuada" } }), ctx).acao.tipo, "abrir");
  assert.equal(normaliza(resp({ acao: { tipo: "abrir", destino: "javascript:alert(1)" } }), ctx).acao.tipo, "nenhuma");
  assert.equal(normaliza(resp({ acao: { tipo: "abrir", destino: "revisar" } }), ctx, "prova").acao.tipo, "nenhuma");
});

test("ajuda na prova só conta em modo prova; alerta 'nenhum' some; memórias limitadas a 2", () => {
  assert.equal(normaliza(resp({ ajuda_na_prova: true }), ctx).ajudaNaProva, false);
  assert.equal(normaliza(resp({ ajuda_na_prova: true }), ctx, "prova").ajudaNaProva, true);
  assert.equal(normaliza(resp(), ctx).alerta, null);
  assert.equal(normaliza(resp({ alerta: { gravidade: "alta", motivo: "x" } }), ctx).alerta.gravidade, "alta");
  assert.equal(normaliza(resp({ lembrar: [1, 2, 3].map(n => ({ fato: "f" + n, categoria: "outro" })) }), ctx).lembrar.length, 2);
  assert.equal(normaliza(resp({ estado: "zangado", fala: "" }), ctx).estado, "oi");
});

test("esquema exige todos os campos e não aceita campos extras (structured outputs)", () => {
  const verifica = s => { if (s.type === "object") { assert.equal(s.additionalProperties, false); assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort()); Object.values(s.properties).forEach(verifica); } if (s.type === "array") verifica(s.items); };
  verifica(ESQUEMA);
});

test("persona proíbe dar resposta em prova", () => {
  assert.match(PERSONA, /NUNCA dê a resposta/);
});
