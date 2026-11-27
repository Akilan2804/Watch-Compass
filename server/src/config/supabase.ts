import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './index';

let supabaseInstance: SupabaseClient | null = null;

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

export const supabase = getSupabase();
