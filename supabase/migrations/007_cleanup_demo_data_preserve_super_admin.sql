-- ============================================================================
-- CPA PLATFORM 10.0 — MIGRATION 007 : PASSAGE EN PRODUCTION RÉELLE
-- Sauvegarde complète (backup_cpa_v10.*) + Purge des données de test/démo
-- PRÉSERVATION STRICTE DU SUPER ADMINISTRATEUR EXISTANT ET DES SCHÉMAS/RLS
-- Projet Supabase : pzohxtbcrgfrdrvdgujr
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- ============================================================================
-- PRÉREQUIS :
-- 1. Avoir exécuté supabase/diagnostics/002_audit_v10_inventory.sql
-- 2. Vérifier qu'exactement UN (1) Super Admin actif existe dans auth.users + public.profiles.
-- 3. Pour les fichiers éventuels dans Storage, supprimer les fichiers de test via
--    Dashboard Supabase -> Storage (Supabase protège storage.objects contre DELETE SQL direct).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. GARDE-FOU DE SÉCURITÉ : VÉRIFIER L'UNIQUE SUPER ADMIN ACTIF
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_sa_count INT;
  v_sa_id UUID;
  v_sa_email TEXT;
BEGIN
  SELECT COUNT(*) INTO v_sa_count
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.role_slug = 'super_admin' AND p.is_active = TRUE;

  IF v_sa_count <> 1 THEN
    RAISE EXCEPTION
      'ABANDON SÉCURITAIRE : exactement 1 Super Admin actif (auth.users + public.profiles) est requis avant purge. Trouvé : %. Aucune modification appliquée. Exécutez supabase/diagnostics/002_audit_v10_inventory.sql puis supabase/diagnostics/003_link_super_admin.sql avant de relancer.',
      v_sa_count;
  END IF;

  SELECT p.id, p.email INTO v_sa_id, v_sa_email
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.role_slug = 'super_admin' AND p.is_active = TRUE
  LIMIT 1;

  RAISE NOTICE 'Super Admin vérifié et préservé : % (%)', v_sa_email, v_sa_id;
END $$;

-- ----------------------------------------------------------------------------
-- 2. SAUVEGARDE PRÉ-NETTOYAGE DANS LE SCHÉMA INTERNE backup_cpa_v10
--    (Non exposé par l'API REST publique Supabase)
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS backup_cpa_v10;
REVOKE ALL ON SCHEMA backup_cpa_v10 FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'categories', 'instructors', 'instructor_courses',
    'courses', 'course_modalities', 'course_sessions', 'instructor_sessions',
    'instructor_assignment_logs', 'course_price_history', 'course_modules',
    'lessons', 'lesson_resources', 'media_assets', 'lesson_progress',
    'students', 'enrollments', 'learning_entitlements', 'student_attendance',
    'discounts', 'scholarships', 'installments', 'payments',
    'exams', 'questions', 'exam_attempts', 'answers', 'exam_results',
    'certificates', 'certificate_verifications', 'site_settings',
    'notifications', 'notification_templates', 'announcements',
    'testimonials', 'news', 'faqs', 'partners',
    'support_messages', 'newsletter_subscribers', 'audit_logs', 'auth_security_events'
  ] LOOP
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS backup_cpa_v10.%I AS TABLE public.%I;',
      tbl || '_pre_v10',
      tbl
    );
  END LOOP;

  CREATE TABLE IF NOT EXISTS backup_cpa_v10.auth_users_pre_v10 AS
  SELECT id, email, raw_user_meta_data, created_at, email_confirmed_at, last_sign_in_at
  FROM auth.users;
END $$;

-- ----------------------------------------------------------------------------
-- 3. SUPPRESSION TRANSACTIONNELLE DES DONNÉES DE TEST / DÉMO (ORDRE FK SÛR)
--    Préserve : roles, permissions, role_permissions, categories,
--               payment_methods, notification_templates, site_settings,
--               RLS, triggers, fonctions et le Super Admin actif.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_sa_id UUID;
  v_sa_email TEXT;
