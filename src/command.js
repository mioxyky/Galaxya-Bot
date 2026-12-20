import { SlashCommandBuilder, ChannelType, PermissionFlagsBits } from 'discord.js';

// Construit les commandes de partie réservées aux administrateurs.
function partyCommand(name, description) {
  return new SlashCommandBuilder().setName(name).setDescription(description)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addChannelOption(option => option.setName('vocal')
      .setDescription('Salon vocal de la partie')
      .addChannelTypes(ChannelType.GuildVoice).setRequired(true));
}

// Définit les commandes slash et leurs options pour Discord.
export const commands = [
  new SlashCommandBuilder().setName('play').setDescription('Joue une musique ou un son')
    .setDMPermission(false)
    .addStringOption(option => option.setName('type').setDescription('Catégorie audio')
      .setRequired(true).addChoices({ name: 'Music', value: 'music' }, { name: 'Soundboard', value: 'soundboard' }))
    .addStringOption(option => option.setName('son').setDescription('Son à jouer')
      .setRequired(true).setAutocomplete(true)),
  new SlashCommandBuilder().setName('stop').setDescription('Arrête le son et quitte le vocal')
    .setDMPermission(false),
  partyCommand('party', 'Prépare les boutons d’une partie'),
  partyCommand('playstart', 'Lance une partie dans un vocal'),
  partyCommand('playstop', 'Termine la partie dans un vocal')
];
