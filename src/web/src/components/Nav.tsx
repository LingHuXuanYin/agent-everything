import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BrandMark } from './Bits';

const LINKS = [
  { href: '/#categories', label: '分类' },
  { href: '/#prices', label: '报价单' },
  { href: '/#charts', label: '对比' },
  { href: '/#method', label: '数据方法' },
  { href: '/#api', label: 'API' },
];

export function Nav({ live }: { live: boolean }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const onHelp = location.pathname.startsWith('/help');
  const onComments = location.pathname.startsWith('/comments');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('ae-theme', theme);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#f6f8f7' : '#06080b');
  }, [theme]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`nav${scrolled ? ' is-scrolled' : ''}`}>
      <div className="container nav-inner">
        <Link className="brand" to="/" aria-label="agent everything — 返回首页">
          <BrandMark />
          <span className="brand-word">
            agent <b>everything</b>
          </span>
        </Link>

        <nav className="nav-links" aria-label="主导航">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
          <Link className={onHelp ? 'is-active' : undefined} to="/help">
            帮助
          </Link>
          <Link className={onComments ? 'is-active' : undefined} to="/comments">
            评论<span className="nav-beta">beta</span>
          </Link>
        </nav>

        <div className="nav-right">
          <button
            type="button"
            className="theme-toggle"
            aria-label={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
            title={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
            onClick={() => setTheme((value) => (value === 'dark' ? 'light' : 'dark'))}
          >
            <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
          </button>
          <span
            className={`live-pill${live ? ' is-live' : ''}`}
            title={live ? '已连接实时数据 API' : '当前使用内置数据快照'}
          >
            <i aria-hidden="true" />
            {live ? 'LIVE' : 'SNAPSHOT'}
          </span>
          <Link className="btn btn-primary btn-sm" to="/market">
            算力行情
          </Link>
          <button
            type="button"
            className={`nav-toggle${open ? ' is-open' : ''}`}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label="切换导航菜单"
            onClick={() => setOpen((value) => !value)}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
      </div>

      <div id="mobile-nav" className={`nav-mobile${open ? ' is-open' : ''}`}>
        <Link to="/market" onClick={() => setOpen(false)}>
          算力行情
        </Link>
        <Link to="/help" onClick={() => setOpen(false)}>
          帮助
        </Link>
        <Link to="/comments" onClick={() => setOpen(false)}>
          评论 Beta
        </Link>
        {LINKS.map((link) => (
          <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
            {link.label}
          </a>
        ))}
      </div>
    </header>
  );
}
