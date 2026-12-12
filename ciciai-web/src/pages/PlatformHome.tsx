import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Code2, Globe2, Laptop, Monitor, Network, Settings2, Sparkles, Terminal, WandSparkles } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ConsoleLanguage } from '../lib/console-language';

const content = {
  'zh-CN': {
    eyebrow: 'YOUR NEXT IDEA STARTS HERE', title: <>让 AI，<br/>成为你的创造力。</>,
    intro: '从灵感到作品，从提问到实现。ciciai 连接强大的 AI，让你专注于真正想做的事。',
    explore: '探索接入方案', heroNote: '为你的下一次创造，准备就绪',
    capabilities: ['写下灵感', '构建代码', '探索更多可能'],
    sectionLabel: 'TWO WAYS. ONE POSSIBILITY.', sectionTitle: '以你的方式，开启 AI。',
    sectionIntro: '轻量接入，或拥有专属设备。选择适合你的工作方式。',
    recommended: '推荐', gatewayTitle: '网关模式', gatewayIntro: '在熟悉的设备上，即刻开启。',
    gatewayDescription: '通过 ciciai 网关，连接 Claude 桌面客户端与 Claude Code CLI，让 AI 融入现有工作流。',
    gatewayFeatures: ['使用现有电脑', '桌面端与 CLI 接入', '订阅与用量管理'], gatewayAction: '进入网关模式',
    miniIntro: '一台 Mac mini，更多专属可能。',
    miniDescription: '从设备租赁到完整环境配置，再到自有设备托管，按需选择你的 Mac mini 服务。',
    miniFeatures: ['设备租赁', '预配置环境', '自有设备托管'], miniAction: '查看 Mac mini 方案',
    miniNote: '三种方案 · 价格待定', footer: '让想法，不止于想法。',
    back: '返回首页', miniEyebrow: 'MAC MINI / MADE FOR YOUR WORK',
    miniTitle: <>小巧的设备。<br/><span>更大的创造空间。</span></>,
    miniLead: '租一台 Mac mini，直接使用已配好的 AI 环境，或将你的设备交给我们管理。三种方案，让工作方式由你决定。',
    seePlans: '查看三种方案', plansTitle: '选择适合你的 Mac mini 方案',
    plansIntro: '选择服务方案，与上方机型组合后查看价格。',
    price: '价格待定', pending: '该组合的具体价格将于后续公布', included: '方案包含',
    modelStep: '01 / 选择机型', planStep: '02 / 选择服务方案',
    selectPlan: '选择此方案', selectedPlan: '已选择此方案',
    configuration: '你的 Mac mini 配置', modelLabel: '机型', planLabel: '服务方案',
    chooseModel: '请选择机型', choosePlan: '请选择服务方案', chooseBoth: '请选择机型和服务方案',
    selectionHint: '选齐两项后，查看对应组合的价格。', priceLabel: '组合价格',
    plans: [
      { tag: 'HARDWARE', title: '只租赁 Mac mini', description: '适合希望自行配置软件、账号与网络环境的用户。', features: ['Mac mini 设备租赁', '软件与工作环境自行配置', 'Claude 账号及静态 IP 环境不包含'], label: '灵活配置', Icon: Monitor },
      { tag: 'READY TO USE', title: 'Mac mini 全套方案', description: '设备与 AI 环境一起准备好，省去自行安装配置的步骤。', features: ['Mac mini 设备租赁', '已配置好的官方 Claude 客户端', '已登录的官方 Claude 订阅账号', '静态 IP 环境'], label: '省心之选', Icon: Sparkles },
      { tag: 'BRING YOUR OWN', title: '自有 Mac mini 托管', description: '你提供 Mac mini，我们负责代管理，并提供账号与网络环境。', features: ['使用你自己的 Mac mini', '设备代管理服务', '提供 Claude 账号', '提供静态 IP 环境'], label: '自有设备', Icon: Settings2 },
    ],
    alternateTitle: '想在现有电脑上直接开始？', alternateCopy: '试试推荐的网关模式，连接 Claude 桌面端与 Claude Code CLI。',
  },
  en: {
    eyebrow: 'YOUR NEXT IDEA STARTS HERE', title: <>Your ideas.<br/>Amplified by AI.</>,
    intro: 'From a spark to something real. ciciai connects you to powerful AI, so you can focus on what you want to create.',
    explore: 'Explore your options', heroNote: 'Ready for whatever you create next',
    capabilities: ['Shape your ideas', 'Build with code', 'Explore possibilities'],
    sectionLabel: 'TWO WAYS. ONE POSSIBILITY.', sectionTitle: 'Your AI. Your way.',
    sectionIntro: 'Connect from your computer, or choose a dedicated device. Find your way to work.',
    recommended: 'Recommended', gatewayTitle: 'Gateway mode', gatewayIntro: 'Your familiar setup. A new possibility.',
    gatewayDescription: 'Connect Claude Desktop and Claude Code CLI through the ciciai gateway, and bring AI into your workflow.',
    gatewayFeatures: ['Use your own computer', 'Desktop & CLI access', 'Subscription & usage tools'], gatewayAction: 'Open gateway mode',
    miniIntro: 'A small Mac. A space of your own.',
    miniDescription: 'Rent a device, choose a preconfigured environment, or let us manage your own Mac mini. A setup to suit you.',
    miniFeatures: ['Device rental', 'Preconfigured setup', 'Bring your own Mac'], miniAction: 'Explore Mac mini plans',
    miniNote: 'Three plans · Pricing to be announced', footer: 'Make more of your ideas.',
    back: 'Back to home', miniEyebrow: 'MAC MINI / MADE FOR YOUR WORK',
    miniTitle: <>Small footprint.<br/><span>Room for big ideas.</span></>,
    miniLead: 'Rent a Mac mini, get a ready-to-use AI setup, or leave the management of your own device to us. Three ways to make it yours.',
    seePlans: 'Explore the three plans', plansTitle: 'Find your Mac mini setup',
    plansIntro: 'Choose a service plan to pair with your chip and view the price.',
    price: 'Pricing TBD', pending: 'Pricing for this combination will be announced later', included: 'What’s included',
    modelStep: '01 / CHOOSE YOUR CHIP', planStep: '02 / CHOOSE YOUR SERVICE',
    selectPlan: 'Choose this plan', selectedPlan: 'Plan selected',
    configuration: 'Your Mac mini configuration', modelLabel: 'Model', planLabel: 'Service plan',
    chooseModel: 'Choose a model', choosePlan: 'Choose a service plan', chooseBoth: 'Choose a model and service plan',
    selectionHint: 'Complete both selections to view the price for your combination.', priceLabel: 'Combination price',
    plans: [
      { tag: 'HARDWARE', title: 'Mac mini rental', description: 'For those who prefer to configure their own software, accounts and network.', features: ['Mac mini device rental', 'Configure your own software and workspace', 'Claude account and static IP not included'], label: 'Make it yours', Icon: Monitor },
      { tag: 'READY TO USE', title: 'Complete Mac mini setup', description: 'Your device and AI environment, configured together and ready to use.', features: ['Mac mini device rental', 'Preconfigured official Claude client', 'Signed in to an official Claude subscription account', 'Static IP environment'], label: 'Ready to create', Icon: Sparkles },
      { tag: 'BRING YOUR OWN', title: 'Managed Mac mini', description: 'Bring your Mac mini. We manage it and provide the account and network environment.', features: ['Use your own Mac mini', 'Device management service', 'Claude account included', 'Static IP environment included'], label: 'Your own device', Icon: Settings2 },
    ],
    alternateTitle: 'Prefer to start on your current computer?', alternateCopy: 'Try our recommended gateway mode for Claude Desktop and Claude Code CLI.',
  },
};

