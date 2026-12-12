// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { expect, it } from 'vitest';
import { MacMiniPage } from '../src/pages/PlatformHome';

function Location() {
  return <output data-location>{useLocation().search}</output>;
}

async function renderPage(path = '/mac-mini', language: 'zh-CN' | 'en' = 'zh-CN') {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><MacMiniPage language={language}/><Location/></MemoryRouter>));
  return {
    host,
    status: () => host.querySelector('[role="status"]')!.textContent,
    click: async (label: string) => {
      const button = [...host.querySelectorAll('button')].find(button => (button.getAttribute('aria-label') || button.textContent) === label);
      expect(button, `button: ${label}`).toBeDefined();
      await act(async () => button!.click());
    },
    cleanup: async () => { await act(async () => root.unmount()); host.remove(); },
  };
}

it('requires both choices and updates the combination when either choice changes', async () => {
  const page = await renderPage();
  try {
    expect(page.status()).toContain('请选择机型和服务方案');
    expect(page.status()).not.toContain('价格待定');
    await page.click('M4');
    expect(page.status()).toContain('请选择服务方案');
    expect(page.status()).not.toContain('价格待定');
    await page.click('选择此方案 · Mac mini 全套方案');
    expect(page.status()).toContain('M4 / Mac mini 全套方案');
    expect(page.status()).toContain('价格待定');
    await page.click('M6');
    expect(page.status()).toContain('M6 / Mac mini 全套方案');
    await page.click('选择此方案 · 自有 Mac mini 托管');
    expect(page.status()).toContain('M6 / 自有 Mac mini 托管');
    expect(new URLSearchParams(page.host.querySelector('[data-location]')!.textContent!)).toEqual(new URLSearchParams('model=M6&plan=managed'));
    expect(page.host.querySelectorAll('.mini-plan-select[aria-pressed="true"]')).toHaveLength(1);
  } finally { await page.cleanup(); }
});

it('allows choosing a plan first and ignores invalid model and plan query values', async () => {
  const page = await renderPage('/mac-mini?model=invalid&plan=invalid');
  try {
    expect(page.status()).toContain('请选择机型和服务方案');
    await page.click('选择此方案 · 只租赁 Mac mini');
    expect(page.status()).toContain('请选择机型');
    expect(page.status()).not.toContain('价格待定');
    await page.click('M2');
    expect(page.status()).toContain('M2 / 只租赁 Mac mini');
    expect(page.status()).toContain('价格待定');
  } finally { await page.cleanup(); }
});

it('restores a shared configuration from the URL in English', async () => {
  const page = await renderPage('/mac-mini?model=M5+Pro&plan=complete', 'en');
  try {
    expect(page.status()).toContain('M5 Pro / Complete Mac mini setup');
    expect(page.status()).toContain('Pricing TBD');
    expect(page.host.querySelector('.mini-model-options [aria-pressed="true"]')?.textContent).toBe('M5 Pro');
    expect(page.host.querySelector('.mini-plan-select[aria-pressed="true"]')?.textContent).toBe('Plan selected');
  } finally { await page.cleanup(); }
});
