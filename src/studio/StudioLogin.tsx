import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  BRAND_LOGO_DARK,
  BRAND_LOGO_LIGHT,
  PRODUCT_NAME,
  PUBLISHER_NAME,
  PUBLISHER_URL,
  SITE_DOMAIN,
  STUDIO_NAME,
  TULAI_LOGO_DARK,
  TULAI_LOGO_LIGHT,
} from '../branding';
import { STUDIO_PASSWORD_LIMIT, STUDIO_SESSION_PATH, STUDIO_USERNAME, studioReturnPath } from '../director/studioAuth';
import { studioAuthClient, studioAuthenticationRequired } from './studioAuthClient';
import './theme.css';
import './studio.css';

export default function StudioLogin() {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const next = studioReturnPath(new URLSearchParams(location.search).get('next'));

  useEffect(() => {
    document.title = `登录 · ${PRODUCT_NAME}`;
    if (!studioAuthenticationRequired) location.replace(next);
  }, [next]);

  if (!studioAuthenticationRequired) return null;

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !password) return;
    setPending(true);
    setFailure('');
    try {
      const { error } = await studioAuthClient.signIn.username({ username: STUDIO_USERNAME, password, rememberMe: true });
      if (error) {
        setFailure(error.message || '登录失败，请重试。');
        return;
      }
      const session = await fetch(STUDIO_SESSION_PATH, { cache: 'no-store' });
      if (!session.ok || !(await session.json()).authenticated) {
        setFailure('浏览器没有接收到登录会话。请确认当前站点允许 Cookie，并通过原来的 HTTPS 域名打开导演台。');
        return;
      }
      location.replace(next);
    } catch {
      setFailure('无法连接登录服务，请稍后重试。');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="studio studio-login">
      <header className="studio-login-brand">
        <a href="/" className="studio-brand-link" aria-label={STUDIO_NAME}>
          <img src={BRAND_LOGO_LIGHT} alt={STUDIO_NAME} className="studio-brand-logo studio-brand-logo-light" />
          <img src={BRAND_LOGO_DARK} alt={STUDIO_NAME} className="studio-brand-logo studio-brand-logo-dark" />
        </a>
      </header>
      <section className="studio-login-area" aria-labelledby="studio-login-title">
        <form className="studio-login-form" onSubmit={event => void signIn(event)}>
          <div className="studio-login-heading">
            <h1 id="studio-login-title">登录导演台</h1>
            <p>输入部署时设置的访问密码。</p>
          </div>
          <input className="sr-only" name="username" autoComplete="username" value={STUDIO_USERNAME} readOnly tabIndex={-1} aria-label="账号" />
          <Label htmlFor="studio-access-password">访问密码</Label>
          <div className="studio-login-password">
            <Input id="studio-access-password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password"
              required maxLength={STUDIO_PASSWORD_LIMIT} value={password} onChange={event => { setPassword(event.target.value); setFailure(''); }}
              aria-invalid={Boolean(failure)} aria-describedby={failure ? 'studio-login-error' : undefined} disabled={pending} />
            <Button type="button" variant="ghost" size="icon" aria-label={visible ? '隐藏密码' : '显示密码'}
              onClick={() => setVisible(value => !value)}>
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </Button>
          </div>
          {failure && <p id="studio-login-error" className="studio-login-error" role="alert">{failure}</p>}
          <Button className="studio-login-submit" type="submit" disabled={pending}>
            {pending ? '正在登录…' : '进入导演台'}
            {!pending && <ArrowRight size={16} aria-hidden="true" />}
          </Button>
        </form>
        <Button asChild variant="ghost" className="studio-login-back"><a href="/"><ArrowLeft size={15} aria-hidden="true" />返回作品集</a></Button>
      </section>
      <footer className="studio-login-footer">
        <a href={PUBLISHER_URL} target="_blank" rel="noopener noreferrer" className="studio-tulai-credit">
          <img src={TULAI_LOGO_LIGHT} alt={PUBLISHER_NAME} className="studio-brand-logo-light" />
          <img src={TULAI_LOGO_DARK} alt={PUBLISHER_NAME} className="studio-brand-logo-dark" />
          <span>{PUBLISHER_NAME}出品 · {SITE_DOMAIN}</span>
        </a>
      </footer>
    </main>
  );
}
