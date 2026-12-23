# Cadrage – App de notes de lecture (MVP)

21 déc. 2026 · @Antoine · révisé le 23 déc. 2026 après les premiers tests (voir « Révision du 23 décembre »)

## Contexte et objectif

Objectif : garder une trace fiable de ce que j’apprends en lisant des livres papier, sans casser le rythme de lecture.

- **Usage** : personnel, un seul utilisateur, principalement à domicile.
- **Entrée principale** : photo d’une page entière, surlignée au feutre ou dans l’app (sans surlignage, l’IA choisit les passages clés).
- **Valeur attendue** : des notes par concept dont le contenu principal est le passage exact surligné, avec une analyse de l’IA dépliable ; une synthèse du livre lui-même (recherches web) ; les points clés de mes notes.
- **Langue** : français uniquement.
- **Hors objectif** : pas de SaaS, pas de publication sur un store.

## Périmètre du MVP

| Dans le MVP | Hors MVP (plus tard ou jamais) |
| --- | --- |
| Bibliothèque de livres (titre, auteur, couverture) | Magazines, articles, vidéos |
| Session de lecture liée à un livre | Widget d’écran d’accueil |
| Capture photo avec surligneur (sans recadrage) | Note vocale |
| Saisie texte secondaire | Mode hors ligne |
| Extraction par l’IA (passage + texte autour), une note par concept, analyse dépliable | Thématiques transverses entre livres |
| Commentaire personnel facultatif en fin de session | Recherche sémantique, chat sur les notes |
| Synthèse du livre (recherches web, si ISBN) + points clés des notes | Quiz, répétition espacée |
| | Notifications |
| Modification libre de tout le contenu | Vues visuelles, graphe |
| Recherche par mot-clé | Multi-utilisateur |
| | Export Markdown d’un livre |
| | « Pour aller plus loin » (mis de côté le 23 déc., à repenser) |

## Parcours utilisateur

Une session de lecture se déroule en cinq temps, sans attendre l’IA entre deux photos.

1. **Choisir le livre** dans la bibliothèque, ou en ajouter un : recherche par titre via Open Library, ou saisie manuelle.
2. **Démarrer la session** : le livre devient le livre actif, toutes les captures s’y rattachent.
3. **Enchaîner les captures** : photo, puis surlignage au doigt (facultatif), puis envoi. L’écran revient aussitôt à l’appareil photo. Une saisie texte reste possible.
4. **Terminer la session** : l’IA regroupe les passages en notes par concept, analyse les notes touchées et met à jour les points clés. Un champ facultatif permet d’ajouter un commentaire personnel.
5. **Consulter plus tard** : fiche livre avec la synthèse du livre, mes points clés et mes notes (passages exacts, analyse dépliable).

## Fonctionnalités détaillées

### Bibliothèque

- Liste des livres, triée par dernière session, avec couverture, titre, auteur et nombre de notes.
- Ajout d’un livre : recherche par titre ou ISBN dans Open Library (titre, auteur, couverture et ISBN remplis seuls), ou saisie manuelle (ISBN facultatif). Sans ISBN, pas de synthèse du livre (cas d’un magazine, par exemple).

### Capture

- Photo via l’appareil photo natif (`<input type="file" accept="image/*" capture="environment">`).
- Éditeur minimal, un seul outil : **surligner** (pinceau jaune semi-transparent, annuler, effacer). Pas de recadrage : la page entière part à l’IA, qui lit aussi le texte autour du surlignage.
- Redimensionnement côté client avant envoi (côté long environ 2 000 px, JPEG) pour accélérer l’upload.
- Chaque capture affiche son statut : envoyée, en traitement, prête, erreur (avec bouton relancer).
- Saisie texte : un champ libre, traité comme une capture.

### Fin de session

- Bouton « Terminer la session » : regroupement en notes par concept, analyse des notes touchées, puis mise à jour des points clés.
- Champ facultatif « Mon commentaire » sur la session.

