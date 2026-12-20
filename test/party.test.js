import test from 'node:test';
import assert from 'node:assert/strict';
import { PartyManager, MESSAGE_LIFETIME, migrateState } from '../src/party.js';
import { handleStatusPacket, PARTY_STATUS } from '../src/status.js';

function fixture() {
  let time = 1000;
  const statuses = new Map([['v1', 'Discussion'], ['v2', null]]);
  const voices = new Map();
  function addVoice(id, channelId) {
    const voice = { id, channelId, member: { user: { bot: false } }, serverMute: false,
      async setMute(value) { this.serverMute = value; } };
    voices.set(id, voice);
    return voice;
  }
  const guild = { id: 'g1', voiceStates: { cache: voices },
    shard: { send() {
      handleStatusPacket({ t: 'CHANNEL_INFO', d: { guild_id: 'g1',
        channels: [...statuses].map(([id, status]) => ({ id, status })) } });
    } },
    client: { rest: { async put(route, options) {
      const id = route.split('/')[2];
      statuses.set(id, options.body.status);
    } } }
  };
  const manager = new PartyManager({}, async () => {}, () => time);
  return { manager, guild, statuses, addVoice, advance(ms) { time += ms; } };
}

test('deux vocaux indépendants et restauration des statuts', async () => {
  const { manager, guild, statuses, addVoice } = fixture();
  const a = addVoice('a', 'v1');
  const b = addVoice('b', 'v2');
  await manager.start(guild, 'v1');
  await manager.start(guild, 'v2');
  assert.equal(a.serverMute, true);
  assert.equal(b.serverMute, true);
  assert.equal(statuses.get('v1'), PARTY_STATUS);
  await manager.stop(guild, 'v1');
  assert.equal(a.serverMute, false);
  assert.equal(b.serverMute, true);
  assert.equal(statuses.get('v1'), 'Discussion');
  statuses.set('v2', 'Statut manuel');
  await manager.stop(guild, 'v2');
  assert.equal(b.serverMute, false);
  assert.equal(statuses.get('v2'), 'Statut manuel');
});

test('expiration après deux minutes, suspension et relance', async () => {
  const { manager, guild, advance } = fixture();
  await manager.registerMessage('g1', 'm1', 'text', 'v1');
  advance(MESSAGE_LIFETIME - 1);
  assert.equal(manager.messageValid('g1', 'm1', 'v1'), true);
  await manager.start(guild, 'v1');
  advance(MESSAGE_LIFETIME * 3);
  assert.equal(manager.messageValid('g1', 'm1', 'v1'), true);
  await manager.stop(guild, 'v1');
  advance(MESSAGE_LIFETIME - 1);
  await manager.start(guild, 'v1');
  advance(10);
  assert.equal(manager.messageValid('g1', 'm1', 'v1'), true);
  await manager.stop(guild, 'v1');
  advance(MESSAGE_LIFETIME);
  assert.equal(manager.messageValid('g1', 'm1', 'v1'), false);
  const deleted = [];
  await manager.expireMessages('g1', async (text, id) => deleted.push([text, id]));
  assert.deepEqual(deleted, [['text', 'm1']]);
});

test('déplacement, sortie et retour dans un vocal actif', async () => {
  const { manager, guild, addVoice } = fixture();
  const voice = addVoice('a', 'v1');
  await manager.start(guild, 'v1');
  await manager.start(guild, 'v2');
  voice.channelId = 'v3';
  await manager.reconcile(guild);
  assert.equal(voice.serverMute, false);
  voice.channelId = 'v2';
  await manager.reconcile(guild);
  assert.equal(voice.serverMute, true);
  await manager.stop(guild, 'v1');
  assert.equal(voice.serverMute, true);
  await manager.stop(guild, 'v2');
  assert.equal(voice.serverMute, false);
});

test('migration des parties existantes', () => {
  const state = migrateState({ g1: { channelId: 'v1', owned: ['a'], previousStatus: 'Avant' } });
  assert.equal(state.guilds.g1.parties.v1.active, true);
  assert.deepEqual(state.guilds.g1.parties.v1.owned, ['a']);
});
