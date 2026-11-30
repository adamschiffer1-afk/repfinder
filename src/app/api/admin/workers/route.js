import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { activeWorkerIds, clearWorkerCache, requireAdmin } from '@/lib/workers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_EVENTS = 50000;

function range(searchParams) {
  const days = Math.min(Math.max(parseInt(searchParams.get('days') || '30', 10) || 30, 1), 3650);
  const from = searchParams.get('from') ? new Date(searchParams.get('from')) : new Date(Date.now() - days * 864e5);
  const to = searchParams.get('to') ? new Date(searchParams.get('to')) : new Date();
  return { from, to };
}

/**
 * GET → workers with their numbers for the period (?days=30 or ?from=&to=),
 *       per-product breakdown, and requests from /pracownik that can be added as workers.
 */
export async function GET(req) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { searchParams } = new URL(req.url);
    const { from, to } = range(searchParams);

    const [{ data: workers, error: wErr }, { data: events, error: eErr }, { data: requests, error: uErr }] = await Promise.all([
      supabaseAdmin.from('workers').select('*').order('added_at', { ascending: true }),
      supabaseAdmin.from('worker_link_events')
        .select('discord_id, action, product_id, product_name, source_link, item_id, agent, created_at')
        .gte('created_at', from.toISOString()).lte('created_at', to.toISOString())
        .order('created_at', { ascending: false }).limit(MAX_EVENTS),
      // People who filled in the form on /pracownik and logged in with Discord
      supabaseAdmin.from('worker_requests').select('discord_id, role, name, image, updated_at')
        .order('updated_at', { ascending: false }).limit(200),
    ]);
    if (wErr) return NextResponse.json({ error: wErr.message, setup: wErr.code === 'PGRST205' }, { status: 500 });
    if (eErr) throw eErr;
    if (uErr) return NextResponse.json({ error: uErr.message, setup: uErr.code === 'PGRST205' }, { status: 500 });

    const byWorker = new Map((workers || []).map(w => [w.discord_id, {
      ...w, copies: 0, opens: 0, total: 0, last: null, products: new Map(),
    }]));
    for (const ev of events || []) {
      const w = byWorker.get(ev.discord_id);
      if (!w) continue;
      w.total++;
      if (ev.action === 'copy') w.copies++; else w.opens++;
      if (!w.last || ev.created_at > w.last) w.last = ev.created_at;
      const key = ev.item_id || ev.product_id || ev.source_link;
      const p = w.products.get(key) || {
        item_id: ev.item_id, product_id: ev.product_id, product_name: ev.product_name,
        source_link: ev.source_link, count: 0, copies: 0, opens: 0, agents: new Set(), last: ev.created_at,
      };
      p.count++;
      if (ev.action === 'copy') p.copies++; else p.opens++;
      if (ev.agent) p.agents.add(ev.agent);
      if (ev.created_at > p.last) p.last = ev.created_at;
      w.products.set(key, p);
    }

    const list = [...byWorker.values()].map(w => ({
      ...w,
      uniqueProducts: w.products.size,
      products: [...w.products.values()]
        .map(p => ({ ...p, agents: [...p.agents] }))
        .sort((a, b) => b.count - a.count),
    })).sort((a, b) => b.total - a.total);

    const workerIds = new Set((workers || []).map(w => w.discord_id));
    const candidates = (requests || []).filter(u => !workerIds.has(String(u.discord_id)));

    return NextResponse.json({
      from: from.toISOString(), to: to.toISOString(),
      truncated: (events || []).length >= MAX_EVENTS,
      workers: list, candidates,
    });
  } catch (err) {
    console.error('admin/workers GET:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

/** POST { discordId } → add (or re-activate) a worker. */
export async function POST(req) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { discordId } = await req.json();
    const id = String(discordId || '').trim();
    if (!/^\d{15,22}$/.test(id)) return NextResponse.json({ error: 'Nieprawidłowe Discord ID' }, { status: 400 });
    // Name, avatar and chosen role come from the /pracownik request (or the users table).
    const [{ data: request }, { data: user }] = await Promise.all([
      supabaseAdmin.from('worker_requests').select('name, image, role').eq('discord_id', id).maybeSingle(),
      supabaseAdmin.from('users').select('name, image').eq('discord_id', id).maybeSingle(),
    ]);
    const { error } = await supabaseAdmin.from('workers').upsert({
      discord_id: id,
      name: request?.name || user?.name || null,
      image: request?.image || user?.image || null,
      role: request?.role || null,
      active: true,
    }, { onConflict: 'discord_id' });
    if (error) throw error;
    clearWorkerCache();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('admin/workers POST:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

/** PATCH { discordId, active?, name? } → pause / resume tracking or rename. */
export async function PATCH(req) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { discordId, active, name } = await req.json();
    const update = {};
    if (typeof active === 'boolean') update.active = active;
    if (typeof name === 'string') update.name = name.slice(0, 80);
    if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
    const { error } = await supabaseAdmin.from('workers').update(update).eq('discord_id', String(discordId));
    if (error) throw error;
    clearWorkerCache();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('admin/workers PATCH:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

/** DELETE ?discordId= → remove the worker (their past events stay in the table). */
export async function DELETE(req) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const id = new URL(req.url).searchParams.get('discordId');
    const { error } = await supabaseAdmin.from('workers').delete().eq('discord_id', String(id));
    if (error) throw error;
    clearWorkerCache();
    return NextResponse.json({ success: true, active: (await activeWorkerIds({ fresh: true })).size });
  } catch (err) {
    console.error('admin/workers DELETE:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
