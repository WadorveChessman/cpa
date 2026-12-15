-- ============================================================================
-- CPA PLATFORM 10.0 — AUDIT D'INVENTAIRE PRÉ-NETTOYAGE (100 % LECTURE SEULE)
-- Projet Supabase : pzohxtbcrgfrdrvdgujr
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- Exécuter ce script dans Supabase SQL Editor AVANT la migration 007.
-- ============================================================================

-- 1. Vérification stricte de tous les comptes (auth.users + public.profiles, y compris sans profil)
SELECT
  COALESCE(p.id, u.id) AS user_id,
  COALESCE(p.email, u.email) AS email,
  (u.id IS NOT NULL) AS exists_in_auth_users,
  (p.id IS NOT NULL) AS exists_in_public_profiles,
  p.first_name,
  p.last_name,
  p.role_slug,
  p.is_active,
  u.email_confirmed_at,
  u.last_sign_in_at,
  COALESCE(p.created_at, u.created_at) AS created_at
FROM auth.users u
FULL OUTER JOIN public.profiles p ON p.id = u.id
ORDER BY
  CASE COALESCE(p.role_slug, 'no_profile')
    WHEN 'super_admin' THEN 1
    WHEN 'admin' THEN 2
    WHEN 'instructor' THEN 3
    WHEN 'student' THEN 4
    ELSE 5
  END,
  COALESCE(p.created_at, u.created_at) ASC;

-- 2. Résumé de sécurité Super Admin (doit afficher active_super_admins = 1)
SELECT
  COUNT(*) FILTER (WHERE p.role_slug = 'super_admin' AND p.is_active = TRUE AND u.id IS NOT NULL) AS active_super_admins,
  COUNT(*) FILTER (WHERE p.role_slug = 'admin') AS admin_accounts,
  COUNT(*) FILTER (WHERE p.role_slug = 'instructor') AS instructor_accounts,
  COUNT(*) FILTER (WHERE p.role_slug = 'student') AS student_accounts,
  (SELECT COUNT(*) FROM auth.users) AS total_auth_users,
  (SELECT COUNT(*) FROM auth.identities) AS total_auth_identities
FROM public.profiles p
LEFT JOIN auth.users u ON u.id = p.id;

