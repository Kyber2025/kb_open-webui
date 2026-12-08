import { useEffect, useRef, type ReactNode } from 'react';
import { Activity, Command, Fingerprint, KeyRound, Monitor, PanelsTopLeft, Sparkles, Terminal } from 'lucide-react';
import type { ConsoleLanguage } from '../lib/console-language';
import './gateway-showcase.css';

const copy = {
  'zh-CN': {
    heading: '让 Claude 融入你的工作方式',
    intro: '在熟悉的客户端工作，在自己的设备上掌握用量。',
    workspace: '从桌面到命令行', workspaceDetail: '用同一份订阅连接 Claude 桌面端与 Claude Code CLI。',
    keys: '一台设备，一份密钥', keysDetail: '为电脑生成专属接入资料，换机时可单独停用旧密钥。',
    setup: '在 Mac 和 Windows 上配置', setupDetail: '解压配置工具，导入设备资料，即可按提示完成设置。',
    usage: '用量就在桌面一角', usageDetail: '通过悬浮球查看 5 小时与每周额度，以及下一次重置时间。',
    device: '设备密钥', usageExample: '用量示意', hours: '5 小时', week: '每周',
  },
  en: {
    heading: 'Claude, where you work',
    intro: 'Work in familiar clients and keep an eye on usage from your desktop.',
    workspace: 'From desktop to terminal', workspaceDetail: 'Use one subscription with Claude Desktop and the Claude Code CLI.',
    keys: 'A key for each device', keysDetail: 'Generate credentials for your computer and retire its key when you switch devices.',
    setup: 'Set up on Mac or Windows', setupDetail: 'Unzip the setup tool, import your device credentials and follow the prompts.',
    usage: 'Usage at a glance', usageDetail: 'See your five-hour and weekly limits in the desktop widget, along with their next resets.',
    device: 'Device key', usageExample: 'Usage preview', hours: '5 hours', week: 'Weekly',
  },
};

function FeatureCard({ theme, title, detail, children }: {
  theme: string; title: string; detail: string; children: ReactNode;
}) {
  return <article className={'showcase-card showcase-' + theme}>
    <div className="showcase-scene" aria-hidden="true">{children}</div>
    <div className="showcase-caption"><h3>{title}</h3><p>{detail}</p></div>
  </article>;
}

export function GatewayShowcase({ language }: { language: ConsoleLanguage }) {
  const section = useRef<HTMLElement>(null);
  const t = copy[language];
  useEffect(() => {
    const element = section.current;
    if (!element) return;
    const frame = window.requestAnimationFrame(() => {
      if (window.location.hash === '#' + element.id) element.scrollIntoView();
    });
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('showcase-entered');
          observer?.unobserve(entry.target);
        }
      }
    }, { threshold: 0.12 });
    element.querySelectorAll('.showcase-card').forEach(card => observer?.observe(card));
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, []);

  return <section className="gateway-showcase" id="gateway-showcase" ref={section} aria-labelledby="showcase-heading">
    <header className="showcase-intro"><h2 id="showcase-heading">{t.heading}</h2><p>{t.intro}</p></header>
    <div className="showcase-grid">
      <FeatureCard theme="workspace" title={t.workspace} detail={t.workspaceDetail}>
        <div className="showcase-desktop">
          <div className="showcase-chrome"><i/><i/><i/><span>Claude Desktop</span></div>
          <div className="showcase-desktop-body"><Sparkles size={30}/><span>Claude</span></div>
        </div>
        <div className="showcase-terminal">
          <div><Terminal size={13}/> Claude Code</div>
          <code><b>~ %</b> claude <i/></code>
        </div>
      </FeatureCard>
      <FeatureCard theme="key" title={t.keys} detail={t.keysDetail}>
        <div className="showcase-keycard">
          <div><KeyRound size={19}/><span>ciciai.ai</span></div>
          <div className="showcase-key-id">•••• &nbsp; ••••</div>
          <div><small>{t.device}</small><Fingerprint size={23}/></div>
        </div>
      </FeatureCard>
      <FeatureCard theme="files" title={t.setup} detail={t.setupDetail}>
        <div className="showcase-file mac"><Command size={21}/><b>.sh</b><small>macOS</small></div>
        <div className="showcase-file win"><PanelsTopLeft size={20}/><b>.cmd</b><small>Windows</small></div>
      </FeatureCard>
      <FeatureCard theme="usage" title={t.usage} detail={t.usageDetail}>
        <div className="showcase-widget">
          <div className="showcase-widget-title"><Monitor size={14}/>{t.usageExample}</div>
          <div className="showcase-meter"><span>{t.hours}</span><i/></div>
          <div className="showcase-meter weekly"><span>{t.week}</span><i/></div>
        </div>
        <div className="showcase-orb"><Activity size={26}/></div>
      </FeatureCard>
    </div>
  </section>;
}
