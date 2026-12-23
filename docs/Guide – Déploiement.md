# Guide de déploiement – trace

Ce guide met trace en ligne sur ton VPS, accessible en HTTPS depuis ton téléphone grâce à Tailscale. Compte environ 30 minutes la première fois.

**Résultat attendu** : l'icône « trace » est sur l'écran d'accueil du téléphone et ouvre l'écran de connexion en HTTPS.

## Vue d'ensemble

```
Téléphone (app Tailscale active)
   │  HTTPS  https://<machine>.<tailnet>.ts.net
   ▼
VPS ── tailscale serve (certificat HTTPS automatique)
   │  HTTP  127.0.0.1:3000
   ▼
Conteneur Docker « app » : API + worker + front
   │
   ▼
./data/  (trace.db, uploads/, covers/, backups/)
```

Le port 3000 n'écoute que sur `127.0.0.1` : l'app n'est jamais exposée sur Internet. Seuls tes appareils connectés à ton réseau Tailscale y accèdent, et un mot de passe applicatif protège l'accès en plus.

## Ce qu'il te faut

- Un VPS Linux (Debian 12 ou Ubuntu 24.04 conseillés), avec un accès SSH et `sudo`. 1 Go de RAM suffit pour faire tourner l'app ; le premier build Docker est plus à l'aise avec 2 Go (sinon, voir « Dépannage »).
- Un compte Google pour la clé Gemini.
- Un compte Tailscale (gratuit en usage personnel).
- Le dépôt GitHub `AntoineGrb/trace` à jour (le code doit être poussé avant de le cloner sur le VPS).

---

## 1. Créer la clé API Gemini

