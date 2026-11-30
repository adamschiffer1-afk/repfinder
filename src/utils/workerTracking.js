// Worker link tracking (browser side).
// Asks the server once per page load whether the logged-in user is a worker; only then
// are copy / open events of agent links sent. Normal visitors send nothing.

let workerStatus = null;

function isWorker() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (!workerStatus) {
    workerStatus = fetch('/api/worker-events', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { worker: false }))
      .then(d => Boolean(d.worker))
      .catch(() => false);
  }
  return workerStatus;
}

/**
 * @param {'copy'|'open'} action
 * @param {{ productId?, productName?, sourceLink?, agent?, agentLink? }} info
 */
export function trackWorkerLink(action, info = {}) {
  isWorker().then(worker => {
    if (!worker) return;
    fetch('/api/worker-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      keepalive: true, // still sent when the click opens a new tab / leaves the page
      body: JSON.stringify({ action, ...info, path: window.location.pathname }),
    }).catch(() => {});
  });
}
