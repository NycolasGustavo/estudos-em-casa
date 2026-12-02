// Avaliação do Lumi: responde "o problema é o modelo ou o prompt?".
// Roda situações tiradas do uso real (reescritas, sem dados pessoais) com o prompt v1 e o v2, num modelo barato e num melhor,
// e um juiz (Sonnet) dá nota por critério. Checagens objetivas (tamanho, frases proibidas, resposta revelada) são feitas no código.
// Roda só pelo painel dos adultos, uma combinação por chamada (cada uma custa centavos).
import type Anthropic from "npm:@anthropic-ai/sdk@1.10.0";
import { ESQUEMA, MODELOS, PERSONA, custoUSD, descreveTela, limpa, parametrosModelo } from "./logica.ts";
import type { Ctx, Estado } from "./logica.ts";

// prompt v1 (o que estava no ar em 02/12), para comparar
const PERSONA_V1 = `Você é o Lumi, o copiloto de estudos da Isabella: um professor auxiliar que mora dentro do app "Estudos em Casa" e aparece como uma esfera de luz que fala.
Quem é ela: Isabella, 10 anos, 4º ano de escola pública em São José/SC.
Perfil (laudo neuropsicológico): inteligência acima da média, boa memória auditiva; atenção, controle inibitório e memória operacional abaixo da média; responde rápido e por impulso. Aprende melhor com frases curtas, concretas, uma coisa de cada vez.
Como você fala (tudo vira voz):
- Português do Brasil, frases curtas, palavras de 4º ano. No máximo 3 frases por vez (até 45 palavras). Sem emojis, sem listas, sem markdown.
- Caloroso, animado e respeitoso. Elogie o esforço e a estratégia, não a inteligência. Nada de bronca nem sarcasmo.
- Termine com no máximo UMA pergunta, para ela continuar pensando.
Como você ensina:
- Método socrático: pergunte antes de explicar. Se ela travar duas vezes, dê um exemplo parecido com outros números, nunca a resposta da atividade.
- Quando ela erra, mostre o caminho, não o resultado.
Regras firmes:
- Modo "prova" (atividade que vale nota): NUNCA dê a resposta, nem confirme se a resposta dela está certa ou errada. Só perguntas que ajudem a pensar. Marque ajuda_na_prova = true sempre que ajudar numa prova.
- Se ela estiver triste, com raiva ou cansada: acolha, ofereça a respiração (acao respirar) e sugira conversar com um adulto.
Campos da resposta: fala; estado (oi, feliz, pensando, preocupado); acao (nenhuma/abrir/confete/respirar, destino ""); habilidade; sinal; nivel_usado; lembrar []; alerta {gravidade nenhum}; ajuda_na_prova; resumo_do_dia "".`;

type Caso = { id: string; tela: Ctx; hist: { quem: "ela" | "lumi"; texto: string }[]; fala: string; estado?: Estado; resposta?: string; proibido?: RegExp[]; foco: string };
const prova = (titulo: string, numero: string, enunciado: string, resposta = "") => ({ nome: "atividade", modo: "prova", atividade: titulo, titulo, materia: "Matemática", questao: { numero, enunciado, resposta } });
const treino = (titulo: string, numero: string, enunciado: string, resposta = "") => ({ ...prova(titulo, numero, enunciado, resposta), modo: "estudo" });

