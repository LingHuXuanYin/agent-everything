import { Link } from 'react-router-dom';
import { BrandMark } from './Bits';

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <BrandMark />
          <div>
            <b>agent everything</b>
            <p>AI 算力与模型 API 的价格情报站。</p>
          </div>
        </div>

        <nav className="footer-links" aria-label="页脚导航">
          <a href="/#categories">分类</a>
          <a href="/#prices">报价单</a>
          <a href="/market">算力行情</a>
          <a href="/#charts">对比</a>
          <a href="/#method">数据获取</a>
          <a href="/#api">API</a>
          <a href="/help">帮助</a>
          <a href="/comments">评论 Beta</a>
        </nav>

        <p className="footer-legal">
          © {year} agent everything · 开源算力价格集市，实际价格以各厂商官方渠道为准，商务合作请跳转至
          <Link to="/help">帮助界面</Link>。
        </p>
      </div>
    </footer>
  );
}
