/**
 * 评论 Beta 共享类型（src/shared）。
 * 评论独立存放在 Supabase 的 public.comments 表，与报价数据完全分离。
 */

/** 公开展示的评论。 */
export interface CommentItem {
  id: string;
  /** 北京时间，`YYYY-MM-DDTHH:mm:ss`。 */
  createdAt: string;
  nickname: string;
  content: string;
}

/** GET 评论接口返回体（前端读取 Supabase REST 或内置后端）。 */
export interface CommentsResponse {
  /** 评论数据库与授权码哈希是否已配置。 */
  enabled: boolean;
  comments: CommentItem[];
  /** 当日全局配额（北京时间）。 */
  quota?: { limit: number; used: number; remaining: number };
  error?: string;
}

/** POST 评论接口返回体（内置后端或 Edge Function）。 */
export interface CommentSubmitResult {
  ok: boolean;
  /** pending = 待审核；approved = 已自动通过。 */
  status: 'pending' | 'approved';
  quota?: { limit: number; used: number; remaining: number };
}
