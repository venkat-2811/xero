import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

/** Full-access client, one per server. Server only — never import from a client component. */
export function supabaseAdmin() {
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Next must never cache these on its own; what we cache is chosen in lib/data.ts
    global: { fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }) },
  });
  return client;
}
