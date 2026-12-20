import { REST, Routes } from 'discord.js';
import { commands } from './command.js';

const { DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !DISCORD_CLIENT_ID || !DISCORD_GUILD_ID) {
  console.error('Renseigne les trois variables du fichier .env.');
  process.exit(1);
}
const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
try {
  for (const command of commands) {
    await rest.post(Routes.applicationGuildCommands(DISCORD_CLIENT_ID, DISCORD_GUILD_ID), {
      body: command.toJSON()
    });
    console.log('Commande /' + command.name + ' enregistrée.');
  }
} catch (error) {
  console.error('Échec de l’enregistrement des commandes.', error.message);
  process.exitCode = 1;
}
