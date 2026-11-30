import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { activeWorkerIds } from '@/lib/workers';
import { joinRoles } from '@/lib/workerRoles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function discordSession() {
  const session = await auth().catch(() => null);
  return session?.user?.discordId ? session : null;
}

/** GET → { request: {role}|null, worker: bool } for the logged-in Discord user. */
export async function GET() {
  const session = await discordSession();
  if (!session) return NextResponse.json({ request: null, worker: false });
  const id = String(session.user.discordId);
  const [{ data }, ids] = await Promise.all([
    supabaseAdmin.from('worker_requests').select('role, created_at').eq('discord_id', id).maybeSingle(),
    activeWorkerIds().catch(() => new Set()),
  ]);
  return NextResponse.json({ request: data || null, worker: ids.has(id) });
}

/** POST { roles: [...] } (or { role }) → save / update what this person wants to do. */
export async function POST(req) {
  const session = await discordSession();
  if (!session) return NextResponse.json({ error: 'Zaloguj się przez Discorda' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const role = joinRoles(body.roles ?? body.role);
  if (!role) return NextResponse.json({ error: 'Zaznacz, czym chcesz się zajmować' }, { status: 400 });
  const { error } = await supabaseAdmin.from('worker_requests').upsert({
    discord_id: String(session.user.discordId),
    role,
    name: session.user.name?.slice(0, 80) || null,
    image: session.user.image || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'discord_id' });
  if (error) {
    console.error('worker-request POST:', error.message);
    return NextResponse.json({ error: 'Nie udało się zapisać, spróbuj ponownie' }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
