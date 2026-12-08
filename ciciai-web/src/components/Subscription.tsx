import { planDisplayName } from '../lib/plan-name';
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import type { Tier, SubscriptionCheckout } from "../lib/types";
import { messageOf } from "./UI";
import "./subscription.css";

type Renewal = { id: string; expires_at: number };
type SubscriptionState = { tier?: Tier | null; expires_at?: number | null; subscription?: { id: string; tier_id: string; expires_at?: number } | null; commerce?: { managed_by_reseller?: boolean; show_prices?: boolean; can_purchase?: boolean } };
const gift = new URL("./kividas-redeem-gift.png", import.meta.url).href;
function SubscriptionFrame({ title, children, onClose, models = false, page = false }: { title: string; children: ReactNode; onClose: () => void; models?: boolean; page?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  if (page) return <section className="kvs-dialog kvs-page">
    <header className="subscription-heading"><small>SUBSCRIPTION</small><h1>{title}</h1></header>
    <div className="kvs-body">{children}</div></section>;
  return <dialog ref={dialog} className={`kvs-dialog ${models ? "kvs-models-dialog" : ""}`} aria-labelledby={id}
    onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
    onClick={(e) => {
      if (e.target !== dialog.current) return;
      const bounds = e.currentTarget.getBoundingClientRect();
      if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) onClose();
    }}>
    <header className="kvs-header"><div>{!models && <div className="kvs-eyebrow">CICIAI.AI</div>}<h2 className="kvs-title" id={id}>{title}</h2></div>
      <button type="button" className="kvs-close" aria-label={models ? "Close models" : "Close subscription"} onClick={onClose}>×</button>
    </header>
    <div className="kvs-body">{children}</div>
  </dialog>;
}
type CancelResult = { cancelled: boolean; order: SubscriptionCheckout };
// Only unpaid orders can be released early. Paid or finished orders keep their own handling.
const cancellable = (order: SubscriptionCheckout | null | undefined): order is SubscriptionCheckout =>
  !!order && !order.activated && ["CREATING", "PENDING", "EXPIRED_CHECKING"].includes(order.status);
