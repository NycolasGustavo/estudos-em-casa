import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// Gera links assinados para enviar (aluna ou adulto) e assistir (só adultos) as gravações da câmera.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: eu, error: e1 } = await sb.rpc("api", { acao: "eu", dados: { token: body.token } });
    if (e1 || !eu || !eu.ok) return json({ ok: false, erro: "sessao" }, 401);
    const papel = eu.dados.papel;
    if (body.acao === "upload") {
      const ext = String(body.ext || "webm").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "webm";
      const dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
      const caminho = `${dia}/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await sb.storage.from("gravacoes").createSignedUploadUrl(caminho);
      if (error) return json({ ok: false, erro: error.message }, 500);
      return json({ ok: true, dados: { signedUrl: data.signedUrl, caminho } });
    }
    if (body.acao === "link") {
      if (papel !== "adulto") return json({ ok: false, erro: "Só para adultos." }, 403);
      const { data, error } = await sb.storage.from("gravacoes").createSignedUrl(String(body.caminho), 3600);
      if (error) return json({ ok: false, erro: error.message }, 500);
      return json({ ok: true, dados: { url: data.signedUrl } });
    }
    return json({ ok: false, erro: "Ação desconhecida." }, 400);
  } catch (err) {
    return json({ ok: false, erro: String(err) }, 500);
  }
});
