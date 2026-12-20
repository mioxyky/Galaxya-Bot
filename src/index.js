import './env.js';
import { Client, GatewayIntentBits, Events } from 'discord.js';
import { registerOnStartup } from './register.js';
import { registerFeatures } from './features.js';
import { info, error as logError } from './logger.js';

// Vérifie la configuration avant de démarrer le bot.
if (!process.env.DISCORD_TOKEN) {
  logError('Renseigne DISCORD_TOKEN dans .env.');
  process.exit(1);
}

// Configure les événements Discord et la présence inactive du bot.
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  presence: { status: 'idle', activities: [] }
});

// Enregistre les commandes une fois la connexion établie.
client.once(Events.ClientReady, async ready => {
  info('Bot connecté en tant que ' + ready.user.tag + '.');
  await registerOnStartup(ready).catch(error => logError('Enregistrement automatique impossible.', error));
});

await registerFeatures(client);

// Connecte le bot à Discord avec le token configuré.
await client.login(process.env.DISCORD_TOKEN);
