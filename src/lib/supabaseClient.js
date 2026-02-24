import { createClient } from '@supabase/supabase-js';

// Hardcode fallback untuk debugging jika env tidak terbaca
const url = import.meta.env.VITE_SUPABASE_URL || 'https://gqvwczanadkwpkzzxoig.supabase.co';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdxdndjemFuYWRrd3Brenp4b2lnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE5MDQwNDIsImV4cCI6MjA4NzQ4MDA0Mn0.-TAnL-4rMZrU8RLey4s7kp8mcYxqcFtOlFnKW84i68U';

export const supabase = url && anonKey ? createClient(url, anonKey) : null;

