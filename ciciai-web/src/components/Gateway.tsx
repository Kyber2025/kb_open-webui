import { useEffect, useRef, useState } from 'react';
import { Check, Download, Laptop, CirclePause, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import type { User } from '../lib/types';
import { gatewayApi, type GatewayState } from '../lib/gateway';
import { downloadDesktopClientText, desktopKeyStatus, type DesktopKey } from '../lib/desktop-keys';
import { useKeyRefresh } from '../lib/use-key-refresh';
import { Loading, messageOf, Modal } from './UI';

export function Gateway({ user, onClose, onSubscription }: { user: User; onClose: () => void; onSubscription: () => void }) {
  const [state, setState] = useState<GatewayState | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState('');
  const [error, setError] = useState(''), [success, setSuccess] = useState('');
  const [label, setLabel] = useState('');
  const [confirm, setConfirm] = useState<{ key: DesktopKey; action: 'revoke' | 'delete' } | null>(null);
  const mounted = useRef(true);
  const working = useRef(false), sequence = useRef(0);
  async function load(quiet = false) {
    const request = ++sequence.current;
    if (!quiet) setLoading(true);
    try { const data = await gatewayApi.status(); if (mounted.current && request === sequence.current) { setState(data); if (!quiet) setError(''); } }
    catch (e) { if (mounted.current && !quiet) setError(messageOf(e)); }
    finally { if (mounted.current && !quiet) setLoading(false); }
  }
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, []);
  useKeyRefresh(() => load(true), loading || !!busy || !!confirm);
  async function generate() {
    if (working.current || !state?.canCreate) return;
    working.current = true; setBusy('create'); setError(''); setSuccess('');
    try {
      await gatewayApi.create(label.trim() || 'Claude Desktop');
      if (!mounted.current) return;
      setLabel(''); setSuccess('接入资料已生成。');
      window.dispatchEvent(new Event('gateway-updated'));
    } catch (e) { if (mounted.current) setError(messageOf(e)); }
    finally { await load(true); working.current = false; if (mounted.current) setBusy(''); }
  }
  async function download(key: DesktopKey) {
    if (working.current) return;
    working.current = true;
    setBusy(key.id); setError(''); setSuccess('');
    try {
      const result = await gatewayApi.download(key.id);
      if (!mounted.current) return;
      downloadDesktopClientText(result, user.email);
      setSuccess('客户资料 TXT 已下载，请勿分享。');
      await load(true);
      window.dispatchEvent(new Event('gateway-updated'));
    } catch (e) { if (mounted.current) { setError(messageOf(e)); await load(true); } }
    finally { working.current = false; if (mounted.current) setBusy(''); }
  }
  async function manage() {
    if (working.current || !confirm) return;
    const { key, action } = confirm;
    working.current = true; setBusy(action + ':' + key.id); setError(''); setSuccess('');
    try {
      await gatewayApi[action](key.id);
      if (!mounted.current) return;
      setSuccess(action === 'delete' ? '密钥已删除。' : '密钥已停用。');
      window.dispatchEvent(new Event('gateway-updated'));
    } catch (e) { if (mounted.current) setError(messageOf(e)); }
    finally { await load(true); working.current = false; if (mounted.current) { setBusy(''); setConfirm(null); } }
  }
  return <Modal title="管理接入资料" onClose={onClose}>
    <div className="gateway-account">
      <div className="gateway-owner">
        <ShieldCheck size={15} /><span>{user.email}</span>
        <button className="icon-btn" aria-label="刷新接入资料" title="刷新接入资料" disabled={loading || !!busy || !!confirm} onClick={() => void load()}><RefreshCw size={15} /></button>
      </div>
      {error && <div className="gateway-notice error" role="alert">{error}</div>}
      {success && <div className="gateway-notice success" role="status"><Check size={16} />{success}</div>}
      {loading && !state && <Loading text="正在读取接入资料…" />}
      {state && <>
        {!state.subscribed && <div className="gateway-empty"><p>{state.reason || '订阅后即可生成接入资料。'}</p><button className="btn primary" onClick={onSubscription}>查看订阅</button></div>}
        {state.subscribed && !state.eligible && <p className="gateway-notice">{state.reason || '当前账号暂无法生成接入资料。'}</p>}
        {state.eligible && state.canCreate &&
          <form className="gateway-create" onSubmit={event => { event.preventDefault(); void generate(); }}>
            <label>设备名称（可选）<input value={label} onChange={event => setLabel(event.target.value)} maxLength={80} placeholder="例如：我的 Mac" disabled={!!busy || !!confirm} /></label>
            <button className="btn primary" disabled={loading || !!busy || !!confirm}><Plus size={16} />{busy === 'create' ? '正在生成…' : '生成接入资料'}</button>
          </form>}
        {state.keys.map(key => {
          const usable = state.eligible && !key.revokedAt && key.canReveal && key.installationId;
          return <article className="gateway-key" key={key.id} aria-label={key.label}>
            <header className="gateway-device">
              <span className="gateway-device-icon"><Laptop size={20} /></span>
              <div className="gateway-device-name"><strong>{key.label}</strong><small>密钥尾号 {key.suffix}{key.lastUsedAt && <> · 上次使用 <time dateTime={key.lastUsedAt} title={new Date(key.lastUsedAt).toLocaleString('zh-CN')}>{new Date(key.lastUsedAt).toLocaleDateString('zh-CN', { month:'numeric', day:'numeric' })}</time></>}</small></div>
              <span className="gateway-device-status">{key.revokedAt && key.revokeReason === 'device_conflicts' ? '已自动停用：检测到多设备复用' : desktopKeyStatus(key)}</span>
            </header>
            {state.eligible && !key.revokedAt && !usable && <p className="muted">这份资料暂不可下载，请停用后重新生成。</p>}
            <div className="gateway-key-actions">
              {usable && <button className="btn primary" disabled={!!busy || !!confirm} onClick={() => void download(key)}><Download size={15} />{busy === key.id ? '正在下载…' : '下载客户资料 TXT'}</button>}
              <div className="gateway-manage-actions">
                {!key.revokedAt && <button className="btn" disabled={!!busy || !!confirm} onClick={() => setConfirm({ key, action: 'revoke' })}><CirclePause size={15} aria-hidden="true" />停用</button>}
                <button className="btn danger" disabled={!!busy || !!confirm} onClick={() => setConfirm({ key, action: 'delete' })}><Trash2 size={15} aria-hidden="true" />删除</button>
              </div>
            </div>
            {confirm?.key.id === key.id && <div className="desktop-key-confirm" role="alert">
              <p>{confirm.action === 'delete' ? '删除后，这份接入资料将永久失效。' : '停用后，这台设备将无法使用此密钥。'}</p>
              <div className="row"><button className="btn danger" disabled={!!busy} onClick={() => void manage()}>{busy ? '正在处理…' : confirm.action === 'delete' ? '确认删除' : '确认停用'}</button><button className="btn" disabled={!!busy} onClick={() => setConfirm(null)}>取消</button></div>
            </div>}
          </article>;
        })}
        {state.eligible && !state.canCreate && <p className="gateway-capacity">{state.reason || '设备名额已满。更换设备时，请先停用旧密钥。'}</p>}
      </>}
      {!state && error && <button className="btn" onClick={() => void load()}>重试</button>}
    </div>
  </Modal>;
}
