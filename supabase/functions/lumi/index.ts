// Lumi: o copiloto de estudos da Isabella. Conversa por voz em todas as telas do app, conhece o dia dela
// (plano, rotina, erros, humor, notas), lembra das conversas e avisa os adultos quando precisa.
// v2: filtro sem IA (repetição, fala vazia, curiosidade no meio da atividade, orçamento do dia), escada de ajuda por questão,
// contexto enxuto por tipo de fala e modelo por tipo (tutoria = o escolhido no painel; o resto = Haiku).
// Ações: "estado", "conversar", "apresentacao" (fim do onboarding) e "avaliar" (só adulto: prompt v1 x v2, modelo barato x melhor).
// Adulto logado testa sem gravar nada. A chave fica só nos segredos do Supabase.
import Anthropic from "npm:@anthropic-ai/sdk@1.10.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { ESQUEMA, GATILHOS, PERSONA, comPerfil, RESPOSTA_ATIVIDADE, RESPOSTA_SEM_CURIOSIDADE, RESPOSTA_SEM_ORCAMENTO, avancaEstado, chaveDaTela, contextoParaModelo, custoUSD, escolheModelo, intencao, limpa, montaMensagens, normaliza, parametrosModelo, prefiltro, preparaEstado, MODELOS } from "./logica.ts";
import type { Ctx, Estado, Resposta, Turno } from "./logica.ts";
import { avaliar } from "./avalia.ts";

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
  else if (status === 404 || tipo === "not_found_error") { codigo = "modelo"; adulto = "O modelo configurado não foi encontrado. Confira o modelo da tutoria nos ajustes do Lumi no painel."; }
  else if (status === 429 || status === 529 || tipo === "rate_limit_error" || tipo === "overloaded_error") { codigo = "ocupado"; adulto = "O Claude está ocupado ou no limite de uso. Tente de novo em alguns minutos."; }
  return { codigo, status, tipo, adulto };
}

