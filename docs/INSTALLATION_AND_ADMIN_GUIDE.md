# CPA Platform 10.0 — Guide d'Installation, Sécurité, Diagnostic Supabase & Production

**Établissement :** Centre Professionnel Aliane (CPA) — *« Apprendre aujourd'hui, réussir demain. »*  
**Coordonnées officielles :** Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti · `+509 3355 1309` / `+509 4035 5128`  
**Conception & Ingénierie :** ING. WORVENSKY-WADSON PIERRE

---

## 1. Architecture Production (`CPA Platform 10.0`)

CPA Platform 10.0 est une application web progressive (PWA) React + TypeScript + Tailwind CSS conçue pour un déploiement statique sur **GitHub Pages** connecté à **Supabase (PostgreSQL + Auth + Storage + RLS + Realtime + RPC)** :

- **Unique source de vérité Supabase (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`)** :
  - Aucune donnée métier (formations, inscriptions, paiements, étudiants, utilisateurs, paramètres) n’est stockée ni simulée localement dans `localStorage` ou dans des fichiers de seed embarqués.
  - Les clés héritées de `localStorage` sont automatiquement purgées au démarrage pour garantir une synchronisation stricte multi-appareils (téléphone, tablette, ordinateur).
  - Si les variables Supabase ne sont pas configurées, la console `/super-admin` affiche explicitement l’alerte **« Configuration Supabase requise »** sans aucun formulaire de bootstrap local ni compte administrateur prédéfini.

---

## 2. Installation Locale & Variables d'Environnement

```bash
npm install
cp .env.example .env
```

Renseignez dans `.env` (ou dans les **GitHub Actions Secrets & Variables** pour le build de production) :
- `VITE_SUPABASE_URL` : URL de votre projet Supabase (`https://pzohxtbcrgfrdrvdgujr.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` : clé publique `anon` Supabase (**jamais** la clé `service_role`)
- `VITE_BASE_PATH` : `/` pour domaine personnalisé ou `/cpa/` pour GitHub Pages en sous-dossier

Commandes :
- Développement local : `npm run dev` (port `3000`)
- Tests unitaires métier (`node:test`) : `npx --yes tsx --test src/lib/domainRules.test.ts`
- Compilation de production GitHub Pages : `VITE_BASE_PATH=/cpa/ npm run build`

---

## 3. Configuration, Audit & Nettoyage Supabase (Base Centrale, Storage & RLS)

1. **Migrations structurelles (SQL Editor Supabase, ordre exact)** :
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_seed_defaults.sql`
   - `supabase/migrations/004_official_cpa_coordinates.sql`
   - `supabase/migrations/005_centralize_sync_and_rls.sql`
   - `supabase/migrations/006_lms_platform_9_upgrade.sql` *(modalités par formation, séances/cohortes, registre de présences, échéanciers, `learning_entitlements`, bibliothèque média `media_assets`, annonces `announcements`, `instructor_assignment_logs`, 7 buckets Storage, 4 RPC transactionnels et publication Realtime)*
2. **Audit préalable en lecture seule (`10.0`)** :
   - Exécutez `supabase/diagnostics/002_audit_v10_inventory.sql` dans le SQL Editor pour inspecter le nombre de comptes `super_admin` actifs, le volume des 46 tables (`is_demo` / total), les objets Storage et l’état RLS/Realtime.
3. **Nettoyage transactionnel de production (préservation du Super Admin existant)** :
   - Exécutez `supabase/migrations/007_cleanup_demo_data_preserve_super_admin.sql` dans le SQL Editor :
     - Vérifie qu’il existe **exactement 1** compte `super_admin` actif (`RAISE EXCEPTION` sinon).
     - Sauvegarde l’état précédent dans le schéma protégé `backup_cpa_v10.*` (révoqué pour `PUBLIC`, `anon`, `authenticated`).
     - Supprime dans l’ordre des clés étrangères les données métier de test et comptes de test tout en préservant le `super_admin` actif, les 7 rôles RBAC, les méthodes de paiement, les modèles de notifications, le schéma SQL et les coordonnées officielles du CPA.
4. **Vérification des 7 buckets Supabase Storage** :
   - Publics : `course-covers`, `course-media`, `course-videos`
   - Privés (URL signée) : `course-documents`, `student-documents`, `payment-proofs`, `user-avatars`
   - *Note Storage* : Supabase protège `storage.objects` contre les suppressions SQL directes (`protect_delete`). Supprimez d’éventuels fichiers de test directement depuis **Supabase Dashboard → Storage**.
5. **Edge Functions (optionnel selon usage)** :
   ```bash
   supabase functions deploy create-super-admin
   supabase functions deploy validate-payment
   supabase functions deploy issue-certificate
   supabase secrets set CPA_BOOTSTRAP_SECRET="VOTRE_JETON_INITIALISATION_FORT"
   ```

---

## 4. Déploiement sur GitHub Pages

1. **Settings → Pages → Build and deployment → Source : GitHub Actions**.
2. **Settings → Secrets and variables → Actions** :
   - Secret : `VITE_SUPABASE_ANON_KEY`
   - Variables : `VITE_SUPABASE_URL`, `VITE_BASE_PATH=/cpa/`
3. `public/404.html`, `public/sw.js` (bypass `/rest/v1`, `/auth/v1`, `/storage/v1`, `/functions/v1`, `/realtime/v1`) et `index.html` assurent le routage SPA et l’absence de cache API sous `/cpa/...`.
4. `public/robots.txt` interdit l'indexation de `/super-admin`, `/etudiant`, `/formateur` et `/lms`.

---

## 5. Diagnostic Supabase & RLS en Un Clic (`/super-admin`)

Dans la console Super Admin (**Vue générale** en carte synthétique, onglet **Diagnostic Supabase** et module **Paramètres**) :
- Le bouton **« Lancer le diagnostic Supabase & RLS »** contrôle en temps réel :
  1. Joignabilité de la base centrale (`pzohxtbcrgfrdrvdgujr`).
  2. Session `auth.getSession()`, profil vérifié et décompte des `super_admin` actifs.
  3. Canal **Realtime** (`supabase_realtime`).
  4. Disponibilité des **7 buckets Storage**.
  5. Test `SELECT` et classification RLS (`accessible`, `rls_blocked`, `rls_recursion`, `missing_table`, `network_error`) sur les **46 tables** métier et système.

---

## 6. Studio Pédagogique Formateur (`/formateur`) & Console Super Admin (`/super-admin`)

- **Studio de création de cours** : éditeur riche assaini via `sanitizeRichHtml`, réordonnancement des chapitres/leçons, lecteur vidéo HTML5/YouTube/Vimeo avec suivi de progression, bibliothèque média Storage, examens 7 types et registre de présences par cohorte.
- **Console `/super-admin`** : protégée par rôle `super_admin` vérifié en base, MFA et journaux d'audit ; gestion complète des formations, modalités, séances, présences, inscriptions, paiements (RPC `confirm_payment_and_grant_access`), échéanciers, certificats, annonces, paramètres officiels du CPA et diagnostic Supabase.
