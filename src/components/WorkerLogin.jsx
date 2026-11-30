'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { signIn, signOut, useSession } from 'next-auth/react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { faCircleCheck, faClock, faArrowRightFromBracket, faBoxOpen, faCheck } from '@fortawesome/free-solid-svg-icons';
import { WORKER_ROLES, joinRoles, parseRoles, roleLabels } from '@/lib/workerRoles';
import styles from '@/styles/WorkerLogin.module.css';

const ROLE_KEY = 'workerRoleChoice'; // remembered across the Discord login redirect ("clients,links")

const readChoice = () => { try { return localStorage.getItem(ROLE_KEY) || ''; } catch { return ''; } };
const saveChoice = (v) => { try { v ? localStorage.setItem(ROLE_KEY, v) : localStorage.removeItem(ROLE_KEY); } catch {} };

/**
 * /pracownik — step 1: what the person wants to do; step 2: Discord login.
 * After login the choice is saved; the admin adds the person in the admin panel.
 * The page only shows whether the account is active, never stats.
 */
export default function WorkerLogin() {
  const { data: session, status } = useSession();
  const [roles, setRoles] = useState([]);       // several can be picked
  const [info, setInfo] = useState(null);        // { request, worker } from the server
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setRoles(parseRoles(readChoice())); }, []);

  const toggleRole = (value) => setRoles(list =>
    parseRoles(list.includes(value) ? list.filter(v => v !== value) : [...list, value]));

  const refresh = useCallback(async () => {
    const res = await fetch('/api/worker-request', { cache: 'no-store' });
    const data = await res.json();
    setInfo(data);
    return data;
  }, []);

  const submit = useCallback(async (list) => {
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/worker-request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roles: parseRoles(list) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Nie udało się zapisać');
      saveChoice('');
      setEditing(false);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }, [refresh]);

  // After the Discord login: save the account (for the admin's list) and the choice made before logging in.
  useEffect(() => {
    if (status !== 'authenticated' || !session?.user?.discordId) return;
    fetch('/api/auth/save-user', { method: 'POST' }).catch(() => {});
    refresh().then(data => {
      const pending = readChoice();
      if (pending && joinRoles(pending) !== joinRoles(data?.request?.role)) submit(parseRoles(pending));
    }).catch(() => setInfo({ request: null, worker: false }));
  }, [status, session?.user?.discordId, refresh, submit]);

  const goToLogin = () => {
    saveChoice(joinRoles(roles));
    signIn('discord', { callbackUrl: '/pracownik' });
  };

  const roleForm = (buttonLabel, onSubmit, withDiscord) => (
    <>
      <p className={styles.question}>Czym chcesz się zajmować?</p>
      <p className={styles.subQuestion}>Możesz zaznaczyć kilka.</p>
      <div className={styles.roles} role="group" aria-label="Czym chcesz się zajmować?">
        {WORKER_ROLES.map((r, i) => (
          <button key={r.value} type="button" role="checkbox" aria-checked={roles.includes(r.value)}
            className={`${styles.role} ${roles.includes(r.value) ? styles.roleActive : ''}`}
            onClick={() => toggleRole(r.value)}>
            <span className={styles.roleNum}>{roles.includes(r.value) ? <FontAwesomeIcon icon={faCheck} /> : i + 1}</span>
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      <p className={styles.note}>Zarobki zostaną przekazane na DM na Discordzie.</p>
      {error && <p className={styles.error}>{error}</p>}
      <button className={styles.discordBtn} disabled={!roles.length || saving} onClick={onSubmit}>
        {withDiscord && <FontAwesomeIcon icon={faDiscord} />} {saving ? 'Zapisywanie…' : buttonLabel}
      </button>
    </>
  );

  const loggedInWithDiscord = status === 'authenticated' && session?.user?.discordId;

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo}>RepFinder</div>
        <h1 className={styles.title}>Panel pracownika</h1>

        {status === 'loading' && <p className={styles.text}>Ładowanie…</p>}

        {/* Step 1 → 2: choice, then Discord login */}
        {status === 'unauthenticated' && roleForm('Przejdź do logowania', goToLogin, true)}

        {status === 'authenticated' && !session?.user?.discordId && (
          <>
            <div className={`${styles.status} ${styles.warn}`}>
              <FontAwesomeIcon icon={faClock} />
              <span>Jesteś zalogowany innym kontem niż Discord. Wyloguj się i zaloguj przez Discorda.</span>
            </div>
            <button className={styles.ghostBtn} onClick={() => signOut({ callbackUrl: '/pracownik' })}>
              <FontAwesomeIcon icon={faArrowRightFromBracket} /> Wyloguj
            </button>
          </>
        )}

        {loggedInWithDiscord && (
          <>
            <div className={styles.user}>
              {session.user.image ? <img src={session.user.image} alt="" className={styles.avatar} /> : null}
              <div>
                <div className={styles.userLabel}>Zalogowano jako</div>
                <div className={styles.userName}>{session.user.name}</div>
              </div>
            </div>

            {!info ? <p className={styles.text}>Sprawdzanie konta…</p>
              : (!info.request || editing) ? roleForm('Zapisz', () => submit(roles), false)
              : (
                <>
                  <div className={styles.chosen}>
                    <span className={styles.chosenLabel}>{roleLabels(info.request.role).length > 1 ? 'Wybrane zajęcia' : 'Wybrane zajęcie'}</span>
                    <ul className={styles.chosenList}>
                      {roleLabels(info.request.role).map(l => <li key={l}>{l}</li>)}
                    </ul>
                    {!info.worker && (
                      <button className={styles.changeBtn} onClick={() => { setRoles(parseRoles(info.request.role)); setEditing(true); }}>Zmień</button>
                    )}
                  </div>
                  {info.worker ? (
                    <div className={`${styles.status} ${styles.ok}`}>
                      <FontAwesomeIcon icon={faCircleCheck} />
                      <span>Konto pracownika jest aktywne. Kopiuj i wysyłaj linki do produktów jak zwykle, z tej przeglądarki.</span>
                    </div>
                  ) : (
                    <div className={`${styles.status} ${styles.warn}`}>
                      <FontAwesomeIcon icon={faClock} />
                      <span>Zgłoszenie wysłane. Czekasz na aktywację przez administratora.</span>
                    </div>
                  )}
                  <p className={styles.note}>Zarobki zostaną przekazane na DM na Discordzie.</p>
                  <div className={styles.actions}>
                    <Link href="/products" className={styles.primaryBtn}><FontAwesomeIcon icon={faBoxOpen} /> Przejdź do produktów</Link>
                    <button className={styles.ghostBtn} onClick={() => signOut({ callbackUrl: '/pracownik' })}>
                      <FontAwesomeIcon icon={faArrowRightFromBracket} /> Wyloguj
                    </button>
                  </div>
                </>
              )}
          </>
        )}
      </div>
    </main>
  );
}
