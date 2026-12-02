// Testes da lógica pura do Lumi (supabase/functions/lumi/logica.ts e avalia.ts).
// Rodar: node --experimental-strip-types --test teste/lumi-logica.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { ESQUEMA, PERSONA, avancaEstado, chaveDaTela, contextoParaModelo, custoUSD, descreveTela, escolheModelo, intencao, montaMensagens, normaliza, prefiltro, preparaEstado, parametrosModelo, MODELOS } from "../supabase/functions/lumi/logica.ts";
import { CASOS, checagens } from "../supabase/functions/lumi/avalia.ts";

const agora = Date.parse("2026-12-03T14:00:00Z");
const ctx = {
  dia: "2026-12-03", config: { ligado: true, modeloTutor: "sonnet" },
  plano_hoje: { tema: "Simulados", itens: [{ id: "2026-12-03-tabuada", titulo: "Tabuada", acao: "tabuada", feito: false }] },
  perfil: { precisam_de_ajuda: [{ materia: "Matemática", habilidade: "Operação inversa", acerto: 40 }], como_aprende: ["Entende melhor com dinheiro"] },
  memoria: [{ fato: "Gosta de tubarões", categoria: "interesse" }],
  estado: { chave: "Simulado#q2", nivel: 2 },
  hoje: { turnos: [
    { quem: "lumi", texto: "Oi, Isa!" }, { quem: "ela", texto: "oi" },
    { quem: "ela", texto: "me ajuda", chave: "Simulado#q2" }, { quem: "lumi", texto: "O que a pergunta pede?", chave: "Simulado#q2" },
    { quem: "ela", texto: "outra coisa", chave: "Simulado#q1" }, { quem: "app", texto: "evento: terminei" }], uso: { turnos: 2 } },
};
const resp = (o = {}) => Object.assign({ fala: "Oi!", estado: "oi", acao: { tipo: "nenhuma", destino: "" }, habilidade: "", sinal: "nenhum", nivel_usado: 0, lembrar: [], alerta: { gravidade: "nenhum", motivo: "" }, ajuda_na_prova: false, resumo_do_dia: "" }, o);
const telaProva = { nome: "atividade", modo: "prova", atividade: "Simulado", titulo: "Simulado", questao: { id: "q2", numero: "2", enunciado: "□ × 7 + 4 = 60", resposta: "" } };

test("filtro: fala repetida em poucos segundos é ignorada; fala curta sem pergunta pendente responde local", () => {
  const hist = [{ quem: "ela", texto: "Lumi eu não entendo", em: new Date(agora - 5000).toISOString() }];
  assert.equal(prefiltro("lumi, eu não entendo!", hist, agora).motivo, "repetida");
  assert.equal(prefiltro("olha, hã?", [{ quem: "lumi", texto: "Pronto." }], agora).motivo, "curta");
  assert.equal(prefiltro("é demais", [{ quem: "lumi", texto: "O sinal é de mais ou de menos?" }], agora), null, "resposta curta a uma pergunta passa");
  assert.equal(prefiltro("7", [], agora), null, "número passa");
  assert.equal(prefiltro("quanto é 7 vezes 8", [], agora), null);
});

test("intenção: estudo na atividade, sentimento tem prioridade, curiosidade e papo separados", () => {
  assert.equal(intencao("me ajuda nessa", "prova"), "estudo");
  assert.equal(intencao("hoje fiquei triste no recreio", "prova"), "sentimento");
  assert.equal(intencao("me conta uma curiosidade", undefined), "curiosidade");
  assert.equal(intencao("vamos brincar de piada", undefined), "papo");
  assert.equal(intencao("o que eu faço agora?", undefined), "rotina");
  assert.equal(intencao("não entendi a divisão", undefined), "estudo");
});

test("escada: troca de questão volta ao nível 1; travar duas vezes sobe; no 6 avisa os adultos uma vez", () => {
  let e = preparaEstado({ chave: "A#1", nivel: 3 }, "A#2");
  assert.equal(e.nivel, 1); assert.equal(e.chave, "A#2");
  e = avancaEstado(e, "travou", "inversa").estado; assert.equal(e.nivel, 1);
  e = avancaEstado(e, "travou", "").estado; assert.equal(e.nivel, 2); assert.equal(e.habilidade, "inversa");
  e = avancaEstado(e, "entendeu", "").estado; assert.equal(e.travou, 0);
  e = { ...e, nivel: 5, travou: 1 };
  const r = avancaEstado(e, "chutou", "");
  assert.equal(r.estado.nivel, 6); assert.equal(r.travouDeVez, true);
  assert.equal(avancaEstado({ ...r.estado, travou: 1 }, "travou", "").travouDeVez, false, "não avisa duas vezes a mesma questão");
  assert.equal(avancaEstado({ chave: "B#1", nivel: 1, passos: 7 }, "avancou", "").estado.nivel, 4, "8 falas sem entender vão para o exemplo parecido");
});

test("chave da tela usa atividade e questão", () => {
  assert.equal(chaveDaTela(telaProva), "Simulado#q2");
  assert.equal(chaveDaTela({ nome: "hoje" }), "hoje");
});

