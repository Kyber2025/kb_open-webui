import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { consoleText, type ConsoleLanguage } from '../lib/console-language';
import { retainLastUsage, usageResetDate, windowPercent, type UsageLimits, type UsageWindow } from '../lib/usage';
import './plan-usage-panel.css';

function resetTime(value: UsageWindow, weekly: boolean, language: ConsoleLanguage) {
  if (!value.resetAt) return '';
  const date = usageResetDate(value.resetAt);
  if (!Number.isFinite(date.getTime())) return '';
  const t = consoleText[language];
  if (date.getTime() <= Date.now()) return t.awaitingReset;
  const time = date.toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit' });
  const day = weekly ? date.toLocaleDateString(language, { weekday: 'short' }) + ' ' : '';
  return language === 'en' ? (weekly ? 'Resets ' : 'Resets at ') + day + time : day + time + ' 重置';
}

function LimitRow({ label, value, weekly = false, language }: {
  label: string; value?: UsageWindow | null; weekly?: boolean; language: ConsoleLanguage;
}) {
  const t = consoleText[language];
  const percent = windowPercent(value);
  const unlimited = value?.limit === 0 && typeof value.used === 'number' && Number.isFinite(value.used) && value.used >= 0;
  const reset = value && !unlimited ? resetTime(value, weekly, language) : '';
  const amount = percent === null ? (unlimited ? t.unlimited : t.unavailable) : percent.toLocaleString(language) + '%';
  return <div className="plan-usage-row">
    <div className="plan-usage-label"><span>{label}</span><span className="plan-usage-reading">
      {reset && <span>{reset}</span>}<strong>{amount}</strong>
    </span></div>
    {percent !== null && <div className="plan-usage-track" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)} aria-valuetext={amount}>
      <span style={{ width: Math.min(100, percent) + '%' }} />
    </div>}
  </div>;
}

export function PlanUsagePanel({ plan, language, onSeeAll }: {
  plan: string; language: ConsoleLanguage; onSeeAll: () => void;
}) {
  const t = consoleText[language];
  const [data, setData] = useState<UsageLimits | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try {
        const next: UsageLimits = await api.usage();
        if (typeof next?.linked !== 'boolean') throw new Error('Invalid usage response');
        if (active) {
          setData(previous => next.linked ? retainLastUsage(previous, next) : next);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally { pending = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('subscription-updated', refresh);
    window.addEventListener('usage-updated', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('subscription-updated', refresh);
      window.removeEventListener('usage-updated', refresh);
    };
  }, []);
  const seat = data?.enterprise;
  const title = seat?.orgName || plan;
  const stale = data?.linked && (failed || data.officialUsage?.stale || data.tp5h?.stale || data.tpw?.stale || data.tpwFable?.stale);
  return <section className="plan-usage-panel" aria-label={t.planUsage}>
    <header><h2>{t.planUsage}{title && <span> · {title}</span>}</h2>
      <button type="button" onClick={onSeeAll}>{t.seeAll}<ArrowRight size={15} aria-hidden="true"/></button>
    </header>
    {!data || !data.linked
      ? <p className="plan-usage-note" role="status">{data ? t.unlinkedUsage : failed ? t.usageUnavailable : t.loading}</p>
      : seat
        ? <LimitRow label={t.seatAllowance} value={{ used: seat.used, limit: seat.quota, resetAt: seat.cycleEndsAt }} weekly language={language}/>
        : <div className="plan-usage-rows">
          {data.tp5h?.supported !== false && <LimitRow label={t.fiveHour} value={data.tp5h} language={language}/>}
          {data.tpw?.supported !== false && <LimitRow label={t.weeklyAll} value={data.tpw} weekly language={language}/>}
          {data.tpwFable && data.tpwFable.supported !== false && <LimitRow label={t.weeklyFable} value={data.tpwFable} weekly language={language}/>}
        </div>}
    {stale && <p className="plan-usage-note" role="status">{t.lastReading}</p>}
  </section>;
}
