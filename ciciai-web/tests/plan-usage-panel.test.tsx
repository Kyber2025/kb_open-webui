// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PlanUsagePanel } from '../src/components/PlanUsagePanel';
import { api } from '../src/lib/api';

it('renders the assigned usage windows, opens details, and clears readings on unlink', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const resetAt = Date.now() + 4 * 3600000;
  const usage = vi.spyOn(api, 'usage').mockResolvedValue({
    linked: true, tp5h: { used: 11, limit: 100, resetAt }, tpw: { used: 9, limit: 100, resetAt },
    tpwFable: { used: 17, limit: 100, resetAt },
  });
  const host = document.createElement('div');
  const root = createRoot(host);
  const openDetails = vi.fn();
  try {
    await act(async () => root.render(<PlanUsagePanel language="en" plan="Ultra" onSeeAll={openDetails}/>));
    const values = () => Array.from(host.querySelectorAll('[role="progressbar"]'), bar => bar.getAttribute('aria-valuetext'));
    expect(values()).toEqual(['11%', '9%', '17%']);
    expect(host.textContent).toContain('Plan usage limits · Ultra');
    expect(host.textContent).toContain('Resets at ');
    await act(async () => host.querySelector('button')!.click());
    expect(openDetails).toHaveBeenCalledOnce();
    await act(async () => root.render(<PlanUsagePanel language="zh-CN" plan="Ultra" onSeeAll={openDetails}/>));
    expect(host.textContent).toContain('每周 · 全部模型');
    expect(usage).toHaveBeenCalledTimes(1);
    usage.mockResolvedValue({ linked: true, tp5h: { supported: false }, tpw: { used: null, limit: 100 } });
    await act(async () => { window.dispatchEvent(new Event('usage-updated')); });
    expect(values()).toEqual([]);
    expect(host.textContent).toContain('暂无数据');
    expect(host.textContent).not.toMatch(/5 小时|Fable/);
    usage.mockResolvedValue({ linked: false });
    await act(async () => { window.dispatchEvent(new Event('subscription-updated')); });
    expect(host.textContent).toContain('尚未绑定');
    expect(host.textContent).not.toContain('全部模型');
  } finally {
    await act(async () => root.unmount());
    usage.mockRestore();
  }
});
