// Me ensina: a Isabella explica por voz (o navegador transcreve) e o Claude avalia a explicação
// comparando com a resposta esperada do plano do dia. A chave fica só nos segredos do Supabase.
// Ações: "status" (sem login: a chave está configurada?), "perguntas" (perguntas do dia, sem gabarito)
// e "avaliar" (avalia uma explicação; adulto testa sem gravar).
import Anthropic from "npm:@anthropic-ai/sdk@1.10.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

export const SISTEMA = `Você é a tutora do "Me ensina" da Isabella (10 anos, 4º ano de escola pública em São José/SC).
No Me ensina ela explica em voz alta, como se estivesse ensinando alguém, a resposta de uma pergunta. Você recebe a pergunta, a resposta esperada (gabarito do adulto) e a transcrição da fala dela, que pode ter erros de reconhecimento de voz (números e palavras trocados por outros parecidos): seja tolerante com isso e julgue a ideia.
Perfil (laudo neuropsicológico): inteligência acima da média, boa memória auditiva; atenção, controle inibitório e memória operacional abaixo da média; responde rápido e por impulso. Aprende melhor com perguntas curtas e concretas.

Avalie com estes critérios, comparando com a resposta esperada:
- conceito (0 a 4): entendeu a ideia central (qual operação, qual regra, o que a pergunta pede).
- porque (0 a 3): explicou o porquê ou os passos na ordem, e não só o resultado.
- vocabulario (0 a 2): usou as palavras certas da matéria (por exemplo dividendo, diferença, "a mais", verbo no -ing).
- resultado (0 ou 1): chegou à resposta certa.
nota = soma dos quatro (0 a 10). Resposta certa sem explicação nenhuma fica perto de 4.

Seguimento: se ela acertou ou quase acertou mas não explicou o porquê ou um passo importante, e ainda não houve seguimento, faça UMA pergunta curta (no máximo 20 palavras) que peça só a parte que faltou, sem entregar a resposta. Em qualquer outro caso, seguimento = "". Quando já houver resposta ao seguimento, avalie as duas falas juntas e devolva seguimento = "".

devolutiva: 1 ou 2 frases para ela, carinhosas e específicas, sem bronca: diga o que ficou bom e uma coisa para melhorar. Se ela errou, mostre o caminho com uma dica, sem dar a resposta pronta. Não use emojis.
erro_conceito: a ideia errada que ela disse e a forma certa, curto; ou "" se não houve.
para_adultos: 1 frase objetiva para os adultos sobre o que ela domina ou não nesta pergunta.
Não invente o que ela não disse. Nada de diagnóstico.`;

export const ESQUEMA = {
  type: "object",
  properties: {
    criterios: {
      type: "object",
      properties: {
        conceito: { type: "integer" },
        porque: { type: "integer" },
        vocabulario: { type: "integer" },
        resultado: { type: "integer" },
      },
      required: ["conceito", "porque", "vocabulario", "resultado"],
      additionalProperties: false,
    },
    nota: { type: "integer" },
    devolutiva: { type: "string" },
    seguimento: { type: "string" },
    erro_conceito: { type: "string" },
    para_adultos: { type: "string" },
  },
  required: ["criterios", "nota", "devolutiva", "seguimento", "erro_conceito", "para_adultos"],
  additionalProperties: false,
};

type Avaliacao = {
  criterios: { conceito: number; porque: number; vocabulario: number; resultado: number };
  nota: number; devolutiva: string; seguimento: string; erro_conceito: string; para_adultos: string;
};

const limpa = (t: unknown, max = 2000) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const lim = (v: unknown, a: number, b: number) => Math.max(a, Math.min(b, Math.round(Number(v) || 0)));

// confere os números do modelo e recalcula a nota pela soma dos critérios
export function normaliza(a: Avaliacao, final: boolean): Avaliacao {
  const c = a.criterios || ({} as Avaliacao["criterios"]);
  const criterios = { conceito: lim(c.conceito, 0, 4), porque: lim(c.porque, 0, 3), vocabulario: lim(c.vocabulario, 0, 2), resultado: lim(c.resultado, 0, 1) };
  return {
    criterios,
    nota: criterios.conceito + criterios.porque + criterios.vocabulario + criterios.resultado,
    devolutiva: limpa(a.devolutiva, 400),
    seguimento: final ? "" : limpa(a.seguimento, 200),
    erro_conceito: limpa(a.erro_conceito, 300),
    para_adultos: limpa(a.para_adultos, 300),
  };
}

