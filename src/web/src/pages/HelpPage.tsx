import { Link } from 'react-router-dom';
import { Nav } from '../components/Nav';
import { Footer } from '../components/Footer';
import { QrCard } from '../components/QrCard';
import { CHANGELOG } from '../data/changelog';

const API_ROWS = [
  { method: 'GET', path: '/api/overview', desc: '五类报价的覆盖统计与快照时间' },
  { method: 'GET', path: '/api/snapshot', desc: '完整快照 JSON' },
  { method: 'GET', path: '/api/offers?category=', desc: '按分类查询，可叠加 provider / q / limit' },
  { method: 'GET', path: '/api/market', desc: '算力行情：卡型列表与每日最低 / 最高区间' },
];

export default function HelpPage() {
  return (
    <>
      <Nav live={false} />
      <main className="help-main">
        <section className="help-hero">
          <div className="container">
            <p className="eyebrow">
              <span className="pulse" aria-hidden="true" /> HELP &amp; ABOUT
            </p>
            <h1>
              帮助<span>中心</span>
            </h1>
            <p className="lede">
              agent everything 汇总全网 AI 算力与模型 API 的公开报价。
              这里可以找到联系方式、使用说明，以及产品的迭代记录。
            </p>
            <nav className="help-index" aria-label="帮助目录">
              <a href="#contact">联系我们</a>
              <a href="#manual">使用手册</a>
              <a href="#changelog">迭代记录</a>
            </nav>
          </div>
        </section>

        <section id="contact" className="help-section">
          <div className="container">
            <div className="help-section-head">
              <span className="help-num">01</span>
              <div>
                <h2>联系我们</h2>
                <p>扫码关注公众号或添加微信，获取价格更新、数据纠错与产品反馈。</p>
              </div>
            </div>

            <div className="qr-grid">
              <QrCard
                title="公众号"
                src="/qr-official.png"
                caption="扫码关注公众号，获取价格更新与产品动态。"
              />
              <QrCard
                title="微信"
                src="/qr-wechat.png"
                caption="扫码添加微信，反馈问题、数据纠错或商务合作。"
              />
            </div>
          </div>
        </section>

        <section id="manual" className="help-section">
          <div className="container">
            <div className="help-section-head">
              <span className="help-num">02</span>
              <div>
                <h2>使用手册</h2>
                <p>从看价格到接 API，五分钟了解怎么用。</p>
              </div>
            </div>

            <ol className="help-steps">
              <li className="help-step">
                <span className="help-step-num">1</span>
                <h3>首页看全貌</h3>
                <p>
                  首页汇总 GPU 裸金属、GPU 卡时、文本推理、图像与视频生成 API、套餐五类报价，
                  以及供应商、区域与快照时间。点分类卡片可直接跳到对应报价。
                </p>
              </li>

              <li className="help-step">
                <span className="help-step-num">2</span>
                <h3>浏览与筛选报价</h3>
                <p>
                  在「报价单」里按供应商筛选、搜索卡型或模型、按价格排序，并切换 USD / CNY。
                  每条报价右侧的「来源」可以直达厂商官方页面。
                </p>
              </li>

              <li className="help-step">
                <span className="help-step-num">3</span>
                <h3>查看算力行情</h3>
                <p>
                  点右上角「算力行情」进入行情页。切换卡时 / 整机月租，按最低价、最高价或价差排序；
                  一个卡型一行，直接显示当日全渠道的最低价 ~ 最高价。
                </p>
                <Link className="help-link" to="/market">
                  打开算力行情 →
                </Link>
              </li>

              <li className="help-step">
                <span className="help-step-num">4</span>
                <h3>进入单卡详情</h3>
                <p>
                  在行情列表点「详情」，查看该卡型每日的最低 ~ 最高价格区间图；
                  下方按折合单价列出各渠道、各区域的具体报价与原始报价。
                </p>
              </li>

              <li className="help-step">
                <span className="help-step-num">5</span>
                <h3>通过 API 接入</h3>
                <p>
                  所有数据都有只读 API，适合接入 Agent、看板或自己的比价工具。
                  接口返回 JSON，无需鉴权。
                </p>
              </li>
            </ol>

            <div className="help-api">
              <h3>常用接口</h3>
              <div className="table-wrap">
                <table className="price-table help-api-table">
                  <thead>
                    <tr>
                      <th scope="col">方法</th>
                      <th scope="col">路径</th>
                      <th scope="col">说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {API_ROWS.map((row) => (
                      <tr key={row.path}>
                        <td data-label="方法" className="mono">
                          {row.method}
                        </td>
                        <td data-label="路径" className="mono">
                          {row.path}
                        </td>
                        <td data-label="说明">{row.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <pre className="help-code">
                <code>curl https://agent-everything.traesite.cn/api/market</code>
              </pre>
            </div>
          </div>
        </section>

        <section id="changelog" className="help-section">
          <div className="container">
            <div className="help-section-head">
              <span className="help-num">03</span>
              <div>
                <h2>迭代记录</h2>
                <p>由产品团队手动维护，按上线时间倒序排列。</p>
              </div>
            </div>

            <ol className="help-timeline">
              {CHANGELOG.map((entry) => (
                <li key={`${entry.date}-${entry.title}`}>
                  <time dateTime={entry.date}>{entry.date}</time>
                  <div className="help-entry">
                    <h3>{entry.title}</h3>
                    <ul>
                      {entry.highlights.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
