// Ajoute la date et le niveau aux messages de la console.
function stamp(level) {
  return '[' + new Date().toLocaleString('fr-FR') + '] [' + level + ']';
}

// Affiche une action normale dans la console.
export function info(message) {
  console.log(stamp('INFO'), message);
}

// Affiche un avertissement.
export function warn(message) {
  console.warn(stamp('AVERTISSEMENT'), message);
}

// Affiche une erreur et son détail éventuel.
export function error(message, detail) {
  console.error(stamp('ERREUR'), message, detail instanceof Error ? detail.message : (detail ?? ''));
}


// Formate le nom d’utilisateur pour les journaux.
export function userName(user) {
  return user?.username ? '@' + user.username : 'Utilisateur inconnu';
}

// Récupère le nom du serveur.
export function guildName(guild) {
  return guild?.name ?? 'Serveur inconnu';
}

// Récupère le nom du vocal.
export function channelName(guild, id) {
  return guild?.channels?.cache?.get(id)?.name ?? 'Vocal inconnu';
}
