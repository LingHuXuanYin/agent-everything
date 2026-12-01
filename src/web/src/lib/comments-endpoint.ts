/**
 * 评论相关地址。
 *
 * 读取：浏览器直接用 publishable key 访问 Supabase REST（只读 approved 评论，受 RLS 限制）。
 * 写入：仍走 Edge Function，service_role 只存在于 Supabase 运行时。
 *
 * publishable key 本身就是公开密钥，可以出现在前端包里；不要在这里放 service_role。
 */
export const SUPABASE_URL = 'https://njjavzhqduohhaycxoqt.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable__on02gKRz7CUWX5T5ehNGA_u_kvMWq6';

/** 已审核评论（RLS 只返回 status=approved）。 */
export const COMMENTS_READ_URL =
  `${SUPABASE_URL}/rest/v1/comments` +
  '?select=id,created_at,nickname,content&status=eq.approved&order=created_at.desc&limit=60';

/** 公开只读状态视图：是否启用 + 当日配额。 */
export const COMMENT_STATUS_URL =
  `${SUPABASE_URL}/rest/v1/comment_public_status` +
  '?select=enabled,used,quota_limit&limit=1';

/** 写入评论的 Edge Function。 */
export const COMMENTS_ENDPOINT =
  `${SUPABASE_URL}/functions/v1/comments`;