### Fiche livre

- **Synthèse** : d’abord la synthèse du livre lui-même (propos, contexte, 5 à 10 grands points, sources consultées), rédigée par l’IA à partir de recherches web, générée une fois à l’ajout d’un livre avec ISBN et régénérable ; si les informations trouvées ne suffisent pas, l’IA le dit et ne propose pas de synthèse. En dessous, « Mes points clés » : les idées tirées de mes notes, régénérées à chaque fin de session.
- **Notes** : titre du concept, passages exacts surlignés (le contenu principal) avec numéro de page, puis « Voir l’analyse » : l’analyse de l’IA (sens du passage, portée, nuance) et les passages replacés dans leur contexte. Commentaire personnel.
- Titre et commentaire des notes, texte et page des passages, livre (dont l’ISBN) sont modifiables. Un titre modifié à la main n’est plus jamais réécrit par l’IA. La synthèse et l’analyse ne sont pas modifiables : elles se régénèrent.

### Recherche

- Recherche par mot-clé dans les titres de livres, les notes, les passages et les commentaires (SQLite FTS5).

## Rôle de l’IA

L’IA intervient en cinq traitements, gardés séparés. Extraction et regroupement le sont exprès : un concept peut tenir sur deux photos, ce qu’un traitement photo par photo ne peut pas voir.

| Traitement | Déclencheur | Entrée | Sortie (JSON) | Sources autorisées |
| --- | --- | --- | --- | --- |
| 1. Extraction | Chaque photo, en arrière-plan | Image (surlignage incrusté), titre du livre | Passages exacts, texte autour de chacun (jusqu’à 5 phrases avant et après), numéro de page si lisible | Image seule |
| 2. Regroupement en notes | Fin de session | Passages de la session, notes existantes du livre (titre, début des passages) | Notes par concept : titre, passages liés | Passages seuls |
| 2 bis. Analyse des notes | Après le traitement 2, par lots de 8 | Notes touchées : titre, passages et leur contexte, commentaire | Une analyse par note (80 à 160 mots) | Passages, contexte + connaissances du modèle |
| 2 ter. Points clés | Après l’analyse | Toutes les notes du livre (titre, passages, commentaire) | 5 à 10 points clés | Notes seules |
| 3. Synthèse du livre | Ajout d’un livre avec ISBN, changement d’ISBN, ou à la demande | Titre, auteur, année, ISBN | Résumé, contexte, 5 à 10 grands points ; ou « pas assez d’informations » | Recherche Google seule (deux appels : recherche documentaire, puis rédaction à partir du seul rapport) |

« Pour aller plus loin » (ancien traitement 4) est mis de côté : son API et son worker restent, sans interface.

Règles communes :

- **Extraction mot pour mot** : si un passage surligné est illisible ou coupé, l’IA le signale au lieu de compléter.
- **Priorité au surlignage** : avec surlignage (feutre ou app), seuls les passages surlignés sont extraits. Un surlignage continu forme un seul passage. Sans surlignage, l’IA retient les passages clés de la page.
- **Deux pages** : un passage coupé entre deux photos consécutives est recollé au traitement 2.
- **Contexte mot pour mot** : le texte autour d’un passage suit les mêmes règles que le passage ; il sert à l’analyse, pas à la recherche.
- **Points clés régénérés en entier** à partir de toutes les notes, plutôt qu’enrichis par ajouts successifs.
- **Synthèse du livre fondée sur le web** : sans aucune page trouvée, ou si le rapport ne permet pas d’identifier le livre, pas de synthèse. Les sources consultées sont affichées.
- **Titres modifiés à la main** : transmis comme contexte, jamais réécrits. L’analyse d’une note est refaite quand elle reçoit de nouveaux passages.
- **Sorties en JSON validé** côté serveur (schéma Zod). Une réponse invalide est relancée une fois, puis la capture passe en erreur.
- **Prompts versionnés** dans le code, et la version utilisée est enregistrée avec chaque résultat.

