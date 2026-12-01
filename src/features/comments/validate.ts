/**
 * 评论输入校验（src/features，纯函数）。
 *
 * 只做长度、空白与控制字符处理；内容始终按纯文本渲染，不做 HTML 解析。
 */

export interface CommentInput {
  nickname: string;
  content: string;
  code: string;
}

export type CommentValidation =
  | { ok: true; value: CommentInput }
  | { ok: false; error: string };

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/**
 * 校验并规范化评论提交。
 * 入参：原始请求体（未知类型）。
 * 返回：规范化后的昵称 / 内容 / 授权码，或错误信息。
 */
export function normalizeCommentInput(raw: unknown): CommentValidation {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '请求体格式不正确' };
  }
  const body = raw as Record<string, unknown>;

  const nicknameRaw = typeof body.nickname === 'string' ? body.nickname : '';
  const contentRaw = typeof body.content === 'string' ? body.content : '';
  const codeRaw = typeof body.code === 'string' ? body.code : '';

  const nickname = nicknameRaw.replace(CONTROL, '').trim().slice(0, 24) || '匿名';
  const content = contentRaw.replace(CONTROL, '').trim();
  const code = codeRaw.trim();

  if (!content) return { ok: false, error: '评论内容不能为空' };
  if (content.length > 500) return { ok: false, error: '评论内容不能超过 500 字' };
  if (!code) return { ok: false, error: '请输入授权码' };
  if (code.length > 128) return { ok: false, error: '授权码不正确' };

  return { ok: true, value: { nickname, content, code } };
}
