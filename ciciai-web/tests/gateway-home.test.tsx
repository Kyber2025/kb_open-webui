// @vitest-environment jsdom
import React,{act} from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect,it,vi } from 'vitest';
import { GatewayHome } from '../src/pages/GatewayHome';

it('opens credential management only from its primary action and puts downloads before the guide', async()=>{
  Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
  const onKeys=vi.fn();
  const host=document.createElement('div');document.body.append(host);
  const root=createRoot(host);
  try {
    await act(async()=>root.render(<MemoryRouter><GatewayHome signedIn={false} onKeys={onKeys} onUsage={()=>{}}/></MemoryRouter>));
    expect(host.querySelector('.setup-steps')?.textContent).toContain('type /bin/bash and press Space. Drag 配置Mac.sh');
    const summary=host.querySelector('dl[aria-label="Gateway account status"]')!;
    expect([...summary.querySelectorAll('dt')].map(el=>el.textContent)).toEqual(['Current plan','Active keys']);
    expect(summary.querySelector('button,a,[tabindex]')).toBeNull();
    const headings=()=>[...host.querySelectorAll('.home-panels h2')].map(h=>h.textContent);
    expect(headings()).toEqual(['Download Center','Setup Guide']);
    expect(host.querySelector('.console-home')?.getAttribute('lang')).toBe('en');
    expect([...host.querySelectorAll('.home-panels section')].every(section=>section.getAttribute('lang')==='en')).toBe(true);
    expect(host.querySelector('.resource-list')?.textContent).toContain('Usage widget · Windows');
    expect(host.querySelector('.access-action')?.textContent).toBe('Manage credentials');
    expect(host.textContent).not.toMatch(/gateway\.conf|网关权限|复制网关地址/);
    expect(onKeys).not.toHaveBeenCalled();
    await act(async()=>host.querySelector<HTMLButtonElement>('.access-action')!.click());
    expect(onKeys).toHaveBeenCalledOnce();
    const platforms=host.querySelectorAll<HTMLButtonElement>('.platform-picker button');
    await act(async()=>platforms[1].click());
    expect(host.querySelector('.setup-steps')?.textContent).toContain('double-click 配置Windows.cmd');
    await act(async()=>platforms[2].click());
    expect(host.querySelector('.setup-steps')?.textContent).toContain('Start a new CLI session');
    await act(async()=>host.querySelector<HTMLButtonElement>('.resource-note')!.click());
    expect(host.querySelector('.file-note')?.textContent).toContain('Gateway requires V1.3');
    expect(host.querySelector('.resource-note[aria-expanded="true"] + .file-note')?.textContent).toContain('Quit Claude and CLI first');
    await act(async()=>root.render(<MemoryRouter><GatewayHome language="zh-CN" signedIn={false} onKeys={onKeys} onUsage={()=>{}}/></MemoryRouter>));
    expect(headings()).toEqual(['下载中心','接入指南']);
    expect(host.querySelector('.setup-steps')?.textContent).toContain('启动新的 CLI 会话');
    expect(host.querySelector('.file-note')?.textContent).toContain('网关最低配置为 V1.3');
    expect(host.querySelector('.resource-note[aria-expanded="true"] + .file-note')?.textContent).toContain('保存任务并完全退出 Claude 和 CLI');
    await act(async()=>platforms[0].click());
    expect(host.querySelector('.setup-steps')?.textContent).toMatch(/输入 \/bin\/bash，按一次 空格。把解压目录中的 配置Mac\.sh 拖进终端窗口，再按 回车/);
  } finally {
    await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();
  }
});