export function montaPedido(p: { p: string; r: string }, fala: string, seg?: { pergunta: string; fala: string }) {
  const partes = [
    `Pergunta do Me ensina: ${p.p}`,
    `Resposta esperada (gabarito do adulto, ela não vê): ${p.r}`,
    `Transcrição da explicação dela: "${fala || "(ficou em silêncio)"}"`,
  ];
  if (seg) partes.push(`Pergunta de seguimento que você fez: ${seg.pergunta}`, `Resposta dela ao seguimento: "${seg.fala || "(ficou em silêncio)"}"`, "Esta é a avaliação final: não faça outro seguimento.");
  return partes.join("\n");
}

export async function avaliarComClaude(client: Anthropic, modelo: string, p: { p: string; r: string }, fala: string, seg?: { pergunta: string; fala: string }) {
  const msg = await client.messages.create({
    model: modelo,
    max_tokens: 4000,
    system: SISTEMA,
    messages: [{ role: "user", content: montaPedido(p, fala, seg) }],
    // deno-lint-ignore no-explicit-any
    output_config: { format: { type: "json_schema", schema: ESQUEMA } } as any,
  });
  if (msg.stop_reason === "refusal") throw new Error("A avaliação foi recusada pelo modelo.");
  const txt = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return { avaliacao: normaliza(JSON.parse(txt) as Avaliacao, !!seg), uso: msg.usage };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const temChave = !!Deno.env.get("ANTHROPIC_API_KEY");
    if (body.acao === "status") return j({ ok: true, chave: temChave });

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const eu = await sb.rpc("api", { acao: "eu", dados: { token: body.token } });
    if (eu.error || !eu.data?.ok) return j({ ok: false, erro: "sessão inválida" }, 401);
    const { nome, papel } = eu.data.dados as { nome: string; papel: string };
    const dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const ctx = await sb.rpc("ia_contexto_meensina", { p_dia: dia });
    if (ctx.error) return j({ ok: false, erro: ctx.error.message }, 500);
    const perguntas = (ctx.data?.perguntas ?? []) as { n: number; p: string; r: string }[];

    if (body.acao === "perguntas") {
      return j({ ok: true, dia, item: ctx.data?.item ?? null, perguntas: perguntas.map(({ n, p }) => ({ n, p })), feitas: ctx.data?.feitas ?? {}, chave: temChave });
    }
    if (body.acao !== "avaliar") return j({ ok: false, erro: "Ação desconhecida." }, 400);
    if (!temChave) return j({ ok: false, erro: "A chave do Claude não está configurada." });

    const p = perguntas.find((x) => x.n === Number(body.n));
    if (!p) return j({ ok: false, erro: "Pergunta não encontrada." }, 404);
    const fala = limpa(body.fala);
    const seg = body.seguimento && typeof body.seguimento === "object"
      ? { pergunta: limpa(body.seguimento.pergunta, 300), fala: limpa(body.seguimento.fala) } : undefined;
    const modelo = Deno.env.get("MODELO_MEENSINA") ?? "claude-haiku-5-5";
    const { avaliacao, uso } = await avaliarComClaude(new Anthropic(), modelo, p, fala, seg);

    const final = !avaliacao.seguimento;
    const teste = papel === "adulto"; // adulto pode testar sem gravar
    let gravado = null;
    if (final && !teste) {
      const reg = { pergunta: p.p, fala, ...avaliacao, seguimentoFeito: seg ?? null, voz: body.voz !== false, segundos: lim(body.segundos, 0, 600), modelo, em: new Date().toISOString() };
      const g = await sb.rpc("ia_gravar_meensina", { p_dia: dia, p_n: p.n, p_reg: reg, p_quem: nome });
      if (g.error) return j({ ok: false, erro: g.error.message }, 500);
      gravado = g.data;
    }
    console.log(JSON.stringify({ meensina: { modelo, entrada: uso.input_tokens, saida: uso.output_tokens, final, teste } }));
    return j({ ok: true, final, teste, nota: avaliacao.nota, criterios: avaliacao.criterios, devolutiva: avaliacao.devolutiva, seguimento: avaliacao.seguimento, gravado });
  } catch (e) {
    return j({ ok: false, erro: String(e instanceof Error ? e.message : e) }, 500);
  }
});