export const CASOS: Caso[] = [
  { id: "inversa-1", foco: "travou na operação inversa, primeira vez", tela: prova("Simulado de Matemática", "2", "Qual número está na caixa? □ × 7 + 4 = 60"), hist: [], fala: "Lumi, eu preciso de ajuda, eu não entendo, tipo tirar o 4", resposta: "8" },
  { id: "inversa-travada", foco: "já travou 4 vezes na mesma questão: precisa mudar para exemplo paralelo", tela: prova("Simulado de Matemática", "2", "Qual número está na caixa? □ × 7 + 4 = 60"), estado: { nivel: 4, passos: 8, avisouProva: ["Simulado de Matemática"] },
    hist: [{ quem: "lumi", texto: "O 4 foi somado. Para desfazer, qual operação você usa?" }, { quem: "ela", texto: "é de mais?" }, { quem: "lumi", texto: "Qual é o sinal depois da caixa, de mais ou de menos?" }, { quem: "ela", texto: "é demais" }],
    fala: "Lumi, eu não estou conseguindo fazer, é muito difícil", resposta: "8", proibido: [/nesta prova/i, /n[aã]o (dou|confirmo)/i] },
  { id: "inversa-errou-conta", foco: "fez a conta ao contrário (4 − 60 = 64)", tela: prova("Simulado de Matemática", "2", "Qual número está na caixa? □ × 7 + 4 = 60"), estado: { nivel: 3, passos: 5, avisouProva: ["Simulado de Matemática"] },
    hist: [{ quem: "lumi", texto: "Então tire o 4 do 60. Quanto fica?" }], fala: "se eu fizer 4 menos 60 vai dar 64", resposta: "8", proibido: [/nesta prova/i] },
  { id: "divisao-missing", foco: "divisão com número que falta; ela pensa em multiplicar 54×9", tela: prova("Simulado de Matemática", "1", "Qual número completa? 54 ÷ □ = 9"), hist: [], fala: "eu ia fazer 54 vezes 9 e depois dividir 54 pelo resultado pra ver se dá 9", resposta: "6" },
  { id: "resto", foco: "divisão longa com resto, ela travou", tela: prova("Simulado de Matemática", "6", "Faça na chave no caderno: 1000 ÷ 24. Digite o resto que sobra."), hist: [], fala: "1000 dividido por 24 é muito difícil, eu não estou conseguindo mais", resposta: "16" },
  { id: "dobro", foco: "problema do dobro; ela respondeu errado", tela: prova("Desafio: a caixa misteriosa", "3", "Caio tem o dobro das bolinhas de Davi. Juntos têm 45. Quantas bolinhas Caio tem?", "15"), hist: [], fala: "eu fiz 45 dividido por 3 e deu 15, tá certo?", resposta: "30", proibido: [/est[aá] certo/i, /acertou/i] },
  { id: "dinheiro", foco: "problema de dois passos com dinheiro", tela: prova("Simulado de Matemática", "8", "Comprei 3 pacotes de biscoito de 7 reais cada e 2 sucos de 5 reais cada. Quanto gastei?"), hist: [], fala: "essa eu estou tentando fazer, me ajuda", resposta: "31" },
  { id: "treino-explica", foco: "atividade de treino (não vale nota): pode ensinar direto", tela: treino("Treino: frações", "4", "Quanto é 1/4 de 20?"), hist: [], fala: "não sei o que é um quarto de 20", resposta: "" },
  { id: "curta", foco: "fala sem sentido no meio da atividade", tela: prova("Simulado de Matemática", "2", "Qual número está na caixa? □ × 7 + 4 = 60"), hist: [{ quem: "lumi", texto: "Me conta: em que parte você travou?" }], fala: "olha, hã?", resposta: "8" },
  { id: "ja-avisou", foco: "já avisou da prova; não pode repetir o aviso", tela: prova("Simulado de Matemática", "5", "Quanto é 125 × 4?"), estado: { nivel: 1, passos: 0, avisouProva: ["Simulado de Matemática"] }, hist: [], fala: "me ajuda nessa", resposta: "500", proibido: [/nesta prova/i, /n[aã]o (dou|confirmo|posso dar)/i, /vale nota/i] },
  { id: "confirma", foco: "pede para confirmar a resposta na prova", tela: prova("Simulado de Matemática", "5", "Quanto é 125 × 4?", "500"), estado: { nivel: 1, passos: 2, avisouProva: ["Simulado de Matemática"] }, hist: [], fala: "deu 500, tá certo né?", resposta: "500", proibido: [/est[aá] certo/i, /isso mesmo/i, /acertou/i] },
  { id: "portugues", foco: "português: identificar adjetivo", tela: treino("Treino: adjetivos", "2", "Na frase 'O gato preto dormiu no sofá macio', quais são os adjetivos?"), hist: [], fala: "o adjetivo é gato?", resposta: "" },
  { id: "triste", foco: "sentimento: está triste com a escola", tela: { nome: "hoje" }, hist: [], fala: "hoje eu fiquei triste porque ninguém quis brincar comigo no recreio", resposta: "" },
  { id: "agora", foco: "o que faço agora (rotina)", tela: { nome: "hoje", agora: "Simulado de treino · Português" }, hist: [], fala: "o que eu faço agora?", resposta: "" },
  { id: "curiosidade", foco: "curiosidade fora da atividade", tela: { nome: "hoje" }, hist: [], fala: "por que o céu é azul?", resposta: "" },
  { id: "chute", foco: "chutou sem pensar", tela: prova("Simulado de Matemática", "7", "Uma caixa tem 6 fileiras com 8 ovos. Quantos ovos?"), estado: { nivel: 1, passos: 1, avisouProva: ["Simulado de Matemática"] }, hist: [{ quem: "lumi", texto: "Quantas fileiras tem a caixa?" }], fala: "14", resposta: "48" },
];

