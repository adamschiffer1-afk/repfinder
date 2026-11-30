import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { requireAdmin } from '@/lib/workers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * GET ?discordId=&from=&to=&limit= → raw events (newest first).
 * Add &format=csv to download them (for matching with Weidian orders in a spreadsheet).
 */
export async function GET(req) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const sp = new URL(req.url).searchParams;
    const csv = sp.get('format') === 'csv';
    const limit = Math.min(parseInt(sp.get('limit') || (csv ? '50000' : '200'), 10) || 200, 50000);

    let q = supabaseAdmin.from('worker_link_events').select('*').order('created_at', { ascending: false }).limit(limit);
    if (sp.get('discordId')) q = q.eq('discord_id', sp.get('discordId'));
    if (sp.get('from')) q = q.gte('created_at', new Date(sp.get('from')).toISOString());
    if (sp.get('to')) q = q.lte('created_at', new Date(sp.get('to')).toISOString());
    const { data, error } = await q;
    if (error) throw error;

    if (!csv) return NextResponse.json({ events: data || [] });

    const { data: workers } = await supabaseAdmin.from('workers').select('discord_id, name');
    const names = new Map((workers || []).map(w => [w.discord_id, w.name || w.discord_id]));
    const header = ['Data', 'Pracownik', 'Discord ID', 'Akcja', 'Produkt', 'Item ID', 'Link źródłowy', 'Agent', 'Link agenta'];
    const rows = (data || []).map(e => [
      new Date(e.created_at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }),
      names.get(e.discord_id) || e.discord_id, e.discord_id,
      e.action === 'copy' ? 'Skopiował' : 'Otworzył',
      e.product_name, e.item_id, e.source_link, e.agent, e.agent_link,
    ]);
    const body = '﻿' + [header, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
    return new NextResponse(body, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="pracownicy-linki-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    console.error('admin/workers/events GET:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