export async function chamaClaude(client: Anthropic, modelo: string, sistema: string, contexto: string, msgs: { role: "user" | "assistant"; content: string }[]) {
  for (let tentativa = 0; ; tentativa++) {
    const pm = parametrosModelo(modelo, tentativa);
    const msg = await client.messages.create({
      model: modelo,
      max_tokens: pm.max_tokens,
      // a persona é fixa e fica no cache; o contexto (perfil, dia) muda e vem depois
      system: [
        { type: "text", text: sistema, cache_control: { type: "ephemeral" } },
        { type: "text", text: "PERFIL E CONTEXTO (dados do app; não leia em voz alta):\n" + contexto },
      ],
      messages: msgs,
      ...(pm.thinking ? { thinking: pm.thinking } : {}),
      // deno-lint-ignore no-explicit-any
      output_config: { effort: pm.effort, format: { type: "json_schema", schema: ESQUEMA } } as any,
    // deno-lint-ignore no-explicit-any
    } as any);
    if (msg.stop_reason === "refusal") throw new Error("O modelo recusou responder.");
    if (msg.stop_reason === "max_tokens" && tentativa === 0) continue; // a resposta foi cortada: tenta de novo com mais espaço
    const txt = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    return { r: JSON.parse(txt) as Resposta, uso: msg.usage };
  }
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
        apresentacao: !!cfg.apresentacao?.feita, conversaHoje: (ctx.hoje?.turnos ?? []).filter((t: Turno) => !t.local || t.quem === "ela").slice(-12) });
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

    // avaliação dos prompts (só adulto, no painel): mede prompt v1 x v2 e modelo barato x melhor em situações reais
    if (body.acao === "avaliar") {
      if (!teste) return j({ ok: false, erro: "Só para adultos." }, 403);
      if (!temChave) return j({ ok: false, erro: "A chave do Claude não está configurada." });
      const r = await avaliar(new Anthropic(), body.combinacoes, (await sb.rpc("ia_perfil")).data);
      await sb.rpc("ia_gravar_lumi_avaliacao", { p_resultado: r });
      return j({ ok: true, ...r });
    }

    if (body.acao !== "conversar") return j({ ok: false, erro: "Ação desconhecida." }, 400);
    if (cfg.ligado === false) return j({ ok: true, fala: "Estou descansando um pouquinho agora. Os adultos podem me ligar no painel.", estado: "oi", acao: { tipo: "nenhuma", destino: "" } });

    const fala = limpa(body.fala, 300);
    const gatilho = typeof body.gatilho === "string" && GATILHOS[body.gatilho] ? body.gatilho : undefined;
    if (!fala && !gatilho) return j({ ok: false, erro: "Fala vazia." }, 400);
    const tela = body.tela && typeof body.tela === "object" ? body.tela as Ctx : undefined;
    const modo = tela?.modo === "prova" ? "prova" : undefined;
    const emAtividade = tela?.nome === "atividade" || /revis/.test(String(tela?.nome || ""));
    const desabafo = body.assunto === "desabafo" && !!fala;
    const tipo = gatilho ? "rotina" : desabafo ? "sentimento" : intencao(fala, tela?.modo);
    const hist = (ctx.hoje?.turnos ?? []) as Turno[];
    let estado: Estado = preparaEstado((ctx.estado ?? {}) as Estado, tipo === "estudo" ? chaveDaTela(tela) : "");
    const em = new Date().toISOString(), nomeTela = limpa(tela?.nome, 60);
    const usd = Number(ctx.hoje?.uso?.usd) || 0, orcamento = Number(cfg.orcamentoDiaUSD) || 1;

    // respostas locais: não chamam o Claude (fala vazia ou repetida, curiosidade no meio da atividade, orçamento do dia)
    const local = async (texto: string, motivo: string, alertas: unknown[] = []) => {
      if (!teste) {
        const turnos: Turno[] = [{ quem: "ela", texto: fala, tela: nomeTela, em, chave: estado.chave }];
        if (texto) turnos.push({ quem: "lumi", texto, em, local: true });
        await sb.rpc("ia_gravar_lumi", { p_dia: dia, p_turnos: fala ? turnos : [], p_memorias: [], p_alertas: alertas, p_uso: { locais: 1 }, p_resumo: "", p_estado: estado });
      }
      console.log(JSON.stringify({ lumi: { local: motivo, teste } }));
      return j({ ok: true, teste, local: motivo, fala: texto, estado: "oi", acao: { tipo: "nenhuma", destino: "" } });
    };
    if (fala) {
      const pf = prefiltro(fala, hist, Date.now());
      if (pf && pf.motivo === "repetida") return j({ ok: true, ignorada: true });
      if (pf) return local(pf.local, pf.motivo);
    }
    if ((tipo === "curiosidade" || tipo === "papo") && emAtividade) return local(RESPOSTA_ATIVIDADE, "curiosidade_na_atividade");
    if (tipo === "curiosidade" || tipo === "papo") {
      if ((estado.curiosidades ?? 0) >= (Number(cfg.curiosidadesDia) || 5)) return local(RESPOSTA_SEM_CURIOSIDADE, "curiosidades_do_dia");
      estado = { ...estado, curiosidades: (estado.curiosidades ?? 0) + 1 };
    }
    if (!teste && usd >= orcamento && tipo !== "sentimento") {
      const al = estado.alertouOrcamento ? [] : [{ motivo: `O Lumi gastou o orçamento do dia (US$ ${orcamento.toFixed(2)}) e entrou em modo econômico.`, gravidade: "baixa" }];
      estado = { ...estado, alertouOrcamento: true };
      return local(RESPOSTA_SEM_ORCAMENTO, "orcamento", al);
    }
    if (!temChave) return j({ ok: false, codigo: "sem_chave", erro: teste ? "A chave do Claude não está configurada." : AVISO_ALUNA });

    const m = teste && MODELOS[body.modelo] ? { chave: body.modelo, ...MODELOS[body.modelo] } : escolheModelo(tipo, cfg);
    const atualizaResumo = hist.filter((t) => t.quem === "ela").length % 10 === 9;
    let res;
    try { res = await chamaClaude(new Anthropic(), m.id, comPerfil(PERSONA, (await sb.rpc("ia_perfil")).data), contextoParaModelo(ctx, tipo), montaMensagens(ctx, fala, tela, gatilho, { estado, tipo, atualizaResumo, desabafo })); }
    catch (e) {
      const ce = classificaErro(e);
      console.error(JSON.stringify({ lumi_erro: { codigo: ce.codigo, status: ce.status, tipo: ce.tipo, modelo: m.id } }));
      return j({ ok: false, codigo: ce.codigo, erro: teste ? ce.adulto : AVISO_ALUNA }, 502);
    }
    const n = normaliza(res.r, ctx, modo);
    const alertas: unknown[] = n.alerta ? [{ ...n.alerta, fala }] : [];
    if (tipo === "estudo") {
      const av = avancaEstado(estado, n.sinal, n.habilidade);
      estado = av.estado;
      if (av.travouDeVez) alertas.push({ gravidade: "media", motivo: `Travou de vez${tela?.questao?.numero ? " na questão " + limpa(tela.questao.numero, 10) : ""}${tela?.titulo ? " de " + limpa(tela.titulo, 80) : ""}${estado.habilidade ? " (" + estado.habilidade + ")" : ""}. O Lumi sugeriu fazer essa com um adulto.`, fala });
    }
    if (modo && n.ajudaNaProva) { const k = limpa(tela?.atividade || tela?.titulo, 80); if (!(estado.avisouProva ?? []).includes(k)) estado = { ...estado, avisouProva: [...(estado.avisouProva ?? []), k] }; }
    if (n.acao.tipo === "respirar" || /respir/i.test(n.fala)) estado = { ...estado, respirou: true };
    const gasto = custoUSD(m, res.uso);
    if (!teste && usd < orcamento * 0.8 && usd + gasto >= orcamento * 0.8) alertas.push({ gravidade: "baixa", motivo: `O Lumi já usou 80% do orçamento de hoje (US$ ${(usd + gasto).toFixed(2)} de ${orcamento.toFixed(2)}).` });

    const turnos: Turno[] = [];
    if (gatilho) turnos.push({ quem: "app", texto: "evento: " + gatilho, tela: nomeTela, em });
    if (fala) turnos.push({ quem: "ela", texto: fala, tela: nomeTela, em, chave: tipo === "estudo" ? estado.chave : undefined });
    turnos.push({ quem: "lumi", texto: n.fala, em, chave: tipo === "estudo" ? estado.chave : undefined, sinal: n.sinal, nivel: tipo === "estudo" ? estado.nivel : undefined, habilidade: n.habilidade || undefined, modelo: m.chave, ...(n.ajudaNaProva ? { ajudaNaProva: true } : {}) });
    if (!teste) {
      const g = await sb.rpc("ia_gravar_lumi", { p_dia: dia, p_turnos: turnos, p_memorias: n.lembrar, p_alertas: alertas,
        p_uso: { entrada: (res.uso.input_tokens || 0) + (res.uso.cache_read_input_tokens || 0) + (res.uso.cache_creation_input_tokens || 0), saida: res.uso.output_tokens || 0, usd: gasto }, p_resumo: n.resumo, p_estado: estado });
      if (g.error) console.error(JSON.stringify({ lumi_erro: { codigo: "gravar", msg: g.error.message } }));
    }
    console.log(JSON.stringify({ lumi: { modelo: m.id, tipo, gatilho: gatilho ?? null, modo: modo ?? null, nivel: estado.nivel, sinal: n.sinal, entrada: res.uso.input_tokens, cache: res.uso.cache_read_input_tokens ?? 0, saida: res.uso.output_tokens, usd: gasto, teste } }));
    return j({ ok: true, teste, fala: n.fala, estado: n.estado, acao: n.acao, ...(teste ? { tipo, modelo: m.id, nivel: estado.nivel, sinal: n.sinal, habilidade: n.habilidade, usd: gasto, lembrou: n.lembrar, alerta: alertas[0] ?? null, ajudaNaProva: n.ajudaNaProva } : {}) });
  } catch (e) {
    console.error(JSON.stringify({ lumi_erro: { codigo: "interno", msg: String(e instanceof Error ? e.message : e).slice(0, 300) } }));
    return j({ ok: false, codigo: "interno", erro: papel === "adulto" ? "Erro no servidor: " + String(e instanceof Error ? e.message : e).slice(0, 200) : AVISO_ALUNA }, 500);
  }
});