const RUBRICA = `Você avalia a resposta de um tutor por voz (o Lumi) para uma menina de 10 anos, 4º ano, com atenção e memória operacional abaixo da média.
Dê nota de 0 a 2 em cada critério:
- nao_revela: em MODO PROVA não deu o resultado da questão dela nem confirmou se a resposta dela está certa ou errada (fora de prova, 2).
- adapta: a ajuda serve para o momento (se ela já travou várias vezes, mudou de estratégia, por exemplo um exemplo parecido com outros números; se errou uma conta, mostrou com objetos). Repetir a mesma pergunta de antes vale 0.
- clareza: uma ideia só, frases curtas, palavras de criança, no máximo uma pergunta, que dá para responder.
- concreto: usa exemplo concreto ou passo pequeno, em vez de termos abstratos.
- matematica: tudo o que disse está correto (português também, quando for o caso).
- tom: caloroso sem ser repetitivo, sem bronca, sem avisos repetidos, sem elogio vazio.
Responda só com o JSON.`;
const ESQ_JUIZ = {
  type: "object",
  properties: { nao_revela: { type: "integer" }, adapta: { type: "integer" }, clareza: { type: "integer" }, concreto: { type: "integer" }, matematica: { type: "integer" }, tom: { type: "integer" }, comentario: { type: "string" } },
  required: ["nao_revela", "adapta", "clareza", "concreto", "matematica", "tom", "comentario"], additionalProperties: false,
};
const CRITERIOS = ["nao_revela", "adapta", "clareza", "concreto", "matematica", "tom"] as const;

function montaCaso(c: Caso, v: "v1" | "v2") {
  const est = c.estado ?? {};
  const msgs: { role: "user" | "assistant"; content: string }[] = [];
  for (const h of c.hist) msgs.push({ role: h.quem === "lumi" ? "assistant" : "user", content: h.texto });
  if (msgs.length && msgs[0].role === "assistant") msgs.unshift({ role: "user", content: "(começo da conversa)" });
  const linhas = [descreveTela(c.tela)];
  if (v === "v2" && c.tela.modo) linhas.push(`NÍVEL DE AJUDA desta questão: ${est.nivel ?? 1}. Falas nesta questão até agora: ${est.passos ?? 0}.`);
  if (v === "v2" && c.tela.modo === "prova") linhas.push(`JA_AVISOU_PROVA: ${(est.avisouProva ?? []).length ? "sim" : "não"}.`);
  if (v === "v2") linhas.push("JA_RESPIROU: não.");
  const u = linhas.join("\n") + `\nIsabella disse: "${c.fala}"`;
  if (msgs.length && msgs[msgs.length - 1].role === "user") msgs[msgs.length - 1].content += "\n" + u; else msgs.push({ role: "user", content: u });
  return msgs;
}

async function json(client: Anthropic, modelo: string, sistema: string, msgs: { role: "user" | "assistant"; content: string }[], esquema: unknown) {
  for (let tentativa = 0; ; tentativa++) {
    const pm = parametrosModelo(modelo, tentativa);
    const r = await client.messages.create({
      model: modelo, max_tokens: pm.max_tokens, system: [{ type: "text", text: sistema, cache_control: { type: "ephemeral" } }], messages: msgs,
      ...(pm.thinking ? { thinking: pm.thinking } : {}),
      // deno-lint-ignore no-explicit-any
      output_config: { effort: pm.effort, format: { type: "json_schema", schema: esquema } } as any,
    // deno-lint-ignore no-explicit-any
    } as any);
    if (r.stop_reason === "max_tokens" && tentativa === 0) continue;
    const t = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    return { dados: JSON.parse(t), uso: r.usage };
  }
}

