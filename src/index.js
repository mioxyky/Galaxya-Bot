import './env.js';
import { registerOnStartup } from './register.js';
import { Client, ActivityType, GatewayIntentBits, Events, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, ChannelType, MessageFlags } from 'discord.js';
import { load } from './store.js';
import { info, error as logError, userName, guildName } from './logger.js';
import { PartyManager } from './party.js';
import { handleStatusPacket } from './status.js';
import { isAudioInteraction, handleAudio, handleAudioVoiceUpdate } from './audio.js';

if (!process.env.DISCORD_TOKEN) {
  logError('Renseigne DISCORD_TOKEN dans .env.');
  process.exit(1);
}
const manager = new PartyManager(await load());
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  presence: {
    status: 'idle',
    activities: [{ name: 'Custom Status', type: ActivityType.Custom, state: 'ᶻ 𝗓 𐰁' }]
  }
});
client.on(Events.Raw, handleStatusPacket);

function controls(channelId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('play:start:' + channelId).setLabel('Lancer la partie').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('play:stop:' + channelId).setLabel('Terminer la partie').setStyle(ButtonStyle.Danger)
  );
}

async function start(guild, channelId, actor) {
  const channel = await guild.channels.fetch(channelId);
  if (!channel || channel.type !== ChannelType.GuildVoice) throw new Error('Salon vocal introuvable.');
  const me = guild.members.me;
  if (!me || !channel.permissionsFor(me)?.has(PermissionFlagsBits.MuteMembers)) {
    throw new Error('Le bot a besoin de la permission Rendre muet dans ce vocal.');
  }
  const statusSet = await manager.start(guild, channelId, actor);
  return 'Partie lancée dans <#' + channelId + '>.' +
    (statusSet ? '' : ' Le statut vocal est indisponible.');
}

async function stop(guild, channelId, actor) {
  const restored = await manager.stop(guild, channelId, actor);
  return 'Partie terminée dans <#' + channelId + '>. Les mutes du bot ont été retirés lorsque possible.' +
    (restored ? '' : ' Vérifie le statut vocal et restaure-le si nécessaire.');
}

async function expire(guild) {
  await manager.run(guild.id, () => manager.expireMessages(guild.id, async (textId, messageId) => {
    const channel = await guild.channels.fetch(textId);
    if (!channel?.messages) throw Object.assign(new Error('Salon introuvable.'), { code: 10003 });
    const message = await channel.messages.fetch(messageId);
    await message.edit({ content: 'Message expiré. Veuillez refaire /party.', components: [] });
  }, guild));
}

client.once(Events.ClientReady, async ready => {
  info('Bot connecté en tant que ' + ready.user.tag + '.');
  await registerOnStartup(ready).catch(error => logError('Enregistrement automatique impossible.', error));
  for (const guild of ready.guilds.cache.values()) {
    await manager.run(guild.id, () => manager.reconcile(guild)).catch(error => logError('Action impossible.', error));
    await expire(guild).catch(error => logError('Action impossible.', error));
  }
  const timer = setInterval(() => {
    for (const guild of ready.guilds.cache.values()) {
      if (Object.keys(manager.state.guilds[guild.id]?.messages ?? {}).length) {
        expire(guild).catch(error => logError('Action impossible.', error));
      }
    }
  }, 5000);
  timer.unref();
});

client.on(Events.VoiceStateUpdate, (before, after) => {
  handleAudioVoiceUpdate(before, after);
  if (after.member?.user.bot) return;
  manager.run(after.guild.id, () => manager.reconcile(after.guild)).catch(error => logError('Action impossible.', error));
});

client.on(Events.InteractionCreate, async interaction => {
  if (isAudioInteraction(interaction)) {
    await handleAudio(interaction).catch(error => logError('Commande audio impossible.', error));
    return;
  }
  const command = interaction.isChatInputCommand() &&
    ['playstart', 'playstop', 'party'].includes(interaction.commandName);
  const button = interaction.isButton() && interaction.customId.startsWith('play:');
  const oldButton = interaction.isButton() && interaction.customId.startsWith('party:');
  if (!command && !button && !oldButton) return;
  const privateReply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!interaction.inGuild() || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await privateReply('Cette action est réservée aux administrateurs.').catch(error => logError('Action impossible.', error));
    return;
  }
  if (oldButton) {
    await privateReply('Ce bouton vient de l’ancienne version. Utilise /play pour créer un nouveau message.').catch(error => logError('Action impossible.', error));
    return;
  }
  try {
    info((command ? 'Commande /' + interaction.commandName : 'Bouton ' + interaction.customId.split(':')[1]) +
      ' utilisé par ' + userName(interaction.user) + ' sur « ' + guildName(interaction.guild) + ' ».');
    if (command && interaction.commandName === 'party') {
      const channel = interaction.options.getChannel('vocal', true);
      if (channel.type !== ChannelType.GuildVoice) {
        await privateReply('Choisis un salon vocal classique.');
        return;
      }
      await interaction.deferReply();
      await manager.run(interaction.guildId, async () => {
        await interaction.editReply({
          content: 'Partie dans <#' + channel.id + '>.',
          components: [controls(channel.id)]
        });
        const message = await interaction.fetchReply();
        await manager.registerMessage(interaction.guildId, message.id, interaction.channelId, channel.id, interaction.guild);
      });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await manager.run(interaction.guildId, async () => {
      if (command) {
        const channel = interaction.options.getChannel('vocal', true);
        if (channel.type !== ChannelType.GuildVoice) throw new Error('Choisis un salon vocal classique.');
        const result = interaction.commandName === 'playstart'
          ? await start(interaction.guild, channel.id, interaction.user)
          : await stop(interaction.guild, channel.id, interaction.user);
        await interaction.editReply(result);
      } else {
        const [, action, channelId] = interaction.customId.split(':');
        if (!manager.messageValid(interaction.guildId, interaction.message.id, channelId)) {
          throw new Error('Ce message a expiré. Utilise /party.');
        }
        const result = action === 'start'
          ? await start(interaction.guild, channelId, interaction.user)
          : await stop(interaction.guild, channelId, interaction.user);
        await interaction.editReply(result);
      }
    });
  } catch (error) {
    logError('Interaction impossible.', error);
    const message = 'Impossible de terminer l’action : ' + error.message;
    if (interaction.deferred || interaction.replied) await interaction.editReply(message).catch(error => logError('Action impossible.', error));
    else await privateReply(message).catch(error => logError('Action impossible.', error));
  }
});

await client.login(process.env.DISCORD_TOKEN);