1. Va sur [Google AI Studio](https://aistudio.google.com) avec ton compte Google.
2. Menu **Get API key**, puis **Create API key**. Associe-la à un projet Google Cloud (AI Studio en crée un au besoin).
3. Copie la clé : elle ira dans `GEMINI_API_KEY`.
4. Dans la liste des modèles d'AI Studio, choisis un modèle **Flash** (rapide et peu coûteux, suffisant pour lire des photos) et recopie son **nom exact** (l'identifiant affiché dans le code d'exemple de l'API, pas le nom commercial). Il ira dans `GEMINI_MODEL`.
5. Le quota gratuit suffit pour démarrer. Dans l'EEE, les règles des services payants s'appliquent même sur le quota gratuit ([conditions de l'API Gemini](https://ai.google.dev/terms)).

> Tu peux utiliser un modèle plus puissant pour un seul traitement (par exemple la synthèse du livre) avec `GEMINI_MODEL_SYNTHESIS`, sans toucher au reste. Le niveau de réflexion se règle de la même façon : `GEMINI_THINKING_SYNTHESIS=low` (valeurs `minimal`, `low`, `medium`, `high` ; sinon le défaut du modèle). Voir `.env.example` pour la liste des traitements.
>
> La synthèse du livre utilise la recherche Google intégrée à Gemini (*grounding*), facturée à la requête au-delà du quota gratuit : négligeable à ce volume (deux appels par livre ajouté).

## 2. Préparer le VPS

Connecte-toi en SSH, puis :

### 2.1 Installer Docker

Suis la documentation officielle pour ta distribution : [Debian](https://docs.docker.com/engine/install/debian/) ou [Ubuntu](https://docs.docker.com/engine/install/ubuntu/) (section « Install using the apt repository »). Elle installe Docker Engine et le plugin Compose.

Vérifie :

```bash
docker --version
docker compose version
```

Pour lancer `docker` sans `sudo` (facultatif) :

```bash
sudo usermod -aG docker $USER
# puis déconnecte-toi et reconnecte-toi en SSH
```

### 2.2 Récupérer le code

Le dépôt est sur GitHub. S'il est privé, le plus simple est une **clé de déploiement** en lecture seule :

```bash
ssh-keygen -t ed25519 -C "trace-vps" -f ~/.ssh/trace_deploy -N ""
cat ~/.ssh/trace_deploy.pub
```

Sur GitHub : dépôt **trace** → **Settings** → **Deploy keys** → **Add deploy key**, colle la clé publique (sans cocher « Allow write access »). Puis sur le VPS :

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-trace
  HostName github.com
  User git
  IdentityFile ~/.ssh/trace_deploy
EOF

git clone github-trace:AntoineGrb/trace.git ~/trace
cd ~/trace
```

(Si le dépôt est public : `git clone https://github.com/AntoineGrb/trace.git ~/trace`.)

### 2.3 Configurer l'app

```bash
cp .env.example .env
chmod 600 .env
```

Génère les deux secrets :

```bash
openssl rand -base64 24   # → APP_PASSWORD (garde-le dans ton gestionnaire de mots de passe)
openssl rand -hex 32      # → SESSION_SECRET
```

Ouvre `.env` (`nano .env`) et remplis au minimum :

```dotenv
NODE_ENV=production
APP_PASSWORD=<le premier secret>
SESSION_SECRET=<le second secret>
AI_PROVIDER=gemini
GEMINI_API_KEY=<ta clé AI Studio>
GEMINI_MODEL=<nom exact du modèle>
```

Ne touche pas à `PORT` ni à `DATA_DIR` : `docker-compose.yml` les fixe dans le conteneur.

### 2.4 Préparer le dossier des données

Le conteneur tourne avec l'utilisateur `node` (UID 1000), qui doit pouvoir écrire dans `data/` :

```bash
mkdir -p data
sudo chown 1000:1000 data
```

### 2.5 Construire et démarrer

```bash
docker compose up -d --build
```

Le premier build prend quelques minutes. Ensuite :

```bash
docker compose ps                     # l'état doit passer à « healthy »
curl http://127.0.0.1:3000/api/health # → {"ok":true}
```

Si le conteneur redémarre en boucle, regarde les logs (`docker compose logs app`) : une variable manquante ou invalide est signalée en clair, par exemple :

```
Configuration invalide, le serveur ne démarre pas.
  - GEMINI_MODEL : nom exact du modèle requis (ex. copié depuis AI Studio)
```

Corrige `.env`, puis `docker compose up -d`.

## 3. Activer HTTPS avec Tailscale

1. Crée un compte sur [tailscale.com](https://tailscale.com) (connexion Google, GitHub, etc.).
2. Sur le VPS, installe Tailscale et connecte la machine :
   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up
   ```
   Ouvre le lien affiché pour autoriser la machine sur ton compte.
3. Dans la [console d'administration Tailscale](https://login.tailscale.com/admin/dns), onglet **DNS** : active **MagicDNS** puis **HTTPS Certificates**.
4. Facultatif : dans l'onglet **Machines**, renomme le VPS (par ex. `trace`) pour avoir une adresse lisible. Menu « … » de la machine → **Disable key expiry**, sinon le VPS sera déconnecté au bout de 180 jours.
5. Sur le VPS, publie l'app en HTTPS sur ton réseau Tailscale :
   ```bash
   sudo tailscale serve --bg 3000
   tailscale serve status
   ```
   La commande affiche l'adresse, du type `https://trace.<ton-tailnet>.ts.net`. Le réglage persiste après un redémarrage du VPS. Le premier chargement peut prendre quelques secondes, le temps d'obtenir le certificat.

> `tailscale serve` ne rend l'app visible **que** sur ton réseau Tailscale. N'utilise pas `tailscale funnel`, qui l'exposerait sur Internet.

### Pare-feu (recommandé)

Le port 3000 n'écoute que sur `127.0.0.1`, mais autant ne laisser entrer que SSH. Avec `ufw` (Ubuntu ; `sudo apt install ufw` sur Debian) :

```bash
sudo ufw allow OpenSSH
sudo ufw enable
sudo ufw status
```

Tailscale fonctionne derrière ce pare-feu sans règle supplémentaire.

## 4. Installer la PWA sur le téléphone

1. Installe l'app **Tailscale** (App Store ou Play Store), connecte-toi avec le **même compte** et active le VPN.
2. Ouvre l'adresse `https://….ts.net` dans le navigateur, et connecte-toi avec `APP_PASSWORD`.
3. Ajoute l'app à l'écran d'accueil :
   - **iPhone (Safari)** : bouton Partager → **Sur l'écran d'accueil**.
   - **Android (Chrome)** : menu ⋮ → **Installer l'application** (ou **Ajouter à l'écran d'accueil**).
4. Ouvre trace depuis l'icône : l'app s'ouvre en plein écran, déjà connectée (le cookie dure un an).

Tailscale doit rester actif sur le téléphone pour joindre l'app. S'il est coupé, l'app affiche « Serveur injoignable ».

## 5. Sauvegardes quotidiennes

Le script de sauvegarde fait une copie cohérente de la base (l'app peut tourner pendant ce temps) dans `data/backups/trace-AAAA-MM-JJ.db`, et supprime les copies de plus de 14 jours. Les photos ne sont pas sauvegardées : elles sont temporaires. Les couvertures (`data/covers/`) ne le sont pas non plus : si elles sont perdues, les livres s'affichent avec une couverture neutre.

1. Essaie-le une fois à la main :
   ```bash
   cd ~/trace
   docker compose exec -T app node server/dist/scripts/backup.js
   ls -lh data/backups
   ```
2. Planifie-le chaque nuit : `crontab -e`, puis ajoute (en adaptant le chemin) :
   ```cron
   0 3 * * * cd /home/<toi>/trace && docker compose exec -T app node server/dist/scripts/backup.js >> data/backups/backup.log 2>&1
   ```
3. Copie hors du VPS avec `rclone`, vers le stockage de ton choix (Google Drive, Backblaze B2, un autre serveur…) :
   ```bash
   sudo apt install rclone
   rclone config          # crée un « distant », par ex. nommé `sauvegardes`
   ```
   puis une seconde ligne dans `crontab -e` :
   ```cron
   30 3 * * * rclone sync /home/<toi>/trace/data/backups sauvegardes:trace-backups
   ```
   `sync` reflète le dossier local, qui garde déjà 14 jours d'historique.

**Restaurer** une sauvegarde :

```bash
cd ~/trace
docker compose stop app
cp data/trace.db data/trace-avant-restauration.db
cp data/backups/trace-AAAA-MM-JJ.db data/trace.db
rm -f data/trace.db-wal data/trace.db-shm
docker compose start app
```

Supprimer `trace.db-wal` et `trace.db-shm` est indispensable : ces fichiers appartiennent à l'ancienne base.

---

## Mettre à jour

Sur le VPS :

```bash
cd ~/trace
git pull
docker compose up -d --build
```

Les migrations de base s'appliquent toutes seules au démarrage. Sur le téléphone, ferme complètement l'app puis rouvre-la pour charger la nouvelle version.

Pour récupérer l'espace des anciennes images Docker de temps en temps : `docker image prune -f`.

## Commandes utiles

| Besoin | Commande (dans `~/trace`) |
| --- | --- |
| État et santé | `docker compose ps` |
| Logs en direct | `docker compose logs -f app` |
| Redémarrer | `docker compose restart app` |
| Arrêter | `docker compose down` |
| Modifier la config | éditer `.env`, puis `docker compose up -d` |
| Adresse HTTPS | `tailscale serve status` |
| Sauvegarder maintenant | `docker compose exec -T app node server/dist/scripts/backup.js` |

## Sécurité : rappels

- `.env` contient la clé Gemini et les secrets : `chmod 600`, jamais commité (il est dans `.gitignore`).
- Changer `SESSION_SECRET` déconnecte tous les appareils. Changer `APP_PASSWORD` seul ne déconnecte pas les appareils déjà connectés : change aussi `SESSION_SECRET` si le mot de passe a fuité.
- La connexion est limitée à 5 essais par minute.
- Toutes tes données sont dans `~/trace/data/trace.db` : la sauvegarde quotidienne (§ 5) la copie dans `data/backups/`, et `rclone` l'envoie hors du VPS. Sans copie hors du VPS, une panne du serveur emporte tout.

## Dépannage

| Symptôme | Piste |
| --- | --- |
| Le conteneur redémarre en boucle | `docker compose logs app` : variable d'environnement manquante ou invalide, ou dossier `data/` non accessible en écriture (refaire `sudo chown 1000:1000 data`). |
| `SQLITE_CANTOPEN` ou `EACCES` dans les logs | Droits sur `data/` : `sudo chown -R 1000:1000 data`. |
| Le build s'arrête avec « Killed » | Mémoire insuffisante pendant le build. Ajoute un swap de 2 Go : `sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`. |
| L'adresse `.ts.net` ne répond pas | Tailscale actif sur le téléphone ? Même compte ? `tailscale serve status` sur le VPS ; `curl http://127.0.0.1:3000/api/health` pour vérifier l'app elle-même. |
| Erreur de certificat HTTPS | **HTTPS Certificates** n'est pas activé dans la console Tailscale (onglet DNS). |
| « Installer l'application » n'apparaît pas | L'installation exige HTTPS : passer par l'adresse `.ts.net`, pas par l'IP. |
| L'app affiche une ancienne version | Fermer complètement l'app et la rouvrir (le service worker se met à jour au lancement). |
| « Trop d'essais » à la connexion | Attendre une minute. |
