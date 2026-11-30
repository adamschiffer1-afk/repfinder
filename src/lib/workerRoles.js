// What a worker does (chosen on /pracownik before logging in). Shared by the page,
// the API and the admin panel.
export const WORKER_ROLES = [
  { value: 'clients', label: 'Pozyskiwanie klientów na strony internetowe' },
  { value: 'kakobuy', label: 'Załatwianie osób, które zamawiają na KakoBuy' },
  { value: 'links', label: 'Wysyłanie linków' },
];

export const roleLabel = (value) => WORKER_ROLES.find(r => r.value === value)?.label || '';
export const isWorkerRole = (value) => WORKER_ROLES.some(r => r.value === value);
