import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client, using the secret service-role key.
 * Only API routes import this; the key must never reach the browser.
 * Returns null when Supabase isn't configured, so the game still runs locally without it.
 */
let client: SupabaseClient | null | undefined;

export function supabaseServer(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return client;
}
