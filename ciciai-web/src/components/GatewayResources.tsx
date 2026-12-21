import { useState } from 'react';
import { Box, ChevronDown, Download, FileArchive, Monitor, PackageOpen, PanelsTopLeft } from 'lucide-react';
import { downloadGatewayResource, gatewayResources, type GatewayResource } from '../lib/gateway';
import { consoleText, type ConsoleLanguage } from '../lib/console-language';
import { messageOf, useNotify } from './UI';

export function GatewayResources({ signedIn, onSignIn, language }: { signedIn: boolean; onSignIn: () => void; language: ConsoleLanguage }) {
  const t = consoleText[language];
  const [downloading,setDownloading] = useState('');
  const [notes,setNotes] = useState(false);
  const notify = useNotify();
  async function download(resource: GatewayResource) {
    if (!signedIn) { onSignIn(); return; }
    if (downloading) return;
    setDownloading(resource.id);
    try { await downloadGatewayResource(resource); } catch(e) { notify(messageOf(e),true); } finally { setDownloading(''); }
  }
  return <section className="console-card downloads-panel" lang={language}><header className="card-title"><span className="card-icon"><PackageOpen/></span><h2>{t.downloads}</h2></header>
    <div className="resource-list">{gatewayResources.map(r=>{
      const primary=r.id==='setup';
      const title=language==='en' ? r.englishTitle : primary ? '网关配置工具' : r.title;
      const Icon=primary?FileArchive:r.id==='usage-windows'?PanelsTopLeft:Monitor;
      return <button key={r.id} type="button" className={'resource-row'+(primary?' featured':'')} disabled={!!downloading} onClick={()=>void download(r)}>
        <span className="file-icon"><Icon size={16}/></span><span className="file-copy"><strong>{title}</strong><small>{downloading===r.id?t.downloading:primary?'Mac / Windows · V1.3 · ZIP':r.format+' · v0.4.4'}</small></span><Download className="resource-download" size={15}/></button>;
    })}</div>
    <p className="file-note">{t.setupNotice}</p>
    <button className="resource-note" onClick={()=>setNotes(!notes)} aria-expanded={notes}><Box size={15}/>{t.toolNotes}<ChevronDown size={15} className={notes?'rotated':''}/></button>
    {notes && <p className="file-note">{t.toolHelp}</p>}
  </section>;
}
