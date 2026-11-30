'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faRefresh, faDownload, faUserPlus, faCopy, faArrowUpRightFromSquare, faLink, faUsers,
  faChevronDown, faChevronRight, faTrash, faPause, faPlay, faCheck,
} from '@fortawesome/free-solid-svg-icons';
import styles from '@/styles/AdminWorkers.module.css';
import { roleLabels } from '@/lib/workerRoles';

const PERIODS = [
  { value: '1', label: 'Dziś' },
  { value: '7', label: '7 dni' },
  { value: '30', label: '30 dni' },
  { value: '90', label: '90 dni' },
  { value: '3650', label: 'Wszystko' },
];

const SETUP_SQL = `create table if not exists workers (
  discord_id text primary key, name text, image text,
  active boolean not null default true, added_at timestamptz not null default now()
);
create table if not exists worker_link_events (
  id bigserial primary key, discord_id text not null,
  action text not null check (action in ('copy', 'open')),
  product_id text, product_name text, source_link text, item_id text,
  agent text, agent_link text, path text, created_at timestamptz not null default now()
);
create index if not exists worker_link_events_worker_time on worker_link_events (discord_id, created_at desc);
create index if not exists worker_link_events_time on worker_link_events (created_at desc);
alter table workers enable row level security;
alter table worker_link_events enable row level security;
create table if not exists worker_requests (
  discord_id text primary key,
  role text not null,
  name text, image text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table workers add column if not exists role text;
alter table worker_requests enable row level security;`;

