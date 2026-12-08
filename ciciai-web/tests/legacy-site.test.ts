import { expect, it } from 'vitest';
import { legacyDestination } from '../src/lib/site';
import { inviteTokenFromLocation } from '../src/lib/reseller-invites';
const from = (path:string) => legacyDestination(new URL('https://chat.kividas.com'+path));
it('forwards retained pages and routes retired workspace links to the gateway',()=>{
  for(const path of ['/','/c/old-chat','/code?method=ssh','/projects']) expect(from(path)).toBe('https://ciciai.ai/');
  for(const path of ['/subscription','/reseller','/i/Invite123','/auth?invite=Invite123','/admin/users/overview']) expect(from(path)).toBe('https://ciciai.ai'+path);
  expect(from('/?invite=Invite123')).toBe('https://ciciai.ai/?invite=Invite123');
});
it.each(['proxy.kividas.com','chat.kividas.com'])('preserves the invitation on old %s links',host=>{
  for (const path of ['/i/Ab12_-xy','/i/Ab12_-xy/?src=partner','/auth?invite=Ab12_-xy','/?invite=Ab12_-xy']) {
    const destination=legacyDestination(new URL('https://'+host+path));
    expect(destination).toBe('https://ciciai.ai'+path);
    expect(inviteTokenFromLocation(new URL(destination!))).toBe('Ab12_-xy');
  }
});
it('keeps ordinary reseller portal links on the reseller host',()=>{
  for (const path of ['/','/auth','/auth?invite=','/subscription','/reseller','/api/v1/auths','/i/one/two']) {
    expect(legacyDestination(new URL('https://proxy.kividas.com'+path))).toBeNull();
  }
});
it('leaves backend paths and all other hosts alone',()=>{
  for(const path of ['/api/v1/kyber/gateway','/oauth/callback','/ws/socket.io','/health']) expect(from(path)).toBeNull();
  for(const origin of ['https://ai.kividas.com/api','https://proxy.kividas.com','https://ciciai.ai','http://127.0.0.1:5198']) expect(legacyDestination(new URL(origin))).toBeNull();
});
