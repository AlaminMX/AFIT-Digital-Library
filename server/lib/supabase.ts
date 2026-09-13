import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// --- SERVER-SIDE SUPABASE CLIENT (SERVICE ROLE OR ANONYMOUS KEY) ---
function extractProjectRef(key?: string): string | null {
  if (!key || !key.startsWith("ey")) return null;
  try {
    const parts = key.split(".");
    if (parts.length >= 2) {
      const payload = JSON.parse(Buffer.from(parts[1], "base64").toString());
      if (payload && typeof payload.ref === "string" && payload.ref.length > 0) {
        return payload.ref;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function resolveSupabaseUrl(): string {
  const envUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  if (envUrl && !envUrl.includes("your-project.supabase.co") && envUrl.startsWith("http")) {
    return envUrl.trim();
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const ref = extractProjectRef(key);
  if (ref) {
    return `https://${ref}.supabase.co`;
  }
  return "https://visikklxlonvxprthtjq.supabase.co";
}

const supabaseUrl = resolveSupabaseUrl();
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

export const RESOLVED_SUPABASE_URL = supabaseUrl;
export let supabaseAdmin: SupabaseClient | null = null;

if (supabaseServiceKey && supabaseServiceKey.length > 20) {
  try {
    supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false },
    });
    console.log(`Supabase client active with cloud project: ${supabaseUrl}`);
  } catch (err) {
    console.warn("Could not initialize Supabase client; falling back to local storage:", err);
  }
} else {
  console.log("Operating with integrated local storage (Supabase key not configured).");
}