const miniModels = ['M2', 'M4', 'M5 Pro', 'M6'] as const;
const miniPlanIds = ['rental', 'complete', 'managed'] as const;
const galleryLabels = {
  'zh-CN': ['正面', '背面接口', '俯视', '底部', '桌面搭配', '创作环境', '使用场景'],
  en: ['Front', 'Rear ports', 'Top', 'Bottom', 'Desktop setup', 'Creative workspace', 'In use'],
};

function MiniGallery({language}:{language:ConsoleLanguage}) {
  const [index,setIndex]=useState(2);
  const images=Array.from({length:7},(_,i)=>`/images/mac-mini/mac-mini-gallery-${i+1}.png`);
  const labels=galleryLabels[language];
  return <div className="mini-gallery" role="region" aria-label={language==='en'?'Mac mini product gallery':'Mac mini 产品图库'}>
    <div className="mini-gallery-stage">
      <img src={images[index]} alt={`Apple Mac mini · ${labels[index]}`} width={728} height={666}/>
      {images.length>1&&<><button type="button" className="mini-gallery-prev" aria-label={language==='en'?'Previous image':'上一张图片'} onClick={()=>setIndex((index+images.length-1)%images.length)}><ChevronLeft size={21}/></button><button type="button" className="mini-gallery-next" aria-label={language==='en'?'Next image':'下一张图片'} onClick={()=>setIndex((index+1)%images.length)}><ChevronRight size={21}/></button></>}
    </div>
    <div className="mini-gallery-caption"><span aria-live="polite">{labels[index]} · {index+1} / {images.length}</span><a href="https://www.apple.com/sg/shop/buy-mac" target="_blank" rel="noreferrer">{language==='en'?'Apple product imagery':'Apple 官网产品图'}</a></div>
    {images.length>1&&<div className="mini-gallery-thumbs" role="group" aria-label={language==='en'?'Choose a product view':'选择产品角度'}>{images.map((src,i)=><button type="button" key={src} aria-label={labels[i]} aria-pressed={index===i} onClick={()=>setIndex(i)}><img src={src} alt="" width={728} height={666} loading="lazy"/></button>)}</div>}
    <p className="mini-gallery-note">{language==='en'?'Current-generation Mac mini shown. Choose your chip generation below.':'图为当前款 Mac mini 外观，下方可选择不同芯片机型。'}</p>
  </div>;
}

