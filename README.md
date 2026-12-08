# Accueil Midi-Voirets

Application Web **PWA** et mobile (Android, iOS & navigateur) en **React Native / Expo (TypeScript)** et **Supabase** pour la gestion des réservations, des menus, des codes QR et de la facturation d'une cafétéria scolaire.

🌐 **Application Web (PWA) en ligne** : https://ireselo.github.io/Accueil-Midi-Voirets/

## Fonctionnalités principales (100 % en français, tarifs en CHF)

- **Jours d'ouverture, calendrier dynamique et services** :
  - Ouvert les **lundi, mardi, jeudi et vendredi**.
  - Sélecteur de **semaine et calendrier mensuel** (affichage des dates au format `JJ-MM-AAAA`) :
    - **Personnel et adultes** : accès libre à toutes les dates passées et futures (planification des menus, courses et vacances).
    - **Élèves** : consultation limitée à **1 mois à l'avance**.
  - Deux services par jour : **12h00** et **12h50**.
  - **Clôture des inscriptions** :
    - Lundi et mardi : clôture le **vendredi précédent à 18h00**.
    - Jeudi et vendredi : clôture le **mercredi précédent à 18h00**.
  - **Capacité maximale** : **40 personnes inscrites au total par jour** (incluant les 6 personnes permanentes de la CLI).
- **Menu du jour** :
  - Formule unique : *Entrée + Plat principal* ou *Plat principal + Dessert*, avec badge **Fait Maison**.
