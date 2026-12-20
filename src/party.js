import { save } from './store.js';
import { info, error as logError, userName, guildName, channelName } from './logger.js';
import { PARTY_STATUS, setPartyStatus, getPartyStatus } from './status.js';

// Durée de validité d’un message sans partie active, en millisecondes.
export const MESSAGE_LIFETIME = 120000;

// Adapte les anciennes données au format qui gère plusieurs vocaux.
export function migrateState(old) {
  if (old.version === 2) return old;
  const guilds = {};
  for (const [guildId, party] of Object.entries(old)) {
    if (!party || typeof party !== 'object') continue;
    const parties = {};
    if (party.channelId) parties[party.channelId] = { ...party, active: true };
    else if (party.owned?.length) parties.legacy = { ...party, active: false };
    guilds[guildId] = { parties, messages: {} };
  }
  return { version: 2, guilds };
}

// Gère les parties, les micros et les messages pour chaque serveur.
export class PartyManager {
  constructor(state, persist = save, now = Date.now) {
    this.state = migrateState(state);
    this.persist = persist;
    this.now = now;
    this.queues = new Map();
  }

  // Exécute les actions dans l’ordre pour éviter les conflits sur un serveur.
  run(guildId, task) {
    const previous = this.queues.get(guildId) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(task);
    this.queues.set(guildId, current);
    current.finally(() => {
      if (this.queues.get(guildId) === current) this.queues.delete(guildId);
    }).catch(() => {});
    return current;
  }

  // Crée les données du serveur si elles n’existent pas encore.
  guild(id) {
    return this.state.guilds[id] ??= { parties: {}, messages: {} };
  }

  active(guildId, channelId) {
    return Boolean(this.state.guilds[guildId]?.parties[channelId]?.active);
  }

  // Enregistre un message et sa date d’expiration éventuelle.
  async registerMessage(guildId, messageId, textId, voiceId, discordGuild) {
    const guild = this.guild(guildId);
    guild.messages[messageId] = {
      textId, voiceId, expiresAt: this.active(guildId, voiceId) ? null : this.now() + MESSAGE_LIFETIME
    };
    await this.persist(this.state);
    info('Message de partie créé pour « ' + channelName(discordGuild, voiceId) + ' » sur « ' + guildName(discordGuild) + ' ».');
  }

  // Suspend ou réinitialise le délai des messages associés au vocal.
  async updateMessages(guildId, voiceId, active) {
    for (const message of Object.values(this.guild(guildId).messages)) {
      if (message.voiceId === voiceId && (message.expiresAt === null || message.expiresAt > this.now())) {
        message.expiresAt = active ? null : this.now() + MESSAGE_LIFETIME;
      }
    }
  }

  // Vérifie qu’un bouton appartient à un message encore valide.
  messageValid(guildId, messageId, voiceId) {
    const message = this.state.guilds[guildId]?.messages[messageId];
    return Boolean(message && message.voiceId === voiceId &&
      (message.expiresAt === null || message.expiresAt > this.now()));
  }

  // Lance une partie dans un vocal et sauvegarde son statut précédent.
  async start(guild, channelId, actor) {
    const data = this.guild(guild.id);
    const existing = data.parties[channelId];
    if (existing?.active) throw new Error('Une partie est déjà active dans ce vocal.');
    const party = data.parties[channelId] = {
      active: true, channelId, owned: existing?.owned ?? []
    };
    await this.updateMessages(guild.id, channelId, true);
    await this.persist(this.state);
    info('Partie lancée par ' + userName(actor) + ' dans « ' + channelName(guild, channelId) + ' » sur « ' + guildName(guild) + ' ».');
    await this.reconcile(guild);
    try {
      party.previousStatus = await getPartyStatus(guild, channelId);
      party.statusSet = true;
      await this.persist(this.state);
      try {
        await setPartyStatus(guild, channelId, PARTY_STATUS);
        info('Statut de partie affiché dans « ' + channelName(guild, channelId) + ' ».');
      } catch (error) {
        party.statusSet = false;
        await this.persist(this.state);
        throw error;
      }
      return true;
    } catch (error) {
      logError('Statut vocal indisponible pour « ' + channelName(guild, channelId) + ' ».', error);
      return false;
    }
  }

