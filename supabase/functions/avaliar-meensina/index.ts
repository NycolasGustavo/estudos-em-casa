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

// Me ensina da aula (sem gabarito): 1) ela conta o que aprendeu; 2) o Lumi escolhe uma parte e pede outra explicação; 3) avaliação gentil
export const PERGUNTA_AULA = "O que você aprendeu na aula hoje?";
export const SISTEMA_AULA_ESCOLHE = `Você é o Lumi, um robozinho amigo da Isabella (10 anos, 4º ano). Ela acabou de contar, falando, o que aprendeu na aula hoje. A fala vem de reconhecimento de voz e pode ter palavras trocadas.
Escolha UMA coisa do que ela contou (a que dá para explicar melhor) e peça que ela explique de outro jeito, como se você não soubesse nada. Pode sugerir um exemplo começando com "Por exemplo,".
Escreva o pedido com no máximo 25 palavras, frases curtas, palavras de 4º ano, sem pegadinha e sem emojis.
Se ela não contou nada que dê para explicar, peça com carinho que ela conte uma coisa só da aula, dando um exemplo de matéria.`;
export const ESQUEMA_ESCOLHE = { type: "object", properties: { tema: { type: "string" }, pedido: { type: "string" } }, required: ["tema", "pedido"], additionalProperties: false };
export const SISTEMA_AULA_AVALIA = `Você é a tutora do "Me ensina" da Isabella (10 anos, 4º ano de escola pública). Ela contou o que aprendeu na aula e depois explicou uma parte de outro jeito. Não existe gabarito: avalie com gentileza a explicação dela. A fala vem de reconhecimento de voz: seja tolerante com palavras trocadas.
Perfil: inteligente, boa memória auditiva; atenção e memória operacional abaixo da média; responde rápido. Aprende melhor com frases curtas e concretas.
Critérios:
- conceito (0 a 4): clareza. Dá para entender o que ela quis dizer?
- porque (0 a 3): explicou o porquê ou os passos, e não só o nome da coisa.
- vocabulario (0 a 2): usou um exemplo ou palavras da matéria.
- resultado (0 ou 1): o que ela disse está certo. Se não der para saber, dê 1.
nota = soma dos quatro (0 a 10). Seja generosa com quem tentou explicar de verdade.
seguimento = "" sempre.
devolutiva: 1 ou 2 frases curtas para ela, carinhosas e específicas, com palavras de 4º ano: o que ficou bom e uma coisa para melhorar. Sem bronca, sem pegadinha, sem emojis.
erro_conceito: só se ela disse algo claramente errado, com a forma certa, curto; senão "".
para_adultos: 1 frase objetiva para os adultos sobre o que ela contou da aula e como explicou.
Não invente o que ela não disse. Nada de diagnóstico.`;
async function chamaClaude(client: Anthropic, modelo: string, sistema: string, conteudo: string, esquema: unknown) {
  const msg = await client.messages.create({
    model: modelo, max_tokens: 2000, system: sistema,
    messages: [{ role: "user", content: conteudo }],
    // deno-lint-ignore no-explicit-any
    output_config: { format: { type: "json_schema", schema: esquema } } as any,
  });
  if (msg.stop_reason === "refusal") throw new Error("A avaliação foi recusada pelo modelo.");
  const txt = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return { dados: JSON.parse(txt), uso: msg.usage };
}

