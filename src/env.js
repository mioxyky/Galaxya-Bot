import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Les variables fournies par le panel restent prioritaires.
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
