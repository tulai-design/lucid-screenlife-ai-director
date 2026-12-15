import { useEffect, useId } from 'react';
import { ArrowUpRight, Clapperboard, Download, MessageCircleQuestion, QrCode, X } from 'lucide-react';
import { RiFlashlightFill, RiGithubFill, RiWechatFill } from '@remixicon/react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import LucidLogo from '../components/LucidLogo';
import { PRODUCT_NAME, PUBLISHER_NAME, PUBLISHER_URL, REPOSITORY_URL } from '../branding';
import { SIMULATOR_PATH, STUDIO_PATH } from '../director/stageApi';
import './support.css';

const AFDIAN_URL = 'https://afdian.com/a/ROYIANS';
// Same public invitation as the Feishu QR. Keep both in sync if the group changes.
const FEISHU_URL = 'https://applink.feishu.cn/client/chat/chatter/add_by_link?link_token=6d2q7dbc-6858-4926-97dc-c269ab8f139e&qr_code=true';
const external = { target: '_blank', rel: 'noopener noreferrer' };

const codes = {
  wechat: {
    title: '微信赞赏',
    message: '用微信扫一扫，或保存图片后在微信中识别。',
    image: '/support/sponsor-wechat.jpg',
    alt: '不完美小孩的微信赞赏码',
    icon: RiWechatFill,
  },
  feishu: {
    title: '飞书群二维码',
    message: '用飞书扫一扫，加入「图来官方售后群」。',
    image: '/support/feishu-group.jpg',
    alt: '图来官方售后群的飞书邀请二维码',
    icon: QrCode,
  },
};

function SupportCode({ kind }: { kind: keyof typeof codes }) {
  const { title, message, image, alt, icon: Icon } = codes[kind];
  return <Dialog>
    <DialogTrigger asChild>
      <Button className="support-action" variant="ghost"><Icon size={18} aria-hidden="true" />{title}</Button>
    </DialogTrigger>
    <DialogContent className="support-dialog" overlayClassName="support-overlay" showCloseButton={false}>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{message}</DialogDescription>
      <DialogClose asChild>
        <Button className="support-close" variant="ghost" size="icon" aria-label="关闭"><X size={19} aria-hidden="true" /></Button>
      </DialogClose>
      <img alt={alt} src={image} />
      <div className="support-actions">
        <Button asChild variant="ghost" className="support-action">
          <a href={image} download><Download size={16} aria-hidden="true" />保存图片</a>
        </Button>
        {kind === 'feishu' && <Button asChild variant="ghost" className="support-action">
          <a href={FEISHU_URL} {...external}>打开飞书<ArrowUpRight size={16} aria-hidden="true" /></a>
        </Button>}
      </div>
    </DialogContent>
  </Dialog>;
}

function SupportArt({ heart = false }: { heart?: boolean }) {
  const id = useId();
  return <svg className="support-art" viewBox="0 0 48 48" aria-hidden="true">
    <defs>
      <filter id={`${id}-blur`} x="-40%" y="-40%" width="180%" height="180%" colorInterpolationFilters="sRGB">
        <feGaussianBlur stdDeviation="1.7" />
      </filter>
      <path id={`${id}-back`} d={heart
        ? 'M21 23C14 18 11 15 11 11a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 4-3 7-10 12Z'
        : 'M4 14Q4 5 13 5H26Q35 5 35 14V20Q35 29 26 29H17L10 34Q8 35 8 32V28Q4 26 4 20Z'} />
      <clipPath id={`${id}-front`}>
        <path d={heart
          ? 'M24 43C20 41 4 30 4 20 4 8 18 6 24 15 30 6 44 8 44 20 44 30 28 41 24 43Z'
          : 'M14 24Q14 15 23 15H35Q44 15 44 24V29Q44 38 35 38V43Q35 45 33 44L25 38H23Q14 38 14 29Z'} />
      </clipPath>
    </defs>
    <g transform={heart ? 'translate(9 -1)' : undefined}>
      <use href={`#${id}-back`} fill={heart ? '#ffa82e' : '#24d6cf'} />
    </g>
    <g clipPath={`url(#${id}-front)`}>
      <rect width="48" height="48" fill={heart ? '#ff477e' : '#477eff'} />
      <g transform={heart ? 'translate(9 -1)' : undefined}>
        <use href={`#${id}-back`} filter={`url(#${id}-blur)`} fill={heart ? '#ffbf94' : '#7de2ff'} />
      </g>
      {heart ? <path fill="white" d="M19 17q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Z" />
        : <path d="M23 27q6 7 12 0" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" />}
    </g>
  </svg>;
}

export default function SupportPage() {
  useEffect(() => { document.title = `支持与交流 · ${PRODUCT_NAME}`; }, []);
  return <div className="support-page">
    <header className="support-header">
      <LucidLogo className="support-logo" label="入戏首页" />
      <nav aria-label="站点导航">
        <Button asChild variant="link"><a href="/">放映厅</a></Button>
        <Button asChild variant="link"><a href={SIMULATOR_PATH}>模拟器</a></Button>
        <Button asChild variant="ghost" className="support-action"><a href={STUDIO_PATH}><Clapperboard size={16} aria-hidden="true" />导演台</a></Button>
      </nav>
    </header>
    <main>
      <section className="support-sky" aria-labelledby="support-title">
        <div className="support-copy">
          <h1 id="support-title">给入戏一颗星</h1>
          <p>入戏已经开源。如果你喜欢用它讲故事，<br />欢迎在 GitHub 上点一颗 Star，让更多人发现它。</p>
          <Button asChild className="support-star">
            <a href={REPOSITORY_URL} {...external}>
              <RiGithubFill size={21} aria-hidden="true" />去 GitHub 点 Star<ArrowUpRight size={17} aria-hidden="true" />
            </a>
          </Button>
        </div>
        <div className="support-constellation" aria-hidden="true"><i /><i /><i /></div>
      </section>
      <div className="support-options">
        <section aria-labelledby="support-sponsor">
          <SupportArt heart />
          <h2 id="support-sponsor">赞助开发</h2>
          <p>如果入戏帮你拍出了第一集，欢迎请我喝杯咖啡。</p>
          <div className="support-actions">
            <SupportCode kind="wechat" />
            <Button asChild variant="ghost" className="support-action">
              <a href={AFDIAN_URL} {...external}><RiFlashlightFill size={18} aria-hidden="true" />爱发电<ArrowUpRight size={15} aria-hidden="true" /></a>
            </Button>
          </div>
        </section>
        <section aria-labelledby="support-community">
          <SupportArt />
          <h2 id="support-community">加入飞书群</h2>
          <p>来「图来官方售后群」晒作品、聊创作，或提个建议。</p>
          <div className="support-actions">
            <Button asChild variant="ghost" className="support-action">
              <a href={FEISHU_URL} {...external}>打开飞书加群<ArrowUpRight size={16} aria-hidden="true" /></a>
            </Button>
            <SupportCode kind="feishu" />
          </div>
        </section>
      </div>
    </main>
    <footer className="support-footer">
      <Button asChild variant="link"><a href={PUBLISHER_URL} {...external}>{PUBLISHER_NAME}</a></Button>
      <Button asChild variant="link"><a href={`${REPOSITORY_URL}/issues`} {...external}>
        <MessageCircleQuestion size={16} aria-hidden="true" />在 GitHub 反馈问题<ArrowUpRight size={15} aria-hidden="true" />
      </a></Button>
    </footer>
  </div>;
}
