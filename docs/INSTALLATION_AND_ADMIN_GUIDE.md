# CPA Platform 8.0 — Guide d'Installation, Sécurité, Administration & Déploiement

**Établissement :** Centre Professionnel Aliane (CPA) — *« Apprendre aujourd'hui, réussir demain. »*  
**Conception & Ingénierie :** ING. WORVENSKY-WADSON PIERRE

---

## 1. Architecture & Modes de Fonctionnement

CPA Platform 8.0 est une application web progressive (PWA) React + TypeScript + Tailwind CSS conçue pour un déploiement statique sur **GitHub Pages** connecté à **Supabase (PostgreSQL + Auth + RLS + Edge Functions)** :

1. **Mode Production Supabase (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` configurés)** :
   - Les migrations SQL (`supabase/migrations/001_initial_schema.sql`, `002_rls_policies.sql`, `003_seed_defaults.sql`) créent 34+ tables normalisées, les index de performance, les triggers de mise à jour, le générateur automatique de matricule `CPA-YYYY-NNNNNN` et les politiques RLS par rôle.
   - Les fonctions Edge (`validate-payment`, `create-super-admin`, `issue-certificate`) exécutent les opérations sensibles côté serveur sans exposer la clé `service_role` dans le frontend.
2. **Mode Démonstration Locale (sans variables Supabase)** :
   - Persiste localement dans `localStorage` avec hachage SHA-256 côté client pour les tests complets des parcours publics, étudiant, formateur, LMS, examens, certificats QR et console privée.
   - Aucun compte Super Admin universel ni mot de passe administrateur prédéfini n'existe dans le code source.

---

## 2. Installation Locale & Variables d'Environnement

```bash
npm install
cp .env.example .env
```

Renseignez dans `.env` (ou dans les **GitHub Actions Secrets** pour le build de production) :
- `VITE_SUPABASE_URL` : URL de votre projet Supabase (ex. `https://xxxx.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` : clé publique `anon` Supabase (**jamais** la clé `service_role`)
- `VITE_BASE_PATH` : `/` pour domaine personnalisé ou `/nom-du-depot/` pour GitHub Pages en sous-dossier

Commandes :
- Développement local : `npm run dev` (port `3000`)
- Tests unitaires métier (`node:test`) : `npx --yes tsx --test src/lib/domainRules.test.ts`
- Compilation de production : `npm run build`

---

## 3. Configuration Supabase (Base de Données & Edge Functions)

1. Dans votre projet Supabase (**SQL Editor** ou via Supabase CLI), exécutez dans l'ordre exact :
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_seed_defaults.sql`
   - `supabase/migrations/004_official_cpa_coordinates.sql`
   - `supabase/migrations/005_centralize_sync_and_rls.sql` *(obligatoire pour la centralisation multi-appareils : droits `GRANT`, politiques RLS sans récursion, historique tarifaire `course_price_history`, snapshots d'inscription, RPC d'inscription atomique et publication Realtime)*
   - *(Optionnel pour audit préalable)* `supabase/diagnostics/001_audit_readonly.sql` (lecture seule).
2. Déployez les Edge Functions :
   ```bash
   supabase functions deploy create-super-admin
   supabase functions deploy validate-payment
   supabase functions deploy issue-certificate
   ```
3. Configurez les secrets serveur côté Supabase (jamais dans le frontend) :
   ```bash
   supabase secrets set CPA_BOOTSTRAP_SECRET="VOTRE_JETON_INITIALISATION_FORT"
   ```
   *(Les secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` sont injectés automatiquement par l'environnement Edge Functions Supabase.)*

---

## 4. Déploiement sur GitHub Pages

Le workflow `.github/workflows/deploy-gh-pages.yml` automatise le build et le déploiement vers GitHub Pages à chaque push sur `main`.

1. Dans votre dépôt GitHub : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
2. Dans **Settings → Secrets and variables → Actions**, ajoutez :
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - Optionnel (variable) : `VITE_BASE_PATH` si le site est servi sur `https://<user>.github.io/<repo>/` (doit être un chemin relatif comme `/cpa/`, jamais une URL `https://...`).
3. Le fichier `public/404.html` et le script dans `index.html` assurent la prise en charge des routes SPA propres (`/formations/...`, `/certificats`, `/etudiant`, `/super-admin`) sur GitHub Pages.
4. `public/robots.txt` interdit l'indexation de `/super-admin`, `/etudiant`, `/formateur` et `/lms`.

---

## 5. Procédure Sécurisée : Création du Premier Super Admin

Le site public **ne contient aucun lien, bouton ni menu** vers `/super-admin`.

1. Naviguez manuellement vers l'URL privée : `https://votre-domaine/super-admin`.
2. **Premier démarrage (aucun `super_admin` existant)** :
   - En mode Supabase production : l'interface exige le jeton serveur `CPA_BOOTSTRAP_SECRET` (transmis à l'Edge Function `create-super-admin` qui vérifie qu'aucun `super_admin` n'existe encore en base, puis crée le compte Auth + profil + rôle `super_admin` + code PIN MFA).
   - En mode Démonstration Locale : le formulaire d'initialisation permet de définir les identifiants du premier Super Admin ainsi qu'un code PIN MFA à 6 chiffres et un secret de récupération.
