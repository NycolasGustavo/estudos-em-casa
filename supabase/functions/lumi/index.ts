// Lumi: o copiloto de estudos da Isabella. Conversa por voz em todas as telas do app, conhece o dia dela
// (plano, rotina, erros, humor, notas), lembra das conversas e avisa os adultos quando precisa.
// Uma chamada ao Claude por fala, com resposta estruturada (fala + emoção + ação + memórias + alerta).
// Ações: "estado" (config e se a apresentação já foi feita), "conversar" e "apresentacao" (fim do onboarding).
// Adulto logado testa sem gravar nada. A chave fica só nos segredos do Supabase.
import Anthropic from "npm:@anthropic-ai/sdk@1.10.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { ESQUEMA, GATILHOS, PERSONA, contextoParaModelo, limpa, montaMensagens, normaliza } from "./logica.ts";
import type { Ctx, Resposta, Turno } from "./logica.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const AVISO_ALUNA = "Ops, minha luz piscou e eu não consegui pensar agora. Tenta de novo daqui a pouquinho?";
function classificaErro(e: unknown) {
  const err = e as { status?: number; error?: { error?: { type?: string; message?: string } }; message?: string };
  const status = Number(err?.status) || 0, tipo = err?.error?.error?.type || "";
  const msg = String(err?.error?.error?.message || err?.message || e || "");
  let codigo = "falha", adulto = "O Lumi falhou: " + msg.slice(0, 200);
  if (/credit balance|billing|purchase credits/i.test(msg)) { codigo = "sem_credito"; adulto = "A conta da API do Claude está sem crédito. Adicione crédito em console.anthropic.com, em Billing."; }
  else if (status === 401 || tipo === "authentication_error") { codigo = "chave_invalida"; adulto = "A chave do Claude foi recusada. Confira o segredo ANTHROPIC_API_KEY nas Edge Functions do Supabase."; }
  else if (status === 404 || tipo === "not_found_error") { codigo = "modelo"; adulto = "O modelo configurado não foi encontrado. Confira a variável MODELO_LUMI."; }
  else if (status === 429 || status === 529 || tipo === "rate_limit_error" || tipo === "overloaded_error") { codigo = "ocupado"; adulto = "O Claude está ocupado ou no limite de uso. Tente de novo em alguns minutos."; }
  return { codigo, status, tipo, adulto };
}