## Modèle de données

Neuf tables SQLite. La photo n’est stockée que le temps du traitement, puis supprimée ; seuls les passages extraits (et leur contexte) restent.

| Table | Champs principaux | Rôle |
| --- | --- | --- |
| `books` | id, title, author, cover\_url, open\_library\_id, isbn, created\_at | Le livre |
| `reading_sessions` | id, book\_id, started\_at, ended\_at, status, comment | Une session de lecture et son commentaire perso |
| `captures` | id, session\_id, position, kind (photo/texte), image\_path (temporaire), status, error, prompt\_version | Une photo ou une saisie texte et son état de traitement |
| `passages` | id, capture\_id, book\_id, text, page, unclear, context\_before, context\_after | Phrase exacte extraite et le texte autour |
| `notes` | id, book\_id, session\_id, title, analysis, user\_edited, created\_at, updated\_at | Un concept et l’analyse de l’IA |
| `note_passages` | note\_id, passage\_id | Lien entre une note et ses sources exactes |
| `book_syntheses` | book\_id, status, summary, context, themes, sources (JSON), reason, generated\_at, prompt\_version | Synthèse du livre (recherches web) |
| `book_key_ideas` | book\_id, ideas (JSON), notes\_count, generated\_at, prompt\_version | Points clés tirés des notes |
| `book_further` | book\_id, context, related\_concepts, critiques, questions (JSON), generated\_at | Contenu « Pour aller plus loin » (en sommeil) |

Recherche : une table virtuelle FTS5 indexe `books.title`, `notes.title`, `notes.comment`, `passages.text` et `reading_sessions.comment` (ni le contexte des passages, ni les textes de l’IA).

Statuts d’une capture : `uploaded` → `processing` → `done` ou `error`. Une session passe de `active` à `consolidating` (étapes `notes`, `analysis`, `key_ideas`), puis `closed`. Une synthèse du livre : `pending` → `processing` → `done`, `insufficient` ou `error`.

## Architecture technique

Une PWA React et un backend Node sur ton VPS, déployés avec Docker Compose. Les appels IA passent par le serveur : la clé API ne quitte jamais le VPS.

*Diagram: Une seule machine : la PWA parle à l’API, le worker appelle l’IA (architecture · 4 composants sur le VPS, 1 service IA externe)*

+ VPS · Docker Compose
  + API Node (Fastify) · REST, auth, upload
  + Worker IA · file de jobs en base
  + Stockage · SQLite + FTS5 · livres, notes, jobs, index · Photos temporaires · supprimées après extraction
+ Téléphone · PWA React : capture, lecture
+ API IA · Gemini ou Claude
+ Téléphone ↔ API Node (Fastify): HTTPS Tailscale
+ API Node (Fastify) ↔ Stockage
+ Worker IA ↔ Stockage
+ Worker IA → API IA: image ou notes + prompt

Le worker traite les captures en arrière-plan, une à la fois. L’API répond donc tout de suite à l’envoi d’une photo, et le téléphone suit les statuts par interrogation régulière (toutes les 3 secondes pendant une session).

| Brique | Choix | Raison |
| --- | --- | --- |
| Front | React + Vite + `vite-plugin-pwa` | Stack connue, PWA installable en quelques lignes |
| Éditeur photo | Canvas HTML + `react-easy-crop` | Recadrage et pinceau, sans dépendance lourde |
| Back | Node + Fastify + TypeScript | Léger, validation de schémas intégrée |
| Base | SQLite (`better-sqlite3`) + Drizzle ORM | Un seul fichier, sauvegarde triviale, FTS5 inclus |
| File de jobs | Table `captures` interrogée par le worker | Pas de Redis à maintenir pour un seul utilisateur |
| Validation IA | Zod | Même schéma pour typer et valider les réponses |
| Couche IA | Interface `AiProvider` (`extract`, `generate`) | Changer de fournisseur sans toucher au métier |
| Livres | API publique Open Library, appelée par le backend | Titre, auteur et couverture sans saisie |
| Déploiement | Docker Compose : `app` (API + worker + front statique) | Un conteneur, un volume pour la base |