const fmt = (d) => (d ? new Date(d).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const sinceStart = (days) => (days === '1' ? new Date(new Date().setHours(0, 0, 0, 0)).toISOString() : null);

export default function WorkersPage() {
  const [days, setDays] = useState('30');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [open, setOpen] = useState(null);           // expanded worker id
  const [recent, setRecent] = useState({});          // discordId -> events
  const [newId, setNewId] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(null);

  const query = useMemo(() => {
    const from = sinceStart(days);
    return from ? `from=${encodeURIComponent(from)}` : `days=${days}`;
  }, [days]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/workers?${query}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        if (json.setup) { setNeedsSetup(true); setData(null); return; }
        throw new Error(json.error || 'Błąd serwera');
      }
      setNeedsSetup(false);
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { load(); }, [load]);

  const loadRecent = async (discordId) => {
    const from = data?.from ? `&from=${encodeURIComponent(data.from)}` : '';
    const res = await fetch(`/api/admin/workers/events?discordId=${discordId}&limit=100${from}`, { cache: 'no-store' });
    const json = await res.json();
    setRecent(r => ({ ...r, [discordId]: json.events || [] }));
  };

  const toggleOpen = (id) => {
    const next = open === id ? null : id;
    setOpen(next);
    if (next) loadRecent(next);
  };

  const call = async (method, body, qs = '') => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/workers${qs}`, {
        method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Błąd');
      await load();
      return true;
    } catch (err) {
      alert(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addWorker = async (id) => {
    if (await call('POST', { discordId: id })) setNewId('');
  };

  const copy = (text, key) => {
    navigator.clipboard.writeText(text).then(() => { setCopied(key); setTimeout(() => setCopied(null), 1500); });
  };

  const totals = useMemo(() => {
    const w = data?.workers || [];
    return {
      active: w.filter(x => x.active).length,
      total: w.reduce((n, x) => n + x.total, 0),
      copies: w.reduce((n, x) => n + x.copies, 0),
      opens: w.reduce((n, x) => n + x.opens, 0),
    };
  }, [data]);

  const csvUrl = `/api/admin/workers/events?format=csv${data?.from ? `&from=${encodeURIComponent(data.from)}` : ''}`;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Pracownicy</h1>
          <p className={styles.subtitle}>Kto ile i jakie linki do agentów skopiował albo otworzył. Liczone są tylko osoby dodane niżej, zalogowane przez Discorda.</p>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.periods} role="tablist" aria-label="Okres">
            {PERIODS.map(p => (
              <button key={p.value} role="tab" aria-selected={days === p.value}
                className={`${styles.period} ${days === p.value ? styles.periodActive : ''}`}
                onClick={() => setDays(p.value)}>{p.label}</button>
            ))}
          </div>
          <a href={csvUrl} className={styles.btn}><FontAwesomeIcon icon={faDownload} /> CSV</a>
          <button onClick={load} className={styles.btn} disabled={loading}><FontAwesomeIcon icon={faRefresh} spin={loading} /> Odśwież</button>
        </div>
      </div>

      {needsSetup && (
        <div className={styles.setup}>
          <h2>Jednorazowa konfiguracja bazy</h2>
          <p>Brakuje tabel na pracowników. Otwórz <b>Supabase → SQL Editor</b>, wklej poniższy kod i kliknij <b>Run</b>. Potem odśwież tę stronę.</p>
          <pre className={styles.sql}>{SETUP_SQL}</pre>
          <button className={styles.btn} onClick={() => copy(SETUP_SQL, 'sql')}>
            <FontAwesomeIcon icon={copied === 'sql' ? faCheck : faCopy} /> {copied === 'sql' ? 'Skopiowano' : 'Kopiuj SQL'}
          </button>
        </div>
      )}

      {error && <div className={styles.error}>{error}</div>}

      {data && (
        <>
          <div className={styles.stats}>
            <Stat label="Aktywni pracownicy" value={totals.active} icon={faUsers} />
            <Stat label="Linki w okresie" value={totals.total} icon={faLink} />
            <Stat label="Skopiowane" value={totals.copies} icon={faCopy} />
            <Stat label="Otwarte" value={totals.opens} icon={faArrowUpRightFromSquare} />
          </div>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}><FontAwesomeIcon icon={faUserPlus} /> Dodaj pracownika</h2>
            <p className={styles.hint}>
              Wyślij pracownikowi link <b>repfinder.xyz/pracownik</b>. Wybiera tam, czym chce się zajmować, i loguje się przez Discorda. Wtedy pojawi się na liście zgłoszeń poniżej.
            </p>
            {data.candidates.length === 0 ? (
              <p className={styles.empty}>Brak nowych zgłoszeń.</p>
            ) : (
              <ul className={styles.requests}>
                {data.candidates.map(u => (
                  <li key={u.discord_id} className={styles.request}>
                    {u.image ? <img src={u.image} alt="" className={styles.avatar} /> : <span className={styles.avatarFallback}>{(u.name || '?')[0]}</span>}
                    <div className={styles.requestInfo}>
                      <div className={styles.name}>{u.name || 'bez nazwy'} <span className={styles.muted}>· {u.discord_id}</span></div>
                      <RoleTags value={u.role} />
                    </div>
                    <span className={styles.muted}>{fmt(u.updated_at)}</span>
                    <button className={styles.btnPrimary} disabled={busy} onClick={() => addWorker(u.discord_id)}>
                      <FontAwesomeIcon icon={faUserPlus} /> Dodaj
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className={styles.manualRow}>
              <input className={styles.input} placeholder="albo wpisz Discord ID, np. 1464343590586290287" value={newId}
                onChange={e => setNewId(e.target.value.replace(/\D/g, ''))} />
              <button className={styles.btn} disabled={busy || newId.length < 15} onClick={() => addWorker(newId)}>
                <FontAwesomeIcon icon={faUserPlus} /> Dodaj po ID
              </button>
            </div>
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}><FontAwesomeIcon icon={faUsers} /> Wyniki</h2>
            {data.truncated && <p className={styles.hint}>Pokazano tylko 50 000 ostatnich akcji. Wybierz krótszy okres, żeby policzyć wszystko.</p>}
            {!data.workers.length ? (
              <p className={styles.empty}>Nie ma jeszcze pracowników. Dodaj kogoś wyżej.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th />
                      <th>Pracownik</th>
                      <th className={styles.num}>Skopiowane</th>
                      <th className={styles.num}>Otwarte</th>
                      <th className={styles.num}>Razem</th>
                      <th className={styles.num}>Produkty</th>
                      <th>Ostatnio</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.workers.map(w => (
                      <Fragment key={w.discord_id}>
                        <tr className={styles.row} onClick={() => toggleOpen(w.discord_id)}>
                          <td className={styles.chev}><FontAwesomeIcon icon={open === w.discord_id ? faChevronDown : faChevronRight} /></td>
                          <td>
                            <div className={styles.person}>
                              {w.image ? <img src={w.image} alt="" className={styles.avatar} /> : <span className={styles.avatarFallback}>{(w.name || '?')[0]}</span>}
                              <div>
                                <div className={styles.name}>{w.name || 'bez nazwy'}</div>
                                <div className={styles.muted}>{w.discord_id}</div>
                                <RoleTags value={w.role} />
                              </div>
                            </div>
                          </td>
                          <td className={styles.num}>{w.copies}</td>
                          <td className={styles.num}>{w.opens}</td>
                          <td className={`${styles.num} ${styles.strong}`}>{w.total}</td>
                          <td className={styles.num}>{w.uniqueProducts}</td>
                          <td className={styles.muted}>{fmt(w.last)}</td>
                          <td><span className={w.active ? styles.badgeOn : styles.badgeOff}>{w.active ? 'Liczony' : 'Wstrzymany'}</span></td>
                          <td className={styles.actions} onClick={e => e.stopPropagation()}>
                            <button className={styles.iconBtn} title={w.active ? 'Wstrzymaj liczenie' : 'Wznów liczenie'} disabled={busy}
                              onClick={() => call('PATCH', { discordId: w.discord_id, active: !w.active })}>
                              <FontAwesomeIcon icon={w.active ? faPause : faPlay} />
                            </button>
                            <button className={`${styles.iconBtn} ${styles.danger}`} title="Usuń pracownika (historia zostaje)" disabled={busy}
                              onClick={() => confirm(`Usunąć ${w.name || w.discord_id} z pracowników? Jego dotychczasowe akcje zostaną w bazie.`) && call('DELETE', null, `?discordId=${w.discord_id}`)}>
                              <FontAwesomeIcon icon={faTrash} />
                            </button>
                          </td>
                        </tr>
                        {open === w.discord_id && (
                          <tr className={styles.detailRow}>
                            <td colSpan={9}>
                              <WorkerDetail worker={w} events={recent[w.discord_id]} copy={copy} copied={copied}
                                csvUrl={`${csvUrl}&discordId=${w.discord_id}`} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {loading && !data && !needsSetup && <div className={styles.loading}><div className={styles.spinner} /> Ładowanie…</div>}
    </div>
  );
}

function RoleTags({ value }) {
  const labels = roleLabels(value);
  if (!labels.length) return null;
  return <div className={styles.roleTags}>{labels.map(l => <span key={l} className={styles.roleTag}>{l}</span>)}</div>;
}

function Stat({ label, value, icon }) {
  return (
    <div className={styles.stat}>
      <div className={styles.statIcon}><FontAwesomeIcon icon={icon} /></div>
      <div>
        <div className={styles.statValue}>{value}</div>
        <div className={styles.statLabel}>{label}</div>
      </div>
    </div>
  );
}

function WorkerDetail({ worker, events, copy, copied, csvUrl }) {
  return (
    <div className={styles.detail}>
      <div className={styles.detailHead}>
        <h3>Produkty, które wysyłał ({worker.products.length})</h3>
        <a href={csvUrl} className={styles.btn}><FontAwesomeIcon icon={faDownload} /> CSV tego pracownika</a>
      </div>
      <p className={styles.hint}>Porównaj <b>Item ID</b> z zamówieniami na Weidian, żeby sprawdzić, co z tych linków się sprzedało.</p>
      {!worker.products.length ? <p className={styles.empty}>Brak akcji w tym okresie.</p> : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Produkt</th><th>Item ID</th><th className={styles.num}>Razem</th><th className={styles.num}>Kopie</th><th className={styles.num}>Otwarcia</th><th>Agenci</th><th>Ostatnio</th></tr>
            </thead>
            <tbody>
              {worker.products.map((p, i) => (
                <tr key={i}>
                  <td>
                    <div className={styles.name}>{p.product_name || 'Produkt bez nazwy'}</div>
                    {p.source_link && <a href={p.source_link} target="_blank" rel="noopener noreferrer" className={styles.link}>otwórz na Weidian <FontAwesomeIcon icon={faArrowUpRightFromSquare} /></a>}
                  </td>
                  <td>
                    {p.item_id ? (
                      <button className={styles.idBtn} onClick={() => copy(p.item_id, `id${i}`)} title="Kopiuj Item ID">
                        {p.item_id} <FontAwesomeIcon icon={copied === `id${i}` ? faCheck : faCopy} />
                      </button>
                    ) : '—'}
                  </td>
                  <td className={`${styles.num} ${styles.strong}`}>{p.count}</td>
                  <td className={styles.num}>{p.copies}</td>
                  <td className={styles.num}>{p.opens}</td>
                  <td className={styles.muted}>{p.agents.join(', ') || '—'}</td>
                  <td className={styles.muted}>{fmt(p.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className={styles.recentTitle}>Ostatnie akcje</h3>
      {!events ? <p className={styles.muted}>Ładowanie…</p> : !events.length ? <p className={styles.empty}>Brak.</p> : (
        <ul className={styles.timeline}>
          {events.map(e => (
            <li key={e.id}>
              <span className={styles.muted}>{fmt(e.created_at)}</span>
              <span className={e.action === 'copy' ? styles.badgeCopy : styles.badgeOpen}>{e.action === 'copy' ? 'Skopiował' : 'Otworzył'}</span>
              <span className={styles.name}>{e.product_name || e.item_id || 'link'}</span>
              <span className={styles.muted}>{e.agent || ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
