/**
 * AI Assistant Client Service.
 *
 * Connects securely to the Supabase 'ai-assistant' Edge Function without requiring
 * Node.js server runtimes, AsyncLocalStorage, or client-side secrets.
 *
 * HARD SECURITY CONSTRAINT:
 * The Edge Function never has SUPABASE_SERVICE_ROLE_KEY and does not perform database
 * queries. All quantitative analytics and ground-truth values are computed client-side
 * via HiveIntentRouter / analytics-engine and passed as grounded context.
 */

import { supabase } from "@/integrations/supabase/client";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AskAssistantOptions {
  messages: ChatMessage[];
}

export interface AskAssistantResult {
  content: string;
}

export async function askAssistant(options: AskAssistantOptions): Promise<AskAssistantResult> {
  if (!options.messages || options.messages.length === 0) {
    throw new Error("Cannot send empty message list to AI Assistant.");
  }

  try {
    const { data, error } = await supabase.functions.invoke("ai-assistant", {
      body: { messages: options.messages },
    });

    console.error("EDGE FUNCTION INVOKE ERROR:", JSON.stringify(error, null, 2));
    console.error("EDGE FUNCTION INVOKE ERROR STATUS/DETAILS:", (error as any)?.context?.status, (error as any)?.context?.body);

    if (error) {
      // If function is not yet deployed on local dev or edge, provide a descriptive message
      const msg = error.message || "Failed to reach AI service";
      if (msg.includes("404") || msg.includes("FunctionsFetchError")) {
        throw new Error("AI Assistant Edge Function is currently being initialized. Please try again shortly.");
      }
      throw new Error(msg);
    }

    if (data?.error) {
      throw new Error(data.error);
    }

    return { content: data?.content ?? "" };
  } catch (err: unknown) {
    if (err instanceof Error) {
      throw err;
    }
    throw new Error("An unexpected error occurred while communicating with the AI Assistant.");
  }
}