BEGIN
  SELECT p.id, p.email INTO v_sa_id, v_sa_email
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.role_slug = 'super_admin' AND p.is_active = TRUE
  LIMIT 1;

  -- Certificats & vérifications QR
  DELETE FROM public.certificate_verifications;
  DELETE FROM public.certificates;

  -- Évaluations & tentatives étudiants
  DELETE FROM public.answers;
  DELETE FROM public.exam_results;
  DELETE FROM public.exam_attempts;
  DELETE FROM public.questions;
  DELETE FROM public.exams;

  -- LMS & médias
  DELETE FROM public.lesson_progress;
  DELETE FROM public.lesson_resources;
  DELETE FROM public.lessons;
  DELETE FROM public.course_modules;
  DELETE FROM public.media_assets;

  -- Présences, droits d'accès, finances & inscriptions
  DELETE FROM public.student_attendance;
  DELETE FROM public.learning_entitlements;
  DELETE FROM public.installments;
  DELETE FROM public.payments;
  DELETE FROM public.scholarships;
  DELETE FROM public.discounts;
  DELETE FROM public.enrollments;

  -- Catalogue de test, cohortes & affectations
  DELETE FROM public.instructor_assignment_logs;
  DELETE FROM public.instructor_sessions;
  DELETE FROM public.instructor_courses;
  DELETE FROM public.course_price_history;
  DELETE FROM public.course_sessions;
  DELETE FROM public.course_modalities;
  DELETE FROM public.courses;

  -- Contenu éditorial de démonstration, messages & abonnés de test
  DELETE FROM public.announcements;
  DELETE FROM public.notifications;
  DELETE FROM public.testimonials;
  DELETE FROM public.news;
  DELETE FROM public.faqs;
  DELETE FROM public.partners;
  DELETE FROM public.support_messages;
  DELETE FROM public.newsletter_subscribers;

  -- Comptes métiers étudiants & formateurs de test
  DELETE FROM public.students WHERE profile_id IS DISTINCT FROM v_sa_id;
  DELETE FROM public.instructors WHERE profile_id IS DISTINCT FROM v_sa_id;

  -- Journaux de simulation
  DELETE FROM public.auth_security_events;
  DELETE FROM public.audit_logs;

  -- Profils et comptes Auth hors Super Admin actif
  DELETE FROM public.profiles WHERE id <> v_sa_id AND role_slug <> 'super_admin';
  DELETE FROM auth.users WHERE id <> v_sa_id;

  -- Réinitialiser la séquence de matricule étudiant pour démarrer proprement en production
  ALTER SEQUENCE public.student_code_seq RESTART WITH 1;

  -- Garantir les coordonnées officielles CPA dans site_settings (id = 1)
  UPDATE public.site_settings
  SET
    institution_name = 'Centre Professionnel Aliane',
    short_name = 'CPA',
    address = 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti',
    phone = '+509 3355 1309',
    secondary_phone = '+509 4035 5128',
    updated_at = NOW()
  WHERE id = 1;

  -- Tracer l'activation en production dans audit_logs sous l'identité du Super Admin
  INSERT INTO public.audit_logs (
    actor_profile_id, actor_email, actor_role, action, entity_type, entity_id, details
  )
  VALUES (
    v_sa_id,
    v_sa_email,
    'super_admin',
    'CPA_V10_PRODUCTION_ACTIVATED',
    'platform',
    '10.0',
    jsonb_build_object(
      'backup_schema', 'backup_cpa_v10',
      'super_admin_preserved', v_sa_email,
      'activated_at', NOW()
    )
  );
END $$;

-- ----------------------------------------------------------------------------
-- 4. CONTRÔLE POST-NETTOYAGE : VÉRIFIER L'INTÉGRITÉ DU SUPER ADMIN
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_remaining_sa INT;
BEGIN
  SELECT COUNT(*) INTO v_remaining_sa
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.role_slug = 'super_admin' AND p.is_active = TRUE;

  IF v_remaining_sa <> 1 THEN
    RAISE EXCEPTION
      'CONTRÔLE POST-NETTOYAGE ÉCHOUÉ : Super Admin actif manquant (%). Rollback automatique.',
      v_remaining_sa;
  END IF;
END $$;

COMMIT;