function PlatformFooter({language}:{language:ConsoleLanguage}) {
  return <footer className="platform-footer"><Link to="/" className="footer-brand">CICIAI</Link><span>{content[language].footer}</span><span>AI, within reach.</span></footer>;
}

export function PlatformHome({language}:{language:ConsoleLanguage}) {
  const t=content[language];
  return <div className="platform-home" lang={language}>
    <section className="platform-hero" aria-labelledby="platform-title">
      <img className="platform-hero-art" src="/ai-orbit-hero-light.webp" alt="" loading="eager"/>
      <div className="platform-hero-shade"/>
      <div className="platform-hero-copy">
        <div className="platform-eyebrow"><Sparkles size={15}/>{t.eyebrow}</div>
        <h1 id="platform-title">{t.title}</h1>
        <p>{t.intro}</p>
        <a href="#solutions" className="platform-button hero-button">{t.explore}<Sparkles size={17}/></a>
      </div>
      <div className="hero-bottom"><span>{t.heroNote}</span><div>{[WandSparkles,Code2,Globe2].map((Icon,i)=><span key={i}><Icon size={15}/>{t.capabilities[i]}</span>)}</div></div>
    </section>
    <section className="solutions-section" id="solutions" aria-labelledby="solutions-title">
      <div className="solutions-heading"><div><div className="platform-eyebrow">{t.sectionLabel}</div><h2 id="solutions-title">{t.sectionTitle}</h2></div><p>{t.sectionIntro}</p></div>
      <div className="solution-grid">
        <article className="solution-card gateway-solution">
          <div className="solution-top"><span className="solution-icon"><Network size={24}/></span><span className="recommend-badge"><Sparkles size={13}/>{t.recommended}</span></div>
          <div className="solution-copy"><span className="solution-overline">CICIAI GATEWAY</span><h3>{t.gatewayTitle}</h3><h4>{t.gatewayIntro}</h4><p>{t.gatewayDescription}</p></div>
          <div className="gateway-diagram" aria-hidden="true"><span><Laptop size={23}/></span><i/><span className="diagram-core">cici<span>ai</span></span><i/><span><Terminal size={23}/></span></div>
          <ul className="solution-features">{t.gatewayFeatures.map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul>
          <Link to="/gateway-mode" className="platform-button gateway-button">{t.gatewayAction}</Link>
        </article>
        <article className="solution-card mini-solution">
          <div className="solution-top"><span className="solution-icon"><Monitor size={24}/></span><span className="mini-plan-note">{t.miniNote}</span></div>
          <div className="solution-copy"><span className="solution-overline">YOUR DEDICATED WORKSPACE</span><h3>Mac mini</h3><h4>{t.miniIntro}</h4><p>{t.miniDescription}</p></div>
          <div className="mini-product-image"><img src="/images/mac-mini/mac-mini-gallery-3.png" alt="Apple Mac mini 俯视图" width={728} height={666} loading="lazy"/></div>
          <ul className="solution-features">{t.miniFeatures.map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul>
          <Link to="/mac-mini" className="platform-button mini-button">{t.miniAction}</Link>
        </article>
      </div>
    </section>
    <PlatformFooter language={language}/>
  </div>;
}

export function MacMiniPage({language}:{language:ConsoleLanguage}) {
  const t=content[language];
  const [searchParams,setSearchParams]=useSearchParams();
  const model=miniModels.find(value=>value===searchParams.get('model'));
  const planIndex=miniPlanIds.findIndex(value=>value===searchParams.get('plan'));
  const selectedPlan=t.plans[planIndex];
  const selectionComplete=Boolean(model&&selectedPlan);
  function selectOption(key:'model'|'plan',value:string) {
    const params=new URLSearchParams(searchParams);params.set(key,value);setSearchParams(params,{replace:true});
  }
  return <div className="mini-page" lang={language}>
    <Link className="back-home" to="/">{t.back}</Link>
    <section className="mini-showcase" aria-labelledby="mini-title">
      <div className="mini-intro"><div className="platform-eyebrow">{t.miniEyebrow}</div><h1 id="mini-title">{t.miniTitle}</h1><p>{t.miniLead}</p></div>
      <MiniGallery language={language}/>
    </section>
    <section className="mini-model-section" aria-labelledby="mini-model-title">
      <div className="platform-eyebrow mini-step-label">{t.modelStep}</div>
      <h2 id="mini-model-title">{language==='en'?'One workspace. Your choice of chip.':'多种机型，按需选择。'}</h2>
      <p>{language==='en'?'Choose M2, M4, M5 Pro or M6, then find the service plan that suits you.':'可选 M2、M4、M5 Pro、M6，再搭配适合你的租赁或托管方案。'}</p>
      <fieldset className="mini-model-picker"><legend>{language==='en'?'Choose your chip':'选择芯片机型'}</legend><div className="mini-model-options">{miniModels.map(value=><button key={value} type="button" aria-pressed={model===value} onClick={()=>selectOption('model',value)}>{value}</button>)}</div></fieldset>
    </section>
    <section className="mini-plans" id="mini-plans" aria-labelledby="mini-plans-title"><div className="mini-plans-heading"><div className="platform-eyebrow mini-step-label">{t.planStep}</div><h2 id="mini-plans-title">{t.plansTitle}</h2><p>{t.plansIntro}</p></div>
      <div className="mini-plan-grid">{t.plans.map((plan,i)=><article className={`mini-plan${planIndex===i?' selected-plan':''}`} key={plan.tag}>
        <div className="mini-plan-top"><plan.Icon size={25}/><span>{plan.label}</span></div>
        <span className="solution-overline">{plan.tag}</span><h3>{plan.title}</h3><p className="mini-plan-description">{plan.description}</p>
        <h4>{t.included}</h4><ul>{plan.features.map((f,index)=><li key={f}>{i===0&&index===2?<span className="not-included" aria-hidden="true">—</span>:<Check size={17}/>}<span>{index===0&&model?`${f} · ${model}`:f}</span></li>)}</ul>
        <button type="button" className="platform-button mini-plan-select" aria-pressed={planIndex===i} aria-label={`${planIndex===i?t.selectedPlan:t.selectPlan} · ${plan.title}`} onClick={()=>selectOption('plan',miniPlanIds[i])}>{planIndex===i&&<Check size={17}/>}<span>{planIndex===i?t.selectedPlan:t.selectPlan}</span></button>
      </article>)}</div>
    </section>
    <section className={`mini-configuration${selectionComplete?' is-complete':''}`} aria-labelledby="mini-configuration-title">
      <div className="mini-configuration-details"><h2 id="mini-configuration-title">{t.configuration}</h2><dl>
        <div><dt>{t.modelLabel}</dt><dd>{model?`Mac mini · ${model}`:t.chooseModel}</dd></div>
        <div><dt>{t.planLabel}</dt><dd>{selectedPlan?.title||t.choosePlan}</dd></div>
      </dl></div>
      <div className="mini-configuration-price" role="status" aria-live="polite" aria-atomic="true">
        {selectionComplete?<><span>{t.priceLabel} · {model} / {selectedPlan.title}</span><strong>{t.price}</strong><p>{t.pending}</p></>:<><strong>{!model&&!selectedPlan?t.chooseBoth:!model?t.chooseModel:t.choosePlan}</strong><p>{t.selectionHint}</p></>}
      </div>
    </section>
    <aside className="gateway-alternative"><div><h2>{t.alternateTitle}</h2><p>{t.alternateCopy}</p></div><Link to="/gateway-mode" className="platform-button mini-button">{t.gatewayAction}</Link></aside>
    <PlatformFooter language={language}/>
  </div>;
}
