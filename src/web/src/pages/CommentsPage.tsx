import { useState } from 'react';
import type { FormEvent } from 'react';
import type { CommentSubmitResult } from '../../../shared/comment-types';
import { Nav } from '../components/Nav';
import { Footer } from '../components/Footer';
import { useComments } from '../lib/useComments';
import { COMMENTS_ENDPOINT } from '../lib/comments-endpoint';

const MAX_CONTENT = 500;

function formatDate(value: string): string {
  return value.slice(0, 16).replace('T', ' ');
}

export default function CommentsPage() {
  const { data, error, loading, reload } = useComments();

  const [nickname, setNickname] = useState('');
  const [content, setContent] = useState('');
  const [code, setCode] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const enabled = data?.enabled === true;
  const comments = data?.comments ?? [];
  const quota = data?.quota;
  const soldOut = quota?.remaining === 0;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    // 蜜罐字段：被自动填充时直接当作成功，不写库。
    if (website) {
      setNotice({ type: 'ok', text: '提交成功，审核通过后会显示在下方。' });
      setWebsite('');
      return;
    }

    if (!content.trim()) {
      setNotice({ type: 'error', text: '请填写评论内容。' });
      return;
    }

    if (soldOut) {
      setNotice({ type: 'error', text: '今日评论名额已用完，请明天再试。' });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(COMMENTS_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nickname, content, code }),
      });
      const json = (await response.json().catch(() => null)) as
        | (CommentSubmitResult & { error?: string })
        | null;
      if (!response.ok) {
        throw new Error(json?.error ?? `提交失败（${response.status}）`);
      }
      setNotice({
        type: 'ok',
        text:
          json?.status === 'approved'
            ? '评论已发布，感谢反馈。'
            : '提交成功，审核通过后会显示在下方。',
      });
      setContent('');
      setCode('');
      reload();
    } catch (reason) {
      setNotice({
        type: 'error',
        text: reason instanceof Error ? reason.message : '提交失败，请稍后再试。',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Nav live={false} />
      <main className="comments-main">
        <section className="comments-hero">
          <div className="container">
            <p className="eyebrow">
              <span className="pulse" aria-hidden="true" /> COMMUNITY · BETA
            </p>
            <h1>
              评论<span>Beta</span>
            </h1>
            <p className="lede">
              说说你用过的算力、模型或数据体验。评论需要授权码才能提交，默认审核通过后公开展示。
            </p>
          </div>
        </section>

        <section className="comments-body">
          <div className="container comments-grid">
            <div className="comment-form-card">
              <h2>写评论</h2>

              {data && !enabled ? (
                <div className="comment-alert">
                  评论功能尚未开通：需要先配置评论数据库并同步授权码。
                </div>
              ) : null}

              {quota ? (
                <p className={`comment-quota${soldOut ? ' is-sold-out' : ''}`}>
                  今日全局名额 {quota.limit} 条 · 已用 {quota.used} 条 · 剩余 {quota.remaining} 条
                </p>
              ) : null}

              {soldOut ? (
                <div className="comment-alert">今日评论名额已用完，请明天再试。</div>
              ) : null}

              <form onSubmit={submit}>
                <label className="comment-field">
                  <span>昵称（可选，默认匿名）</span>
                  <input
                    type="text"
                    value={nickname}
                    onChange={(event) => setNickname(event.target.value)}
                    maxLength={24}
                    placeholder="怎么称呼你"
                    autoComplete="nickname"
                  />
                </label>

                <label className="comment-field">
                  <span>评论内容</span>
                  <textarea
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    maxLength={MAX_CONTENT}
                    rows={5}
                    placeholder="例如：某家卡时价格波动很大，实测稳定性……"
                    required
                  />
                </label>
                <div className="comment-count">
                  {content.length}/{MAX_CONTENT}
                </div>

                <label className="comment-field">
                  <span>授权码</span>
                  <input
                    type="password"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    maxLength={128}
                    placeholder="请输入评论授权码"
                    autoComplete="off"
                    required
                  />
                </label>

                <input
                  className="comment-honeypot"
                  type="text"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                />

                <button
                  type="submit"
                  className="btn btn-primary comment-submit"
                  disabled={!enabled || submitting || soldOut}
                >
                  {submitting ? '提交中…' : '提交评论'}
                </button>

                {notice ? (
                  <p className={`comment-notice${notice.type === 'error' ? ' is-error' : ''}`}>
                    {notice.text}
                  </p>
                ) : null}
                {error ? <p className="comment-notice is-error">{error}</p> : null}
              </form>

              <p className="comment-privacy">
                请勿填写手机号、微信号等个人信息。同一 IP 10 分钟内最多提交 6 次，两次提交至少间隔 5 秒；
                每日全站最多写入 10 条。评论仅作产品反馈，不代表本站立场。
              </p>
            </div>

            <div className="comment-list-card">
              <div className="comment-list-head">
                <h2>全部评论</h2>
                <span>{comments.length} 条</span>
              </div>

              {loading ? (
                <p className="comment-empty">加载评论中…</p>
              ) : comments.length === 0 ? (
                <p className="comment-empty">还没有公开评论，来写第一条吧。</p>
              ) : (
                <ul className="comment-list">
                  {comments.map((comment) => (
                    <li key={comment.id} className="comment-item">
                      <span className="comment-avatar" aria-hidden="true">
                        {comment.nickname.slice(0, 1)}
                      </span>
                      <div>
                        <div className="comment-head">
                          <span className="comment-name">{comment.nickname}</span>
                          <span className="comment-time">{formatDate(comment.createdAt)}</span>
                        </div>
                        <p className="comment-text">{comment.content}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
