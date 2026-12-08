import type { ResellerInvite } from './api';

import { siteDomain } from './site';

export function inviteTokenFromLocation(location: { pathname: string; search: string }): string | null {
  const shortPath = /^\/i\/([^/]+)\/?$/.exec(location.pathname);
  return shortPath ? shortPath[1] : new URLSearchParams(location.search).get('invite');
}

export function resellerInviteLink(invite?: Partial<Pick<ResellerInvite, 'token' | 'short_code'>>): string {
  const origin = `https://${siteDomain}`;
  if (invite?.short_code) return `${origin}/i/${encodeURIComponent(invite.short_code)}`;
  if (invite?.token) return `${origin}/auth?invite=${encodeURIComponent(invite.token)}`;
  return '';
}
