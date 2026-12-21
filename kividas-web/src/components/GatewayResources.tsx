import { Download, FileText, Package } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { downloadGatewayResource, gatewayResources, type GatewayResource } from '../lib/gateway';
import { messageOf, useNotify } from './UI';

export function GatewayResources({ configurationNote }: { configurationNote?: ReactNode }) {
  const [busy, setBusy] = useState('');
  const notify = useNotify();
  async function download(resource: GatewayResource) {
    if (busy) return;
    setBusy(resource.id);
    try { await downloadGatewayResource(resource); }
    catch (error) { notify(messageOf(error), true); }
    finally { setBusy(''); }
  }
  function tile(resource: GatewayResource) { return <button key={resource.id} className="gateway-resource" type="button"
      disabled={!!busy} onClick={() => void download(resource)}>
      {resource.badge && <span className="gateway-resource-badge">{resource.badge}</span>}
      <span className="gateway-resource-icon">{resource.format !== 'PDF' ? <Package size={20} /> : <FileText size={20} />}</span>
      <span className="gateway-resource-copy"><strong>{resource.title}</strong><span>{resource.detail}</span><small>{busy === resource.id ? '正在下载…' : resource.format + (resource.id.startsWith('usage-') ? ' · ' + resource.size : '')}</small></span>
      <Download size={17} aria-label="Download" />
    </button>; }
  return <div>
    <div className="gateway-resources">{gatewayResources.filter(r => !r.id.startsWith('usage-')).map(tile)}</div>
    <p className="muted gateway-setup-note">网关最低配置为 V1.3。请保存任务并完全退出 Claude 和 CLI。运行工具，选择要配置的客户端，重新选择原接入资料 TXT，或手动填写原 Key 和安装识别码。工具会自动备份，完成后请重启并新建会话。需要撤销时请选择“恢复上一次配置”。</p>
    <p className="muted gateway-setup-note">隐私增强会关闭遥测、自动更新、官方模型目录和域名预检，并停用内置浏览器及部分在线预览。请手动更新客户端。标准版下载组件时，下载服务仍可看到公网出口 IP。要减少这类直连，请参阅包内的离线安装说明。外部工具和 MCP 仍可独立联网。</p>
    {configurationNote}
    <section className="gateway-usage-downloads" aria-label="用量悬浮球下载">
      <h3>用量悬浮球</h3>
      <p className="muted">在桌面随时查看 5 小时和每周用量。已有 Claude Code CLI 或桌面网关配置会自动读取，支持后台自动更新，无需重新登录或选择接入资料。</p>
      <div className="gateway-resources">{gatewayResources.filter(r => r.id.startsWith('usage-')).map(tile)}</div>
    </section>
  </div>;
}