// traduz uma falha da API do Claude: o motivo técnico vai para o log e para o adulto; a aluna vê só um aviso simples
const AVISO_ALUNA = "Não consegui ouvir a sua explicação agora. Chame um adulto e conte que o Me ensina não funcionou.";
export function classificaErro(e: unknown) {
  const err = e as { status?: number; error?: { error?: { type?: string; message?: string } }; message?: string };
  const status = Number(err?.status) || 0;
  const tipo = err?.error?.error?.type || "";
  const msg = String(err?.error?.error?.message || err?.message || e || "");
  let codigo = "falha", adulto = "A avaliação falhou: " + msg.slice(0, 200);
  if (/credit balance|billing|purchase credits/i.test(msg)) { codigo = "sem_credito"; adulto = "A conta da API do Claude está sem crédito. Adicione crédito em console.anthropic.com, em Billing."; }
  else if (status === 401 || tipo === "authentication_error") { codigo = "chave_invalida"; adulto = "A chave do Claude foi recusada. Confira o segredo ANTHROPIC_API_KEY nas Edge Functions do Supabase."; }
  else if (status === 403 || tipo === "permission_error") { codigo = "sem_permissao"; adulto = "A chave do Claude não tem permissão para este modelo ou esta conta."; }
  else if (status === 404 || tipo === "not_found_error") { codigo = "modelo"; adulto = "O modelo configurado não foi encontrado. Confira a variável MODELO_MEENSINA."; }
  else if (status === 429 || status === 529 || tipo === "rate_limit_error" || tipo === "overloaded_error") { codigo = "ocupado"; adulto = "O Claude está ocupado ou no limite de uso. Tente de novo em alguns minutos."; }
  return { codigo, status, tipo, adulto };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let papel = "";
  try {
    const body = await req.json().catch(() => ({}));
    const temChave = !!Deno.env.get("ANTHROPIC_API_KEY");
    if (body.acao === "status") return j({ ok: true, chave: temChave });

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const eu = await sb.rpc("api", { acao: "eu", dados: { token: body.token } });
    if (eu.error || !eu.data?.ok) return j({ ok: false, erro: "sessão inválida" }, 401);
    const { nome } = eu.data.dados as { nome: string; papel: string };
    papel = (eu.data.dados as { papel: string }).papel;
    const dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const ctx = await sb.rpc("ia_contexto_meensina", { p_dia: dia });
    if (ctx.error) return j({ ok: false, erro: ctx.error.message }, 500);
    const perguntas = (ctx.data?.perguntas ?? []) as { n: number; p: string; r: string }[];

    if (body.acao === "perguntas") {
      return j({ ok: true, dia, item: ctx.data?.item ?? null, perguntas: perguntas.map(({ n, p }) => ({ n, p })), feitas: ctx.data?.feitas ?? {}, chave: temChave });
    }
    if (body.acao !== "avaliar") return j({ ok: false, erro: "Ação desconhecida." }, 400);
    if (!temChave) return j({ ok: false, codigo: "sem_chave", erro: papel === "adulto" ? "A chave do Claude não está configurada." : AVISO_ALUNA });

    const fala = limpa(body.fala);
    const seg = body.seguimento && typeof body.seguimento === "object"
      ? { pergunta: limpa(body.seguimento.pergunta, 300), fala: limpa(body.seguimento.fala) } : undefined;
    const modelo = Deno.env.get("MODELO_MEENSINA") ?? "claude-haiku-5-5";

    if (body.modo === "aula") {
      const teste = papel === "adulto";
      // ela disse que não sabe responder: aceita sem nota, guarda a dúvida para os adultos e o item conta como feito
      if (body.naoSei === true) {
        let gravado = null;
        if (!teste && perguntas.length) {
          const reg = { pergunta: seg?.pergunta ? PERGUNTA_AULA + " / " + seg.pergunta : PERGUNTA_AULA, fala: [fala, seg?.fala].filter(Boolean).join(" || "), naoSoube: true, modo: "aula", voz: body.voz !== false, segundos: lim(body.segundos, 0, 900), em: new Date().toISOString() };
          for (const q of perguntas) {
            const g = await sb.rpc("ia_gravar_meensina", { p_dia: dia, p_n: q.n, p_reg: q.n === perguntas[0].n ? reg : { pergunta: "(ela disse que não sabia)", modo: "aula", naoSoube: true, em: reg.em }, p_quem: nome });
            if (g.error) { console.error(JSON.stringify({ meensina_erro: { codigo: "gravar", msg: g.error.message } })); break; }
            gravado = g.data;
          }
        }
        console.log(JSON.stringify({ meensina: { modo: "aula", etapa: "nao_sei", teste } }));
        return j({ ok: true, final: true, teste, naoSoube: true, gravado });
      }
      try {
        if (!seg) {
          const r = await chamaClaude(new Anthropic(), modelo, SISTEMA_AULA_ESCOLHE, `O que ela contou da aula: "${fala || "(ficou em silêncio)"}"`, ESQUEMA_ESCOLHE);
          console.log(JSON.stringify({ meensina: { modo: "aula", etapa: "escolhe", modelo, entrada: r.uso.input_tokens, saida: r.uso.output_tokens, teste } }));
          return j({ ok: true, final: false, teste, seguimento: limpa(r.dados.pedido, 300) });
        }
        const r = await chamaClaude(new Anthropic(), modelo, SISTEMA_AULA_AVALIA,
          [`O que ela contou da aula: "${fala || "(ficou em silêncio)"}"`, `O que o Lumi pediu: ${seg.pergunta}`, `A explicação dela de outro jeito: "${seg.fala || "(ficou em silêncio)"}"`].join("\n"), ESQUEMA);
        const avaliacao = normaliza(r.dados as Avaliacao, true);
        let gravado = null;
        if (!teste && perguntas.length) {
          // o plano tem as perguntas antigas: a explicação da aula vale para todas, assim o item conta como feito
          const reg = { pergunta: PERGUNTA_AULA + " / " + seg.pergunta, fala: fala + " || " + seg.fala, ...avaliacao, modo: "aula", seguimentoFeito: seg, voz: body.voz !== false, segundos: lim(body.segundos, 0, 900), modelo, em: new Date().toISOString() };
          for (const q of perguntas) {
            const g = await sb.rpc("ia_gravar_meensina", { p_dia: dia, p_n: q.n, p_reg: q.n === perguntas[0].n ? reg : { pergunta: "(valeu a explicação da aula)", modo: "aula", nota: avaliacao.nota, devolutiva: avaliacao.devolutiva, em: reg.em }, p_quem: nome });
            if (g.error) { console.error(JSON.stringify({ meensina_erro: { codigo: "gravar", msg: g.error.message } })); break; }
            gravado = g.data;
          }
        }
        console.log(JSON.stringify({ meensina: { modo: "aula", etapa: "avalia", modelo, entrada: r.uso.input_tokens, saida: r.uso.output_tokens, teste } }));
        return j({ ok: true, final: true, teste, nota: avaliacao.nota, criterios: avaliacao.criterios, devolutiva: avaliacao.devolutiva, seguimento: "", gravado });
      } catch (e) {
        const c = classificaErro(e);
        console.error(JSON.stringify({ meensina_erro: { codigo: c.codigo, status: c.status, tipo: c.tipo, modelo, modo: "aula" } }));
        return j({ ok: false, codigo: c.codigo, erro: papel === "adulto" ? c.adulto : AVISO_ALUNA }, 502);
      }
    }

    const p = perguntas.find((x) => x.n === Number(body.n));
    if (!p) return j({ ok: false, erro: "Pergunta não encontrada." }, 404);
    let res;
    try { res = await avaliarComClaude(new Anthropic(), modelo, p, fala, seg); }
    catch (e) {
      const c = classificaErro(e);
      console.error(JSON.stringify({ meensina_erro: { codigo: c.codigo, status: c.status, tipo: c.tipo, modelo } }));
      return j({ ok: false, codigo: c.codigo, erro: papel === "adulto" ? c.adulto : AVISO_ALUNA }, 502);
    }
    const { avaliacao, uso } = res;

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
    console.error(JSON.stringify({ meensina_erro: { codigo: "interno", msg: String(e instanceof Error ? e.message : e).slice(0, 300) } }));
    return j({ ok: false, codigo: "interno", erro: papel === "adulto" ? "Erro no servidor: " + String(e instanceof Error ? e.message : e).slice(0, 200) : AVISO_ALUNA }, 500);
  }
});
