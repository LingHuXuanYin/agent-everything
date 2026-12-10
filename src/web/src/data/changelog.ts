/**
 * 产品迭代记录（人工维护）。
 *
 * 这里记录面向用户的版本变化，按上线时间倒序排列；
 * 与 Git 提交历史无关。后续每次上线请在此追加一条。
 */

export interface ChangelogEntry {
  /** 上线日期，YYYY-MM-DD。 */
  date: string;
  /** 该次更新对外展示的文字，一行一段。 */
  lines: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-10',
    lines: ['修复一些展示的BUG。'],
  },
  {
    date: '2026-12-01',
    lines: [
      '更新“算力行情”界面，像看股市一样看算力价格波动。',
      '更新帮助和商务合作。',
    ],
  },
  {
    date: '2026-11-26',
    lines: [
      '版本发布。',
      '目前接入的平台有：',
      '算力租赁：阿里云、腾讯云、百度云、极智算、猿界算力、算力圈、共绩。',
      '文本大模型：deepseek、GLM、HY、kimi、qwen',
      '生图及视频有：可灵、即梦、MJ、GPT。',
    ],
  },
];
