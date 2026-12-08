import { legacyDestination } from './lib/site';

// Support the old site when its HTML is served from the same frontend release.
const destination = legacyDestination(window.location);
if (destination) window.location.replace(destination);
else void import('./main');
