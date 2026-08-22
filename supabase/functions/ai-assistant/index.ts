import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/**
 * ARCHITECTURAL & SECURITY HARD CONSTRAINT:
 *
 * 1. This Edge Function must NEVER receive or use SUPABASE_SERVICE_ROLE_KEY.
 * 2. It does not perform direct database queries or raw table operations.
 * 3. All arithmetic, row filtering, and telemetry aggregation are computed
 *    deterministically on the client using 'analytics-engine.ts' and RLS-scoped repositories.
 * 4. This function serves strictly as an unprivileged LLM synthesis proxy. When grounding
 *    is required, the client passes pre-computed 'HiveQueryResult' basis payloads in the prompt.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SYSTEM_PROMPT =
  "You are Hive Assistant, a calm, concise study companion for a small group of CS students. Help with study planning, GATE/placement prep, DSA/ML/DBMS/OS concepts, note summarization, and productivity. Keep answers focused and use short markdown.";

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { messages } = await req.json();

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(
        JSON.stringify({ error: "Missing or invalid 'messages' array in request body." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY") || Deno.env.get("LOVABLE_API_KEY");

    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({
          error: "AI service is currently not configured. Set GEMINI_API_KEY in Supabase Edge Function secrets.",
        }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Convert messages to Gemini API format
    const contents = [
      {
        role: "user",
        parts: [{ text: `System Instruction: ${SYSTEM_PROMPT}` }],
      },
      ...messages.map((m: { role: string; content: string }) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content || "" }],
      })),
    ];

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiApiKey}`;

    const aiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents }),
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      return new Response(
        JSON.stringify({ error: `AI Gateway error (${aiRes.status}): ${errText.slice(0, 200)}` }),
        { status: aiRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const aiData = await aiRes.json();
    const content = aiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    return new Response(
      JSON.stringify({ content }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal Server Error";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
