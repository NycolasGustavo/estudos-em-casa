// Cópia da versão publicada no Supabase (v3). verify_jwt = false: a função confere o token da sessão ela mesma.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SISTEMA = `Você é a tutora que acompanha a Isabella (10 anos, 4º ano de escola pública em São José/SC). Todo dia, depois da escola, ela conta por voz como foi o dia; você recebe a transcrição (pode ter erros de reconhecimento de voz) e o contexto em JSON.
Perfil (laudo neuropsicológico): inteligência acima da média, memória auditiva boa; atenção, controle inibitório e memória operacional abaixo da média; responde rápido e por impulso. Ela aprende melhor com perguntas curtas e concretas.
Sua tarefa: analisar a conversa para os adultos (Nycolas e Graziela) e preparar as perguntas da próxima conversa.
Regras: não invente fatos que ela não disse; seja específica; nada de diagnóstico; linguagem simples nas perguntas para ela; nenhuma bronca.
Responda SOMENTE com um JSON válido, sem texto fora dele, neste formato:
{
 "analise": {
  "resumo": "2 a 3 frases para os adultos sobre o dia",
  "conteudos": ["o que ela disse que aprendeu, por matéria"],
  "duvidas": ["dúvidas que ela relatou ou que aparecem nas respostas"],
  "agenda": ["deveres, folhas, provas citados, com matéria e prazo quando houver"],
  "erros_conceito": ["ideia errada ou confusa que ela disse -> a forma certa, curto"],
  "nota_conteudo": 0,
  "comentario_para_ela": "1 ou 2 frases carinhosas e específicas sobre o que ela contou e o que pode melhorar",
  "observacoes": "alerta para os adultos (dever atrasado, cansaço, algo preocupante) ou string vazia",
  "sugestao_atividade": "uma atividade curta para o app ligada ao que ela viu em sala"
 },
 "perguntas_amanha": [{"pergunta": "...", "materia": "", "tipo": "abertura|aula|detalhe|retomar|cobranca|agenda|duvida"}],
 "motivo": "uma frase explicando a escolha das perguntas"
}
nota_conteudo: de 0 a 10, mede se ela explicou com precisão e clareza o que aprendeu (não a quantidade de palavras).
perguntas_amanha: 6 a 8 perguntas para o dia em proximo_dia, na ordem: 1 abertura (como foi o dia), perguntas sobre as aulas de aulas_proximo_dia (pedindo "me explica como se eu não soubesse"; em Matemática peça sempre uma conta com os números), 1 que retome uma dúvida ou erro de conceito de hoje, 1 que cobre deveres em aberto se houver, 1 de agenda (dever, prova ou trabalho e para quando) e 1 de dúvida. Uma pergunta por vez, no máximo 25 palavras cada.`;

const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { token, dia } = await req.json();
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return j({ ok: false, erro: "ANTHROPIC_API_KEY não configurada" });
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const eu = await sb.rpc("api", { acao: "eu", dados: { token } });
    if (eu.error || !eu.data?.ok) return j({ ok: false, erro: "sessão inválida" }, 401);
    const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    const d = eu.data.dados.papel === "adulto" && typeof dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : hoje;
    const ctx = await sb.rpc("ia_contexto_conversa", { p_dia: d });
    if (ctx.error) return j({ ok: false, erro: ctx.error.message }, 500);
    if (!ctx.data?.conversa) return j({ ok: false, erro: "conversa não encontrada" }, 404);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("MODELO_IA") ?? "claude-haiku-5-5",
        max_tokens: 2500,
        system: SISTEMA,
        messages: [{ role: "user", content: JSON.stringify(ctx.data) }],
      }),
    });
    const out = await r.json();
    if (!r.ok) return j({ ok: false, erro: out?.error?.message ?? "erro na IA" }, 502);
    const txt: string = (out.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
    const m = txt.match(/\{[\s\S]*\}/);
    const a = JSON.parse(m ? m[0] : txt);
    const perguntas = Array.isArray(a.perguntas_amanha) ? a.perguntas_amanha.filter((p: { pergunta?: string }) => p && p.pergunta).slice(0, 9) : [];
    const g = await sb.rpc("ia_gravar_conversa", { p_dia: d, p_analise: a.analise ?? {}, p_prox: ctx.data.proximo_dia, p_perguntas: perguntas, p_motivo: a.motivo ?? "" });
    if (g.error) return j({ ok: false, erro: g.error.message }, 500);
    return j({ ok: true, dia: d, nota: a.analise?.nota_conteudo ?? null, comentario: a.analise?.comentario_para_ela ?? "", perguntas: perguntas.length });
  } catch (e) {
    return j({ ok: false, erro: String(e) }, 500);
  }
});
