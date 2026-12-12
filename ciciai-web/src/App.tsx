import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BriefcaseBusiness, ChevronDown, CreditCard, FlaskConical, Languages, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { api, ApiError, token } from './lib/api';
import { isSuperAdmin } from './lib/access';
import { consoleText, useLanguagePreference, type ConsoleLanguage } from './lib/console-language';
import { commerceApi } from './lib/commerce';
import type { Config, User } from './lib/types';
import { inviteTokenFromLocation } from './lib/reseller-invites';
import { ErrorPanel, Loading, messageOf, Modal, useNotify } from './components/UI';
import { Login } from './components/AuthDialog';
import { Gateway } from './components/Gateway';
import { UsageSettings } from './components/UsageSettings';
import { Subscription } from './components/Subscription';
import { GatewayHome } from './pages/GatewayHome';
import { PlatformHome, MacMiniPage } from './pages/PlatformHome';
import './pages/platform.css';

const Admin = lazy(() => import('./pages/Admin').then(m=>({default:m.Admin})));
const Reseller = lazy(() => import('./pages/ResellerPurchase').then(m=>({default:m.ResellerPurchase})));
function realAccount(user:User|null) { return user?.email === 'guest@guest.local' ? null : user; }

export default function App() {
  const preference = useLanguagePreference();
  const [config,setConfig] = useState<Config>();
  const [user,setUser] = useState<User|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [login,setLogin] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const location=useLocation(), navigate=useNavigate();
  const invite=inviteTokenFromLocation(location);
  const authEntry=location.pathname==='/auth'||location.pathname.startsWith('/i/')||invite!==null;
  useEffect(()=>{
    let active=true;
    setError('');setLoading(true);
    async function initialize() {
      const cfg=await api.config();
      if(!active)return;
      setConfig(cfg);
      let current:User|null=null;
      if(token()) {
        try {current=realAccount(await api.me());}
        catch(e) {if(!(e instanceof ApiError && e.status===401))throw e;}
      }
      if(!active)return;
      setUser(current);
      setLogin(!current && (authEntry || !['/','/gateway-mode','/mac-mini'].includes(location.pathname.replace(/\/$/, '') || '/')));
      if(current && authEntry)navigate('/',{replace:true});
    }
    void initialize().catch(e=>{if(active)setError(messageOf(e));}).finally(()=>{if(active)setLoading(false);});
    const expired=()=>{setUser(null);setLogin(true);};
    window.addEventListener('session-expired',expired);
    return ()=>{active=false;window.removeEventListener('session-expired',expired);};
  },[attempt]);
  return <>
    <ConsoleShell {...preference} key={user?.id || 'signed-out'} user={user} demo={!!config?.demo && import.meta.env.DEV} loading={loading}
      error={error} retry={()=>setAttempt(n=>n+1)} signIn={()=>setLogin(true)}
      onLogout={()=>{localStorage.removeItem('token');setUser(null);navigate('/');setLogin(true);}}/>
    {login && !loading && <Login key={invite || 'login'} accountService={!!config?.features?.enable_kyber_auth_bridge} inviteToken={invite}
      preview={!!config?.demo && import.meta.env.DEV}
      invitationOnly={window.location.hostname==='proxy.kividas.com'}
      onClose={()=>{setLogin(false);if(authEntry)navigate('/',{replace:true});}}
      onSuccess={async u=>{setUser(realAccount(u));setLogin(false);if(authEntry)navigate('/',{replace:true});}}/>}
  </>;
}

