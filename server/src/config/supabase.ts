import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './index';

let supabaseInstance: SupabaseClient | null = null;
let supabaseAnonInstance: SupabaseClient | null = null;

// Admin client (service role) — used for privileged ops if needed
export const getSupabase = (): SupabaseClient | null => {
  if (supabaseInstance) return supabaseInstance;
  if (!config.supabase.url || !config.supabase.serviceRoleKey) {
    return null;
  }
  supabaseInstance = createClient(config.supabase.url, config.supabase.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return supabaseInstance;
};

// User-facing client (anon key or service role key) — used for signUp / signInWithPassword
export const getSupabaseUser = (): SupabaseClient | null => {
  if (supabaseAnonInstance) return supabaseAnonInstance;
  const key = config.supabase.anonKey || config.supabase.serviceRoleKey;
  if (!config.supabase.url || !key) return null;
  supabaseAnonInstance = createClient(config.supabase.url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return supabaseAnonInstance;
};

export const supabase = getSupabase();
export const supabaseUser = getSupabaseUser();
