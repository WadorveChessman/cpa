# Rapport de Mise en Production — CPA Platform 10.0

**Établissement :** Centre Professionnel Aliane (CPA)  
**Coordonnées officielles :** Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti · `+509 3355 1309` · `+509 4035 5128`  
**Développeur :** ING. WORVENSKY-WADSON PIERRE  
**Projet Supabase cible :** `pzohxtbcrgfrdrvdgujr`  
**Cible de déploiement :** GitHub Pages (`https://wadorvechessman.github.io/cpa/`)

---

## 1. Résumé Exécutif des Travaux Réalisés dans le Codebase

1. **Suppression intégrale du mode simulation & des données de démonstration locales**
   - Suppression du fichier `src/lib/seedData.ts` et de toute référence à `createInitialCpaState`.
   - Suppression de tous les fallbacks locaux de mutation dans `src/lib/cpaStore.tsx` et `src/lib/storageService.ts` : toute lecture/écriture métier passe exclusivement par **Supabase** (`PostgreSQL`, `Auth`, `Storage`, `RPC`).
   - Suppression du bootstrap Super Admin local et des champs MFA locaux dans `src/pages/admin/SuperAdminGate.tsx` ; affichage explicite de l’alerte **« Configuration Supabase requise »** lorsque les variables d’environnement Supabase ne sont pas injectées.
   - Purge automatique au démarrage des anciennes clés `localStorage` (`LEGACY_LOCAL_KEYS_TO_PURGE` dans `src/lib/cpaConstants.ts`) tout en conservant uniquement la file de progression élève hors-ligne (`OFFLINE_QUEUE_KEY`) synchronisée dès le retour réseau.
   - Mise à jour du Service Worker (`/public/sw.js`) pour exclure `/rest/v1`, `/auth/v1`, `/storage/v1`, `/functions/v1` et `/realtime/v1` de tout cache navigateur.

2. **Composant de Diagnostic Supabase & RLS en Un Clic**
   - Création de `/src/components/SupabaseDiagnosticPanel.tsx` connecté à `runSupabaseDiagnostics` (`src/lib/supabaseClient.ts`) et aux classificateurs purs `classifyTableRlsStatus` / `classifySupabaseDiagnosticSummary` (`src/lib/domainRules.ts`).
   - Contrôle complet en 1 clic :
     - Connexion à la base centrale (`pzohxtbcrgfrdrvdgujr`).
     - Session `auth.getSession()`, profil vérifié, rôle actif et nombre de comptes `super_admin` actifs.
     - Statut **Realtime**.
     - Vérification des **7 buckets Storage** (`course-covers`, `course-media`, `course-videos`, `course-documents`, `student-documents`, `payment-proofs`, `user-avatars`).
     - Test `SELECT` et classification RLS sur **46 tables** (`Sécurité & Auth`, `Catalogue & LMS`, `Finances & Certificats`, `Contenu & Audit`) avec filtres par catégorie / anomalies et guide de remédiation SQL (`005` / `006`).
   - Intégration dans :
     - `src/pages/admin/SuperAdminLayout.tsx` (onglet dédié `Diagnostic Supabase` + badge cliquable),
     - `src/pages/admin/SuperAdminOverview.tsx` (carte de diagnostic rapide en mode compact),
     - `src/pages/admin/SuperAdminSystem.tsx` (vue complète et module Paramètres).

3. **Scripts SQL d’Audit & de Nettoyage Transactionnel (Préservation du Super Admin)**
   - `/supabase/diagnostics/002_audit_v10_inventory.sql` : audit en lecture seule de `auth.users`, `auth.identities`, `profiles`, du nombre de `super_admin` actifs, du volume total / `is_demo` des 46 tables `public`, des buckets/objets Storage et des politiques RLS/Realtime.
   - `/supabase/migrations/007_cleanup_demo_data_preserve_super_admin.sql` : nettoyage transactionnel protégé :
     - Vérifie avant toute suppression qu’il existe **exactement 1** `super_admin` actif (`RAISE EXCEPTION` sinon).
     - Sauvegarde les données existantes dans un schéma privé `backup_cpa_v10` (droits révoqués pour `PUBLIC`, `anon`, `authenticated`).
     - Supprime dans l’ordre des clés étrangères toutes les données métier de test et les comptes non-`super_admin`, remet `student_code_seq` à 1, réaffirme les coordonnées officielles CPA dans `site_settings`, journalise `CPA_V10_PRODUCTION_ACTIVATED` dans `audit_logs` et re-vérifie la présence du `super_admin` avant `COMMIT`.

---

## 2. Actions Manuelles Requises dans Votre Projet Supabase (`pzohxtbcrgfrdrvdgujr`)

> Les privilèges d'administration SQL Supabase (SQL Editor / `service_role`) ne sont pas accessibles depuis cet environnement applicatif ; ces étapes doivent être exécutées directement par le propriétaire du projet dans le **Dashboard Supabase**.

1. **Vérifier / exécuter les migrations de schéma** (si ce n’est pas déjà fait) dans **SQL Editor** :
   1. `supabase/migrations/005_centralize_sync_and_rls.sql`
   2. `supabase/migrations/006_lms_platform_9_upgrade.sql`
2. **Exécuter l’audit préalable en lecture seule** :
   - Copier/exécuter `supabase/diagnostics/002_audit_v10_inventory.sql` dans **SQL Editor** et vérifier que `active_super_admins` vaut **1** et que les données identifiées peuvent être nettoyées.
3. **Exécuter le nettoyage de production** :
   - Copier/exécuter `supabase/migrations/007_cleanup_demo_data_preserve_super_admin.sql` dans **SQL Editor**.
   - Une fois le bon fonctionnement confirmé en production, vous pourrez optionnellement supprimer le schéma de sauvegarde (`DROP SCHEMA IF EXISTS backup_cpa_v10 CASCADE;`).
4. **Nettoyage des fichiers Storage de test** :
   - Supabase protège `storage.objects` contre les `DELETE` SQL directs (`protect_delete`).
   - Ouvrez **Supabase Dashboard → Storage** et supprimez manuellement les éventuels fichiers de test dans les 7 buckets : `course-covers`, `course-media`, `course-videos`, `course-documents`, `student-documents`, `payment-proofs`, `user-avatars`.

---

## 3. Configuration GitHub Pages & Contrôle Post-Déploiement

1. Dans **GitHub → Settings → Secrets and variables → Actions** :
   - **Secret** : `VITE_SUPABASE_ANON_KEY` (clé publique `anon` uniquement — jamais `service_role`).
   - **Variables** : `VITE_SUPABASE_URL` = `https://pzohxtbcrgfrdrvdgujr.supabase.co` et `VITE_BASE_PATH` = `/cpa/`.
2. Pousser sur `main` pour déclencher `.github/workflows/deploy-gh-pages.yml` (*Déployer CPA Platform 10.0 sur GitHub Pages*).
3. Après déploiement sur `https://wadorvechessman.github.io/cpa/` :
   - Se connecter sur `/super-admin` avec le compte Super Admin préservé,
   - Cliquer sur **« Diagnostic Supabase » → « Lancer le diagnostic Supabase & RLS »** et vérifier l’état **« Base centrale saine »** (46/46 tables + 7/7 buckets + Realtime),
   - Créer ou publier une formation réelle et vérifier son apparition immédiate sur un second appareil (téléphone / ordinateur).
