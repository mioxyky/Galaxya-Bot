function stamp(level) {
  return '[' + new Date().toLocaleString('fr-FR') + '] [' + level + ']';
}

export function info(message) {
  console.log(stamp('INFO'), message);
}

export function warn(message) {
  console.warn(stamp('AVERTISSEMENT'), message);
}

export function error(message, detail) {
  console.error(stamp('ERREUR'), message, detail instanceof Error ? detail.message : (detail ?? ''));
}


export function userName(user) {
  return user?.username ? '@' + user.username : 'Utilisateur inconnu';
}

export function guildName(guild) {
  return guild?.name ?? 'Serveur inconnu';
}

export function channelName(guild, id) {
  return guild?.channels?.cache?.get(id)?.name ?? 'Vocal inconnu';
}