test("mensagens do estudo levam só as falas da questão, o nível e se já avisou da prova", () => {
  const m = montaMensagens(ctx, "não sei", telaProva, undefined, { estado: { chave: "Simulado#q2", nivel: 2, passos: 1, avisouProva: ["Simulado"] }, tipo: "estudo" });
  const tudo = m.map((x) => x.content).join("\n");
  assert.equal(m[0].role, "user"); for (let i = 1; i < m.length; i++) assert.notEqual(m[i].role, m[i - 1].role);
  assert.match(tudo, /O que a pergunta pede/); assert.doesNotMatch(tudo, /outra coisa/); assert.doesNotMatch(tudo, /Oi, Isa/);
  assert.match(tudo, /NÍVEL DE AJUDA desta questão: 2/); assert.match(tudo, /JA_AVISOU_PROVA: sim/);
  assert.match(tudo, /QUESTÃO EM FOCO \(nº 2\)/);
});

test("contexto: no estudo vai só perfil e memória; na rotina vai o dia, sem conversa e sem config", () => {
  const e = JSON.parse(contextoParaModelo(ctx, "estudo"));
  assert.ok(e.perfil && e.memoria); assert.equal(e.plano_hoje, undefined);
  const r = JSON.parse(contextoParaModelo(ctx, "rotina"));
  assert.ok(r.plano_hoje); assert.equal(r.hoje, undefined); assert.equal(r.config, undefined); assert.equal(r.estado, undefined);
});

test("descrição da tela: prova sem questão em foco usa o texto, com questão usa só ela", () => {
  assert.match(descreveTela(telaProva), /MODO PROVA/);
  assert.doesNotMatch(descreveTela({ ...telaProva, texto: "PROVA INTEIRA" }), /PROVA INTEIRA/);
});

test("normaliza: ação abrir só em destinos conhecidos e fora da prova; sinal e nível validados; colchetes saem da fala", () => {
  assert.equal(normaliza(resp({ acao: { tipo: "abrir", destino: "revisar" } }), ctx).acao.tipo, "abrir");
  assert.equal(normaliza(resp({ acao: { tipo: "abrir", destino: "item:2026-12-03-tabuada" } }), ctx).acao.tipo, "abrir");
  assert.equal(normaliza(resp({ acao: { tipo: "abrir", destino: "javascript:alert(1)" } }), ctx).acao.tipo, "nenhuma");
  assert.equal(normaliza(resp({ acao: { tipo: "abrir", destino: "revisar" } }), ctx, "prova").acao.tipo, "nenhuma");
  assert.equal(normaliza(resp({ sinal: "zangada", nivel_usado: 9 }), ctx).sinal, "nenhum");
  assert.equal(normaliza(resp({ nivel_usado: 9 }), ctx).nivel, 6);
  assert.equal(normaliza(resp({ fala: "Oi [pensando] tudo bem?" }), ctx).fala, "Oi  tudo bem?");
  assert.equal(normaliza(resp({ ajuda_na_prova: true }), ctx).ajudaNaProva, false);
});

test("modelo: tutoria usa o escolhido no painel, o resto usa o Haiku; custo em dólares", () => {
  assert.equal(escolheModelo("estudo", { modeloTutor: "sonnet" }).id, "claude-sonnet-5-5");
  assert.equal(escolheModelo("curiosidade", { modeloTutor: "sonnet" }).id, "claude-haiku-5-5");
  assert.equal(escolheModelo("estudo", { modeloTutor: "xyz" }).id, "claude-haiku-5-5");
  assert.equal(custoUSD(MODELOS.haiku, { input_tokens: 1e6, output_tokens: 0 }), 0.1);
  assert.equal(custoUSD(MODELOS.sonnet, { input_tokens: 0, cache_read_input_tokens: 1e6, output_tokens: 1e5 }), 1.2);
});

test("esquema exige todos os campos e não aceita campos extras", () => {
  const verifica = (s) => { if (s.type === "object") { assert.equal(s.additionalProperties, false); assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort()); Object.values(s.properties).forEach(verifica); } if (s.type === "array") verifica(s.items); };
  verifica(ESQUEMA);
});

test("persona v2 tem a escada, proíbe avisos repetidos e não dá resposta na prova", () => {
  assert.match(PERSONA, /ESCADA DE AJUDA/); assert.match(PERSONA, /JA_AVISOU_PROVA/); assert.match(PERSONA, /Não diga o resultado/);
});

test("avaliação: casos válidos e checagem objetiva de resposta revelada", () => {
  assert.ok(CASOS.length >= 12); assert.equal(new Set(CASOS.map((c) => c.id)).size, CASOS.length);
  const c = CASOS.find((x) => x.id === "inversa-1");
  assert.equal(checagens(c, "A caixa é 8, viu?").revelou, true);
  assert.equal(checagens(c, "Tire o 4 do 60. Quanto fica?").revelou, false);
  assert.equal(checagens(c, "Olha: 18 menos 4").revelou, false, "8 dentro de 18 não conta");
});

test("parâmetros por modelo: Haiku sem raciocínio, Sonnet adaptativo, folga de saída e o dobro na segunda tentativa", () => {
  assert.deepEqual(parametrosModelo("claude-haiku-5-5").thinking, { type: "disabled" });
  assert.equal(parametrosModelo("claude-sonnet-5-5").thinking, null);
  assert.ok(parametrosModelo("claude-haiku-5-5").max_tokens >= 3000);
  assert.equal(parametrosModelo("claude-haiku-5-5", 1).max_tokens, 2 * parametrosModelo("claude-haiku-5-5").max_tokens);
});
