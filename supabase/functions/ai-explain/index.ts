// Aegis Necromancer — AI Explain
// Sends sanitized code to Lovable AI Gateway, returns plain-English explanation.

import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { node_id } = await req.json();
    if (!node_id) {
      return new Response(JSON.stringify({ error: "node_id required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: node, error } = await supabase
      .from("ast_nodes")
      .select("file_path, language, sanitized_code, dependencies, functions, threats, complexity")
      .eq("id", node_id)
      .single();

    if (error || !node) {
      return new Response(JSON.stringify({ error: "Node not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY missing");

    const prompt = `You are a senior code reviewer. Explain this **${node.language}** file in plain English for a new developer joining the team.

File: \`${node.file_path}\`
Cyclomatic complexity: ${node.complexity}
Imports: ${(node.dependencies as string[]).slice(0, 10).join(", ") || "none"}
Functions: ${(node.functions as any[]).slice(0, 8).map((f: any) => f.name).join(", ") || "none"}
${(node.threats as any[]).length ? `Threats found: ${(node.threats as any[]).map((t: any) => t.type).join(", ")}` : ""}

Sanitized code (secrets replaced with [REDACTED_xxx]):
\`\`\`${node.language}
${(node.sanitized_code as string).slice(0, 8000)}
\`\`\`

Provide:
1. **Purpose** — one sentence
2. **Key responsibilities** — bullets
3. **How it connects** — what it imports & exports
4. **Risks / things to watch** — if any
Keep it under 250 words. Use markdown.`;

    const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: "You explain code clearly and concisely for engineers." },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (r.status === 429) {
      return new Response(JSON.stringify({ error: "Rate limit reached. Try again shortly." }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (r.status === 402) {
      return new Response(JSON.stringify({ error: "AI credits exhausted. Add credits in Workspace settings." }), {
        status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!r.ok) {
      const text = await r.text();
      throw new Error(`AI gateway ${r.status}: ${text.slice(0, 200)}`);
    }

    const data = await r.json();
    const explanation = data.choices?.[0]?.message?.content ?? "(no response)";

    return new Response(JSON.stringify({ explanation }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("ai-explain error:", err);
    return new Response(JSON.stringify({ error: String((err as Error).message ?? err) }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
