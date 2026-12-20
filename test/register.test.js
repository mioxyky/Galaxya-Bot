import test from 'node:test';
import assert from 'node:assert/strict';
import { registerCommands, registerOnStartup } from '../src/register.js';
import { commands } from '../src/command.js';

test('enregistre chaque commande sans supprimer les autres', async () => {
  const calls = [];
  const rest = { async post(route, options) { calls.push({ route, body: options.body }); }, async get() { return []; } };
  assert.equal(await registerCommands(rest, '123', '456', 'Test'), true);
  assert.deepEqual(calls.map(call => call.body.name), commands.map(command => command.name));
  assert.ok(calls.every(call => call.route === '/applications/123/guilds/456/commands'));
});

test('utilise l’application connectée au démarrage', async () => {
  const oldApp = process.env.DISCORD_CLIENT_ID;
  const oldGuild = process.env.DISCORD_GUILD_ID;
  process.env.DISCORD_CLIENT_ID = '123';
  process.env.DISCORD_GUILD_ID = '456';
  try {
    const calls = [];
    const guild = { id: '456', name: 'Test', available: true };
    const client = {
      application: { id: '123' }, user: { id: '123' },
      guilds: { cache: new Map([['456', guild]]) },
      rest: { async post(route) { calls.push(route); }, async get() { return []; } }
    };
    assert.equal(await registerOnStartup(client), true);
    assert.equal(calls.length, commands.length);
    assert.ok(calls.every(route => route === '/applications/123/guilds/456/commands'));
  } finally {
    if (oldApp === undefined) delete process.env.DISCORD_CLIENT_ID; else process.env.DISCORD_CLIENT_ID = oldApp;
    if (oldGuild === undefined) delete process.env.DISCORD_GUILD_ID; else process.env.DISCORD_GUILD_ID = oldGuild;
  }
});

test('supprime uniquement les anciennes commandes de partie', async () => {
  const deleted = [];
  const rest = {
    async post() {},
    async get() {
      return [
        { id: '1', type: 1, name: 'playstart' },
        { id: '2', type: 1, name: 'playstop' },
        { id: '3', type: 1, name: 'play' },
        { id: '4', type: 2, name: 'playstop' }
      ];
    },
    async delete(route) { deleted.push(route); }
  };
  assert.equal(await registerCommands(rest, '123', '456', 'Test'), true);
  assert.deepEqual(deleted, [
    '/applications/123/guilds/456/commands/1',
    '/applications/123/guilds/456/commands/2'
  ]);
});