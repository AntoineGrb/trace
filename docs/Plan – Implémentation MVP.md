# Plan d'implémentation – trace (MVP)

Ce document sert de feuille de route à l'agent qui implémente l'application. Il complète deux sources, qu'il faut lire avant de commencer :

- `docs/Cadrage – App de notes de lecture (MVP).md` : le périmètre, les règles IA et le modèle de données. C'est la source de vérité.
- `docs/maquettes/*.png` : les écrans cibles. Les numéros d'écran cités ici (écran 1, 6b…) renvoient aux noms de fichiers.

Règles de travail pour l'agent :

- Avancer **phase par phase, étape par étape**, dans l'ordre. Chaque étape se termine par un critère de fin vérifiable à la main.
- **Pas de tests unitaires** (règle du projet). La vérification est manuelle : appels `curl`, navigateur, téléphone.
- Les textes de l'interface et les prompts sont **en français**. Les identifiants de code restent en anglais.
- Quand un script npm est ajouté (dev, build, migration, benchmark, sauvegarde), le documenter dans `CLAUDE.md`, section « Commandes ».
- En cas d'écart avec le cadrage, appliquer les **décisions par défaut** ci-dessous et le signaler dans le résumé final.

---

## 1. Décisions par défaut

Le cadrage laisse des points ouverts, et les maquettes ajoutent des détails absents du cadrage. Voici les choix retenus pour ne pas bloquer l'implémentation.

| Sujet | Décision | Origine |
| --- | --- | --- |
| Commentaire personnel | Un par session (`reading_sessions.comment`) **et** un par note (`notes.comment`) | Maquette 6b (« MOI » sur une note) et 7 (filtre « Mes commentaires ») |
| Accès | Tailscale (`tailscale serve`) + mot de passe applicatif | Recommandation du cadrage |
| Fournisseur IA | Gemini par défaut, configurable **par traitement** via variables d'environnement | Cadrage ; à confirmer après la phase 0 bis |
| « Pour aller plus loin » | Généré à la demande, régénérable | Cadrage |
| Statut « en cours / terminé » d'un livre | Hors MVP | Cadrage |
| Année de publication | Ajout de `books.year` (affichée « René Descartes · 1637 ») | Maquettes 2, 6a |
| Bouton code-barres (écran 2) | Hors MVP : ne pas l'afficher. Étape optionnelle 5.1 | Absent du cadrage |
| Sessions actives | **Une seule session active à la fois**, tous livres confondus | Maquette 1 (une seule carte « Session ouverte ») |
| Session vide terminée | Supprimée, sans appel IA | Évite des sessions fantômes dans la numérotation |
| Bibliothèque de recadrage | `react-image-crop` au lieu de `react-easy-crop` | `react-easy-crop` impose un ratio fixe ; une page demande un rectangle libre |
| Saisie texte | Le texte tapé devient directement un passage (statut `done` immédiat, sans IA) | « Traité comme une capture » |
| Miniature des captures | Icône de page stylisée selon le statut, pas de vraie miniature | Les photos sont supprimées après extraction |
| Couvertures | Téléchargées par le backend à la création du livre, servies par l'API | Le front n'appelle jamais Open Library |
| Synthèse modifiée à la main | Modifiable, mais **écrasée** à la fin de la session suivante (elle est régénérée en entier). Un avertissement l'indique en mode édition | Règle « synthèse régénérée en entier » |
| Style CSS | CSS Modules + variables CSS (pas de Tailwind) | Peu de dépendances, maquettes faciles à reproduire |

---

## 2. Stack et structure du dépôt

### Stack

| Partie | Choix |
| --- | --- |
| Runtime | Node 24 LTS |
| Monorepo | npm workspaces (`web`, `server`, `shared`) |
| Front | React 19 + Vite + TypeScript, `react-router`, `@tanstack/react-query`, `vite-plugin-pwa`, `react-image-crop` |
| Polices | `@fontsource` (auto-hébergées, pas de Google Fonts) |
| Back | Fastify 5 + TypeScript, `@fastify/cookie`, `@fastify/multipart`, `@fastify/static`, `@fastify/rate-limit` |
| Base | `better-sqlite3` + `drizzle-orm` + `drizzle-kit`, FTS5 |
| Validation | Zod 4 (schémas partagés dans `shared`, `z.toJSONSchema` pour les sorties structurées IA) |
| IA | `@google/genai` (Gemini), `@anthropic-ai/sdk` (Claude) |
| Dev | `tsx` (serveur en watch), `concurrently` |

### Arborescence cible

```
trace/
├── package.json              # workspaces + scripts racine
├── tsconfig.base.json
├── .env.example
├── Dockerfile
├── docker-compose.yml
├── shared/
│   └── src/
│       ├── api.ts            # types des réponses API (DTO)
│       └── ai-schemas.ts     # schémas Zod des sorties IA
├── server/
│   ├── drizzle.config.ts
│   ├── drizzle/              # migrations générées + migration FTS custom
│   └── src/
│       ├── index.ts          # démarrage : migrations, Fastify, worker
│       ├── config.ts         # lecture et validation des variables d'env (Zod)
│       ├── db/
│       │   ├── client.ts     # better-sqlite3 (WAL, foreign_keys ON) + drizzle
│       │   └── schema.ts
│       ├── auth.ts
│       ├── routes/           # books, sessions, captures, notes, synthesis, further, search, export
│       ├── services/         # openLibrary, covers, consolidation, markdownExport
│       ├── ai/
│       │   ├── provider.ts   # interface AiProvider + fabrique selon l'env
│       │   ├── gemini.ts
│       │   ├── claude.ts
│       │   ├── structured.ts # appel + JSON.parse + Zod + 1 relance
│       │   └── prompts/      # extraction.ts, grouping.ts, synthesis.ts, further.ts
│       ├── worker/
│       │   ├── loop.ts       # boucle unique, un job à la fois
│       │   ├── extraction.ts
│       │   ├── consolidation.ts
│       │   ├── further.ts
│       │   └── purge.ts
│       └── scripts/
│           ├── ai-benchmark.ts
│           └── backup.ts
└── web/
    ├── index.html
    ├── vite.config.ts
    ├── public/icons/         # icônes PWA
    └── src/
        ├── main.tsx
        ├── router.tsx
        ├── api/              # client fetch + hooks React Query
        ├── styles/           # tokens.css, global.css
        ├── components/       # Button, IconButton, Card, Sheet, Tabs, MonoLabel, Mark…
        ├── features/
        │   ├── auth/         # écran de connexion
        │   ├── library/      # écran 1
        │   ├── add-book/     # écran 2
        │   ├── session/      # écran 3 + feuille « Texte » + file d'upload
        │   ├── editor/       # écran 4
        │   ├── session-end/  # écran 5
        │   ├── book/         # écrans 6a, 6b, 6c
        │   └── search/       # écran 7
        └── lib/              # image (resize/export), dates fr, couleurs de livre
```

