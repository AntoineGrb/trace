# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## État du projet

« trace » est une PWA personnelle (un seul utilisateur, en français uniquement) qui sert à garder des notes reformulées à partir de photos de pages de livres papier. **Phases 0 (socle), 0 bis (couche IA), 1 (capture), 2 (notes et synthèse), 3 (recherche, sauvegarde) et 4 (Pour aller plus loin) faites.** Restent les jalons à valider sur de vrais livres et la phase 5, optionnelle. L'export Markdown a été retiré du périmètre.

- `docs/Cadrage – App de notes de lecture (MVP).md` : la source de vérité pour le périmètre, le modèle de données, les règles IA, le déploiement et le plan par phases. À lire avant toute décision de conception.
- `docs/Plan – Implémentation MVP.md` : la feuille de route phase par phase (API, couche IA, worker, écrans), avec les décisions par défaut.
- `docs/Guide – Déploiement.md` : mise en ligne sur le VPS (Docker, Tailscale, installation de la PWA).
- `docs/maquettes/*.png` : les écrans cibles (bibliothèque, ajout de livre, session, recadrage/surlignage, fin de session, fiche livre avec ses onglets Synthèse/Notes/Plus loin, recherche).

**Fournisseur IA retenu : Gemini** (pas de benchmark, décision de l'utilisateur). Seule l'implémentation `GeminiProvider` existe ; `AI_PROVIDER` n'accepte que `gemini`. Le modèle peut différer par traitement (`GEMINI_MODEL_<TRAITEMENT>`, sinon `GEMINI_MODEL`).

## Commandes

Monorepo npm workspaces (`shared`, `server`, `web`), Node 24. Config locale : `.env` à la racine (modèle `.env.example`, avec `NODE_ENV=development` et `DATA_DIR=./data`).

- `npm run dev` : build de `shared`, puis API (`tsx watch`, port 3000) + Vite (port 5173, proxy `/api`). `npm run dev -- --host` expose Vite sur le réseau local (test sur téléphone).
- `npm run build` : build `shared` → `web` (tsc + vite) → `server` (tsc).
- `npm start` : lance `server/dist/index.js` (sert aussi `web/dist` si `NODE_ENV=production`).
- `npm run typecheck` : vérification des types des trois workspaces.
- `npm run db:generate` : génère une migration Drizzle depuis `server/src/db/schema.ts`. Les migrations s'appliquent au démarrage du serveur. La migration `0001_search_index.sql` (FTS5 + triggers) est écrite à la main : `npx drizzle-kit generate --custom --name=<nom>` (dans `server/`) pour en créer une autre.
- `npm run backup` : copie cohérente de la base dans `DATA_DIR/backups/trace-AAAA-MM-JJ.db` et suppression des copies de plus de 14 jours (`server/src/scripts/backup.ts`). En production : `docker compose exec -T app node server/dist/scripts/backup.js`, lancé par une tâche cron de l'hôte.
- `npm run icons -w web` : régénère les icônes PWA de `web/public/` depuis `web/public/favicon.svg` (fichiers commités).
- `docker compose up -d --build` : build et démarrage en production (voir le guide de déploiement).

## Points d'implémentation

- `shared` s'importe en `@trace/shared`. En dev (`tsx --conditions=development`, Vite), c'est la source TS qui est chargée ; sinon `shared/dist` (d'où le build de `shared` avant le reste).
- `server/src/config.ts` valide l'environnement avec Zod et charge le `.env` racine s'il existe ; le serveur refuse de démarrer si une variable manque. Les chemins (`config.paths`) sont résolus depuis la racine du dépôt.
- Auth : cookie signé `trace_auth` (1 an, `httpOnly`, `sameSite: strict`) ; le hook `onRequest` de `server/src/auth.ts` protège tout `/api/*` sauf `health`, `auth/login` et `auth/logout`.
- Couche IA : `server/src/ai/` — `provider.ts` (interface + `getProvider(task)`), `gemini.ts`, `structured.ts` (`runStructured` : JSON → Zod → une relance avec la raison du rejet → `AiOutputError`), `prompts/` (un fichier par traitement, avec `version`), `extraction.ts` (`extractPassages`, à appeler par le worker de la phase 1). Schémas de sortie dans `shared/src/ai-schemas.ts`.
- Routes : `server/src/routes/` (books, sessions, captures, notes, synthesis, further, search). Utilitaires HTTP dans `http.ts` (`HttpError`, `parseId`, `parseBody`) ; lectures agrégées dans `db/queries.ts`. Dans un `sql` Drizzle sur une seule table, qualifier les colonnes à la main (`"books"."id"`) : Drizzle ne le fait pas et une sous-requête prendrait sa propre colonne.
- Photos : `DATA_DIR/uploads/<captureId>.jpg|png` (type détecté par les premiers octets), `captures.image_path` ne stocke que le nom. Couvertures : `DATA_DIR/covers/<bookId>.jpg`, téléchargées en arrière-plan à la création.
- Worker : `server/src/worker/loop.ts` (un job à la fois : extraction, puis consolidation, puis « Plus loin » ; purge horaire), `extraction.ts` (vérifie après l'appel IA que la capture n'a pas été supprimée ou reprise entre-temps), `consolidation.ts` (étapes `notes` puis `synthesis` ; échec → `reading_sessions.error`, effacé par `POST /api/sessions/:id/retry`), `purge.ts`. Démarré dans `index.ts`.
- Regroupement en notes : `server/src/services/consolidation.ts` contrôle les ids renvoyés par l'IA (`validateGrouping`, raison transmise à la relance) et applique tout en une transaction (`applyGrouping`). C'est le serveur qui recolle les passages coupés (`merges`), pas l'IA. Si la session a changé pendant l'appel (page reprise ou supprimée), `StaleSessionError` : l'étape est refaite au tour suivant.
- Synthèse : au plus une expression-clé entre `**` (les autres sont retirées par `keepOneKeyPhrase`) ; moins de 5 notes → une idée clé par note au maximum (sinon relance). Le front la rend avec `Mark` (`splitMarked` dans `lib/format.ts`).
- Notes : `listBookNotes` (`db/queries.ts`) assemble notes, passages, plage de pages et numéro de session, triées par page. `PATCH /api/notes/:id` ne pose `user_edited` que si le titre ou la reformulation change.
- Recherche : `services/search.ts`. La saisie est découpée en mots, chacun devient un préfixe `"mot"*` (ET implicite) ; `highlight`/`snippet` marquent les mots trouvés par `\u0002…\u0003` (`SEARCH_MARK_*` dans `shared`), rendus par `splitHighlight` + `Mark`. Les passages remontent à leur note (une note n'apparaît qu'une fois) ; un commentaire de note ne compte que si le mot est dans le commentaire. L'écran garde `q` et `type` dans l'URL.
- Plus loin : `POST /api/books/:id/further` met la demande en `pending` (le contenu précédent reste affiché pendant la régénération), le worker la traite après extraction et consolidation (`worker/further.ts`, écriture seulement si le statut est toujours `processing`). `book_further.user_edited` (posé par `PATCH`) déclenche une confirmation avant de régénérer.
- File d'envoi des photos : `web/src/lib/uploadQueue.ts` (en mémoire, envois un par un). La photo passe de l'écran de session à l'éditeur par `lib/pendingPhoto.ts`. Dans « Envoyer, page suivante », `input.click()` doit rester synchrone, avant tout `await`.
- `api/queryClient.ts` ne doit pas importer le routeur (cycle de modules : en dev, le HMR crée alors plusieurs caches React Query) ; la redirection sur 401 est injectée par `main.tsx`.
- Front : CSS Modules + variables (`web/src/styles/tokens.css`), composants de base dans `web/src/components/`, un dossier par écran dans `web/src/features/`. Un 401 renvoie vers `/login` (gestionnaire global de React Query dans `main.tsx`).

## Architecture prévue

- **Front** : React + Vite + `vite-plugin-pwa`. Éditeur photo en Canvas HTML + `react-image-crop` (rectangle libre ; voir les décisions du plan), limité à deux outils : recadrer, et surligner (pinceau jaune semi-transparent avec annulation). L'image est redimensionnée côté client (côté long d'environ 2 000 px, JPEG) avant l'envoi. La photo passe par l'appareil natif (`<input type="file" accept="image/*" capture="environment">`). Si l'enchaînement des photos est trop lent, le repli prévu est `getUserMedia`.
- **Back** : Node + Fastify + TypeScript. Il gère l'API REST, l'authentification par mot de passe simple et l'upload. L'API répond immédiatement ; le téléphone interroge les statuts toutes les 3 s pendant une session.
- **Worker IA** : il tourne dans le même conteneur. La file de jobs est la table `captures`, interrogée en base, sans Redis. Les captures sont traitées une par une.
- **Base** : SQLite (`better-sqlite3`) + Drizzle ORM, avec FTS5 pour la recherche par mot-clé sur `books.title`, `notes.title`, `notes.reformulation`, `passages.text` et `reading_sessions.comment`.
- **Couche IA** : une interface `AiProvider` (`extract`, `generate`) pour pouvoir changer de fournisseur sans toucher au métier. Gemini est retenu ; un autre fournisseur s'ajoute en implémentant `AiProvider` et en l'aiguillant dans `getProvider`.
- **Livres** : l'API Open Library est appelée par le backend, jamais par le front.
- **Déploiement** : Docker Compose avec un seul service `app` (API + worker + front statique) et un volume pour la base. Accès via Tailscale (`tailscale serve`) pour le HTTPS.

### Modèle de données (8 tables)

`books`, `reading_sessions`, `captures`, `passages`, `notes`, `note_passages`, `book_syntheses`, `book_further`. Le cadrage donne les champs.

Machines à états :
- capture : `uploaded` → `processing` → `done` | `error` (une capture en erreur peut être relancée) ;
- session : `active` → `consolidating` → `closed`.

### Les quatre traitements IA (à garder séparés)

1. **Extraction** : à chaque photo, en arrière-plan. Entrée : l'image seule. Sortie : les passages exacts et le numéro de page s'il est lisible.
2. **Regroupement en notes** : à la fin de la session. Entrée : les passages de la session et les notes existantes. Sortie : une note par concept. Ce traitement est volontairement séparé de l'extraction, car un concept ou un passage peut s'étendre sur deux photos ; c'est ici qu'on les recolle.
3. **Synthèse** : après le traitement 2. Elle est **régénérée en entier** à partir de toutes les notes, jamais enrichie par ajouts successifs.
4. **Pour aller plus loin** : à la demande, régénérable. Le modèle ne doit pas citer de références précises, et l'interface affiche un bandeau « généré par l'IA ».

## Règles non négociables

- **Extraction mot pour mot** : un passage illisible ou coupé est signalé (`passages.unclear`), jamais complété.
- **Priorité au surlignage** : s'il y a du surlignage, seuls les passages surlignés sont extraits.
- **Notes modifiées à la main** (`notes.user_edited`) : elles sont transmises comme contexte et ne sont **jamais** réécrites par l'IA.
- **Sorties IA en JSON validé par Zod** côté serveur. Une réponse invalide est relancée une fois, puis la capture passe en `error`.
- **Prompts versionnés dans le code** : la version utilisée est enregistrée avec chaque résultat (`prompt_version`).
- **Photos temporaires** : elles sont supprimées dès que l'extraction réussit, et celles en erreur sont purgées au bout de 7 jours.
- **Clé API IA** : uniquement dans une variable d'environnement du conteneur, jamais dans le front.
- Le texte de l'interface et les prompts sont en français.
- Pas de tests unitaires.
