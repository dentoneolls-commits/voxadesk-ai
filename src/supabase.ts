import { createClient } from '@supabase/supabase-js';

// Hardcoded Supabase credentials (normalized to base project URL for Supabase Auth + REST)
const RAW_SUPABASE_URL = 'https://hbppabaqcueoyaxtbghp.supabase.co/rest/v1/';
export const SUPABASE_URL = RAW_SUPABASE_URL.replace(/\/rest\/v1\/?$/, '');
export const SUPABASE_ANON_KEY = 'sb_publishable_C2omE4eY424MGtt0RX0vhg_hzvamhAD';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