// Two steps on purpose: cancelling after the transfer was sent turns an automatic activation into manual handling.
function CancelOrder({ order, disabled = false, onResult, onError }: { order: SubscriptionCheckout; disabled?: boolean; onResult: (result: CancelResult) => void | Promise<void>; onError: (message: string) => void | Promise<void> }) {
  const [confirming, setConfirming] = useState(false), [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (!confirming) return <button type="button" className="kvs-button kvs-cancel" disabled={disabled} onClick={() => setConfirming(true)}>取消订单</button>;
  return <span className="kvs-cancel-confirm" role="group" aria-label="确认取消订单">
    <span>确认取消这笔订单？如已转账请不要取消。</span>
    <button type="button" className="kvs-button kvs-cancel-yes" disabled={busy} onClick={async () => {
      setBusy(true);
      try { await onResult(await api.cancelSubscriptionOrder(order.order_id)); }
      catch (e) { await onError(messageOf(e)); }
      finally { if (mounted.current) { setBusy(false); setConfirming(false); } }
    }}>{busy ? "正在取消…" : "确认取消"}</button>
    <button type="button" className="kvs-button" disabled={busy} onClick={() => setConfirming(false)}>返回</button>
  </span>;
}
export function Subscription({ onClose, onChanged, page = false }: { page?: boolean; onClose: () => void; onChanged: () => Promise<void> }) {
  const [resumeOrder, setResumeOrder] = useState(false);
  const [renewal, setRenewal] = useState<Renewal>();
  const [checkoutPlan, setCheckoutPlan] = useState<Tier | null>(null), [pendingOrder, setPendingOrder] = useState<SubscriptionCheckout | null>(null);
  const [state, setState] = useState<SubscriptionState | null>(null), [plans, setPlans] = useState<Tier[]>([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [code, setCode] = useState("");
  const [error, setError] = useState(""), [success, setSuccess] = useState("");
  const active = useRef(true);
  async function load() {
    setLoading(true);
    try {
      const [current, available, pending] = await Promise.all([api.subscription(), api.plans(), api.checkout().catch((e) => { if (active.current) setError(messageOf(e)); return null; })]);
      if (active.current) { setState(current); setPendingOrder(pending); setPlans([...available].filter((p) => p.enabled && p.id !== "max").sort((a, b) => a.sort_order - b.sort_order)); }
    } finally { if (active.current) setLoading(false); }
  }
  useEffect(() => {
    active.current = true;
    void load().catch((e) => { if (active.current) setError(messageOf(e)); });
    return () => { active.current = false; };
  }, []);
  const currentId = state?.tier?.id || state?.subscription?.tier_id;
  const expires = state?.expires_at ?? state?.subscription?.expires_at;
  const managed = state?.commerce?.managed_by_reseller === true;
  const currentPlan = plans.find(plan => plan.id === currentId && plan.price_usd > 0);
  function selectPlan(plan: Tier) {
    setSuccess("");
    setResumeOrder(false);
    setRenewal(plan.id === currentId && state?.subscription?.id && expires && expires * 1000 > Date.now()
      ? { id: state.subscription.id, expires_at: expires } : undefined);
    setCheckoutPlan(plan);
  }
  function resumePending(order: SubscriptionCheckout) {
    const id = order.renewal_subscription_id;
    setRenewal(id && id === state?.subscription?.id && expires && expires * 1000 > Date.now()
      ? { id, expires_at: expires } : undefined);
    setSuccess("");
    setResumeOrder(true);
    setCheckoutPlan(plans.find(plan => plan.id === order.tier_id) || null);
  }
  async function refresh() {
    setError("");
    try { await Promise.all([load(), onChanged()]); } catch (e) { if (active.current) setError(messageOf(e)); }
  }
  return <SubscriptionFrame page={page} title="我的订阅" onClose={onClose}>
    {error && <div className="kvs-notice kvs-error" role="alert">{error}{!state && <button className="kvs-button" disabled={loading} onClick={() => void refresh()}>Retry</button>}</div>}
    {success && <div className="kvs-notice" role="status">{success}</div>}
    {!state ? !error && <p className="kvs-loading">正在读取订阅…</p> : <>
      <section className="kvs-current">
        <div><div className="kvs-current-label"><div className="kvs-eyebrow">当前套餐</div><h2 className="kvs-current-name">{planDisplayName(currentId,state.tier?.name) || "暂无有效订阅"}</h2></div>
          <p className="kvs-muted">{expires ? `${expires * 1000 < Date.now() ? "已到期" : "有效期至"} ${new Date(expires * 1000).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}` : "账号自带"}</p>
        </div><div className="kvs-pending-actions">
          {!managed && currentPlan && state.subscription?.id && expires && expires * 1000 > Date.now() &&
            <button type="button" className="kvs-button kvs-redeem-button" disabled={loading || busy || !!pendingOrder || !currentPlan.can_purchase}
              onClick={() => selectPlan(currentPlan)}>续费 30 天</button>}
          <button type="button" className="kvs-button" disabled={loading || busy} onClick={() => void refresh()}>{loading ? "正在刷新…" : "刷新"}</button></div>
      </section>
      {managed && <p className="kvs-muted">使用兑换码开通或续费。如需帮助，请联系服务商。可从账户菜单查看订阅用量。</p>}
      {!managed && <><div className="kvs-section-heading"><h2>可选套餐</h2><span className="kvs-muted">USDT 支付 · 确认到账后自动开通</span></div>
      {pendingOrder && <div className="kvs-notice kvs-pending"><span>有一笔待处理的 {planDisplayName(pendingOrder.tier_id,pendingOrder.tier_name)} 订单。</span><span className="kvs-pending-actions"><button className="kvs-button" onClick={() => resumePending(pendingOrder)}>继续付款 / 查看状态</button>
        {cancellable(pendingOrder) && <CancelOrder order={pendingOrder} disabled={loading || busy}
          onResult={async (result) => { setSuccess(result.cancelled ? "订单已取消，预留已释放，可以重新下单。" : ""); await refresh(); }}
          // A refused cancel usually means the payment arrived first: show why, then reload the real state.
          onError={async (message) => { setSuccess(""); try { await Promise.all([load(), onChanged()]); } catch { /* keep the cancel error visible */ } if (active.current) setError(message); }} />}</span></div>}
      <div className="kvs-plans">{plans.map((plan) => <article key={plan.id} className={`kvs-plan ${plan.id === currentId ? "kvs-plan-current" : ""}`}>
        <div className="kvs-plan-heading"><h3>{planDisplayName(plan.id,plan.name)}</h3>{plan.id === currentId && <span className="kvs-badge">当前套餐</span>}</div>
        <div className="kvs-price"><span className="kvs-currency">US$</span><strong>{new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(plan.price_usd)}</strong><span className="kvs-period">{plan.price_usd === 0 ? "Free" : `/ ${plan.duration_days} 天`}</span></div>
        <p className="kvs-plan-description">{plan.description || "使用网关服务。"}</p>
        {plan.price_usd > 0 ? <div className="kvs-purchase"><p className="kvs-stock" data-available={(plan.remaining ?? 0) > 0}>{plan.remaining == null ? "可购买数量暂不可用" : `剩余可购买：${plan.remaining}`}</p>
          <button type="button" className="kvs-button kvs-redeem-button" disabled={loading || busy || !!pendingOrder || !plan.can_purchase} onClick={() => selectPlan(plan)}>{!plan.can_purchase ? plan.remaining === 0 ? "已售罄" : "暂不可购买" : currentId === "pro" && plan.id === "ultra" ? "升级到 Ultra" : plan.id === currentId ? "USDT 续订" : "USDT 购买"}</button></div>
          : <p className="kvs-included">账号自带</p>}
      </article>)}{!plans.length && <p className="kvs-muted">当前暂无可选套餐。</p>}</div>
      </>}
      <h2 className="kvs-redeem-heading">兑换激活码</h2>
      <section className="kvs-redeem"><img className="kvs-gift" src={gift} alt="" /><div className="kvs-redeem-area">
        <p className="kvs-muted">输入服务商发放的激活码，开通或续订套餐。</p>
        <form className="kvs-redeem-form" onSubmit={async (e) => {
          e.preventDefault(); if (busy || !code.trim()) return;
          setBusy(true); setError(""); setSuccess("");
          try {
            await api.redeem(code.trim());
            if (!active.current) return;
            setCode(""); setSuccess("套餐已激活。");
            try { await Promise.all([load(), onChanged()]); }
            catch (e) { if (active.current) setError(`Code redeemed, but account refresh failed. Use Refresh to retry. ${messageOf(e)}`); }
          } catch (e) { if (active.current) setError(messageOf(e)); }
          finally { if (active.current) setBusy(false); }
        }}>
          <input className="kvs-input kvs-code" aria-label="激活码" placeholder="输入激活码" autoComplete="off" spellCheck={false} maxLength={100} required disabled={busy} value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="kvs-button kvs-redeem-button" disabled={loading || busy || !code.trim()}>{busy ? "正在激活…" : "兑换"}</button>
        </form><div className="kvs-code-note">套餐与有效期以激活码为准。</div>
      </div></section>
    </>}
    {!managed && checkoutPlan && <Checkout resume={resumeOrder} renewal={renewal} plan={checkoutPlan} upgrade={currentId === "pro" && checkoutPlan.id === "ultra"} initial={pendingOrder?.tier_id === checkoutPlan.id ? pendingOrder : null}
      onClose={() => { setCheckoutPlan(null); void refresh(); }} onPaid={async () => { setSuccess(renewal ? "付款成功，订阅有效期已延长 30 天。" : "付款成功，订阅已开通。"); await refresh(); }} />}
  </SubscriptionFrame>;
}

export function Checkout({ plan, initial, upgrade, renewal, onClose, onPaid }: { resume?: boolean; renewal?: Renewal; plan: Tier; initial: SubscriptionCheckout | null; upgrade: boolean; onClose: () => void; onPaid: () => Promise<void> }) {
  const [chains, setChains] = useState<{ id: string; name: string }[]>([]), [chain, setChain] = useState("56");
  const [order, setOrder] = useState(initial), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [ready, setReady] = useState(!!initial);
  const revision = useRef(0);
  const alive = useRef(true), notified = useRef(false), paid = useRef(onPaid);
  paid.current = onPaid;
  useEffect(() => {
    alive.current = true;
    let stopped = false;
    if (!initial) void api.checkout(plan.id).then(value => {
      if (stopped) return;
      setOrder(value);
      setReady(true);
    }).catch(e => { if (!stopped) setError(messageOf(e)); });
    api.paymentChains().then(c => { if (!stopped) { setChains(c); setChain(c.some(x => x.id === "56") ? "56" : c[0]?.id || ""); } }).catch(e => { if (!stopped) setError(messageOf(e)); });
    return () => { stopped = true; alive.current = false; revision.current++; };
  }, []);
  useEffect(() => {
    if (!order || ["EXPIRED", "FAILED", "CANCELLED", "PAID_REQUIRES_ADMIN"].includes(order.status)) return;
    let stopped = false; const requestRevision = revision.current; let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await api.subscriptionOrder(order!.order_id);
        if (stopped || requestRevision !== revision.current) return;
        setOrder(previous => ({ ...next, qr_code_image: next.qr_code_image || previous?.qr_code_image })); setError("");
        if (next.activated) { if (!notified.current) { notified.current = true; await paid.current(); } return; }
        if (["EXPIRED", "FAILED", "PAID_REQUIRES_ADMIN"].includes(next.status)) return;
      } catch (e) { if (!stopped && requestRevision === revision.current) setError(messageOf(e)); }
      if (!stopped && requestRevision === revision.current) timer = setTimeout(poll, 5000);
    }
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [order?.order_id, order?.status]);
  async function create() {
    if (busy || !chain || !ready) return;
    const requestRevision = ++revision.current;
    setBusy(true); setError("");
    try { const value = renewal ? await api.renewSubscription(plan.id, chain, renewal.id, renewal.expires_at) : await api.buySubscription(plan.id, chain); if (alive.current && requestRevision === revision.current) setOrder(value); }
    catch (e) { if (alive.current) setError(messageOf(e)); }
    finally { if (alive.current) setBusy(false); }
  }
  return <SubscriptionFrame title="ciciai.ai 订阅" onClose={onClose} models>
    <div className="kvs-checkout-summary"><h3>{planDisplayName(plan.id,plan.name)}</h3><div className="kvs-price"><strong>{order?.amount || plan.price_usd}</strong><span className="kvs-currency">USDT</span><span className="kvs-period">{order?.duration_days ?? (renewal ? 30 : plan.duration_days)} 天</span></div></div>
    {renewal && <p>续费后预计到期 {new Date((renewal.expires_at + 30 * 86400) * 1000).toLocaleString()}</p>}
    {error && <p className="kvs-notice kvs-error" role="alert">{error}</p>}
    {!order ? <>{upgrade && <p className="kvs-upgrade-note">支付成功后将替换原 5x 订阅，按 20x 全价收费。原 5x 剩余时间不退款、不抵扣。20x 从升级成功起计 30 天，5 小时和每周用量同时重置。</p>}<label className="kvs-checkout-label">支付网络<select className="kvs-input" value={chain} onChange={e => setChain(e.target.value)} disabled={busy}>{chains.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <p className="kvs-muted">付款窗口为 15 分钟，生成地址后会预留库存。每个账号同时只能有一笔待支付订单，请先确认网络。关闭窗口不会取消订单；未付款时可随时点「取消订单」释放预留，取消后请勿再向原地址转账。到期未付款的订单会在核对链上状态后释放预留，确认中请勿重复付款。</p>
      <button className="kvs-button kvs-redeem-button kvs-checkout-action" disabled={busy || !ready || !chains.length || !chain} onClick={() => void create()}>{!ready ? "正在核对已有订单…" : busy ? "正在生成收银台…" : "生成 USDT 付款订单"}</button>
      </>
      : order.activated ? <div className="kvs-notice" role="status">付款成功，{planDisplayName(order.tier_id,order.tier_name)} {order.renewal_subscription_id || renewal ? "已续费 30 天" : "已开通"}。<button className="kvs-button" onClick={onClose}>完成</button></div>
      : <div className="kvs-checkout"><p role="status">{order.status === "CANCELLED" ? "订单已取消，库存预留已释放。请勿再向原收款地址转账。" : order.status === "PAID_REQUIRES_ADMIN" ?"付款已到账，订阅尚未开通，请联系管理员处理。请提供下方订单号，无需再次付款。" : order.status === "PAID" ? "已确认到账，正在同步订阅，请勿重复付款。" : order.status === "EXPIRED_CHECKING" ? "付款窗口已结束，正在核对链上到账，请勿继续转账。" : ["EXPIRED", "FAILED"].includes(order.status) ? "订单已失效，请关闭后重新购买。" : "等待 USDT 到账确认…"}</p>
        {order.status === "PENDING" && order.expires_at*1000>Date.now() && <><p><strong>{chains.find(c => c.id === order.chain_id)?.name || order.chain_id}</strong></p>
          {order.qr_code_image && <img className="kvs-payment-qr" src={order.qr_code_image} alt="USDT 收款地址二维码" />}
          <label className="kvs-checkout-label">收款地址<input readOnly className="kvs-input" value={order.address || ""} onFocus={e => e.target.select()} /></label>
          <p>应付 <strong>{order.amount} USDT</strong></p><p className="kvs-muted">请在 {new Date(order.expires_at * 1000).toLocaleString()} 前完成付款。仅发送所选网络的 USDT，手续费另计。</p></>}
        {order.status === "PENDING" && order.expires_at*1000<=Date.now() && <p>付款窗口已结束，请勿继续转账，正在核对到账。</p>}
        {cancellable(order) && <div className="kvs-checkout-cancel"><CancelOrder order={order} disabled={busy} onError={setError}
          // Bump the revision so a poll that started before the cancel cannot bring the old state back.
          onResult={(result) => { revision.current++; setError(""); setOrder(previous => ({ ...result.order, qr_code_image: result.order.qr_code_image || previous?.qr_code_image })); }} /></div>}
        {["EXPIRED", "FAILED", "CANCELLED"].includes(order.status) && (!order.renewal_subscription_id || renewal) && <button className="kvs-button" onClick={() => { revision.current++; setChain(order.chain_id); setOrder(null); setError(""); }}>重新选择支付网络</button>}
        {order.status === "PAID_REQUIRES_ADMIN" && <button className="kvs-button" disabled={busy} onClick={async () => { setBusy(true); try { const next = await api.subscriptionOrder(order.order_id); if (alive.current) { setOrder(next); if (next.activated && !notified.current) { notified.current = true; await paid.current(); } } } catch (e) { if (alive.current) setError(messageOf(e)); } finally { if (alive.current) setBusy(false); } }}>管理员处理后，重新检查</button>}
        <p className="kvs-code-note">订单：{order.order_id}</p><p className="kvs-muted">付款和订单记录会保留，可关闭窗口后在订阅页继续查看。</p>
      </div>}
  </SubscriptionFrame>;
}
