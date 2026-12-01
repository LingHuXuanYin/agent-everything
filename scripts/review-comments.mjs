#!/usr/bin/env node
/**
 * 评论人工审核脚本。
 *
 * 用法：
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run comments:review list
 *   npm run comments:review -- list approved
 *   npm run comments:review -- approve <id>
 *   npm run comments:review -- reject <id>
 *   npm run comments:review -- delete <id>
 *
 * 只使用服务端 service_role key；不要在前端或公开环境使用。
 */

const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY。');
  process.exit(1);
}

const headers = {
  apikey: key,
  authorization: `Bearer ${key}`,
  'content-type': 'application/json',
};

const [command, arg] = process.argv.slice(2);

function formatDate(value) {
  return value ? value.replace('T', ' ').slice(0, 16) : '';
}

async function request(path, init = {}) {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Supabase ${response.status}: ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function list(status = 'pending') {
  const search = new URLSearchParams({
    select: 'id,created_at,nickname,content,status',
    order: 'created_at.asc',
  });
  if (status !== 'all') search.set('status', `eq.${status}`);

  const rows = await request(`comments?${search.toString()}`, { method: 'GET' });
  if (!rows.length) {
    console.log(`没有 ${status} 状态的评论。`);
    return;
  }

  console.log(`共 ${rows.length} 条（${status}）：\n`);
  for (const row of rows) {
    console.log(`ID      ${row.id}`);
    console.log(`时间    ${formatDate(row.created_at)}`);
    console.log(`昵称    ${row.nickname}`);
    console.log(`状态    ${row.status ?? '—'}`);
    console.log(`内容    ${row.content}`);
    console.log('---');
  }
}

async function updateStatus(id, status) {
  if (!id) throw new Error('缺少评论 id');
  const rows = await request(`comments?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { prefer: 'return=representation' },
    body: JSON.stringify({ status }),
  });
  if (!rows?.length) throw new Error(`没有找到评论 ${id}`);
  console.log(`已${status === 'approved' ? '通过' : '拒绝'}：${id}`);
}

async function remove(id) {
  if (!id) throw new Error('缺少评论 id');
  const rows = await request(`comments?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { prefer: 'return=representation' },
  });
  if (!rows?.length) throw new Error(`没有找到评论 ${id}`);
  console.log(`已删除：${id}`);
}

try {
  switch (command) {
    case 'list':
      await list(arg ?? 'pending');
      break;
    case 'approve':
      await updateStatus(arg, 'approved');
      break;
    case 'reject':
      await updateStatus(arg, 'rejected');
      break;
    case 'delete':
      await remove(arg);
      break;
    default:
      console.log('用法：npm run comments:review -- <list|approve|reject|delete> [id|status]');
      console.log('示例：npm run comments:review -- list pending');
      process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