3. **Connexions suivantes** :
   - Uniquement par e-mail, mot de passe personnel et vérification du second facteur MFA (code PIN).
   - Toute tentative d'accès depuis un compte étudiant ou formateur est immédiatement bloquée et enregistrée dans les **Journaux d'audit** (`audit_logs`) et **Sécurité** (`security_events`).

---

## 6. Guide d'Utilisation Administrateur (`/super-admin`)

La console privée comporte 17 modules accessibles depuis la barre latérale rétractable (compatible mode clair/sombre) :
- **Vue générale** : KPIs en temps réel (étudiants, inscriptions, revenus encaissés, paiements en attente, taux de réussite, certificats), graphiques par formation/catégorie et flux des paiements/inscriptions récents.
- **Formations & Catégories** : Création/édition/publication/archivage des formations, tarifs standards et promotionnels, modalité, instructeur assigné, syllabus (modules et leçons vidéo/PDF/texte/exercice) et catégories actives.
- **Étudiants & Inscriptions** : Gestion des dossiers (`CPA-YYYY-NNNNNN`), suspension/réactivation, activation ou suspension manuelle d'une inscription.
- **Formateurs** : Création/gestion des formateurs et attribution de leurs formations.
- **Finances & Historique tarifaire** : Configuration des moyens de paiement, codes promo, bourses, suivi des soldes, export CSV comptable et traçabilité complète des changements de tarifs (`course_price_history`) sans altérer les inscriptions déjà enregistrées.
- **Examens & Certificats** : Création de questionnaires (QCM, choix multiple, vrai/faux, question ouverte), paramétrage des notes de passage et durées, délivrance manuelle ou révocation/réactivation de certificats vérifiables par QR Code.
- **Notifications, Contenu du site, Utilisateurs, RBAC, Sécurité, Journaux, Paramètres & Diagnostic Supabase** : Messagerie ciblée, édition en direct des textes publics du site, création de comptes administratifs, matrice de permissions par rôle, surveillance des incidents de sécurité, historique d'audit, paramètres globaux de l'établissement, diagnostic multi-table Supabase / Realtime et outil de migration d'un éventuel ancien cache `localStorage`.

---

## 7. État des Fonctionnalités & Intégrations Externes Restantes

### Opérationnel dès cette version
- Catalogue public filtrable, recherche instantanée, favoris, comparateur jusqu'à 3 formations, fiches détaillées.
- Inscription complète avec génération automatique du matricule `CPA-YYYY-NNNNNN`, choix de plan (`intégral` ou `échelonné`) et code promo.
- Déclaration de paiement (MonCash, NatCash, Carte Bancaire, Virement, Espèces CPA), validation admin, reçus PDF imprimables.
- Lecteur LMS verrouillé par statut de paiement/inscription, reprise automatique à la dernière leçon, notes personnelles sauvegardées, chronomètre d'examen, correction automatique + notation manuelle formateur, génération de certificat avec QR Code et vérification publique `/certificats`.
- Console privée `/super-admin` complète avec protection d'accès stricte, MFA et audit.
- Support PWA installable (manifest, service worker, mode hors ligne avec bannière et file d'actions locales).

### Intégrations nécessitant vos clés API marchandes / fournisseur
- **Paiements automatisés en ligne (MonCash Digicel API, NatCash, Stripe Checkout / Webhooks)** : les déclarations manuelles avec numéro de transaction et validation administrative fonctionnent immédiatement ; la validation instantanée par webhook nécessite l'ajout de vos clés secrètes marchandes dans les Edge Functions Supabase.
- **Envoi d'e-mails transactionnels & SMS (Resend / SendGrid / Twilio)** : les notifications internes dans la plateforme et les logs fonctionnent immédiatement ; l'envoi vers des boîtes e-mail/SMS externes requiert une clé API fournisseur configurée en secret Supabase.
