import { Routes } from 'discord.js';

export const PARTY_STATUS = '🎮 En pleine partie';
const pending = new Map();

// Discord transmet les statuts vocaux par CHANNEL_INFO.
export function handleStatusPacket(packet) {
  if (packet.t !== 'CHANNEL_INFO') return;
  const request = pending.get(packet.d.guild_id);
  if (!request) return;
  const channel = packet.d.channels.find(item => item.id === request.channelId);
  clearTimeout(request.timer);
  pending.delete(packet.d.guild_id);
  if (!channel) request.reject(new Error('Statut du salon vocal introuvable.'));
  else request.resolve(channel.status ?? null);
}

export function getPartyStatus(guild, channelId) {
  if (pending.has(guild.id)) return Promise.reject(new Error('Lecture du statut déjà en cours.'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(guild.id);
      reject(new Error('Discord n’a pas répondu à la lecture du statut.'));
    }, 10000);
    pending.set(guild.id, { channelId, resolve, reject, timer });
    try {
      guild.shard.send({ op: 43, d: { guild_id: guild.id, fields: ['status'] } });
    } catch (error) {
      clearTimeout(timer);
      pending.delete(guild.id);
      reject(error);
    }
  });
}

export async function setPartyStatus(guild, channelId, status) {
  await guild.client.rest.put(Routes.channelVoiceStatus(channelId), {
    body: { status },
    reason: 'Statut de la partie'
  });
}
