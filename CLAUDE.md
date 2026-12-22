# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## État du projet

« trace » est une PWA personnelle (un seul utilisateur, en français uniquement) qui sert à garder des notes reformulées à partir de photos de pages de livres papier. **Aucun code n'existe encore** : le dépôt ne contient que la spécification et les maquettes.

- `docs/Cadrage – App de notes de lecture (MVP).md` : la source de vérité pour le périmètre, le modèle de données, les règles IA, le déploiement et le plan par phases. À lire avant toute décision de conception.
- `docs/maquettes/*.png` : les écrans cibles (bibliothèque, ajout de livre, session, recadrage/surlignage, fin de session, fiche livre avec ses onglets Synthèse/Notes/Plus loin, recherche).

Quand des scripts de build, de lint ou de test seront ajoutés, documente-les ici. N'en invente aucun en attendant.

## Architecture prévue

- **Front** : React + Vite + `vite-plugin-pwa`. Éditeur photo en Canvas HTML + `react-easy-crop`, limité à deux outils : recadrer, et surligner (pinceau jaune semi-transparent avec annulation). L'image est redimensionnée côté client (côté long d'environ 2 000 px, JPEG) avant l'envoi. La photo passe par l'appareil natif (`<input type="file" accept="image/*" capture="environment">`). Si l'enchaînement des photos est trop lent, le repli prévu est `getUserMedia`.
- **Back** : Node + Fastify + TypeScript. Il gère l'API REST, l'authentification par mot de passe simple et l'upload. L'API répond immédiatement ; le téléphone interroge les statuts toutes les 3 s pendant une session.
- **Worker IA** : il tourne dans le même conteneur. La file de jobs est la table `captures`, interrogée en base, sans Redis. Les captures sont traitées une par une.
- **Base** : SQLite (`better-sqlite3`) + Drizzle ORM, avec FTS5 pour la recherche par mot-clé sur `books.title`, `notes.title`, `notes.reformulation`, `passages.text` et `reading_sessions.comment`.
- **Couche IA** : une interface `AiProvider` (`extract`, `generate`) pour pouvoir changer de fournisseur (Gemini ou Claude, à trancher par le test de la phase 0 bis) sans toucher au métier. Le fournisseur peut différer selon le traitement.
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
