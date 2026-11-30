import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { cleanEvent, currentWorkerId } from '@/lib/workers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Simple per-worker flood guard (same instance): max 60 events per minute.
const recent = new Map();
function tooMany(id) {
  const now = Date.now();
  const list = (recent.get(id) || []).filter(t => now - t < 60_000);
  list.push(now);
  recent.set(id, list);
  return list.length > 60;
}

/** GET → is the logged-in user a worker? (the browser only sends events when true) */
export async function GET() {
  try {
    return NextResponse.json({ worker: Boolean(await currentWorkerId()) });
  } catch {
    return NextResponse.json({ worker: false });
  }
}

/** POST { action: 'copy'|'open', productId, productName, sourceLink, agent, agentLink, path } */
export async function POST(req) {
  try {
    const workerId = await currentWorkerId();
    if (!workerId) return NextResponse.json({ tracked: false });
    const event = cleanEvent(await req.json().catch(() => null));
    if (!event) return NextResponse.json({ tracked: false, error: 'invalid' }, { status: 400 });
    if (tooMany(workerId)) return NextResponse.json({ tracked: false, error: 'rate' }, { status: 429 });

    const { error } = await supabaseAdmin.from('worker_link_events').insert([{ ...event, discord_id: workerId }]);
    if (error) throw error;
    return NextResponse.json({ tracked: true });
  } catch (err) {
    console.error('worker-events POST:', err?.message || err);
    return NextResponse.json({ tracked: false }, { status: 500 });
  }
}
