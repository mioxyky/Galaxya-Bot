import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Events, MessageFlags } from 'discord.js';
import { joinVoiceChannel, createAudioPlayer, createAudioResource, entersState, VoiceConnectionStatus, AudioPlayerStatus } from '@discordjs/voice';
import { info, error as logError, userName, guildName, channelName } from './logger.js';

// Mémorise la lecture active sur chaque serveur.
const sessions = new Map();
const directory = () => resolve(process.env.SOUND_DIRECTORY || 'sound');

// Liste les MP3 du dossier correspondant à Music ou Soundboard.
export async function listSounds(type) {
  const folder = type === 'music' ? 'music' : type === 'soundboard' ? 'soundboards' : null;
  if (!folder) return [];
  const soundDirectory = join(directory(), folder);
  try {
    const entries = await readdir(soundDirectory, { withFileTypes: true });
    return entries.filter(entry => entry.isFile() && /\.mp3$/i.test(entry.name))
      .map(entry => ({ name: entry.name.slice(0, -4), file: join(soundDirectory, entry.name) }))
      .filter(sound => sound.name.length > 0 && sound.name.length <= 100)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

// Arrête le lecteur et libère la connexion vocale.
function stopSession(guildId, session) {
  if (sessions.get(guildId) !== session) return;
  sessions.delete(guildId);
  session.player?.stop(true);
  if (session.connection && session.connection.state.status !== VoiceConnectionStatus.Destroyed) {
    session.connection.destroy();
  }
}

// Nettoie la lecture si le bot est déconnecté du vocal.
export function handleAudioVoiceUpdate(before, after) {
  if (after.id !== after.client.user?.id || !before.channelId || after.channelId) return;
  const session = sessions.get(after.guild.id);
  if (session) {
    stopSession(after.guild.id, session);
    info('Lecture arrêtée après déconnexion sur « ' + guildName(after.guild) + ' ».');
  }
}

// Repère les interactions qui concernent les commandes audio.
export function isAudioInteraction(interaction) {
  return (interaction.isAutocomplete() && interaction.commandName === 'play') ||
    (interaction.isChatInputCommand() && (interaction.commandName === 'stop' ||
      (interaction.commandName === 'play' && interaction.options.getString('son') !== null)));
}

// Gère la recherche de sons, le lancement et l’arrêt de la lecture.
export async function handleAudio(interaction) {
  // Propose les noms de fichiers pendant la saisie de /play.
  if (interaction.isAutocomplete()) {
    try {
      const focused = interaction.options.getFocused(true);
      if (focused.name !== 'son') return await interaction.respond([]);
      const query = String(focused.value).toLocaleLowerCase('fr');
      const type = interaction.options.getString('type');
      const sounds = await listSounds(type);
      await interaction.respond(sounds.filter(sound => sound.name.toLocaleLowerCase('fr').includes(query))
        .slice(0, 25).map(sound => ({ name: sound.name, value: sound.name })));
    } catch (error) { logError('Liste des sons indisponible.', error); }
    return;
  }
  const reply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!interaction.inGuild()) return await reply('Commande disponible sur un serveur.');
  const guild = interaction.guild;
  const id = guild.id;
  try {
    // La commande /stop termine la lecture et déconnecte le bot.
    if (interaction.commandName === 'stop') {
      const session = sessions.get(id);
      if (!session) return await reply('Aucun son en cours.');
      stopSession(id, session);
      info('Lecture arrêtée par ' + userName(interaction.user) + ' sur « ' + guildName(guild) + ' ».');
      return await reply('Son arrêté, je quitte le vocal.');
    }
    // Le bot rejoint le vocal du membre qui lance /play.
    const channel = interaction.member.voice?.channel;
    if (!channel) return await reply('Rejoins un vocal avant de lancer un son.');
    const type = interaction.options.getString('type', true);
    const sound = (await listSounds(type)).find(item => item.name === interaction.options.getString('son', true));
    if (!sound) return await reply('Son introuvable. Choisis un MP3 proposé dans /play.');
    if (sessions.has(id)) return await reply('Une lecture est déjà en cours.');
    if (!channel.permissionsFor(guild.members.me)?.has(['Connect', 'Speak'])) {
      return await reply('Il me faut les permissions Connexion et Parler.');
    }
    // Réserve la lecture pour éviter deux connexions simultanées sur le serveur.
    const session = {};
    sessions.set(id, session);
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      if (sessions.get(id) !== session) return await interaction.editReply('Lecture arrêtée.');
      const connection = session.connection = joinVoiceChannel({
        channelId: channel.id, guildId: id, adapterCreator: guild.voiceAdapterCreator, selfDeaf: true
      });
      connection.on('error', error => { logError('Connexion vocale interrompue.', error); stopSession(id, session); });
      connection.on(VoiceConnectionStatus.Destroyed, () => stopSession(id, session));
      await entersState(connection, VoiceConnectionStatus.Ready, 20000);
      if (sessions.get(id) !== session) return await interaction.editReply('Lecture arrêtée.');
      // Prépare le lecteur et recrée une ressource à chaque répétition.
      const player = session.player = createAudioPlayer();
      const repeat = () => {
        if (sessions.get(id) !== session) return;
        try { player.play(createAudioResource(sound.file)); }
        catch (error) { logError('Lecture audio impossible.', error); stopSession(id, session); }
      };
      // À la fin du fichier, les soundboards repartent et la musique s’arrête.
      player.on(AudioPlayerStatus.Idle, () => {
        if (sessions.get(id) !== session) return;
        if (type === 'soundboard') {
          repeat();
        } else {
          stopSession(id, session);
          info('Musique terminée sur « ' + guildName(guild) + ' ».');
        }
      });
      player.on('error', error => { logError('Lecture audio interrompue.', error); stopSession(id, session); });
      connection.subscribe(player);
      repeat();
      info('Lecture de « ' + sound.name + ' » lancée par ' + userName(interaction.user) +
        ' dans « ' + channelName(guild, channel.id) + ' » sur « ' + guildName(guild) + ' ».');
      await interaction.editReply((type === 'soundboard' ? 'Lecture en boucle de ' : 'Lecture de ') + sound.name + '. Utilise /stop pour arrêter.');
    } catch (error) {
      stopSession(id, session);
      logError('Démarrage audio impossible.', error);
      if (interaction.deferred) await interaction.editReply('Lecture impossible ou arrêtée.');
      else if (!interaction.replied) await reply('Impossible de démarrer la lecture.');
    }
  } catch (error) { logError('Commande audio impossible.', error); }
}

// Branche les commandes audio et les déconnexions vocales.
export function registerAudioEvents(client) {
  client.on(Events.VoiceStateUpdate, handleAudioVoiceUpdate);
  client.on(Events.InteractionCreate, interaction => {
    if (!isAudioInteraction(interaction)) return;
    handleAudio(interaction).catch(error => logError('Commande audio impossible.', error));
  });
}
