import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';

const directory = () => resolve('data');
const file = () => resolve(directory(), 'parties.json');

// Charge les parties sauvegardées ou renvoie un état vide au premier démarrage.
export async function load() {
  try {
    return JSON.parse(await readFile(file(), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

// Toutes les écritures passent par cette file pour éviter les fichiers concurrents.
let writes = Promise.resolve();
// Écrit une copie de l’état sur disque.
export function save(state) {
  const snapshot = JSON.stringify(state, null, 2);
  const operation = writes.catch(() => {}).then(async () => {
    await mkdir(directory(), { recursive: true });
    await writeFile(file() + '.tmp', snapshot);
    await rename(file() + '.tmp', file());
  });
  writes = operation;
  return operation;
}
