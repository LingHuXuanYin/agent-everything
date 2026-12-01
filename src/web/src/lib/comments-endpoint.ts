/**
 * 评论相关地址。
 *
 * 读取：浏览器直接用 publishable key 访问 Supabase REST（只读 approved 评论，受 RLS 限制）。
 * 写入：仍走 Edge Function，service_role 只存在于 Supabase 运行时。
 */
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_REST_URL,
} from './supabase';

export { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY };

/** 已审核评论（RLS 只返回 status=approved）。 */
export const COMMENTS_READ_URL =
  `${SUPABASE_REST_URL}/comments` +
  '?select=id,created_at,nickname,content&status=eq.approved&order=created_at.desc&limit=60';

/** 公开只读状态视图：是否启用 + 当日配额。 */
export const COMMENT_STATUS_URL =
  `${SUPABASE_REST_URL}/comment_public_status` +
  '?select=enabled,used,quota_limit&limit=1';

/** 写入评论的 Edge Function。 */
export const COMMENTS_ENDPOINT = `${SUPABASE_URL}/functions/v1/comments`;
