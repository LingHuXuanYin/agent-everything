/**
 * Supabase 公共只读配置（publishable key 可公开，放在前端是安全的）。
 * 不要在这里放 service_role / secret key。
 */
export const SUPABASE_URL = 'https://njjavzhqduohhaycxoqt.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable__on02gKRz7CUWX5T5ehNGA_u_kvMWq6';

export const SUPABASE_REST_URL = `${SUPABASE_URL}/rest/v1`;

export const REST_HEADERS: Record<string, string> = {
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
  accept: 'application/json',
};