-- 3. Inventaire complet des 46 tables du schéma public (lignes + marqueurs démo)
SELECT 'roles' AS table_name, COUNT(*) AS total_rows, 0::BIGINT AS demo_rows FROM public.roles
UNION ALL SELECT 'permissions', COUNT(*), 0 FROM public.permissions
UNION ALL SELECT 'role_permissions', COUNT(*), 0 FROM public.role_permissions
UNION ALL SELECT 'profiles', COUNT(*), 0 FROM public.profiles
UNION ALL SELECT 'categories', COUNT(*), 0 FROM public.categories
UNION ALL SELECT 'instructors', COUNT(*), 0 FROM public.instructors
UNION ALL SELECT 'instructor_courses', COUNT(*), 0 FROM public.instructor_courses
UNION ALL SELECT 'courses', COUNT(*), COUNT(*) FILTER (WHERE is_demo = TRUE) FROM public.courses
UNION ALL SELECT 'course_modalities', COUNT(*), 0 FROM public.course_modalities
UNION ALL SELECT 'course_sessions', COUNT(*), 0 FROM public.course_sessions
UNION ALL SELECT 'instructor_sessions', COUNT(*), 0 FROM public.instructor_sessions
UNION ALL SELECT 'instructor_assignment_logs', COUNT(*), 0 FROM public.instructor_assignment_logs
UNION ALL SELECT 'course_price_history', COUNT(*), 0 FROM public.course_price_history
UNION ALL SELECT 'course_modules', COUNT(*), 0 FROM public.course_modules
UNION ALL SELECT 'lessons', COUNT(*), 0 FROM public.lessons
UNION ALL SELECT 'lesson_resources', COUNT(*), 0 FROM public.lesson_resources
UNION ALL SELECT 'media_assets', COUNT(*), 0 FROM public.media_assets
UNION ALL SELECT 'lesson_progress', COUNT(*), 0 FROM public.lesson_progress
UNION ALL SELECT 'students', COUNT(*), COUNT(*) FILTER (WHERE is_demo = TRUE) FROM public.students
UNION ALL SELECT 'enrollments', COUNT(*), 0 FROM public.enrollments
UNION ALL SELECT 'learning_entitlements', COUNT(*), 0 FROM public.learning_entitlements
UNION ALL SELECT 'student_attendance', COUNT(*), 0 FROM public.student_attendance
UNION ALL SELECT 'payment_methods', COUNT(*), 0 FROM public.payment_methods
UNION ALL SELECT 'discounts', COUNT(*), 0 FROM public.discounts
UNION ALL SELECT 'scholarships', COUNT(*), 0 FROM public.scholarships
UNION ALL SELECT 'installments', COUNT(*), 0 FROM public.installments
UNION ALL SELECT 'payments', COUNT(*), 0 FROM public.payments
UNION ALL SELECT 'exams', COUNT(*), 0 FROM public.exams
UNION ALL SELECT 'questions', COUNT(*), 0 FROM public.questions
UNION ALL SELECT 'exam_attempts', COUNT(*), 0 FROM public.exam_attempts
UNION ALL SELECT 'answers', COUNT(*), 0 FROM public.answers
UNION ALL SELECT 'exam_results', COUNT(*), 0 FROM public.exam_results
UNION ALL SELECT 'certificates', COUNT(*), 0 FROM public.certificates
UNION ALL SELECT 'certificate_verifications', COUNT(*), 0 FROM public.certificate_verifications
UNION ALL SELECT 'site_settings', COUNT(*), 0 FROM public.site_settings
UNION ALL SELECT 'notifications', COUNT(*), 0 FROM public.notifications
UNION ALL SELECT 'notification_templates', COUNT(*), 0 FROM public.notification_templates
UNION ALL SELECT 'announcements', COUNT(*), 0 FROM public.announcements
UNION ALL SELECT 'testimonials', COUNT(*), COUNT(*) FILTER (WHERE is_demo = TRUE) FROM public.testimonials
UNION ALL SELECT 'news', COUNT(*), COUNT(*) FILTER (WHERE is_demo = TRUE) FROM public.news
UNION ALL SELECT 'faqs', COUNT(*), 0 FROM public.faqs
UNION ALL SELECT 'partners', COUNT(*), 0 FROM public.partners
UNION ALL SELECT 'support_messages', COUNT(*), 0 FROM public.support_messages
UNION ALL SELECT 'newsletter_subscribers', COUNT(*), 0 FROM public.newsletter_subscribers
UNION ALL SELECT 'audit_logs', COUNT(*), 0 FROM public.audit_logs
UNION ALL SELECT 'auth_security_events', COUNT(*), 0 FROM public.auth_security_events
ORDER BY table_name;

-- 4. État des buckets Storage et objets stockés
SELECT
  b.id AS bucket_id,
  b.public,
  b.file_size_limit,
  COUNT(o.id) AS object_count,
  COALESCE(SUM((o.metadata->>'size')::BIGINT), 0) AS total_bytes
FROM storage.buckets b
LEFT JOIN storage.objects o ON o.bucket_id = b.id
GROUP BY b.id, b.public, b.file_size_limit
ORDER BY b.id;

-- 5. Vérification RLS & Realtime
SELECT
  t.tablename,
  c.relrowsecurity AS rls_enabled,
  (SELECT COUNT(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename) AS policy_count,
  EXISTS (
    SELECT 1 FROM pg_publication_tables pub
    WHERE pub.pubname = 'supabase_realtime' AND pub.schemaname = 'public' AND pub.tablename = t.tablename
  ) AS in_realtime_publication
FROM pg_tables t
JOIN pg_class c ON c.relname = t.tablename
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.schemaname
WHERE t.schemaname = 'public'
ORDER BY t.tablename;
