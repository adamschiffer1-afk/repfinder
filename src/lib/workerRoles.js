// What a worker does (chosen on /pracownik before logging in). Shared by the page,
// the API and the admin panel. A person can pick several; they are stored as one
// comma-separated text, e.g. "clients,links".
export const WORKER_ROLES = [
  { value: 'clients', label: 'Pozyskiwanie klientów na strony internetowe' },
  { value: 'kakobuy', label: 'Załatwianie osób, które zamawiają na KakoBuy' },
  { value: 'links', label: 'Wysyłanie linków' },
];

const KNOWN = new Set(WORKER_ROLES.map(r => r.value));

/** "clients,links" or ['clients','links'] → ['clients','links'] (known values only, in menu order). */
export function parseRoles(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  const picked = new Set(list.map(v => String(v).trim()).filter(v => KNOWN.has(v)));
  return WORKER_ROLES.map(r => r.value).filter(v => picked.has(v));
}

export const joinRoles = (value) => parseRoles(value).join(',');
export const roleLabels = (value) => parseRoles(value).map(v => WORKER_ROLES.find(r => r.value === v).label);
export const roleLabel = (value) => roleLabels(value).join(', ');
