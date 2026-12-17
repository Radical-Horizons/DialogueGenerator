/**
 * Garde des ports de dev : qui écoute vraiment sur un port, et est-ce bien nous ?
 *
 * Vécu le 2026-12-17 : sous Windows, `netstat` attribue un socket à son processus
 * créateur même après sa mort ; un enfant `multiprocessing` qui a hérité du handle
 * le garde ouvert. `killPort` sautait ce PID mort, le nouveau backend démarrait
 * à côté, et `/health` répondait depuis l'ancienne API (celle d'un autre checkout,
 * sans les scènes de l'utilisateur).
 */
const { exec } = require('child_process');
const { promisify } = require('util');

const execAsync = promisify(exec);

/** Processus qu'on s'autorise à tuer quand ils héritent du socket d'un parent mort. */
const ORPHAN_HOLDER_NAME = /^(python|pythonw|node|uvicorn)(\.exe)?$/i;

/**
 * PIDs en écoute TCP sur exactement `port` dans une sortie `netstat -ano`.
 * @param {string} stdout
 * @param {number} port
 * @returns {Set<number>}
 */
function parseWindowsListeners(stdout, port) {
  const pids = new Set();
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const parts = raw.trim().split(/\s+/);
    if (parts.length < 5 || parts[0].toUpperCase() !== 'TCP') continue;
    if (!/LISTEN/i.test(parts[3])) continue;
    const local = parts[1];
    if (local.slice(local.lastIndexOf(':') + 1) !== String(port)) continue;
    const pid = parseInt(parts[parts.length - 1], 10);
    if (Number.isInteger(pid) && pid > 0) pids.add(pid);
  }
  return pids;
}

/**
 * Table des processus à partir de lignes « pid ppid nom ».
 * @param {string} stdout
 * @returns {Map<number, {ppid: number, name: string}>}
 */
function parseProcessTable(stdout) {
  const table = new Map();
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const match = raw.trim().match(/^(\d+)\s+(\d+)\s*(.*)$/);
    if (!match) continue;
    table.set(parseInt(match[1], 10), {
      ppid: parseInt(match[2], 10),
      name: (match[3] || '').trim(),
    });
  }
  return table;
}

/**
 * `rootPid` et tous ses descendants présents dans la table.
 * @param {number} rootPid
 * @param {Map<number, {ppid: number}>} table
 * @returns {Set<number>}
 */
function descendantsOf(rootPid, table) {
  const result = new Set([rootPid]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [pid, info] of table) {
      if (!result.has(pid) && result.has(info.ppid)) {
        result.add(pid);
        grew = true;
      }
    }
  }
  return result;
}

/**
 * PIDs à tuer pour libérer un port : les écouteurs vivants, et pour un écouteur
 * mort, ses enfants Python/Node (qui ont hérité du socket).
 * @param {Iterable<number>} listenerPids
 * @param {Map<number, {ppid: number, name: string}>} table
 * @returns {number[]}
 */
function planPortCleanup(listenerPids, table) {
  const targets = new Set();
  for (const pid of listenerPids) {
    if (table.has(pid)) {
      targets.add(pid);
      continue;
    }
    for (const [child, info] of table) {
      if (info.ppid === pid && ORPHAN_HOLDER_NAME.test(info.name)) {
        targets.add(child);
      }
    }
  }
  return [...targets];
}

/**
 * Écouteurs qui n'appartiennent pas à l'arbre lancé par nous.
 * @param {Iterable<number>} listenerPids
 * @param {number} ownRootPid
 * @param {Map<number, {ppid: number}>} table
 * @returns {number[]}
 */
function foreignListeners(listenerPids, ownRootPid, table) {
  const own = descendantsOf(ownRootPid, table);
  return [...listenerPids].filter((pid) => !own.has(pid));
}

async function getListeningPids(port) {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execAsync('netstat -ano -p TCP');
      return parseWindowsListeners(stdout, port);
    } catch {
      return new Set();
    }
  }
  try {
    const { stdout } = await execAsync(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t`);
    return new Set(
      stdout.split(/\s+/).map((p) => parseInt(p, 10)).filter((p) => Number.isInteger(p) && p > 0)
    );
  } catch {
    return new Set();
  }
}

async function getProcessTable() {
  const command =
    process.platform === 'win32'
      ? 'powershell -NoProfile -NonInteractive -Command "Get-CimInstance Win32_Process | ForEach-Object { \\"$($_.ProcessId) $($_.ParentProcessId) $($_.Name)\\" }"'
      : 'ps -A -o pid=,ppid=,comm=';
  const { stdout } = await execAsync(command, { maxBuffer: 16 * 1024 * 1024 });
  return parseProcessTable(stdout);
}

/**
 * Échoue si un processus hors de notre arbre écoute sur `port`.
 * @param {number} port
 * @param {number} ownRootPid PID du processus lancé par dev.js
 * @param {string} label « backend » ou « frontend », pour le message
 */
async function assertOwnListener(port, ownRootPid, label) {
  const listeners = await getListeningPids(port);
  if (listeners.size === 0) return;
  const table = await getProcessTable();
  const foreign = foreignListeners(listeners, ownRootPid, table);
  if (foreign.length === 0) return;
  const details = foreign
    .map((pid) => (table.has(pid) ? `${pid} (${table.get(pid).name})` : `${pid} (mort, socket hérité par un enfant)`))
    .join(', ');
  throw new Error(
    `Le port ${port} est aussi tenu par un processus étranger au ${label} lancé : ${details}. ` +
      `Les requêtes peuvent partir vers une autre instance (autre checkout). ` +
      `Lancer \`npm run dev:stop\` puis \`npm run dev:check -- --clean\`, ou arrêter ces PID.`
  );
}

module.exports = {
  parseWindowsListeners,
  parseProcessTable,
  descendantsOf,
  planPortCleanup,
  foreignListeners,
  getListeningPids,
  getProcessTable,
  assertOwnListener,
};
