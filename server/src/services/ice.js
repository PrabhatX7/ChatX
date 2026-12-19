// The servers a browser uses to connect a call.
//   STUN finds your public address (works between most home networks).
//   TURN relays the call when a direct link is impossible (mobile data, offices, many routers). Without a TURN server
//   those calls stay on "Connecting…". The relay only sees encrypted call data.
import { config } from '../config.js';

const STUN = { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] };

let cache = { at: 0, servers: null };
const TTL_MS = 10 * 60 * 1000;

/** Split "turn:a:3478, turns:a:443?transport=tcp" into a list. */
export function parseUrls(value) {
  return String(value || '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^turns?:/i.test(s));
}

async function fromMetered() {
  const { domain, apiKey } = config.metered;
  if (!domain || !apiKey) return null;
  const res = await fetch(`https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`, {
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Metered answered ${res.status}`);
  const list = await res.json();
  return Array.isArray(list) ? list.filter((s) => s && s.urls) : null;
}

/**
 * The ice servers for a call. Order of preference: your own TURN settings, then Metered, then (last resort) the free
 * public Open Relay servers, which may be slow or limited.
 */
export async function iceServers() {
  if (cache.servers && Date.now() - cache.at < TTL_MS) return cache.servers;

  const servers = [STUN];
  let haveTurn = false;

  const urls = parseUrls(config.turn.url);
  if (urls.length) {
    servers.push({ urls, username: config.turn.username, credential: config.turn.credential });
    haveTurn = true;
  }

  try {
    const metered = await fromMetered();
    if (metered?.length) {
      servers.push(...metered);
      haveTurn = true;
    }
  } catch (err) {
    console.warn('Could not get relay servers from Metered:', err.message);
  }

  if (!haveTurn) {
    // Public relay with shared credentials. Better than nothing, but set up your own (see DEPLOY.md).
    servers.push({
      urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    });
  }

  cache = { at: Date.now(), servers };
  return servers;
}

/** Does the server have a proper relay of its own? (Shown to the admin.) */
export const hasOwnRelay = () => Boolean(parseUrls(config.turn.url).length || (config.metered.domain && config.metered.apiKey));
export const resetIceCache = () => {
  cache = { at: 0, servers: null };
};
