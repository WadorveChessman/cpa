# CPA Platform 9.0 — Guide d'Installation, Sécurité, Studio Pédagogique & Déploiement

**Établissement :** Centre Professionnel Aliane (CPA) — *« Apprendre aujourd'hui, réussir demain. »*  
**Coordonnées officielles :** Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti · `+509 3355 1309` / `+509 4035 5128`  
**Conception & Ingénierie :** ING. WORVENSKY-WADSON PIERRE

---

## 1. Architecture & Modes de Fonctionnement

CPA Platform 9.0 est une application web progressive (PWA) React + TypeScript + Tailwind CSS conçue pour un déploiement statique sur **GitHub Pages** connecté à **Supabase (PostgreSQL + Auth + Storage + RLS + Realtime + RPC)** :

1. **Mode Production Supabase (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` configurés)** :
   - Les migrations additives `001` à `006` structurent la base centrale multi-appareils : formations multimodales, chapitres & leçons HTML/vidéo, évaluations à 7 types de questions, cohortes/séances, présences, échéanciers, droits d’accès LMS (`learning_entitlements`), bibliothèque média Storage (7 buckets) et annonces ciblées.
   - L’ensemble des rôles (**Visiteur**, **Étudiant**, **Formateur**, **Admin**, **Super Admin**) interroge l’unique source de vérité Supabase sans données fictives.
2. **Mode Démonstration Locale (sans variables Supabase)** :
   - Disponible uniquement hors configuration Supabase pour tests locaux ; aucun compte administrateur prédéfini ni mot de passe par défaut n’existe dans le code source.

---

## 2. Installation Locale & Variables d'Environnement

```bash
npm install
cp .env.example .env
```

Renseignez dans `.env` (ou dans les **GitHub Actions Secrets** pour le build de production) :
- `VITE_SUPABASE_URL` : URL de votre projet Supabase (`https://pzohxtbcrgfrdrvdgujr.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` : clé publique `anon` Supabase (**jamais** la clé `service_role`)
- `VITE_BASE_PATH` : `/` pour domaine personnalisé ou `/cpa/` pour GitHub Pages en sous-dossier

Commandes :
- Développement local : `npm run dev` (port `3000`)
- Tests unitaires métier (`node:test`) : `npx --yes tsx --test src/lib/domainRules.test.ts`
- Compilation de production GitHub Pages : `VITE_BASE_PATH=/cpa/ npm run build`

---

## 3. Configuration Supabase (Base de Données, Storage & RPC)

1. Dans votre projet Supabase (**SQL Editor**), exécutez de manière additive et idempotente dans l'ordre exact :
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_seed_defaults.sql`
   - `supabase/migrations/004_official_cpa_coordinates.sql`
   - `supabase/migrations/005_centralize_sync_and_rls.sql`
   - `supabase/migrations/006_lms_platform_9_upgrade.sql` *(nouveautés 9.0 : modalités par formation, séances/cohortes, registre de présences, échéanciers, droits d'accès LMS `learning_entitlements`, bibliothèque média `media_assets`, annonces ciblées `announcements`, journal d'affectation formateurs `instructor_assignment_logs`, 7 buckets Storage, 4 RPC transactionnels et publication Realtime)*
   - *(Audit en lecture seule)* `supabase/diagnostics/001_audit_readonly.sql`.
2. **Vérification des 7 buckets Supabase Storage** créés par `006_lms_platform_9_upgrade.sql` :
   - Publics : `course-covers`, `course-media`, `course-videos`
   - Privés (accès par URL signée) : `course-documents`, `student-documents`, `payment-proofs`, `user-avatars`
3. Déployez les Edge Functions si utilisées :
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
   - Secrets : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - Variable : `VITE_BASE_PATH=/cpa/`
3. `public/404.html` et `index.html` assurent le routage SPA sous `/cpa/...`.
4. `public/robots.txt` interdit l'indexation de `/super-admin`, `/etudiant`, `/formateur` et `/lms`.

---

## 5. Studio Pédagogique Formateur (`/formateur`) & Flux Multimodal

- **Studio de création de cours** : éditeur riche sécurisé (titres, callouts conseil/attention/exemple/résumé, tableaux, code, aperçu temps réel assaini via `sanitizeRichHtml`), réordonnancement par glisser-déposer ou flèches des chapitres et leçons, lecteur vidéo HTML5/YouTube/Vimeo avec suivi de progression minimal et prérequis par chapitre.
- **Bibliothèque média** : téléversement direct vers les buckets Supabase Storage et réutilisation dans les leçons.
- **Examens 7 types & File de correction** : QCM unique/multiple, vrai/faux, réponse courte normée, réponse ouverte, exercice pratique, étude de cas ; fenêtres d’ouverture, mélange déterministe des questions et publication des résultats.
- **Workflow académique** : le formateur soumet sa formation (`Soumettre pour révision` → `in_review`) ; seul le Super Admin peut examiner le contenu et approuver/publier (`published`) ou demander une révision (`preparing`).
- **Séances & Présences** : appel quotidien par cohorte (`present`, `absent`, `late`, `excused`) visible côté étudiant et Super Admin.

---

## 6. Guide d'Utilisation Administrateur (`/super-admin`)

La console privée `/super-admin` (protégée par rôle `super_admin`, MFA et journaux d'audit) regroupe **18 modules** dont :
- **Vue générale** : filtres par période, catégorie et formation, 16 KPIs en temps réel (dont `En révision admin`, `Séances actives`, `Taux d'assiduité`), jauge de recouvrement et répartition des inscriptions par modalité.
- **Formations (`courses`)** : inspection académique complète (`Examiner` / `AdminCourseReviewModal` avec aperçu de toutes les leçons), configuration des **4 modalités** (`online_video`, `online_text`, `in_person`, `hybrid` avec tarif et capacité dédiés), création/édition/suspension/archivage.
- **Séances & Présences (`sessions`)** : gestion des cohortes, affectation multi-formateurs avec traçabilité (`instructor_assignment_logs`), saisie et export CSV des présences.
- **Inscriptions & Paiements** : gestion des statuts (`En attente`, `En vérification`, `Validé`, `Refusé`, `Remboursé`), déclenchement du RPC `confirm_payment_and_grant_access` + activation de `learning_entitlements`, et éditeur d’**Échéanciers** par inscription.
- **Notifications & Communications** : diffusion d’annonces ciblées par rôle, formation ou cohorte avec date d’expiration optionnelle.
- **Paramètres & Diagnostic Supabase** : mise à jour centralisée des coordonnées officielles du CPA et contrôle multi-table / Realtime.