async function chamaClaude(client: Anthropic, modelo: string, ctx: Ctx, msgs: { role: "user" | "assistant"; content: string }[]) {
  const msg = await client.messages.create({
    model: modelo,
    max_tokens: 1500,
    // a persona é fixa e fica no cache; o contexto do dia muda e vem depois
    system: [
      { type: "text", text: PERSONA, cache_control: { type: "ephemeral" } },
      { type: "text", text: "CONTEXTO DO DIA (dados do app; não leia em voz alta):\n" + contextoParaModelo(ctx) },
    ],
    messages: msgs,
    // deno-lint-ignore no-explicit-any
    output_config: { effort: "low", format: { type: "json_schema", schema: ESQUEMA } } as any,
  });
  if (msg.stop_reason === "refusal") throw new Error("O modelo recusou responder.");
  const txt = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return { r: JSON.parse(txt) as Resposta, uso: msg.usage };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let papel = "";
  try {
    const body = await req.json().catch(() => ({}));
    const temChave = !!Deno.env.get("ANTHROPIC_API_KEY");
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const eu = await sb.rpc("api", { acao: "eu", dados: { token: body.token } });
    if (eu.error || !eu.data?.ok) return j({ ok: false, erro: "sessao" }, 401);
    papel = (eu.data.dados as { papel: string }).papel;
    const teste = papel === "adulto";
    const dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const c = await sb.rpc("ia_contexto_lumi", { p_dia: dia });
    if (c.error) return j({ ok: false, erro: c.error.message }, 500);
    const ctx = c.data as Ctx;
    const cfg = (ctx.config ?? {}) as Ctx;

    if (body.acao === "estado") {
      return j({ ok: true, chave: temChave, teste, config: { ligado: cfg.ligado !== false, proativo: cfg.proativo !== false, eiLumi: !!cfg.eiLumi, silencioDe: cfg.silencioDe ?? "21:30", silencioAte: cfg.silencioAte ?? "07:00" },
        apresentacao: !!cfg.apresentacao?.feita, conversaHoje: (ctx.hoje?.turnos ?? []).slice(-12) });
    }

    if (body.acao === "apresentacao") {
      // fim do onboarding: o que ela contou vira memória do Lumi
      const r = body.respostas && typeof body.respostas === "object" ? body.respostas : {};
      const mem = [
        r.apelido && { fato: `Gosta de ser chamada de ${limpa(r.apelido, 40)}`, categoria: "preferencia" },
        r.gosta && { fato: `Gosta de ${limpa(r.gosta, 120)}`, categoria: "interesse" },
        r.facil && { fato: `Matéria que acha mais fácil ou gosta mais: ${limpa(r.facil, 80)}`, categoria: "preferencia" },
        r.dificil && { fato: `Acha difícil: ${limpa(r.dificil, 120)}`, categoria: "dificuldade" },
      ].filter(Boolean);
      if (!teste) {
        const g = await sb.rpc("ia_lumi_apresentacao", { p_dia: dia, p_memorias: mem });
        if (g.error) return j({ ok: false, erro: g.error.message }, 500);
      }
      console.log(JSON.stringify({ lumi: { etapa: "apresentacao", memorias: mem.length, teste } }));
      return j({ ok: true, teste });
    }

    if (body.acao !== "conversar") return j({ ok: false, erro: "Ação desconhecida." }, 400);
    if (cfg.ligado === false) return j({ ok: true, fala: "Estou descansando um pouquinho agora. Os adultos podem me ligar no painel.", estado: "oi", acao: { tipo: "nenhuma", destino: "" } });
    if (!temChave) return j({ ok: false, codigo: "sem_chave", erro: teste ? "A chave do Claude não está configurada." : AVISO_ALUNA });

    const fala = limpa(body.fala, 1200);
    const gatilho = typeof body.gatilho === "string" && GATILHOS[body.gatilho] ? body.gatilho : undefined;
    if (!fala && !gatilho) return j({ ok: false, erro: "Fala vazia." }, 400);
    const tela = body.tela && typeof body.tela === "object" ? body.tela as Ctx : undefined;
    const modo = tela?.modo === "prova" ? "prova" : undefined;

    const turnosHoje = Number(ctx.hoje?.uso?.turnos) || 0, limite = Number(cfg.limiteTurnos) || 120;
    if (!teste && turnosHoje >= limite) {
      if (turnosHoje === limite) await sb.rpc("ia_gravar_lumi", { p_dia: dia, p_turnos: [], p_memorias: [], p_alertas: [{ motivo: `O Lumi chegou ao limite de ${limite} conversas hoje.`, gravidade: "baixa" }], p_uso: {}, p_resumo: "" });
      return j({ ok: true, fala: "Hoje a gente já conversou bastante! Minha luz precisa recarregar. Amanhã eu volto com tudo, combinado?", estado: "feliz", acao: { tipo: "nenhuma", destino: "" } });
    }

    const modelo = Deno.env.get("MODELO_LUMI") ?? "claude-haiku-5-5";
    let res;
    try { res = await chamaClaude(new Anthropic(), modelo, ctx, montaMensagens(ctx, fala, tela, gatilho)); }
    catch (e) {
      const ce = classificaErro(e);
      console.error(JSON.stringify({ lumi_erro: { codigo: ce.codigo, status: ce.status, tipo: ce.tipo, modelo } }));
      return j({ ok: false, codigo: ce.codigo, erro: teste ? ce.adulto : AVISO_ALUNA }, 502);
    }
    const n = normaliza(res.r, ctx, modo);
    const em = new Date().toISOString(), nomeTela = limpa(tela?.nome, 60);
    const turnos: Turno[] = [];
    if (gatilho) turnos.push({ quem: "app", texto: "evento: " + gatilho, tela: nomeTela, em });
    if (fala) turnos.push({ quem: "ela", texto: fala, tela: nomeTela, em });
    turnos.push({ quem: "lumi", texto: n.fala, em, ...(n.ajudaNaProva ? { ajudaNaProva: true } : {}) });
    const alertas = n.alerta ? [{ ...n.alerta, fala }] : [];
    if (!teste) {
      const g = await sb.rpc("ia_gravar_lumi", { p_dia: dia, p_turnos: turnos, p_memorias: n.lembrar, p_alertas: alertas,
        p_uso: { entrada: (res.uso.input_tokens || 0) + (res.uso.cache_read_input_tokens || 0) + (res.uso.cache_creation_input_tokens || 0), saida: res.uso.output_tokens || 0 }, p_resumo: n.resumo });
      if (g.error) console.error(JSON.stringify({ lumi_erro: { codigo: "gravar", msg: g.error.message } }));
    }
    console.log(JSON.stringify({ lumi: { modelo, gatilho: gatilho ?? null, modo: modo ?? null, entrada: res.uso.input_tokens, cache: res.uso.cache_read_input_tokens ?? 0, saida: res.uso.output_tokens, alerta: n.alerta?.gravidade ?? null, teste } }));
    return j({ ok: true, teste, fala: n.fala, estado: n.estado, acao: n.acao, ...(teste ? { lembrou: n.lembrar, alerta: n.alerta, ajudaNaProva: n.ajudaNaProva } : {}) });
  } catch (e) {
    console.error(JSON.stringify({ lumi_erro: { codigo: "interno", msg: String(e instanceof Error ? e.message : e).slice(0, 300) } }));
    return j({ ok: false, codigo: "interno", erro: papel === "adulto" ? "Erro no servidor: " + String(e instanceof Error ? e.message : e).slice(0, 200) : AVISO_ALUNA }, 500);
  }
});
