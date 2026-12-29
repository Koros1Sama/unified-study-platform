// ==============================================================================
// المنصة التعليمية الموحدة — محمّل Supabase الكسول (Lazy Supabase Loader)
// Keeps @supabase/supabase-js (~227 KB) completely out of the initial boot
// bundle for guests and offline students; loads on demand only when a stored
// auth session exists or when the user opens Login / Cloud Sync / Reports.
// ==============================================================================

import type { SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let clientPromise: Promise<SupabaseClient | null> | null = null;

export function hasStoredSupabaseSession(): boolean {
  if (!isSupabaseConfigured || typeof window === "undefined") return false;
  try {
    const hash = window.location.hash || "";
    const search = window.location.search || "";
    if (
      /(?:access_token|refresh_token|type=recovery|code)=/i.test(hash) ||
      /(?:access_token|type=recovery|code)=/i.test(search)
    ) {
      return true;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) {
        const val = localStorage.getItem(k);
        if (val && val.length > 20) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import("./supabase")
      .then((m) => m.supabase)
      .catch(() => {
        clientPromise = null;
        return null;
      });
  }
  return clientPromise;
}
