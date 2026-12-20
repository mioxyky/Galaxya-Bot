# Bot Discord Games

Bot JavaScript avec discord.js pour les parties et la lecture de sons.

## Démarrage

Installer Node.js 24.17 ou plus récent. Renseigner `.env` ou les variables du panel avec `DISCORD_TOKEN` et, si souhaité, `DISCORD_GUILD_ID` pour limiter les commandes à un serveur. `DISCORD_CLIENT_ID` est facultatif au démarrage. Garder le token privé.

Inviter le bot sur le serveur avec les portées `bot` et `applications.commands`. Prévoir les permissions Voir les salons, Envoyer des messages, Rendre muet les membres, Connexion, Parler, Définir le statut du salon vocal et Gérer les salons si le bot est déconnecté du vocal.

Dans PowerShell, depuis ce dossier

```powershell
npm install
npm start
```

Les commandes sont enregistrées automatiquement après la connexion à Discord, à chaque démarrage. Sans `DISCORD_GUILD_ID`, elles sont enregistrées sur tous les serveurs rejoints par le bot. `npm run deploy` reste disponible en option avec les trois variables Discord. Le bot doit rester en marche. Si Discord refuse l’enregistrement, la console indique la cause disponible et le bot reste connecté.

## Parties

- `/party vocal:Voc1` publie un message avec les boutons de lancement et de fin.
- `/partystop vocal:Voc1` termine une partie. Utiliser le bouton de /party pour la lancer.

Ces commandes sont réservées aux administrateurs. Plusieurs vocaux peuvent avoir une partie active simultanément. Le bot coupe les micros dans chaque vocal actif et retire ses mutes lorsque les membres quittent ce vocal.

Un message sans partie active expire après deux minutes. Il affiche alors « Message expiré. Veuillez refaire /party » et perd ses boutons. Pendant une partie, le message reste disponible. Après la fin, un nouveau délai de deux minutes commence. Relancer avant l’expiration suspend ce délai. Pour préparer un nouveau message, utiliser `/party`.

Le bot sauvegarde le statut vocal précédent et le restaure à la fin si personne ne l’a modifié entre-temps. Si Discord ne permet pas de lire le statut, le bot le laisse intact.

## Sons

- Rejoindre un vocal et utiliser `/play type:Music son:` ou `/play type:Soundboard son:`. Choisir le type avant le son pour obtenir les suggestions du bon dossier. Music se joue une fois puis le bot quitte le vocal. Soundboard joue en boucle jusqu’à `/stop`.
- Utiliser `/stop` pour arrêter la lecture et déconnecter le bot.

Le bot joue un son à la fois par serveur. Les commandes audio sont accessibles aux membres du serveur, comme dans Bot miaou.

`SOUND_DIRECTORY` dans `.env` indique le dossier des MP3. Par défaut, il pointe vers le dossier `sound` à la racine du bot principal. Ajouter les MP3 dans `sound/music` pour Music ou `sound/soundboards` pour Soundboard. Les MP3 placés directement dans `sound` ne sont pas proposés. Les fichiers de Bot miaou n’ont pas été déplacés.

## Données et journaux

Les parties, mutes suivis, statuts précédents et délais sont enregistrés dans `data/parties.json`. Le bot reprend le suivi après un redémarrage. Les anciens boutons créés avant la version à plusieurs vocaux ne fonctionnent plus. Utiliser `/party` pour en créer de nouveaux.

La console affiche les actions, les pseudos Discord, les noms des vocaux et des serveurs. Les modifications simultanées d’un mute par un modérateur ne peuvent pas toujours être distinguées de celles du bot.

Les fichiers `.env` et `data/` sont exclus du suivi Git.

## Tests

```powershell
npm test
```

Les tests utilisent des réponses Discord simulées. La lecture audio réelle nécessite une connexion au serveur Discord.

## Organisation du code

- `src/index.js` configure le client Discord, sa présence, sa connexion et l’enregistrement des commandes.
- `src/features.js` branche les fonctionnalités au client.
- `src/party.js` contient les règles et l’état des parties.
- `src/party-events.js` traite les commandes, les boutons et les événements des parties.
- `src/status.js` gère les statuts des salons vocaux.
- `src/audio.js` gère les sons, leur lecture et les événements audio.
- `src/command.js` décrit les commandes slash et `src/register.js` les enregistre.
- `src/store.js`, `src/env.js` et `src/logger.js` gèrent les données, la configuration et les journaux.
