import { useEffect, useState } from 'react';
import { Activity, BookOpen, CalendarDays, Command, KeyRound, Layers3, PanelsTopLeft, SquareTerminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { consoleText, type ConsoleLanguage } from '../lib/console-language';
import { gatewayApi, type GatewayState } from '../lib/gateway';
import { ErrorPanel, messageOf } from '../components/UI';
import { GatewayResources } from '../components/GatewayResources';
import { GatewayShowcase } from '../components/GatewayShowcase';
import { PlanUsagePanel } from '../components/PlanUsagePanel';

import { planDisplayName } from '../lib/plan-name';

const platforms = [
  {
    name: 'macOS', Icon: Command,
    en: {
      title: 'Set up on Mac',
      detail: <>Unzip the setup tool, save your work and quit Claude with ⌘Q. Open Terminal, type <code>/bin/bash</code> and press <kbd>Space</kbd>. Drag <code>配置Mac.sh</code> from the extracted folder into Terminal and press <kbd>Return</kbd>. Choose what to configure, then import your credentials TXT file.</>,
      last: 'Reopen Claude Desktop and start a new session.',
    },
    'zh-CN': {
      title: '在 Mac 上配置',
      detail: <>完整解压配置工具，保存工作并用 ⌘Q 退出 Claude。打开「终端」，输入 <code>/bin/bash</code>，按一次 <kbd>空格</kbd>。把解压目录中的 <code>配置Mac.sh</code> 拖进终端窗口，再按 <kbd>回车</kbd>。按提示选择配置范围，导入客户资料 TXT。</>,
      last: '配置完成后，重新打开 Claude 桌面客户端并新建会话。',
    },
  },
  {
    name: 'Windows', Icon: PanelsTopLeft,
    en: {
      title: 'Set up on Windows',
      detail: <>Unzip the setup tool, double-click <code>配置Windows.cmd</code> and follow the prompts to import your credentials TXT file.</>,
      last: 'In Claude Desktop, choose File → Exit, then reopen the app.',
    },
    'zh-CN': {
      title: '在 Windows 上配置', detail: '完整解压配置工具，双击「配置Windows.cmd」，按提示导入客户资料 TXT。',
      last: '在 Claude 菜单中选择 File → Exit，随后重新打开客户端。',
    },
  },
  {
    name: 'CLI', Icon: SquareTerminal,
    en: {
      title: 'Configure Claude Code CLI',
      detail: 'Run the setup tool for Mac or Windows. Select Claude Code CLI and import your credentials TXT file.',
      last: 'Close existing CLI sessions, open a new terminal and start Claude Code.',
    },
    'zh-CN': {
      title: '配置 Claude Code CLI', detail: '在 Mac 或 Windows 上运行对应的配置工具，选择 Claude Code CLI 配置并导入客户资料 TXT。',
      last: '关闭已有 CLI 会话，打开新终端并启动 Claude Code。',
    },
  },
] as const;

export function GatewayHome({ signedIn, onKeys, onUsage, language = 'en' }: { signedIn: boolean; onKeys: () => void; onUsage: () => void; language?: ConsoleLanguage }) {
  const t=consoleText[language];
  const [platform, setPlatform] = useState(0);
  const [state,setState] = useState<GatewayState>();
  const [plan,setPlan] = useState('');
  const [expires,setExpires] = useState<number|null>(null);
  const [refresh,setRefresh] = useState(0);
  const [error,setError] = useState('');
  useEffect(() => {
    const reload = () => setRefresh(n=>n+1);
    window.addEventListener('gateway-updated',reload);
    window.addEventListener('subscription-updated',reload);
    return () => { window.removeEventListener('gateway-updated',reload); window.removeEventListener('subscription-updated',reload); };
  },[]);
  useEffect(() => {
    let active=true;
    if (!signedIn) return;
    setError('');
    Promise.all([gatewayApi.status(),api.subscription()]).then(([gateway,sub])=>{
      if (active) {
        setState(gateway);
        const id=sub.tier?.id || sub.subscription?.tier_id;
        setPlan(id==='free'?'free':planDisplayName(id,sub.tier?.name));
        setExpires(id==='free'?null:(sub.expires_at ?? sub.subscription?.expires_at ?? null));
      }
    }).catch(e=>{if(active)setError(messageOf(e));});
    return ()=>{active=false;};
  },[signedIn,refresh]);
  const guide=platforms[platform][language];
  const activeKeys=state?.keys.filter(k=>!k.revokedAt && !k.planLimitExceeded && k.expiresAt && Date.parse(k.expiresAt)>Date.now()).length;
  return <div className="console-home" lang={language}>
    <section className="gateway-hero" aria-labelledby="gateway-title">
      <div className="hero-copy">
        <div className="hero-kicker"><span className="signal"><i/><i/><i/></span> CICIAI / GATEWAY</div>
        <h1 id="gateway-title"><span>Claude Code</span>{t.setup}</h1>
        <p>{t.introduction}</p>
        <div className="hero-actions"><button className="access-action" onClick={onKeys}><KeyRound size={17}/>{t.credentials}</button><Link className="sub-action" to="/subscription">{t.viewSubscription}</Link></div>
      </div>
      {signedIn ? <div className="gateway-account-overview">
        <PlanUsagePanel language={language} plan={plan === 'free' ? t.free : plan} onSeeAll={onUsage}/>
        <div className="plan-usage-meta">
          {expires && <span><CalendarDays size={13} aria-hidden="true"/>{expires*1000<Date.now()?t.expired:t.validUntil} {new Date(expires*1000).toLocaleDateString(language,{timeZone:'Asia/Hong_Kong',year:'numeric',month:'short',day:'numeric'})}</span>}
          {activeKeys !== undefined && <span><KeyRound size={13} aria-hidden="true"/>{t.activeKeys} {activeKeys} / {state?.policy?.maxActiveKeys ?? '—'}</span>}
        </div>
      </div> : <dl className="account-cards" aria-label={t.accountStatus}>
        <div className="plan-float">
          <dt><Layers3 size={17} aria-hidden="true"/>{t.currentPlan}</dt>
          <dd>{t.signedOut}</dd>
        </div>
        <div className="keys-float">
          <dt><KeyRound size={16} aria-hidden="true"/>{t.activeKeys}</dt>
          <dd>— <span>/ —</span></dd>
        </div>
      </dl>}
    </section>
    {error && <ErrorPanel error={error} retryLabel={t.retry} retry={()=>setRefresh(n=>n+1)}/>}
    <div className="home-panels">
      <GatewayResources language={language} signedIn={signedIn} onSignIn={onKeys} />
      <section className="console-card guide-panel" lang={language}><header className="card-title"><span className="card-icon"><BookOpen/></span><h2>{t.guide}</h2></header>
        <div className="platform-picker" role="group" aria-label={t.platform}>{platforms.map(({name,Icon},index)=><button key={name} type="button" aria-pressed={platform===index} onClick={()=>setPlatform(index)}><Icon size={16}/>{name}</button>)}</div>
        <ol className="setup-steps">
          <li><span>1</span><div><h3>{t.getCredentials}</h3><p>{t.credentialsHelp}</p></div></li>
          <li><span>2</span><div><h3>{guide.title}</h3><p>{guide.detail}</p></div></li>
          <li><span>3</span><div><h3>{platform===2?t.newCli:t.restart}</h3><p>{guide.last}</p></div></li>
        </ol>
      </section>
    </div>
    <GatewayShowcase language={language}/>
    <footer className="console-footer"><span>ciciai.ai</span><button onClick={onUsage}><Activity size={15}/> {t.viewUsage}</button></footer>
  </div>;
}
