import './env.js';
import { REST } from 'discord.js';
import { registerCommands } from './register.js';
import { error as logError } from './logger.js';

// Permet d’enregistrer les commandes manuellement si nécessaire.
const { DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !DISCORD_CLIENT_ID || !DISCORD_GUILD_ID) {
  logError('Pour le déploiement manuel, renseigne les trois variables Discord.');
  process.exitCode = 1;
} else {
  const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
  if (!await registerCommands(rest, DISCORD_CLIENT_ID, DISCORD_GUILD_ID, 'serveur configuré')) {
    process.exitCode = 1;
  }
}
