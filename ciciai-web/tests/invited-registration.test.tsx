// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import App from '../src/App';

it.each(['/i/Demo_123-xy','/auth?invite=Demo_123-xy','/?invite=Demo_123-xy'])(
  'carries the invitation from %s through both registration steps', async entry => {
    Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT:true});
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
    const requests: Record<string, {invite_token?:string}> = {};
    vi.stubGlobal('fetch', async (path:string, init?:RequestInit) => {
      if (init?.body) requests[path] = JSON.parse(String(init.body));
      if (path === '/api/config') return Response.json({features:{enable_kyber_auth_bridge:true}});
      if (path.endsWith('/verify')) return Response.json({token:'test-session'});
      if (path === '/api/v1/auths/') return Response.json({id:'test',name:'Invited',role:'pending',email:'invited@example.test'});
      return Response.json({});
    });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const submit = () => act(async () => { host.querySelector('dialog form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); });
    function fill(field:HTMLInputElement, value:string) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,value);
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    try {
      await act(async () => root.render(<MemoryRouter initialEntries={[entry]}><App/></MemoryRouter>));
      expect(host.querySelector('dialog h2')?.textContent).toBe('创建账号');
      await act(async () => fill(host.querySelector('input[type=email]')!, 'invited@example.test'));
      await submit();
      expect(requests['/api/v1/auths/register/send-code']?.invite_token).toBe('Demo_123-xy');
      await act(async () => {
        fill(host.querySelector('[autocomplete=one-time-code]')!, '123456');
        host.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(field => fill(field,'test-password'));
      });
      await submit();
      expect(requests['/api/v1/auths/register/verify']?.invite_token).toBe('Demo_123-xy');
      expect(host.querySelector('dialog')).toBeNull();
    } finally {
      await act(async () => root.unmount());
      host.remove();
      localStorage.removeItem('token');
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
