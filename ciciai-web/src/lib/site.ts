export const siteDomain = 'ciciai.ai';

export function legacyDestination(location: Pick<URL,'hostname'|'pathname'|'search'>): string | null {
  const { pathname, search } = location;
  if (location.hostname === 'proxy.kividas.com') {
    const shortLink = /^\/i\/[a-zA-Z0-9_-]+\/?$/.test(pathname);
    const inviteEntry = /^\/(auth\/?)?$/.test(pathname) && new URLSearchParams(search).get('invite');
    return shortLink || inviteEntry ? 'https://' + siteDomain + pathname + search : null;
  }
  if (location.hostname !== 'chat.kividas.com') return null;
  if (/^\/(api|oauth|ws|static|assets|gateway|client|health|healthz)(\/|$)/.test(pathname)) return null;
  if (/\.[a-z0-9]+$/i.test(pathname)) return null;
  const target = new URL('https://' + siteDomain);
  if (/^\/(admin|subscription|reseller|auth|i)(\/|$)/.test(pathname)) {
    target.pathname = pathname;
    target.search = search;
  } else {
    const invite=new URLSearchParams(search).get('invite');
    if (invite && /^[a-zA-Z0-9_-]+$/.test(invite)) target.searchParams.set('invite',invite);
  }
  return target.href;
}