  // Termine la partie, restaure le statut et relance le délai des messages.
  async stop(guild, channelId, actor) {
    const data = this.guild(guild.id);
    const party = data.parties[channelId];
    if (!party?.active) throw new Error('Aucune partie active dans ce vocal.');
    let restored = true;
    if (party.statusSet) {
      try {
        if (!Object.hasOwn(party, 'previousStatus')) throw new Error('Ancien statut inconnu.');
        if (await getPartyStatus(guild, channelId) === PARTY_STATUS) {
          await setPartyStatus(guild, channelId, party.previousStatus);
          info('Ancien statut restauré dans « ' + channelName(guild, channelId) + ' ».');
        }
      } catch (error) {
        logError('Restauration du statut impossible pour « ' + channelName(guild, channelId) + ' ».', error);
        restored = false;
      }
    }
    party.active = false;
    info('Partie terminée par ' + userName(actor) + ' dans « ' + channelName(guild, channelId) + ' » sur « ' + guildName(guild) + ' ».');
    await this.updateMessages(guild.id, channelId, false);
    await this.persist(this.state);
    await this.reconcile(guild);
    return restored;
  }

  // Synchronise les mutes du bot avec les membres présents dans les vocaux.
  async reconcile(guild) {
    const data = this.state.guilds[guild.id];
    if (!data) return;
    let changed = false;
    // Libérer d’abord les anciens mutes, puis appliquer ceux du vocal d’arrivée.
    for (const [key, party] of Object.entries(data.parties)) {
      for (const id of [...party.owned]) {
        const voice = guild.voiceStates.cache.get(id);
        if (!voice?.channelId || !voice.member) continue;
        if (party.active && voice.channelId === party.channelId) continue;
        try {
          if (voice.serverMute) {
            await voice.setMute(false, 'Fin du mute de partie');
            info('Micro réactivé pour ' + userName(voice.member.user) + ' sur « ' + guildName(guild) + ' ».');
          }
          party.owned = party.owned.filter(value => value !== id);
          changed = true;
        } catch (error) {
          logError('Réactivation du micro impossible pour ' + userName(voice.member.user) + '.', error);
        }
      }
      if (!party.active && !party.owned.length) {
        delete data.parties[key];
        changed = true;
      }
    }
    if (changed) await this.persist(this.state);
    // Coupe le micro des membres qui viennent d’arriver dans un vocal actif.
    for (const voice of guild.voiceStates.cache.values()) {
      if (!voice.channelId || !voice.member || voice.member.user.bot) continue;
      const party = data.parties[voice.channelId];
      if (!party?.active || voice.serverMute) continue;
      const id = voice.id;
      // Ne pas revendiquer un mute encore suivi par un autre vocal.
      if (Object.values(data.parties).some(other => other !== party && other.owned.includes(id))) continue;
      const owned = party.owned.includes(id);
      try {
        if (!owned) {
          party.owned.push(id);
          await this.persist(this.state);
        }
        try {
          await voice.setMute(true, 'Partie Discord');
          info('Micro coupé pour ' + userName(voice.member.user) + ' dans « ' + channelName(guild, voice.channelId) + ' » sur « ' + guildName(guild) + ' ».');
        } catch (error) {
          if (!owned) {
            party.owned = party.owned.filter(value => value !== id);
            await this.persist(this.state);
          }
          throw error;
        }
      } catch (error) {
        logError('Mute impossible pour ' + userName(voice.member.user) + '.', error);
      }
    }
  }

  // Traite les messages dont le délai est écoulé.
  async expireMessages(guildId, deleteMessage, discordGuild) {
    const data = this.state.guilds[guildId];
    if (!data) return;
    let changed = false;
    for (const [id, message] of Object.entries(data.messages)) {
      if (message.expiresAt === null || message.expiresAt > this.now()) continue;
      try {
        await deleteMessage(message.textId, id);
        info('Message expiré modifié pour « ' + channelName(discordGuild, message.voiceId) + ' » sur « ' + guildName(discordGuild) + ' ».');
        delete data.messages[id];
        changed = true;
      } catch (error) {
        // Un message ou salon déjà supprimé ne doit plus être suivi.
        if (error.code === 10008 || error.code === 10003) {
          delete data.messages[id];
          changed = true;
        } else logError('Modification du message de « ' + channelName(discordGuild, message.voiceId) + ' » impossible.', error);
      }
    }
    if (changed) await this.persist(this.state);
  }
}
