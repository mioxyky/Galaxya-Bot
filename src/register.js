import { Routes } from 'discord.js';
import { commands } from './command.js';
import { info, warn, error as logError } from './logger.js';

// Traduit les erreurs courantes d’enregistrement en indications utiles.
function explanation(error) {
  if (error.code === 50001) return 'Accès refusé. Vérifie que le bot est installé sur ce serveur avec applications.commands.';
  if (error.code === 50013) return 'Permissions insuffisantes pour enregistrer les commandes.';
  if (error.status === 401) return 'Token du bot refusé par Discord.';
  if (error.code === 10004) return 'Serveur Discord introuvable.';
  return error.message || 'Erreur Discord inconnue.';
}

// Un POST du même nom met à jour la commande existante sans effacer les autres.
export async function registerCommands(rest, applicationId, guildId, guildName) {
  let success = true;
  for (const command of commands) {
    try {
      await rest.post(Routes.applicationGuildCommands(applicationId, guildId), {
        body: command.toJSON()
      });
    } catch (error) {
      success = false;
      logError('Enregistrement de /' + command.name + ' impossible sur « ' + guildName + ' » (' +
        (error.code ?? error.status ?? 'sans code') + ').', explanation(error));
    }
  }
  // Retire uniquement les anciennes commandes de partie de cette application.
  try {
    const existing = await rest.get(Routes.applicationGuildCommands(applicationId, guildId));
    for (const command of existing) {
      if (command.type !== 1 || !['playstart', 'playstop'].includes(command.name)) continue;
      await rest.delete(Routes.applicationGuildCommand(applicationId, guildId, command.id));
      info('Ancienne commande /' + command.name + ' supprimée sur « ' + guildName + ' ».');
    }
  } catch (error) {
    success = false;
    logError('Suppression des anciennes commandes impossible sur « ' + guildName + ' ».', explanation(error));
  }
  if (success) info('Commandes slash enregistrées sur « ' + guildName + ' ».');
  return success;
}

// Choisit les serveurs et l’application à utiliser au démarrage.
export async function registerOnStartup(client) {
  const applicationId = client.application?.id ?? client.user.id;
  const configuredApp = process.env.DISCORD_CLIENT_ID?.trim();
  if (configuredApp && configuredApp !== applicationId) {
    warn('DISCORD_CLIENT_ID ne correspond pas au bot connecté. L’identifiant de la connexion est utilisé.');
  }
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  const guilds = guildId
    ? [client.guilds.cache.get(guildId)].filter(Boolean)
    : [...client.guilds.cache.values()];
  if (!guilds.length) {
    warn(guildId
      ? 'Serveur configuré introuvable. Vérifie DISCORD_GUILD_ID et ajoute le bot à ce serveur.'
      : 'Aucun serveur disponible pour enregistrer les commandes.');
    return false;
  }
  let success = true;
  for (const guild of guilds) {
    if (!guild.available) {
      warn('Serveur « ' + guild.name + ' » indisponible. Enregistrement ignoré pour le moment.');
      success = false;
      continue;
    }
    if (!await registerCommands(client.rest, applicationId, guild.id, guild.name)) success = false;
  }
  return success;
}
