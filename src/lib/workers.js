/**
 * Worker link tracking (server side).
 *
 * Workers are people who send RepFinder product links to customers. They log in with
 * Discord; the admin marks them as workers in the admin panel (table `workers`). Every
 * agent link a worker copies or opens is stored in `worker_link_events`, so sales on
 * Weidian can later be matched to the worker who sent the link (by item id and time).
 */
import { auth } from '@/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { detectPlatform, extractItemId } from '@/utils/converter';

const CACHE_MS = 60 * 1000;
let cache = { at: 0, ids: new Set() };

/** Discord ids of active workers (cached for a minute). */
export async function activeWorkerIds({ fresh = false } = {}) {
  if (!fresh && Date.now() - cache.at < CACHE_MS) return cache.ids;
  const { data, error } = await supabaseAdmin.from('workers').select('discord_id').eq('active', true);
  if (error) throw error;
  cache = { at: Date.now(), ids: new Set((data || []).map(w => w.discord_id)) };
  return cache.ids;
}

export function clearWorkerCache() {
  cache = { at: 0, ids: new Set() };
}

/** The logged-in worker's Discord id, or null (not logged in / not a worker). */
export async function currentWorkerId() {
  const session = await auth().catch(() => null);
  const discordId = session?.user?.discordId;
  if (!discordId) return null;
  const ids = await activeWorkerIds();
  return ids.has(String(discordId)) ? String(discordId) : null;
}

export async function requireAdmin() {
  const session = await auth().catch(() => null);
  return session?.user?.isAdmin ? session : null;
}

/** Agent links (…?url=<shop link>) → the original Weidian / Taobao / 1688 link. */
export function unwrapShopLink(link) {
  if (!link) return link;
  try {
    const inner = new URL(link).searchParams.get('url');
    if (inner && /weidian|taobao|tmall|1688/i.test(inner)) return inner;
  } catch {}
  return link;
}

/** Item id of a shop link (Weidian itemID / Taobao id / 1688 offer id). */
export function itemIdOf(link) {
  if (!link) return '';
  const id = extractItemId(link);
  if (id) return String(id);
  const offer = String(link).match(/\/offer\/(\d+)/i);
  return offer ? offer[1] : '';
}

export const platformOf = (link) => (link ? detectPlatform(link) : '');

const clip = (v, n) => (v == null ? null : String(v).slice(0, n));

// Product pages say "kakobuy", the product list "KakoBuy": store one spelling.
const AGENT_NAMES = {
  kakobuy: 'KakoBuy', ossbuy: 'OssBuy', usfans: 'USFans', allchinabuy: 'ACBuy', acbuy: 'ACBuy',
  litbuy: 'LitBuy', mulebuy: 'MuleBuy', oopbuy: 'OopBuy', gtbuy: 'GTBuy', hipobuy: 'HipoBuy',
};
const agentName = (a) => (a ? AGENT_NAMES[String(a).toLowerCase()] || clip(a, 40) : null);

/** Validate and normalise an event coming from the browser. */
export function cleanEvent(body) {
  const action = body?.action === 'open' ? 'open' : body?.action === 'copy' ? 'copy' : null;
  if (!action) return null;
  const sourceLink = clip(unwrapShopLink(body.sourceLink), 1000);
  const agentLink = clip(body.agentLink, 1500);
  if (!sourceLink && !agentLink) return null;
  return {
    action,
    product_id: clip(body.productId, 64),
    product_name: clip(body.productName, 200),
    source_link: sourceLink,
    item_id: itemIdOf(sourceLink),
    agent: agentName(body.agent),
    agent_link: agentLink,
    path: clip(body.path, 300),
  };
}
