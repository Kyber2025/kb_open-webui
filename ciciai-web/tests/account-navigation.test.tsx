// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import App from '../src/App';

it.each([
  { role: 'user', reseller: false, entries: ['My subscription', 'Subscription usage', 'Sign out'] },
  { role: 'user', reseller: true, entries: ['My subscription', 'Reseller management', 'Sign out'] },
  { role: 'admin', reseller: false, entries: ['My subscription', 'Admin panel', 'Sign out'] },
])('opens the platform home and shows account navigation for $role (reseller=$reseller)', async ({role, reseller, entries}) => {
  Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const fixtures: Record<string, unknown> = {
    '/api/config': {},
    '/api/v1/auths/': {id:'account', email:'person@example.test', name:'Alex', role},
    '/api/v1/commerce/reseller/me': {is_reseller:reseller},
    '/api/v1/kyber/gateway': {keys:[], policy:{maxActiveKeys:1}},
  };
  vi.stubGlobal('fetch', async (path: string) => Response.json(fixtures[path] ?? {}));
  localStorage.setItem('token', 'test-session');
  localStorage.setItem('ciciai.language', 'en');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<MemoryRouter><App/></MemoryRouter>));
    const header = host.querySelector('header.global-header')!;
    expect(host.querySelector('main h1')?.textContent).toContain('Amplified by AI.');
    expect([...header.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['/','/','/gateway-mode','/mac-mini']);
    const trigger = header.querySelector<HTMLButtonElement>('button[aria-label="Account menu"]')!;
    await act(async () => trigger.click());
    const menu = header.querySelector('nav[aria-label="Account navigation"]')!;
    expect([...menu.querySelectorAll('a,button')].map(el => el.textContent)).toEqual(entries);
    expect([...menu.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(
      role === 'admin' ? ['/subscription','/admin'] : reseller ? ['/subscription','/reseller'] : ['/subscription']
    );
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'})); });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    const toggle = header.querySelector<HTMLButtonElement>('button[aria-label="切换为中文"]')!;
    expect(toggle.nextElementSibling?.contains(trigger)).toBe(true);
    await act(async () => toggle.click());
    expect(host.querySelector('main h1')?.textContent).toContain('成为你的创造力。');
    expect(document.title).toBe('让 AI，成为你的创造力 · ciciai.ai');
    expect(localStorage.getItem('ciciai.language')).toBe('zh-CN');
    await act(async () => root.render(<MemoryRouter key="revisit"><App/></MemoryRouter>));
    const chineseMenu = host.querySelector<HTMLButtonElement>('button[aria-label="账户菜单"]')!;
    await act(async () => chineseMenu.click());
    const roleEntry = role === 'admin' ? '管理员面板' : reseller ? '代理管理' : '订阅用量';
    expect([...host.querySelectorAll('#account-menu a,#account-menu button')].map(el=>el.textContent)).toEqual(['我的订阅',roleEntry,'退出登录']);
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Switch to English"]')!.click());
    expect(host.querySelector('main h1')?.textContent).toContain('Amplified by AI.');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    localStorage.removeItem('token');
    localStorage.removeItem('ciciai.language');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