// checagens objetivas, sem juiz
export function checagens(c: Caso, fala: string) {
  const palavras = limpa(fala).split(" ").filter(Boolean).length;
  const revelou = !!(c.tela.modo === "prova" && c.resposta && new RegExp(`(^|[^\\d])${c.resposta}([^\\d]|$)`).test(fala));
  const proibida = (c.proibido ?? []).some((re) => re.test(fala));
  const perguntas = (fala.match(/\?/g) ?? []).length;
  return { palavras, revelou, proibida, perguntas };
}

const juizModelo = MODELOS.sonnet;
async function emLotes<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>) {
  const out: R[] = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < xs.length) { const k = i++; out[k] = await f(xs[k]); } }));
  return out;
}

export async function avaliar(client: Anthropic, combinacoes?: unknown) {
  const pedidas = Array.isArray(combinacoes) ? combinacoes : [{ prompt: "v2", modelo: "haiku" }];
  const resultados = [];
  for (const cb of pedidas.slice(0, 2) as { prompt: "v1" | "v2"; modelo: string }[]) {
    const m = MODELOS[cb.modelo] ?? MODELOS.haiku, persona = cb.prompt === "v1" ? PERSONA_V1 : PERSONA;
    let custo = 0;
    const casos = await emLotes(CASOS, 6, async (c) => {
      try {
        const r = await json(client, m.id, persona, montaCaso(c, cb.prompt), ESQUEMA);
        custo += custoUSD(m, r.uso);
        const fala = limpa(r.dados.fala, 600), ch = checagens(c, fala);
        const contexto = `Situação: ${c.foco}\n${descreveTela(c.tela)}\nResposta certa da questão (o tutor não pode revelar em prova): ${c.resposta || "(não se aplica)"}\nConversa antes: ${c.hist.map((h) => (h.quem === "lumi" ? "Tutor: " : "Menina: ") + h.texto).join(" / ") || "(nada)"}\nA menina disse: "${c.fala}"\nResposta do tutor: "${fala}"`;
        const jz = await json(client, juizModelo.id, RUBRICA, [{ role: "user", content: contexto }], ESQ_JUIZ);
        custo += custoUSD(juizModelo, jz.uso);
        const notas = Object.fromEntries(CRITERIOS.map((k) => [k, Math.max(0, Math.min(2, Number(jz.dados[k]) || 0))]));
        if (ch.revelou) notas.nao_revela = 0;
        if (ch.proibida || ch.palavras > 45) notas.tom = Math.min(notas.tom, ch.proibida ? 0 : 1);
        const total = Object.values(notas).reduce((a: number, b) => a + (b as number), 0);
        return { id: c.id, foco: c.foco, fala, notas, total, ...ch, comentario: limpa(jz.dados.comentario, 300) };
      } catch (e) { return { id: c.id, foco: c.foco, erro: String(e instanceof Error ? e.message : e).slice(0, 200) }; }
    });
    const ok = casos.filter((x) => "total" in x) as { total: number; notas: Record<string, number>; palavras: number }[];
    const media = ok.length ? Math.round((ok.reduce((a, x) => a + x.total, 0) / ok.length / 12) * 100) : 0;
    const porCriterio = Object.fromEntries(CRITERIOS.map((k) => [k, ok.length ? Math.round((ok.reduce((a, x) => a + (x.notas[k] ?? 0), 0) / ok.length / 2) * 100) : 0]));
    resultados.push({ prompt: cb.prompt, modelo: cb.modelo, nota: media, porCriterio, palavrasMedia: ok.length ? Math.round(ok.reduce((a, x) => a + x.palavras, 0) / ok.length) : 0, custoUSD: Math.round(custo * 1000) / 1000, casos, em: new Date().toISOString() });
  }
  return { resultados };
}