function ConsoleShell({user,demo,loading,error,retry,signIn,onLogout,language,selectLanguage}:{
  language:ConsoleLanguage;selectLanguage:(next:ConsoleLanguage)=>void;
  user:User|null;demo:boolean;loading:boolean;error:string;retry:()=>void;signIn:()=>void;onLogout:()=>void;
}) {
  const [menu,setMenu]=useState(false), [dialog,setDialog]=useState<'keys'|'usage'|null>(null);
  const [partner,setPartner]=useState<boolean|null>(null), [partnerError,setPartnerError]=useState(''), [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const menuRoot=useRef<HTMLDivElement>(null), trigger=useRef<HTMLButtonElement>(null);
  const notify=useNotify(), navigate=useNavigate(), location=useLocation();
  const t=consoleText[language];
  const otherLanguage=language==='en'?'zh-CN':'en';
  const switchLabel=otherLanguage==='en'?'Switch to English':'切换为中文';
  const gatewayPage=['/','/gateway-mode','/mac-mini'].includes(location.pathname);
  const approved=!!user && ['user','admin'].includes(user.role);
  const admin=isSuperAdmin(user);
  const roleLabel=admin?t.admin:partner?t.reseller:partner===false?t.member:!approved?t.pending:t.account;
  const management = admin
    ? {path:'/admin',label:t.adminPanel,Icon:ShieldCheck}
    : approved && partner ? {path:'/reseller',label:t.resellerManagement,Icon:BriefcaseBusiness} : null;
  useEffect(()=>{
    if(!approved || admin)return;
    let active=true;
    setPartnerError('');
    commerceApi.profile().then(p=>{if(active)setPartner(p.is_reseller);}).catch(e=>{if(active)setPartnerError(messageOf(e));});
    return ()=>{active=false;};
  },[approved,admin,revision]);
  useEffect(()=>{
    setMenu(false);setDialog(null);
    window.scrollTo(0,0);
  },[location.pathname]);
  useEffect(()=>{
    const title=location.pathname.startsWith('/admin')?'管理员面板':location.pathname==='/reseller'?'代理管理':location.pathname==='/subscription'?'我的订阅':location.pathname==='/mac-mini'?(language==='en'?'Mac mini services':'Mac mini 服务'):location.pathname==='/gateway-mode'?t.setup:(language==='en'?'AI, ready for your next idea':'让 AI，成为你的创造力');
    document.title=title+' · ciciai.ai';
    document.documentElement.lang=language;
  },[location.pathname,t.setup]);
  useEffect(()=>{
    if(!menu)return;
    const outside=(e:PointerEvent)=>{if(!menuRoot.current?.contains(e.target as Node))setMenu(false);};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(false);trigger.current?.focus();}};
    window.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape);
    return ()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape);};
  },[menu]);
  async function signOut() {
    setBusy(true);
    try {await api.logout();onLogout();} catch(e) {notify(messageOf(e),true);} finally {setBusy(false);}
  }
  const accountPrompt=<div className="auth-prompt"><ShieldCheck size={32}/><h1>登录控制台</h1><p>登录后即可查看你的订阅与账户资料。</p><button className="btn primary" onClick={signIn}>登录</button></div>;
  const changed=async()=>{window.dispatchEvent(new Event('subscription-updated'));};
  return <div className="cici-shell">
    <header className="global-header" lang={language}><div className="header-inner">
      <Link className="cici-brand" to="/" aria-label={t.home}>CICIAI</Link>
      <nav className="platform-nav" aria-label={language==='en'?'Main navigation':'主导航'}>
        <NavLink to="/" end>{language==='en'?'Home':'首页'}</NavLink>
        <NavLink to="/gateway-mode">{language==='en'?'Gateway':'网关模式'}</NavLink>
        <NavLink to="/mac-mini">Mac mini</NavLink>
      </nav>
      <div className="header-right">{demo && <span className="preview-label" title={t.preview}><FlaskConical size={14} aria-hidden="true"/><span>{t.preview}</span></span>}
        <button type="button" className="language-toggle" lang={otherLanguage} aria-label={switchLabel} title={switchLabel} onClick={()=>selectLanguage(otherLanguage)}>
          <Languages size={16} aria-hidden="true"/>{otherLanguage==='en'?'English':'中文'}
        </button>
        <div className="account-wrap" ref={menuRoot}>
          <button className="console-account" aria-label={t.accountMenu} aria-controls={menu?'account-menu':undefined} aria-expanded={menu} onClick={()=>setMenu(!menu)} ref={trigger}>
            <span className="user-disc">{user?.name.slice(0,2).toUpperCase() || <UserRound size={15}/>}</span><span className="account-name">{user?.name || t.account}</span><ChevronDown size={14}/>
          </button>
          {menu && <nav className="console-menu" id="account-menu" aria-label={t.accountNavigation}>
            {user && <div className="account-id"><b>{roleLabel}</b><small>{user.email}</small></div>}
            {approved && <NavLink to="/subscription" onClick={()=>setMenu(false)}><CreditCard/>{t.subscription}</NavLink>}
            {management && <NavLink to={management.path} onClick={()=>setMenu(false)}><management.Icon/>{management.label}</NavLink>}
            {approved && partner===false && !admin && <button onClick={()=>{setMenu(false);setDialog('usage');}}><Activity/>{t.usage}</button>}
            <button disabled={busy} onClick={()=>user?void signOut():(setMenu(false),signIn())}><LogOut/>{user?t.signOut:t.signIn}</button>
          </nav>}
        </div>
      </div>
    </div></header>
    <main className="console-main">
      {loading?<Loading text={gatewayPage?t.loadingConsole:'正在打开控制台…'}/>:error?<ErrorPanel error={error} retryLabel={gatewayPage?t.retry:undefined} retry={retry}/>:user&&!approved?<ErrorPanel error={gatewayPage?t.awaitingApproval:'账号正在等待审核。'}/>:
        <Suspense fallback={<Loading text={gatewayPage?t.loading:'正在打开页面…'}/>}>
          {partnerError && <ErrorPanel retryLabel={gatewayPage?t.retry:undefined} error={(gatewayPage?t.resellerError:'代理权限读取失败：')+partnerError} retry={()=>setRevision(n=>n+1)}/>}
          <Routes>
            <Route path="/" element={<PlatformHome language={language}/>}/>
            <Route path="/gateway-mode" element={<GatewayHome language={language} signedIn={approved} onKeys={()=>approved?setDialog('keys'):signIn()} onUsage={()=>approved?setDialog('usage'):signIn()}/>}/>
            <Route path="/mac-mini" element={<MacMiniPage language={language}/>}/>
            <Route path="/subscription" element={approved?<Subscription page onClose={()=>navigate('/')} onChanged={changed}/>:accountPrompt}/>
            <Route path="/admin/*" element={!user?accountPrompt:admin?<Admin user={user}/>:<Navigate to="/" replace/>}/>
            <Route path="/reseller" element={!user?accountPrompt:admin?<Navigate to="/" replace/>:partner===null?(partnerError?null:<Loading text="正在读取代理权限…"/>):partner?<Reseller/>:<Navigate to="/" replace/>}/>
            <Route path="/auth" element={accountPrompt}/><Route path="/i/:code" element={accountPrompt}/>
            <Route path="*" element={<Navigate to="/" replace/>}/>
          </Routes>
        </Suspense>}
    </main>
    {dialog==='keys' && approved && <Gateway user={user!} onClose={()=>setDialog(null)} onSubscription={()=>{setDialog(null);navigate('/subscription');}}/>}
    {dialog==='usage' && approved && <Modal title="订阅用量" onClose={()=>setDialog(null)} wide><UsageSettings billing={()=>{setDialog(null);navigate('/subscription');}}/></Modal>}
  </div>;
}