- **Catégories d'utilisateurs et tarifs en Francs suisses (CHF)** :
  - **Adulte** : `10.00 CHF`
  - **Élève** : `8.00 CHF` (numéro de classe obligatoire à l'inscription)
  - **Élève partiellement subventionné** : `4.00 CHF` (autorisé par l'administrateur)
  - **Élève totalement subventionné** : `0.00 CHF` (autorisé par l'administrateur)
- **Panier multi-jours, Solde rechargeable & Paiement Twint (Payrexx)** :
  - **Panier multi-jours** : ajoutez plusieurs jours d'ouverture et horaires de service (`12h00` / `12h50`) au panier pour régler toutes vos inscriptions en **une seule transaction Twint** ou avec votre **solde du compte** (les crédits repas gratuits sont automatiquement déduits en priorité).
  - **Recharge de solde par multiples exacts du tarif** : les utilisateurs peuvent créditer leur solde (`2`, `4`, `8`, `10` repas ou compteur `−`/`+`) uniquement par **multiples entiers de leur prix unitaire** (`10.00 CHF`, `8.00 CHF` ou `4.00 CHF`), avec historique détaillé dans l'onglet **Mon QR Code**.
  - Génération d'un **code QR personnel scannable** (ISO) pour chaque inscription, affiché dans l'onglet **Mon QR Code** (dates en `JJ-MM-AAAA`) et envoyé par e-mail de confirmation.
  - Les codes QR déjà validés ou passés sont automatiquement rangés dans une section pliable **« Historique des codes utilisés »**.
- **Annulation de service (vacances / absence d'équipe), e-mails & crédits repas** :
  - L'administrateur peut annuler un jour précis ou une période de vacances (`Du JJ-MM-AAAA` au `JJ-MM-AAAA`) et réouvrir un jour si besoin.
  - Si des personnes sont déjà inscrites, un **e-mail d'information** est envoyé en choisissant entre :
    - **Pique-nique de la maison autorisé** (pas de repas servi, mais les élèves peuvent apporter leur pique-nique), ou
    - **Fermeture totale (aucun service)**.
  - **Crédits repas automatiques** : les inscrits (hors CLI) ayant déjà payé un jour annulé reçoivent automatiquement **1 repas en crédit** leur permettant de se réinscrire **gratuitement (`0.00 CHF`)** un autre jour.
  - Les jours annulés sont automatiquement **exclus de la facturation CLI**.
- **Groupe spécial CLI (6 personnes : 2 adultes + 4 élèves)** :
  - Comptabilisées automatiquement dans la limite quotidienne de **40 inscrits** (sauf les jours annulés).
  - Confirmation de présence **en groupe (en un seul clic, sans code QR)** par les surveillants.
  - Facturation périodique détaillée par le comptable (période en `JJ-MM-AAAA`) distinguant **2 adultes (`10.00 CHF`) + 4 élèves (`8.00 CHF`) = `52.00 CHF / jour`**, excluant automatiquement les jours annulés.
  - Annulation ponctuelle possible en groupe ou place par place par l'administrateur ou le comptable.
- **Rôles des adultes membres de la cafétéria (cumulables)** :
  - **Surveillant** : liste des inscrits, **scanner QR avec la caméra du navigateur** (+ saisie manuelle), **pointage en groupe CLI**, **inscription manuelle complète** (compte existant avec recherche ou client de passage, 4 tarifs dont subventions, règlement en **Espèces**, **Twint sur place**, **Solde / Crédit repas** ou **À payer plus tard** avec encaissement différé).
  - **Cuisinier** : saisie/modification du menu unique du jour pour n'importe quelle date et gestion complète (ajout, édition, suppression) de la liste de courses ajustée au nombre d'inscrits.
  - **Civiliste** : consultation, édition et suivi de la liste de courses.
  - **Comptable** : suivi des paiements (Twint, recharges, solde, espèces/Twint sur place et encaissement des paiements en attente), facturation CLI détaillée (`2 adultes + 4 élèves`, hors jours annulés) et annulation ponctuelle CLI.
  - **Administrateur** : annulation de service / vacances avec e-mail et crédits repas, **recherche par nom/prénom**, gestion des subventions élèves, attribution des rôles staff et gestion CLI.

## Déploiement Web (PWA) & Commandes

- **Développement local** :
  ```bash
  npm install
  npm run web       # Aperçu web local
  npm start         # Expo Go (mobile sur le même Wi-Fi)
  npm run tunnel    # Expo Go via tunnel
  ```
- **Build Web PWA** :
  ```bash
  npm run build:web # Exporte Expo Web dans dist/ et prépare manifest.json, icônes, sw.js et .nojekyll
  ```
- **Déploiement automatique** : chaque `push` sur `main` déclenche `.github/workflows/deploy-web.yml` et publie la PWA sur GitHub Pages.

## Structure du projet

- `.github/workflows/deploy-web.yml` : Workflow GitHub Actions de build et déploiement automatique de la PWA sur GitHub Pages.
- `public/` : Manifest PWA (`manifest.json`), service worker (`sw.js`), favicon et icônes iOS/Android.
- `scripts/prepare-pwa.mjs` : Script post-export web (chemins relatifs, balises PWA, `.nojekyll`).
- `supabase/migrations/20261117000001_initial_schema.sql` : Schéma PostgreSQL initial, fonctions RPC, délais (`Europe/Zurich`), quota de 40 places et politiques RLS.
- `supabase/migrations/20261208000001_service_closures.sql` : Table `service_closures` et politiques RLS pour les jours annulés / vacances.
- `supabase/migrations/20261208000002_meal_credits_and_cli_invoice_fix.sql` : Table `meal_credits` et exclusion des jours annulés dans les fonctions SQL CLI.
- `supabase/migrations/20261208000003_wallet_balance_and_cart.sql` : Solde utilisateur (`wallet_balance_chf`), table `wallet_transactions` (recharges par multiples du tarif & débits) et nouveaux moyens de paiement.
- `supabase/migrations/20261208000004_surveillant_manual_payments.sql` : Moyens de paiement sur place (`manual_cash`, `manual_twint`, `manual_pending`) et politiques RLS pour les surveillants/comptables.
- `supabase/migrations/20261208000005_cli_group_2adults_4students.sql` : Composition CLI (`2 adultes + 4 élèves`), tarifs distincts et fonction RPC de facturation détaillée.
- `supabase/functions/create-payrexx-gateway/index.ts` : Edge Function d'initialisation du paiement Twint via Payrexx.
- `supabase/functions/payrexx-webhook/index.ts` : Edge Function de confirmation Payrexx, génération du code QR et envoi d'e-mail.
- `supabase/functions/notify-service-cancellation/index.ts` : Edge Function d'envoi d'e-mail en cas d'annulation de service (pique-nique autorisé ou fermeture totale + crédit repas).
- `src/types/database.ts` : Types TypeScript du modèle de données.
- `src/utils/cafeteriaRules.ts` : Règles métier, horaires limites, libellés de fermeture et formatage CHF.
- `src/utils/dateUtils.ts` : Calcul dynamique des semaines ISO, grilles mensuelles et formatage/parsing `JJ-MM-AAAA`.
- `src/components/WeekDatePicker.tsx` : Sélecteur de semaine et calendrier mensuel interactif.
- `src/components/QrCodeMatrix.tsx` : Générateur de code QR scannable (SVG web & natif).
- `src/components/WebQrScanner.tsx` : Scanner de code QR via la caméra du navigateur (`jsqr`).
- `src/theme/stitchTheme.ts` : Thème centralisé de l'interface.
- `src/context/CafeteriaContext.tsx` : État global, panier multi-jours, solde rechargeable, crédits repas, annulations de service et synchronisation Supabase.
- `src/screens/AuthScreen.tsx` : Connexion / création de compte (Adulte / Élève avec numéro de classe) et sélection de profil démo.
- `src/screens/MenuBookingScreen.tsx` : Onglet *Menu & Inscription*, jauge sur 40 places, panier multi-jours, recharge de solde par multiples du tarif, crédits repas gratuits et avis de fermeture.
- `src/screens/ProfileQrScreen.tsx` : Profil personnel, solde & historique des recharges, crédits repas, codes QR scannables actifs et historique pliable.
- `src/screens/StaffDashboardScreen.tsx` : Tableau de bord multi-rôles (Surveillant, Cuisinier, Civiliste, Comptable, Administrateur).
