import LucidLogo from '../components/LucidLogo';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CirclePlay, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PRODUCT_NAME,
  PUBLISHER_NAME,
  PUBLISHER_URL,
  SITE_DOMAIN,
  TULAI_LOGO_DARK,
  TULAI_LOGO_LIGHT,
} from '../branding';
import { STUDIO_PASSWORD_LIMIT, STUDIO_SESSION_PATH, STUDIO_USERNAME, studioReturnPath } from '../director/studioAuth';
import { studioAuthClient, studioAuthenticationRequired } from './studioAuthClient';
import { STUDIO_DEMO_PATH } from '../director/stageApi';
import { demoStudioPath, studioDemoEnabled, tulaiWorkspace } from './demoConfig';
import LoginWave from './LoginWave';
import './theme.css';
import './StudioLogin.css';

export default function StudioLogin({ retry = false }: { retry?: boolean }) {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(() => {
    if (!tulaiWorkspace) return '';
    if (retry) return '暂时无法核对图来账号，请稍后再试。';
    const reason = new URLSearchParams(location.search).get('reason');
    return reason === 'cancelled' ? '已取消登录。' : reason === 'expired' ? '登录已失效，请重新登录。' : '';
  });
  const next = studioReturnPath(new URLSearchParams(location.search).get('next'));

  useEffect(() => {
    document.title = `登录 · ${PRODUCT_NAME}`;
    if (!studioAuthenticationRequired) location.replace(next);
  }, [next]);

  if (!studioAuthenticationRequired) return null;

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (!password && !tulaiWorkspace)) return;
    setPending(true);
    setFailure('');
    if (tulaiWorkspace) {
      if (retry) { location.reload(); return; }
      try { await (await import('./tulaiSession')).beginTulai(next); }
      catch (e) {
        setFailure(e instanceof Error ? e.message : '暂时无法连接图来账号。');
        setPending(false);
      }
      return;
    }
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
    <main className="studio-login">
      <LoginWave />
      <div className="studio-login-area">
        <header className="studio-login-brand">
          <div className="studio-login-wordmark">
            <LucidLogo className="studio-login-logo" />
            <span>AI 导演台</span>
          </div>
          <h1>写下故事，<br /><span>让屏幕入戏。</span></h1>
          <p>和你的 AI 剧组一起，从一句灵感出发，<br />把桌面故事和视觉小说拍成短片。</p>
          {studioDemoEnabled && <div className="studio-login-demos">
            <Button asChild variant="ghost" className="studio-login-demo">
              <a href={demoStudioPath}>免登录体验导演台 <ArrowRight aria-hidden="true" /></a>
            </Button>
            <Button asChild variant="ghost" className="studio-login-demo">
              <a href={STUDIO_DEMO_PATH}><CirclePlay aria-hidden="true" />15 秒引导</a>
            </Button>
          </div>}
        </header>
        <form className="studio-login-form" onSubmit={event => void signIn(event)} aria-labelledby="studio-login-title">
          <div className="studio-login-still" aria-hidden="true" />
          <h2 id="studio-login-title">登录导演台</h2>
          {!tulaiWorkspace && <>
          <input className="sr-only" name="username" autoComplete="username" value={STUDIO_USERNAME} readOnly tabIndex={-1} aria-label="账号" />
          <Label htmlFor="studio-access-password">访问密码</Label>
          <div className="studio-login-password">
            <Input id="studio-access-password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password"
              placeholder="输入导演台访问密码" required maxLength={STUDIO_PASSWORD_LIMIT} value={password} onChange={event => { setPassword(event.target.value); setFailure(''); }}
              aria-invalid={Boolean(failure)} aria-describedby={failure ? 'studio-login-error' : undefined} disabled={pending} />
            <Button type="button" variant="ghost" size="icon" aria-label={visible ? '隐藏密码' : '显示密码'}
              onClick={() => setVisible(value => !value)}>
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </Button>
          </div>
          </>}
          {failure && <p id="studio-login-error" className="studio-login-error" role="alert">{failure}</p>}
          <Button className="studio-login-submit" type="submit" disabled={pending} aria-busy={pending}>
            {pending ? (tulaiWorkspace ? '正在连接…' : '正在登录…') : retry ? '重新连接' : tulaiWorkspace ? '使用图来账号继续' : '进入导演台'}
            {!pending && <ArrowRight size={16} aria-hidden="true" />}
          </Button>
        </form>
      </div>
      <footer className="studio-login-footer">
        <Button asChild variant="ghost" className="studio-login-back"><a href="/"><ArrowLeft size={15} aria-hidden="true" />返回作品集</a></Button>
        <Button asChild variant="ghost" className="studio-tulai-credit"><a href={PUBLISHER_URL} target="_blank" rel="noopener noreferrer">
          <img src={TULAI_LOGO_LIGHT} alt={PUBLISHER_NAME} className="studio-brand-logo-light" />
          <img src={TULAI_LOGO_DARK} alt={PUBLISHER_NAME} className="studio-brand-logo-dark" />
          <span>{PUBLISHER_NAME}出品<span className="studio-login-domain"> · {SITE_DOMAIN}</span></span>
        </a></Button>
      </footer>
    </main>
  );
}