---

## 3. Modèle de données détaillé

Le cadrage donne 8 tables. Les champs **en gras** sont des ajouts justifiés par les maquettes ou le fonctionnement du worker. Les dates sont des entiers en millisecondes (`integer({ mode: 'timestamp_ms' })`).

**`books`** : id, title, author, **year** (nullable), cover_url (URL Open Library d'origine), **cover_path** (fichier local, nullable), open_library_id, created_at.

**`reading_sessions`** : id, book_id (FK, cascade), started_at, ended_at, status (`active` | `consolidating` | `closed`), comment, **consolidation_step** (`notes` | `synthesis` | null), **error** (nullable).

**`captures`** : id, session_id (FK, cascade), position (ordre dans la session), kind (`photo` | `text`), image_path (nullable), status (`uploaded` | `processing` | `done` | `error`), error (message lisible en français), **error_kind** (`illegible` | `technical` | null), **ai_remark** (remarque de lisibilité de l'IA, nullable), **attempts**, prompt_version, **created_at**, **processed_at**.

**`passages`** : id, capture_id (FK, cascade), book_id (FK, cascade), **position** (ordre dans la capture), text, page (nullable), unclear (booléen).

**`notes`** : id, book_id (FK, cascade), session_id (session de création, FK set null), title, reformulation, **comment** (nullable), user_edited (booléen), **prompt_version**, created_at, updated_at.

**`note_passages`** : note_id, passage_id (clé primaire composite, cascade des deux côtés).

**`book_syntheses`** : book_id (PK, FK cascade), summary, key_ideas (JSON `string[]`), notes_count, generated_at, prompt_version.

**`book_further`** : book_id (PK, FK cascade), **status** (`pending` | `processing` | `done` | `error`), **headline** (repère court du bloc Contexte, ex. « 1637 »), context, related_concepts (JSON `{ name, description }[]`), critiques (JSON `string[]`), questions (JSON `string[]`), **error**, generated_at, **prompt_version**.

### Index FTS5

Une table virtuelle unique, créée par une migration SQL **custom** (`drizzle-kit generate --custom`), car Drizzle ne modélise pas les tables virtuelles :

```sql
CREATE VIRTUAL TABLE search_index USING fts5(
  kind UNINDEXED,     -- 'book' | 'note' | 'passage' | 'session_comment' | 'note_comment'
  ref_id UNINDEXED,
  book_id UNINDEXED,
  title,
  body,
  tokenize = 'unicode61 remove_diacritics 2'
);
```

Synchronisation par **triggers SQL** (`AFTER INSERT / UPDATE / DELETE`) sur `books.title`, `notes.title` + `notes.reformulation`, `notes.comment`, `passages.text` et `reading_sessions.comment`. Les commentaires de note ont leur propre `kind` pour alimenter le filtre « Mes commentaires ».

### Démarrage de la base

- `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`
- Les migrations s'appliquent au démarrage du serveur (`migrate()` de `drizzle-orm/better-sqlite3/migrator`).
- **Reprise après crash**, au démarrage : les captures `processing` repassent à `uploaded`, et les `book_further` en `processing` repassent à `pending`.

---

## 4. API REST

Toutes les routes sont sous `/api`, protégées par le cookie d'authentification, sauf `/api/auth/login` et `/api/health`. Les corps de requête sont validés par Zod (ou par les schémas JSON de Fastify).

| Méthode et route | Rôle |
| --- | --- |
| `POST /api/auth/login` `{ password }` | Pose le cookie de session |
| `POST /api/auth/logout` | Supprime le cookie |
| `GET /api/auth/me` | 200 si connecté, sinon 401 |
| `GET /api/health` | Healthcheck Docker |
| `GET /api/books` | Liste des livres, triée par dernière session, avec `notesCount`, `lastSessionAt` ; plus le total de notes et la session active (pour l'écran 1) |
| `GET /api/books/lookup?q=` | Recherche Open Library (titre, auteur ou ISBN), 8 résultats max |
| `POST /api/books` `{ title, author, year?, openLibraryId?, coverId?, startSession }` | Crée le livre, télécharge la couverture, démarre une session si demandé |
| `GET /api/books/:id` | Détail : livre, `notesCount`, `sessionsCount`, session active éventuelle |
| `PATCH /api/books/:id` | Modifier titre, auteur, année |
| `DELETE /api/books/:id` | Supprimer le livre et tout son contenu (cascade + fichiers) |
| `GET /api/books/:id/cover` | Image de couverture (fichier local) |
| `GET /api/books/:id/export` | Export Markdown (`Content-Disposition: attachment`) |
| `GET /api/sessions/active` | Session active (ou `null`) |
| `POST /api/books/:id/sessions` | Démarre une session. 409 si une session active existe sur un autre livre (le front propose alors de la terminer) |
| `GET /api/sessions/:id` | Session + livre + numéro de session + captures (avec extrait du premier passage, page, statut, erreur) |
| `PATCH /api/sessions/:id` `{ comment }` | Commentaire de fin de session |
| `POST /api/sessions/:id/end` | Termine : `active` → `consolidating` (ou suppression si aucune capture) |
| `POST /api/sessions/:id/retry` | Relance une consolidation en erreur, à partir de `consolidation_step` |
| `GET /api/sessions/:id/summary` | Données de l'écran 5 : durée, nb de captures, de passages, notes touchées, étape en cours, captures ignorées |
| `POST /api/sessions/:id/captures` (multipart, champ `photo`) | Crée une capture photo (`uploaded`) |
| `POST /api/sessions/:id/captures/text` `{ text, page? }` | Crée une capture texte et son passage (`done`) |
| `POST /api/captures/:id/retry` | « Relancer l'IA » : `error` → `uploaded` (si l'image existe encore) |
| `POST /api/captures/:id/retake` (multipart) | « Reprendre » : remplace l'image, garde la position, supprime les anciens passages, repasse en `uploaded` |
| `DELETE /api/captures/:id` | Supprime une capture (session active uniquement) |
| `GET /api/books/:id/notes` | Notes du livre, dans l'ordre des pages, avec passages, plage de pages et numéro de session |
| `PATCH /api/notes/:id` `{ title?, reformulation?, comment? }` | Modifier une note. `user_edited = true` si le titre ou la reformulation change (pas pour le seul commentaire) |
| `DELETE /api/notes/:id` | Supprimer une note |
| `PATCH /api/passages/:id` `{ text?, page? }` | Corriger un passage mal lu |
| `GET /api/books/:id/synthesis` | Synthèse courante |
| `PATCH /api/books/:id/synthesis` `{ summary?, keyIdeas? }` | Modifier la synthèse |
| `GET /api/books/:id/further` | Contenu « Plus loin » et son statut |
| `POST /api/books/:id/further` | Génère ou régénère (`pending`) |
| `PATCH /api/books/:id/further` | Modifier le contenu |
| `GET /api/search?q=&type=` | Recherche FTS5 (`type` : `all` | `notes` | `comments` | `books`) |

En production, Fastify sert aussi `web/dist` en statique, avec un repli sur `index.html` pour les routes du front.

---

## 5. Couche IA

### Interface

```ts
export interface AiProvider {
  readonly name: 'gemini' | 'claude';
  readonly model: string;
  /** Appel avec image. Renvoie le texte JSON brut. */
  extract(input: { image: Buffer; mimeType: 'image/jpeg'; system: string; prompt: string; jsonSchema: object }): Promise<string>;
  /** Appel texte seul. Renvoie le texte JSON brut. */
  generate(input: { system: string; prompt: string; jsonSchema: object }): Promise<string>;
}
```

- `getProvider(task: 'extraction' | 'grouping' | 'synthesis' | 'further')` lit `AI_PROVIDER_<TASK>` (sinon `AI_PROVIDER`) et renvoie l'implémentation.
- Chaque implémentation utilise le **mode de sortie structurée** de son SDK (schéma JSON généré par `z.toJSONSchema` depuis le schéma Zod partagé). Le modèle est lu dans `GEMINI_MODEL` ou `CLAUDE_MODEL` : aucun nom de modèle codé en dur.
- `runStructured(provider, call, zodSchema)` : appel → `JSON.parse` → `safeParse`. En cas d'échec, **une seule relance** en ajoutant au prompt l'erreur de validation. Second échec : lever une `AiOutputError`. Les erreurs réseau et 429/5xx passent par les relances intégrées des SDK.

### Prompts versionnés

Un fichier par traitement dans `server/src/ai/prompts/`, qui exporte `{ version: 'extraction@1', system, buildPrompt(...) }`. Toute modification du texte d'un prompt **incrémente la version**. La version est enregistrée avec chaque résultat (`captures.prompt_version`, `notes.prompt_version`, `book_syntheses.prompt_version`, `book_further.prompt_version`).

### Schémas de sortie (dans `shared/src/ai-schemas.ts`)

**1. Extraction**

```ts
z.object({
  legibility: z.enum(['good', 'partial', 'unreadable']),
  remark: z.string().nullable(),          // ex. « Le bas de la page est flou. »
  highlightDetected: z.boolean(),
  passages: z.array(z.object({
    text: z.string().min(1),
    page: z.number().int().nullable(),
    unclear: z.boolean(),
  })),
})
```

Traitement du résultat : `unreadable`, ou aucun passage → capture en `error`, `error_kind = 'illegible'`, `error = remark` (carte « PEU LISIBLE », image conservée). Sinon → passages insérés, `ai_remark = remark`, image supprimée, `done`.

**2. Regroupement en notes**

```ts
z.object({
  merges: z.array(z.object({ passageIds: z.array(z.number()).min(2) })), // passages coupés entre deux photos, dans l'ordre
  notes: z.array(z.object({
    existingNoteId: z.number().nullable(), // null = nouvelle note
    title: z.string().min(1),
    reformulation: z.string().min(1),
    passageIds: z.array(z.number()).min(1),
  })),
})
```

Application côté serveur, dans **une transaction** :

1. Vérifier que tous les ids existent : les passages appartiennent à la session, les notes au livre. Sinon, la sortie est invalide (relance).
2. **Fusions** : c'est le serveur qui concatène les textes, pas l'IA, pour garantir le mot pour mot. Le premier passage garde son id et sa page ; si son texte finit par un trait d'union de césure, on le retire et on colle sans espace, sinon on colle avec un espace. Les passages suivants sont supprimés, et leurs ids sont remplacés par le premier dans les notes.
3. Chaque passage de la session doit être rattaché à au moins une note. Sinon, la sortie est invalide.
4. `existingNoteId` renseigné : on ajoute les liens `note_passages`. Le titre et la reformulation ne sont mis à jour **que si `user_edited = false`**.
5. `existingNoteId` null : on crée la note (`session_id` = la session, `prompt_version`).

**3. Synthèse**

```ts
z.object({
  summary: z.string().min(1),   // prose ; une expression-clé peut être entourée de ** **
  keyIdeas: z.array(z.string()).min(1).max(10),
})
```

**4. Pour aller plus loin**

```ts
z.object({
  context: z.object({ headline: z.string().max(20), text: z.string() }),
  relatedConcepts: z.array(z.object({ name: z.string(), description: z.string() })).min(2).max(6),
  critiques: z.array(z.string()).min(1).max(4),
  questions: z.array(z.string()).min(2).max(5),
})
```

### Consignes obligatoires des prompts (en français)

**Extraction** (`extraction@1`). Entrée : l'image + le titre du livre.
- Recopier le texte **mot pour mot**, sans corriger, compléter ni reformuler.
- S'il y a du surlignage (feutre ou surligneur jaune numérique), extraire **uniquement** les passages surlignés.
- Sans surlignage, retenir les 1 à 5 passages clés de la zone visible.
- Un passage coupé (bord de photo, fin de page) ou en partie illisible est extrait tel quel avec `unclear: true`, sans compléter les mots manquants.
- Numéro de page : seulement s'il est imprimé et lisible ; sinon `null`. Sur une double page, chaque passage porte sa propre page.
- `remark` : une phrase courte en français sur la lisibilité, ou `null`.

**Regroupement** (`grouping@1`). Entrée : passages de la session (id, page, texte, `unclear`, ordre des captures) + notes existantes du livre (id, titre, reformulation, `user_edited`).
- Une note = un concept. Réutiliser une note existante si le concept y est déjà.
- Fidélité avant style : la reformulation ne doit rien affirmer qui ne soit pas dans les passages. Deux à quatre phrases, en français, à la troisième personne ou à l'infinitif.
- Les notes marquées `user_edited` servent de contexte : on peut leur rattacher des passages, mais leur texte ne doit pas être proposé à la réécriture.
- Repérer les passages consécutifs qui forment une seule phrase coupée entre deux photos et les déclarer dans `merges`.
- Titre court (3 à 7 mots), sans guillemets.

**Synthèse** (`synthesis@1`). Entrée : toutes les notes du livre (titre + reformulation + commentaire éventuel), titre, auteur.
- Uniquement à partir des notes : aucune connaissance extérieure sur le livre.
- Résumé : 3 à 5 phrases. Mettre au plus une expression-clé entre `**`.
- Idées clés : 5 à 10 s'il y a assez de notes, sinon une par note au maximum. Une phrase chacune.

**Pour aller plus loin** (`further@1`). Entrée : titre, auteur, année, synthèse, titres des notes.
- Connaissances du modèle autorisées, mais **aucune citation entre guillemets, aucune référence précise** (titre d'article, numéro de page, date de publication d'un commentaire, nom de critique inventé).
- En cas de doute sur un livre peu connu, rester général plutôt qu'inventer.
- `headline` : un repère très court (une année, un lieu, un courant).
- Questions de réflexion tournées vers le lecteur (tutoiement), en lien avec les notes.

---

## 6. Worker

Une boucle unique dans le processus du serveur (`setTimeout` récursif, toutes les secondes quand il n'y a rien à faire). **Un seul job à la fois**, choisi dans cet ordre de priorité :

1. **Extraction** : la plus ancienne capture `uploaded` (ordre `created_at`). Elle passe en `processing`, `attempts + 1`, puis l'appel IA. Succès : passages + suppression de l'image + `done`. Échec de validation après relance, ou erreur technique : `error`, `error_kind = 'technical'`, message lisible.
2. **Consolidation** : une session `consolidating`, `error` vide, dont **aucune capture n'est en `uploaded` ou `processing`**. Les captures en `error` sont ignorées.
   - Étape `notes` : regroupement (§ 5). Succès → `consolidation_step = 'synthesis'`.
   - Étape `synthesis` : synthèse régénérée en entier à partir de toutes les notes du livre, `upsert` dans `book_syntheses`. Succès → `status = 'closed'`, `consolidation_step = null`, `ended_at` déjà posé à la fin de session.
   - Échec : `reading_sessions.error` renseigné. La route `retry` l'efface, et la boucle reprend à l'étape enregistrée.
   - Cas particulier : aucun passage dans la session (toutes les captures en erreur) → passer directement à `closed`, sans IA.
3. **Plus loin** : un `book_further` en `pending` → `processing` → `done` ou `error`.

**Purge** (une fois par heure) : pour les captures en `error` depuis plus de 7 jours, supprimer l'image et mettre `image_path = null`. Le bouton « Relancer l'IA » est alors masqué ; seul « Reprendre » reste.

Journaliser chaque job (début, durée, résultat) avec le logger de Fastify (pino).

---

## 7. Front : design et principes communs

### Jetons de design (à affiner sur les maquettes)

```css
:root {
  --bg: #0b0b0c;            /* fond général */
  --surface: #18181a;       /* cartes */
  --surface-2: #232326;     /* placeholders, boutons ronds */
  --border: #2a2a2d;
  --text: #f4f3ee;
  --text-muted: #9a9aa0;
  --accent: #e6ff4c;        /* jaune-vert : CTA, surlignage, numéros */
  --accent-ink: #0b0b0c;    /* texte sur l'accent */
  --cream: #f2f1ec;         /* boutons secondaires pleins, onglet actif */
  --paper: #ebe4d8;         /* encart « passage exact » */
  --ai: #b9a5ff;            /* contenus rédigés par l'IA */
  --ai-surface: #1f1b36;
  --ok: #3ddc97;            /* PRÊTE */
  --busy: #ffd23f;          /* LECTURE PAR L'IA */
  --danger: #ff6b5e;        /* PEU LISIBLE / erreur */
  --radius-card: 28px;
  --radius-pill: 999px;
}
```

- **Titres** : grotesque très gras, interlignage serré, léger crénage négatif (`Inter Tight` 800).
- **Corps** : `Inter` 400/500.
- **Étiquettes** : capitales monospace espacées (`JetBrains Mono`, `letter-spacing: .12em`), ex. « TOUS LES LIVRES », « SESSION 04 · 22:14 ».
- Composant `Mark` : surlignage accent (fond `--accent`, texte `--accent-ink`, petit rayon), pour les expressions-clés de la synthèse et les résultats de recherche.
- Application **mobile d'abord**, largeur maximale ~480 px centrée sur grand écran. Zones tactiles ≥ 44 px, `env(safe-area-inset-*)` pour l'encoche et la barre du bas.
- Couleur de pastille d'un livre (écran 7) : dérivée de l'id du livre (palette fixe de 6 couleurs).
- Dates et heures en `fr-FR` via `Intl` (« mis à jour le 20 déc. », « Envoyée il y a 8 s »).

### Données et navigation

- React Query pour tout l'accès API. Le **polling à 3 s** se fait par `refetchInterval` conditionnel : actif seulement tant qu'une capture est en `uploaded`/`processing`, qu'une session est en `consolidating` ou que « Plus loin » est en `pending`/`processing`.
- Un 401 renvoie vers l'écran de connexion.
- Routes : `/login`, `/` (bibliothèque), `/books/new` (feuille), `/books/:id` (onglet par `?tab=synthese|notes|plus-loin`), `/sessions/:id`, `/sessions/:id/edit` (éditeur), `/sessions/:id/end`, `/search`.

---

## 8. Phases et étapes

### Phase 0 — Socle

**0.1 Initialiser le monorepo**
- `package.json` racine avec workspaces `web`, `server`, `shared` ; `tsconfig.base.json` en `strict`.
- Scripts racine : `dev` (serveur + Vite en parallèle via `concurrently`), `build`, `start`, `db:generate`.
- `.gitignore` : `node_modules`, `dist`, `.env`, `data/`.
- Les scripts doivent tourner sous Windows (pas de `rm -rf` ni de variables d'env inline : utiliser `rimraf`, `cross-env` si nécessaire).
- *Fini quand* : `npm install` puis `npm run dev` démarre les deux processus.

**0.2 Squelette serveur**
- `config.ts` : lecture et validation Zod des variables d'env (§ 9). Le serveur refuse de démarrer si une variable obligatoire manque, avec un message clair.
- Fastify avec logger, `GET /api/health`, service statique de `web/dist` avec repli SPA (en production seulement).
- Proxy Vite `/api` → `http://localhost:3000` en dev.
- *Fini quand* : `curl localhost:3000/api/health` renvoie `{ "ok": true }`.

**0.3 Base de données**
- `schema.ts` avec les **8 tables complètes** (§ 3) dès maintenant, pour éviter les migrations en cascade.
- Migration générée par `drizzle-kit`, puis migration custom pour FTS5 + triggers.
- Pragmas, migrations au démarrage, reprise après crash.
- *Fini quand* : le fichier SQLite est créé au démarrage et `search_index` existe.

**0.4 Authentification**
- `POST /api/auth/login` : comparaison en temps constant (`crypto.timingSafeEqual`) avec `APP_PASSWORD`. Limite à 5 essais par minute (`@fastify/rate-limit`).
- Cookie signé (`SESSION_SECRET`), `httpOnly`, `secure` en production, `sameSite: 'strict'`, durée 1 an.
- Hook `onRequest` qui protège toutes les routes `/api/*` sauf `login` et `health`.
- *Fini quand* : un appel sans cookie renvoie 401, et 200 après connexion.

**0.5 Squelette front**
- Vite + React + TS, router, React Query, `tokens.css`, polices, composants de base (`Button` plein accent / plein crème / contour, `IconButton` rond, `Card`, `Sheet` (feuille du bas avec poignée), `Tabs` en pilule, `MonoLabel`, `Mark`, `Spinner`).
- **Écran de connexion** (non maquetté) : titre « trace », champ mot de passe, bouton accent « Entrer ». Même style que le reste.
- Page d'accueil provisoire protégée.
- *Fini quand* : connexion et déconnexion fonctionnent en local.

**0.6 PWA**
- `vite-plugin-pwa` : manifest (`name: "trace"`, `lang: "fr"`, `display: "standalone"`, `background_color` et `theme_color` = `--bg`, `start_url: "/"`), icônes 192, 512 et maskable, `apple-touch-icon`.
- Service worker : précache du shell de l'app ; `/api/*` en `NetworkOnly` (le mode hors ligne est hors MVP).
- Balises iOS : `apple-mobile-web-app-capable`, `viewport-fit=cover`.
- *Fini quand* : Lighthouse signale l'app comme installable (via `vite preview`).

**0.7 Docker**
- `Dockerfile` multi-étapes sur `node:24-bookworm-slim` : l'étape de build installe `python3 make g++` (au cas où `better-sqlite3` doit compiler), `npm ci`, build `shared`, `web` et `server` ; l'étape finale ne copie que `dist` et les dépendances de production, et tourne en utilisateur `node`.
- `docker-compose.yml` : un service `app`, `env_file: .env`, `ports: ["127.0.0.1:3000:3000"]` (pas d'exposition publique : Tailscale fait le proxy), volume **bind** `./data:/data` (base, uploads, couvertures, sauvegardes accessibles depuis l'hôte), `restart: unless-stopped`, `healthcheck` sur `/api/health`.
- `.env.example` complet et commenté.
- *Fini quand* : `docker compose up --build` sert l'app sur `localhost:3000`.

**0.8 Déploiement** — à faire par l'utilisateur avec le guide § 9.
- *Fini quand* : l'icône est sur le téléphone et ouvre l'écran de connexion en HTTPS.

### Phase 0 bis — Couche IA et test des fournisseurs

**0b.1 Couche IA** : `provider.ts`, `gemini.ts`, `claude.ts`, `structured.ts` (§ 5). Les deux implémentations gèrent l'image en base64 JPEG.

**0b.2 Prompt et schéma d'extraction** (`extraction@1`), dans leur version finale.

### Phase 1 — Capture

**1.1 Livres (back)**
- `services/openLibrary.ts` : `GET https://openlibrary.org/search.json?q=…&fields=key,title,author_name,first_publish_year,cover_i&limit=8`. Si la saisie ressemble à un ISBN (10 ou 13 chiffres, tirets tolérés), interroger `isbn:<valeur>`. En-tête `User-Agent` générique (`trace/1.0`), surchargeable par `OPENLIBRARY_USER_AGENT`. Délai max 8 s ; en cas d'échec, renvoyer une liste vide et un indicateur `unavailable`.
- `services/covers.ts` : à la création, si `coverId`, télécharger `https://covers.openlibrary.org/b/id/<coverId>-M.jpg` dans `/data/covers/<bookId>.jpg`. Un échec n'empêche pas la création.
- Routes livres (§ 4). Le tri de `GET /api/books` : date de la dernière session, sinon date de création, décroissant.
- *Fini quand* : on crée un livre par recherche et un livre à la main, et la couverture s'affiche via `/api/books/:id/cover`.

**1.2 Sessions (back)**
- Démarrage : 409 avec le livre concerné si une session est active ailleurs ; si elle est sur le même livre, la renvoyer.
- Numéro de session = rang de la session parmi celles du livre (calculé, pas stocké).
- Fin : session sans capture → supprimée ; sinon `consolidating`, `consolidation_step = 'notes'`, `ended_at = now`.
- *Fini quand* : démarrer, consulter et terminer une session fonctionnent avec `curl`.

**1.3 Captures (back)**
- Upload multipart, limite 15 Mo, JPEG ou PNG uniquement, fichier écrit dans `/data/uploads/<captureId>.jpg`. `position = max(position) + 1` dans la session. Refus si la session n'est pas `active`.
- Capture texte : la capture et son passage (`page` facultative, `unclear = false`) sont créés dans la même transaction, statut `done`.
- `retry`, `retake`, `delete` (§ 4). `retake` est aussi autorisé pendant `consolidating`, tant que la consolidation n'a pas commencé.
- *Fini quand* : un upload crée une capture `uploaded` et le fichier sur disque.

**1.4 Worker d'extraction (back)**
- Boucle, extraction, purge et reprise après crash (§ 6).
- *Fini quand* : une photo envoyée par `curl` passe à `done` avec ses passages, et son fichier disparaît. Une photo floue passe en `error` avec un message « peu lisible ».

**1.5 Écran 1 — Bibliothèque (version de base)**
- En-tête : étiquette « N LIVRES · M NOTES », titre « Ma » + « bibliothèque » sur fond accent, bouton rond Recherche (inactif jusqu'à la phase 3).
- Carte « SESSION OUVERTE » si une session est active : couverture, titre, « Auteur · N pages envoyées », bouton accent « Reprendre la session ».
- Liste « TOUS LES LIVRES » : couverture (ou placeholder avec icône livre), titre, auteur, « N notes » à droite. Toucher un livre ouvre sa fiche (placeholder jusqu'à la phase 2).
- Bouton flottant crème « + Nouveau livre ».
- État vide : un message d'accueil et le bouton d'ajout.

**1.6 Écran 2 — Ajouter un livre**
- Feuille du bas plein écran : « Nouveau livre », bouton fermer.
- Champ « TITRE, AUTEUR OU ISBN » avec recherche déclenchée après 400 ms sans frappe ; étiquette « N RÉSULTATS · OPEN LIBRARY ».
- Résultats : vignette avec initiales (ex. « DM »), titre, « Auteur · année ». Sélection unique avec bordure accent et coche.
- Lien « Pas dans la liste ? Saisir à la main » → formulaire titre (obligatoire), auteur, année.
- Boutons : « Plus tard » (crée le livre, retour à la bibliothèque) et « Commencer à lire → » (crée le livre et démarre une session, puis va à l'écran 3).
- Si une session est active ailleurs : dialogue « Une session est ouverte sur *X*. La terminer et commencer celle-ci ? ».

**1.7 Écran 3 — Session de lecture**
- En-tête : retour, « ● SESSION 04 · 22:14 » (heure de début), titre du livre.
- Deux tuiles : « Photographier une page » (accent, grande) et « Texte » (sombre).
- Étiquette « PAGES DE CETTE SESSION · N » et, à droite, « L'IA lit en arrière-plan ».
- Cartes de capture, par position :
  - **Envoi en cours** (local) : « ENVOI… », avec « Réessayer » si l'upload échoue.
  - **`uploaded` / `processing`** : « ◌ LECTURE PAR L'IA… », barre de progression simulée (progression asymptotique selon le temps écoulé), « Envoyée il y a N s ».
  - **`done`** : « ✓ PRÊTE · P. 9 » (page du premier passage, si connue), extrait du premier passage entre guillemets français, tronqué à 2 lignes. Si `ai_remark` ou un passage `unclear` : petite mention « partiellement lisible ».
  - **`error`** : bordure rouge, « ⓘ PEU LISIBLE » (`illegible`) ou « ⓘ ERREUR » (`technical`), message, boutons « Reprendre » (relance l'appareil photo, puis l'éditeur, puis `retake`) et « Relancer l'IA » (masqué si l'image a été purgée).
  - Appui long ou menu sur une carte : « Supprimer ».
- Bouton crème fixe en bas : « Terminer la session → ». Il appelle `end` puis va à l'écran 5. Si des captures sont en erreur, demander d'abord : « N pages n'ont pas pu être lues et seront ignorées. Terminer quand même ? »
- Polling à 3 s tant qu'une capture n'est pas finie.

**1.8 Écran 4 — Recadrer et surligner**
- Ouverture de l'appareil : `<input type="file" accept="image/*" capture="environment">` caché, déclenché par la tuile « Photographier une page ».
- **Chargement** : `createImageBitmap(file, { imageOrientation: 'from-image' })`, puis réduction immédiate à 2 000 px sur le côté long dans un canvas. C'est l'**image de travail** (pour la fluidité comme pour l'envoi).
- En-tête : fermer (abandon, retour à la session), « Surligne le passage » + « PAGE N · FACULTATIF » (N = position de la future capture), bouton appareil photo (reprendre la photo).
- **Surligneur** (outil par défaut) : traits au doigt (Pointer Events, `touch-action: none`), stockés en coordonnées de l'image de travail. Rendu en jaune `rgba(255, 230, 0, 0.45)` en mode `multiply`, épaisseur ≈ 3,5 % de la largeur de l'image, extrémités rondes : le texte reste lisible pour l'IA.
- **Recadrer** : `react-image-crop`, rectangle libre, coins mis en valeur en accent. Le rectangle est stocké en coordonnées de l'image de travail ; hors du mode recadrage, la zone exclue est assombrie.
- **Annuler** : retire le dernier trait (ou annule le dernier recadrage). **Corbeille** : efface tout le surlignage.
- Indication sous la barre d'outils : « Sans surlignage, l'IA repère seule les passages clés ».
- **Export** : canvas à la taille du recadrage, on y dessine l'image puis les traits décalés, puis `toBlob('image/jpeg', 0.85)`.
- Boutons : « Envoyer » (envoie, retour à l'écran 3) et « Envoyer, page suivante → » (envoie et rouvre l'appareil aussitôt).

**1.9 File d'envoi et enchaînement**
- File d'envoi en mémoire, au niveau de l'app : elle survit à la navigation entre écrans, pas à un rechargement (acceptable pour le MVP). Une relance manuelle par carte si échec.
- **Point critique** : dans le gestionnaire de « Envoyer, page suivante », appeler `fileInput.click()` **de façon synchrone**, avant tout `await`. Sinon le navigateur bloque l'ouverture de l'appareil (geste utilisateur requis). Mettre le blob dans la file, puis lancer l'export et l'upload en arrière-plan.
- *Fini quand* : 10 photos s'enchaînent sur un vrai téléphone sans attendre l'IA, et toutes passent à « PRÊTE ».

**1.10 Saisie texte**
- La tuile « Texte » ouvre une feuille : zone de texte « Recopie le passage », champ « Page (facultatif) », bouton « Ajouter ». La carte apparaît aussitôt en « PRÊTE ».

**Jalon de la phase 1** : test sur un vrai livre. Si l'aller-retour vers l'appareil photo natif est trop lent, prévoir le repli `getUserMedia` (étape 5.2) **avant** d'attaquer la phase 2.

### Phase 2 — Notes et synthèse

**2.1 Regroupement (back)** : prompt `grouping@1`, schéma et application transactionnelle (§ 5).

**2.2 Synthèse (back)** : prompt `synthesis@1`, `upsert` dans `book_syntheses` avec `notes_count`.

**2.3 Pipeline de consolidation** : étapes, reprise et erreurs dans le worker (§ 6). Routes `retry` et `summary`.
- `summary` renvoie : numéro de session, durée en minutes, titre du livre, nombre de captures `done` (« pages lues »), de passages, les notes **touchées** par la session (créées, ou ayant reçu un passage de la session, via `note_passages`), l'étape en cours, l'erreur éventuelle, le nombre de captures ignorées.
- *Fini quand* : une session de 3 photos produit des notes cohérentes et une synthèse, et une deuxième session rattache ses passages aux notes existantes sans toucher une note modifiée à la main.

**2.4 Écran 5 — Fin de session**
- Étiquette « SESSION 04 · 22 MIN · DISCOURS DE LA MÉTHODE ». Titre « Belle session. » + « Voilà ce qui reste. » (seconde ligne en gris).
- Trois tuiles : pages lues, passages, notes (tuile accent).
- Pendant l'étape `notes` : squelettes animés à la place des notes, avec « L'IA regroupe tes passages… ».
- Liste numérotée des notes touchées (« 01 », « 02 »… en accent). Toucher une note ouvre la fiche, onglet Notes.
- Pendant l'étape `synthesis` : pastille violette « Synthèse du livre en cours de mise à jour… ».
- En cas d'erreur : message et bouton « Relancer ».
- « TON MOT DE LA FIN · FACULTATIF » : zone de texte, espace réservé « Ce qui t'a marqué, à quoi ça te fait penser… », enregistrée par `PATCH` (au départ de l'écran, et en différé pendant la frappe).
- Boutons « Passer » (bibliothèque) et « Voir le livre → » (fiche). Les deux enregistrent le commentaire s'il n'est pas vide.

**2.5 Écran 6 — Fiche livre : en-tête et onglet Synthèse (6a)**
- En-tête : retour, menu « … », couverture, « AUTEUR · ANNÉE » en étiquette, titre, « N notes · N sessions ».
- Bouton accent « Reprendre la lecture » : ouvre la session active de ce livre, sinon en démarre une (avec le dialogue de conflit si besoin).
- Onglets en pilule : « Synthèse », « Notes · N », « Plus loin ».
- **Synthèse** : étiquette « EN BREF · MIS À JOUR LE 20 DÉC. », résumé en grand corps, expressions entre `**` rendues avec `Mark`. Puis les idées clés numérotées (« 01 » en accent, gros chiffres), séparées par des filets.
- État vide : « La synthèse apparaîtra après ta première session. »
- Mode édition (depuis le menu « … » → « Modifier la synthèse ») : zone de texte pour le résumé, liste éditable des idées (ajout, suppression). Avertissement : « Elle sera régénérée à la fin de ta prochaine session. »

**2.6 Onglet Notes (6b)**
- Étiquette « N NOTES · DANS L'ORDRE DES PAGES ». Tri : plus petite page des passages, puis date de création ; les notes sans page à la fin.
- Carte de note : « P. 21-22 · SESSION 02 », titre, reformulation, bouton crayon (édition).
- « Voir le passage exact » déplie l'encart papier : texte entre guillemets avec fond surligné, « TEXTE EXACT · P. 22 · +1 AUTRE ». Toucher « +1 autre » affiche tous les passages. Un passage `unclear` porte la mention « peu lisible ». Chaque passage est modifiable (texte, page).
- Commentaire : pastille « MOI » + texte. En édition, champ « Mon commentaire ».
- Édition de note : titre, reformulation, commentaire ; « Supprimer la note » avec confirmation. Un petit indicateur discret signale les notes `user_edited`.

**2.7 Menu « … » de la fiche**
- Modifier le livre (titre, auteur, année), Modifier la synthèse, Exporter en Markdown (phase 3), Supprimer le livre (confirmation explicite qui rappelle le nombre de notes).

**Jalon de la phase 2** : un livre lu sur 3 sessions a des notes propres et une synthèse à jour.

### Phase 3 — Consulter

**3.1 Bibliothèque, version finale** : compteurs de l'en-tête, tri par dernière session, bouton Recherche actif.

**3.2 Recherche (back)**
- Nettoyage de la saisie : découpage en mots, suppression des caractères spéciaux FTS, chaque mot devient `"mot"*` (préfixe, pour que « doute » trouve « douter »), combinés en ET.
- Requête sur `search_index`, tri `bm25`, 50 résultats max, extrait via `snippet()` et titre via `highlight()` avec des marqueurs neutres (ex. `\u0002…\u0003`), transformés en `Mark` côté front.
- Regroupement des résultats :
  - `passage` → remonter à la ou les notes liées (afficher la note, avec l'extrait du passage) ; un passage sans note (session en cours) s'affiche seul.
  - `note`, `book` : tels quels.
  - `note_comment`, `session_comment` → type « commentaire ».
  - Dédoublonner par note.
- Réponse : résultats + compteurs par type (pour les puces).

**3.3 Écran 7 — Recherche**
- Retour + titre « Retrouver ». Champ arrondi avec loupe et bouton d'effacement, focus automatique, recherche après 250 ms sans frappe.
- Puces de filtre : « Tout · N », « Notes · N », « Mes commentaires · N » (et « Livres · N » s'il y en a).
- Carte de résultat : pastille couleur du livre, « TITRE DU LIVRE · P. 33 » en étiquette, titre de la note avec `Mark`, extrait avec `Mark`. Toucher : fiche du livre, onglet Notes, défilement jusqu'à la note.
- Carte commentaire : bordure pointillée, pastille « MOI », texte avec `Mark`.
- États : saisie vide (« Cherche un mot dans tes notes, passages et commentaires »), aucun résultat.
- *Fini quand* : un mot-clé retrouve la note en moins d'une seconde.

**3.4 Export Markdown**
- `GET /api/books/:id/export` → `titre-du-livre.md` :

```markdown
# Titre
Auteur · Année

## Synthèse
Résumé…
1. Idée clé…

## Notes
### Titre de la note (p. 21-22, session 2)
Reformulation…
> Passage exact (p. 22)
**Mon commentaire :** …

## Sessions
- Session 1 · 20 déc. 2026 · 22 min — commentaire…

## Pour aller plus loin (généré par l'IA, à recouper)
…
```

- Bouton dans le menu « … ».

**3.5 Sauvegarde**
- `server/src/scripts/backup.ts` (`npm run backup` ; en production `node dist/scripts/backup.js`) : `db.backup('/data/backups/trace-AAAA-MM-JJ.db')` de `better-sqlite3`, puis suppression des fichiers de plus de 14 jours.
- La copie hors du VPS se configure côté hôte (guide § 9.7).

### Phase 4 — Pour aller plus loin

**4.1 Back** : prompt `further@1`, schéma, job du worker, routes `GET`, `POST` et `PATCH`.

**4.2 Onglet Plus loin (6c)**
- Bandeau violet : « ✦ RÉDIGÉ PAR L'IA · À RECOUPER », bouton rond « régénérer » à droite (confirmation si le contenu a été modifié à la main).
- Jamais généré : texte explicatif + bouton « Générer ». Pendant la génération : squelettes, polling à 3 s. En erreur : message + « Réessayer ».
- **CONTEXTE** : carte violette, repère en très grand (`headline`, ex. « 1637 »), puis le texte.
- **CONCEPTS LIÉS** : grille de cartes (2 colonnes ; une carte seule en fin de liste passe en pleine largeur, nom à gauche et description à droite).
- **CRITIQUES** (absent de la maquette mais requis par le cadrage) : liste de cartes sombres, même style que les concepts.
- **À MÉDITER** : questions en gros caractères gras ; la première sur fond accent, les autres sur fond sombre.
- Édition depuis le menu « … » (« Modifier Plus loin »).

**Jalon de la phase 4** : le contenu est jugé utile sur 2 livres réels.

### Phase 5 — Optionnel

**5.1 Scan de code-barres** (écran 2) : bouton affiché seulement si `'BarcodeDetector' in window` (Chrome Android ; pas Safari iOS). Il ouvre la caméra, lit l'EAN-13 et lance la recherche ISBN.

**5.2 Caméra intégrée** (`getUserMedia`), seulement si le test de la phase 1 montre que l'appareil natif est trop lent : vue caméra plein écran dans la PWA, bouton de déclenchement, passage direct à l'éditeur.

---

## 9. Guide de configuration

### 9.1 Variables d'environnement

Fichier `.env` à la racine (jamais commité), modèle dans `.env.example` :

| Variable | Obligatoire | Exemple | Rôle |
| --- | --- | --- | --- |
| `NODE_ENV` | oui | `production` | |
| `PORT` | non | `3000` | Port d'écoute dans le conteneur |
| `DATA_DIR` | non | `/data` | Base (`trace.db`), `uploads/`, `covers/`, `backups/` |
| `APP_PASSWORD` | oui | — | Mot de passe de l'app (long, généré) |
| `SESSION_SECRET` | oui | — | Signature du cookie, 32 octets aléatoires |
| `AI_PROVIDER` | oui | `gemini` | Fournisseur par défaut (`gemini` ou `claude`) |
| `AI_PROVIDER_EXTRACTION` | non | `gemini` | Surcharge par traitement |
| `AI_PROVIDER_GROUPING` | non | `claude` | |
| `AI_PROVIDER_SYNTHESIS` | non | | |
| `AI_PROVIDER_FURTHER` | non | | |
| `GEMINI_API_KEY` | si Gemini utilisé | — | Clé Google AI Studio |
| `GEMINI_MODEL` | si Gemini utilisé | — | Nom exact du modèle, à copier depuis AI Studio |
| `ANTHROPIC_API_KEY` | si Claude utilisé | — | Clé Claude Console |
| `CLAUDE_MODEL` | si Claude utilisé | `claude-sonnet-5-5` | Identifiant du modèle |
| `OPENLIBRARY_USER_AGENT` | non | `trace/1.0` | En-tête envoyé à Open Library |

`config.ts` vérifie que la clé du fournisseur de chaque traitement est bien présente.

Générer les secrets :

```bash
openssl rand -base64 24   # APP_PASSWORD
openssl rand -hex 32      # SESSION_SECRET
```

### 9.2 Clé API Gemini

1. Aller sur Google AI Studio (aistudio.google.com) avec un compte Google.
2. Menu **Get API key** → **Create API key**, en l'associant à un projet Google Cloud (créé automatiquement au besoin).
3. Copier la clé dans `GEMINI_API_KEY`.
4. Choisir le modèle dans la liste d'AI Studio (un modèle « Flash » suffit pour l'extraction) et recopier son nom exact dans `GEMINI_MODEL`.
5. Le quota gratuit suffit pour démarrer. Dans l'EEE, les règles des services payants s'appliquent même sur le quota gratuit (voir les conditions de l'API Gemini citées dans le cadrage).

### 9.3 Clé API Claude

1. Aller sur la Claude Console (platform.claude.com). L'abonnement Claude grand public ne donne pas accès à l'API.
2. **Billing** : acheter un petit crédit prépayé (quelques euros suffisent à ce volume) et fixer une **limite de dépense mensuelle**.
3. **API Keys** → **Create Key**, nommée par ex. « trace-vps ». La copier dans `ANTHROPIC_API_KEY` (elle n'est affichée qu'une fois).
4. `CLAUDE_MODEL` : identifiant du modèle (ex. `claude-sonnet-5-5` ; `claude-haiku-5-5` pour un coût minimal sur l'extraction).

### 9.4 Préparer le VPS

1. Installer Docker Engine et le plugin Compose (documentation officielle Docker pour la distribution du VPS).
2. Cloner le dépôt (le dossier `docs/` n'est pas versionné, ce n'est pas un problème pour le déploiement).
3. `cp .env.example .env`, puis remplir `.env` ; `chmod 600 .env`.
4. `mkdir -p data && sudo chown 1000:1000 data` (l'utilisateur `node` du conteneur a l'UID 1000).
5. `docker compose up -d --build`, puis `curl localhost:3000/api/health`.
6. Mise à jour par la suite : `git pull && docker compose up -d --build`.

### 9.5 Tailscale (HTTPS et accès)

1. Créer un compte Tailscale (gratuit en usage personnel).
2. Sur le VPS : installer Tailscale (script officiel `curl -fsSL https://tailscale.com/install.sh | sh`), puis `sudo tailscale up`, et valider la connexion dans le navigateur.
3. Dans la console d'administration Tailscale, onglet **DNS** : activer **MagicDNS** et **HTTPS Certificates**.
4. Sur le VPS : `sudo tailscale serve --bg 3000`. L'app est servie en HTTPS sur `https://<nom-machine>.<tailnet>.ts.net`. `tailscale serve status` affiche l'adresse.
5. Sur le téléphone : installer l'app Tailscale, se connecter au même compte, laisser le VPN actif.
6. Facultatif : un pare-feu sur le VPS qui ne laisse entrer que SSH (le port 3000 n'écoute de toute façon que sur `127.0.0.1`).

### 9.6 Installer la PWA sur le téléphone

- **Android (Chrome)** : ouvrir l'adresse `.ts.net`, se connecter, menu ⋮ → **Installer l'application**.
- **iPhone (Safari)** : ouvrir l'adresse, se connecter, bouton Partager → **Sur l'écran d'accueil**.
- Après une mise à jour de l'app, la fermer complètement et la rouvrir pour charger la nouvelle version.

### 9.7 Sauvegardes hors du VPS

1. Tâche cron quotidienne sur l'hôte (`crontab -e`) :
   ```cron
   0 3 * * * cd /chemin/vers/trace && docker compose exec -T app node dist/scripts/backup.js
   ```
2. Copie hors du VPS avec `rclone` vers un stockage au choix (Backblaze B2, Google Drive, un autre serveur…) : `rclone config` pour créer le distant, puis une seconde ligne cron :
   ```cron
   30 3 * * * rclone sync /chemin/vers/trace/data/backups distant:trace-backups
   ```
   `sync` reflète le dossier local, qui garde déjà 14 jours d'historique.
3. Restauration : arrêter le conteneur, remplacer `data/trace.db` par une sauvegarde, redémarrer.

### 9.8 Développement local (Windows)

1. Node 24 LTS, `npm install` à la racine.
2. `.env` à la racine avec `NODE_ENV=development` et `DATA_DIR=./data`.
3. `npm run dev` : l'API tourne sur `:3000`, le front Vite sur `:5173` (avec le proxy `/api`).
4. Pour tester sur le téléphone en dev : `npm run dev -- --host` et ouvrir l'adresse IP locale. L'input fichier et la caméra fonctionnent en HTTP ; le service worker et l'installation PWA demandent HTTPS, à tester sur le déploiement Tailscale (ou avec `tailscale serve 5173` sur le PC).

---

## 10. Récapitulatif des critères de fin

| Phase | Terminé quand |
| --- | --- |
| 0 | L'icône est sur le téléphone et ouvre une page protégée en HTTPS |
| 0 bis | Le fournisseur par défaut est choisi à partir de 10 vraies pages |
| 1 | Une session de 10 photos s'enchaîne sans attente et tous les passages sont extraits |
| 2 | Un livre lu sur 3 sessions a des notes propres et une synthèse à jour ; une note modifiée à la main n'est jamais réécrite |
| 3 | Un mot-clé retrouve la note en moins d'une seconde ; l'export Markdown est complet ; la sauvegarde quotidienne tourne |
| 4 | « Plus loin » est jugé utile sur 2 livres réels, avec le bandeau IA visible |
