import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://hrkblkvisgxckdakvgge.supabase.co';
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_ktC_T9d9dFxJCHrgoguEDw_6ug5NwM3';

export const supabase = createClient(supabaseUrl, supabaseKey);