## Choix du fournisseur IA

Recommandation : démarrer avec Gemini, garder l’interface `AiProvider`, et trancher après un test des deux sur 10 vraies pages.

Tes abonnements grand public ne servent pas ici. L’abonnement Claude ne donne pas accès à l’API, facturée à part via la Console ([support Claude](https://support.claude.com/en/articles/9876003)). Côté Google, la clé API se crée dans Google AI Studio.

| Critère | Gemini | Claude |
| --- | --- | --- |
| Coût pour démarrer | Quota gratuit sur l’API | Crédit prépayé sur la Console |
| Données en Europe | Même sur le quota gratuit, les règles des services payants s’appliquent dans l’EEE ([conditions Gemini API](https://ai.google.dev/terms)) | Pas d’entraînement sur les données de l’API par défaut (à vérifier dans les conditions en vigueur) |
| Lecture de photos | Bon niveau, à tester sur tes pages | Bon niveau, à tester sur tes pages |
| Reformulation en français | À comparer au test | À comparer au test |
| Coût à ton volume | Négligeable | Négligeable |

Protocole de test, environ une heure : 10 photos variées (surligneur, recadrage, double page, police serrée). Pour chaque modèle, compter les passages mal lus, et noter la reformulation de 1 à 5. Le gagnant devient le fournisseur par défaut. Rien n’empêche d’utiliser un modèle rapide pour l’extraction et un autre pour la synthèse.

## Déploiement, HTTPS et sécurité

Recommandation : Tailscale. Il règle en une fois le HTTPS, obligatoire pour installer une PWA, et la protection d’accès.

| Option | HTTPS | Protection | Coût | Inconvénient |
| --- | --- | --- | --- | --- |
| **Tailscale** (`tailscale serve`) | Certificat automatique sur une adresse en `.ts.net` | Seuls tes appareils connectés au réseau Tailscale voient l’app | Gratuit en usage perso | L’app Tailscale doit être active sur le téléphone |
| Nom de domaine + Caddy | Let’s Encrypt automatique via Caddy | Mot de passe dans l’app (session + cookie) | Environ 10 € par an pour le domaine | App exposée sur Internet, à protéger correctement |

Mesures dans tous les cas :

- **Clé API IA** uniquement dans une variable d’environnement du conteneur, jamais dans le front.
- **Mot de passe applicatif simple** en plus de Tailscale : une ligne de défense de plus, quelques lignes de code.
- **Sauvegarde quotidienne** du fichier SQLite (commande `.backup`) hors du VPS, avec 14 jours d’historique.
- **Photos** supprimées dès que l’extraction réussit, et purge automatique de celles en erreur après 7 jours.

## Plan de réalisation

Cinq phases, chacune utilisable seule. La phase 1 porte presque toute la valeur et tout le risque : elle passe en premier, juste après un test IA de 30 minutes.

| Phase | Contenu | Complexité | Terminé quand |
| --- | --- | --- | --- |
| 0. Socle | Repo, Docker Compose, Tailscale, PWA installable, mot de passe, SQLite + Drizzle | Simple | L’icône est sur le téléphone et ouvre une page protégée |
| 0 bis. Test IA | Script Node : 10 photos envoyées à Gemini et Claude, résultats comparés | Simple | Le fournisseur par défaut est choisi |
| 1. Capture | Livres (Open Library), session, photo, recadrage, surligneur, upload, worker d’extraction, statuts, saisie texte | Moyenne | Une session de 10 photos s’enchaîne sans attente et tous les passages sont extraits |
| 2. Notes et synthèse | Regroupement en fin de session, commentaire, synthèse régénérée, fiche livre, édition | Moyenne | Un livre lu sur 3 sessions a des notes propres et une synthèse à jour |
| 3. Consulter | Bibliothèque, recherche FTS5, sauvegarde | Simple | Un mot-clé retrouve la note en moins d’une seconde |
| 4. Pour aller plus loin | Génération à la demande, régénération, affichage | Simple | Le contenu est jugé utile sur 2 livres réels |

La phase 1 se teste sur un vrai livre avant d’aller plus loin : si l’enchaînement des photos est pénible, on bascule vers une caméra intégrée à la PWA (`getUserMedia`) avant d’empiler le reste.

## Risques et points de vigilance

| Risque | Probabilité | Impact | Parade |
| --- | --- | --- | --- |
| Photo mal lue (page courbée, lumière faible, police serrée) | Moyenne | Passages faux ou manquants | Statut « peu lisible » remonté par l’IA, passage exact toujours consultable et modifiable |
| Analyse qui trahit le texte | Moyenne | Note trompeuse | Le passage exact reste le contenu principal ; l’analyse est repliée, étiquetée « IA · à recouper », et distingue l’auteur de l’interprétation |
| Mauvais regroupement en concepts | Moyenne | Notes trop découpées ou fourre-tout | Édition libre, fusion et découpe manuelles en V2 si besoin |
| Inventions dans la synthèse du livre | Élevée sur un livre peu connu | Fausse synthèse | Recherche Google obligatoire avant rédaction, rédaction à partir du seul rapport, « pas assez d’informations » plutôt qu’une synthèse inventée, sources affichées |
| Enchaînement des photos trop lent | Faible à moyenne | Abandon de l’app | Test réel dès la phase 1, caméra intégrée en repli |
| Perte de données | Faible | Tout l’historique de lecture | Sauvegarde quotidienne hors VPS |
| Tailscale désactivé sur le téléphone | Moyenne | App inaccessible | Réflexe à prendre, ou bascule vers domaine + Caddy |

## Décisions ouvertes

- [ ] Commentaire perso : un seul par session (proposé ici), ou aussi un par note ?
- [ ] Accès : Tailscale (recommandé) ou nom de domaine + Caddy ?
- [ ] Fournisseur IA par défaut : à trancher après le test de la phase 0 bis.
- [ ] « Pour aller plus loin » : mis de côté le 23 déc. ; à repenser (pistes : poser une question au livre, liens entre livres, révision).
- [ ] Statut « en cours / terminé » sur un livre : hors MVP pour l’instant, à confirmer.

## Révision du 23 décembre

Retours de la première phase de test, et décisions prises :

- **Recadrage retiré** : il ne servait pas. La page entière part à l’IA, ce qui lui donne le texte autour du surlignage.
- **Contexte des passages** : l’extraction recopie aussi, mot pour mot, jusqu’à 5 phrases avant et après chaque passage. Il nourrit l’analyse, sans entrer dans la recherche.
- **Notes** : la reformulation de l’IA, redondante, disparaît. Le passage surligné devient le contenu principal ; une analyse de l’IA (passage, contexte, interprétation) est dépliable. Elle est rédigée en fin de session, à part du regroupement, qui reste strictement fidèle aux passages.
- **Synthèse** : elle porte sur le livre lui-même (recherches web) et non plus sur la somme des notes, qui faisait redite. Seulement pour un livre avec ISBN (pas de synthèse pour un magazine, par exemple). Les points clés des notes restent en dessous.
- **Plus loin** : mis de côté, jugé trop vide.
- **Niveau de réflexion** du modèle réglable par traitement (`GEMINI_THINKING_<TRAITEMENT>`).

## Sources

- [Support Claude : abonnement et API facturés séparément](https://support.claude.com/en/articles/9876003)
- [Conditions additionnelles de l’API Gemini](https://ai.google.dev/terms)
