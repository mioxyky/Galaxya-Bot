import { registerPartyEvents } from './party-events.js';
import { registerAudioEvents } from './audio.js';

// Active les fonctionnalités avant la connexion à Discord.
export async function registerFeatures(client) {
  await registerPartyEvents(client);
  registerAudioEvents(client);
}
