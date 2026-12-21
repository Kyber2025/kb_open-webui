import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { gatewayApi, gatewayResources } from '../src/lib/gateway';
afterEach(() => vi.unstubAllGlobals());
describe('subscriber Gateway downloads', () => {
  it('uses only the current-session endpoints and never sends a user id or policy', async () => {
    const fetch = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch); vi.stubGlobal('localStorage', {getItem: () => 'subscriber-session'});
    await gatewayApi.status(); await gatewayApi.create('My Mac'); await gatewayApi.download('key/a'); await gatewayApi.download('key/a');
    await gatewayApi.revoke('key/a'); await gatewayApi.delete('key/a');
    expect(fetch.mock.calls.map((call:any) => call[0])).toEqual([
      '/api/v1/kyber/gateway', '/api/v1/kyber/gateway/keys', '/api/v1/kyber/gateway/keys/key%2Fa/download', '/api/v1/kyber/gateway/keys/key%2Fa/download',
      '/api/v1/kyber/gateway/keys/key%2Fa/revoke', '/api/v1/kyber/gateway/keys/key%2Fa/delete',
    ]);
    expect(JSON.parse((fetch.mock.calls[1] as any)[1].body)).toEqual({label:'My Mac'});
    expect(JSON.parse((fetch.mock.calls[2] as any)[1].body)).toEqual({});
    expect(JSON.parse((fetch.mock.calls[4] as any)[1].body)).toEqual({});
    expect(JSON.parse((fetch.mock.calls[5] as any)[1].body)).toEqual({});
  });
  it('puts the one-click setup first with the only recommended badge', () => {
    expect(gatewayResources[0]).toMatchObject({ id: 'setup', title: '网关一键配置', badge: '推荐', format: 'ZIP' });
    expect(gatewayResources.filter(resource => resource.badge)).toHaveLength(1);
  });
  it('ships valid files for guides and both installers', () => {
    expect(gatewayResources).toHaveLength(3);
    // The authenticated download service packages both customer variants from kividas-web.
    for (const resource of [...gatewayResources]) {
      const bytes = readFileSync(new URL(`../../kividas-web/public/gateway/${resource.file}`, import.meta.url));
      if (resource.format === 'DMG') expect(bytes.subarray(-512, -508).toString()).toBe('koly');
      else { const magic = resource.format === 'PDF' ? '%PDF' : resource.format === 'EXE' ? 'MZ' : 'PK'; expect(bytes.subarray(0, magic.length).toString()).toBe(magic); }
      const managed = readFileSync(new URL(`../../kividas-web/public/gateway/reseller/${resource.file}`, import.meta.url));
      if (resource.format === 'EXE' || resource.format === 'DMG') expect(managed.equals(bytes)).toBe(true);
      else expect(managed.subarray(0, resource.format === 'PDF' ? 4 : 2).toString()).toBe(resource.format === 'PDF' ? '%PDF' : 'PK');
    }
  });
});
