-- ============================================================================
-- CPA PLATFORM 9.0 — DIAGNOSTIC SUPABASE EN LECTURE SEULE (AUCUNE MODIFICATION)
-- À exécuter dans Supabase SQL Editor pour inspecter l'état exact du projet.
-- ============================================================================

-- 1. Liste des tables dans le schéma public et statut RLS
SELECT
  t.tablename,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced,
  (SELECT COUNT(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename) AS policy_count
FROM pg_tables t
JOIN pg_class c ON c.relname = t.tablename
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.schemaname
WHERE t.schemaname = 'public'
ORDER BY t.tablename;

-- 2. Droits accordés aux rôles anon et authenticated
SELECT
  table_name,
  grantee,
  STRING_AGG(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated')
GROUP BY table_name, grantee
ORDER BY table_name, grantee;

-- 3. Comptages actuels des données centrales et LMS 9.0 (lecture seule)
SELECT 'profiles' AS table_name, COUNT(*) AS row_count, MAX(updated_at) AS last_updated FROM public.profiles
UNION ALL
SELECT 'courses', COUNT(*), MAX(updated_at) FROM public.courses
UNION ALL
SELECT 'course_modalities', COUNT(*), MAX(updated_at) FROM public.course_modalities
UNION ALL
SELECT 'course_sessions', COUNT(*), MAX(updated_at) FROM public.course_sessions
UNION ALL
SELECT 'categories', COUNT(*), MAX(updated_at) FROM public.categories
UNION ALL
SELECT 'instructors', COUNT(*), MAX(updated_at) FROM public.instructors
UNION ALL
SELECT 'students', COUNT(*), MAX(updated_at) FROM public.students
UNION ALL
SELECT 'enrollments', COUNT(*), MAX(updated_at) FROM public.enrollments
UNION ALL
SELECT 'learning_entitlements', COUNT(*), MAX(updated_at) FROM public.learning_entitlements
UNION ALL
SELECT 'student_attendance', COUNT(*), MAX(updated_at) FROM public.student_attendance
UNION ALL
SELECT 'media_assets', COUNT(*), MAX(updated_at) FROM public.media_assets
UNION ALL
SELECT 'payments', COUNT(*), MAX(updated_at) FROM public.payments
UNION ALL
SELECT 'certificates', COUNT(*), MAX(created_at) FROM public.certificates
UNION ALL
SELECT 'site_settings', COUNT(*), MAX(updated_at) FROM public.site_settings;

-- 4. Répartition des formations par statut
SELECT status, COUNT(*) AS count, MAX(updated_at) AS last_updated
FROM public.courses
GROUP BY status
ORDER BY status;

-- 5. Vérification des comptes Super Admin enregistrés (aucune modification)
SELECT id, email, role_slug, is_active, created_at, last_login_at
FROM public.profiles
WHERE role_slug IN ('super_admin', 'admin')
ORDER BY created_at;

-- 6. Buckets Supabase Storage configurés
SELECT id, name, public, file_size_limit, created_at
FROM storage.buckets
ORDER BY id;

-- 7. Tables publiées dans Supabase Realtime
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
ORDER BY tablename;

-- 8. Toutes les politiques RLS configurées
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
