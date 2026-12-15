-- ============================================================================
-- CPA PLATFORM 10.0 — SCRIPT SQL UNIFIÉ (TOUT-EN-UN / IDEMPOTENT)
-- Centre Professionnel Aliane (CPA) — Rue Benito Sylvain, Chalet, Port-de-Paix
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- Projet Supabase : pzohxtbcrgfrdrvdgujr
-- ============================================================================
-- CE FICHIER UNIQUE RÉUNIT EN UNE SEULE EXÉCUTION DANS SUPABASE SQL EDITOR :
--   1. Schéma complet PostgreSQL (46 tables, séquences, index, triggers)
--   2. Données système (rôles RBAC, permissions, catégories, paiements, CPA)
--   3. Évolutions LMS 9.0/10.0 (modalités, cohortes, présences, droits d'accès)
--   4. Droits GRANT + Fonctions SECURITY DEFINER + 5 RPC + Politiques RLS (46 tables)
--   5. 7 Buckets Supabase Storage + Politiques storage.objects + Realtime
--   6. Liaison/Activation du Super Admin : worvenskypierre40@gmail.com
--   7. Sauvegarde (backup_cpa_v10) + Purge sécurisée des données de démonstration
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PARTIE 1 : EXTENSIONS, FONCTIONS DE BASE & SCHÉMA INITIAL (001)
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE SEQUENCE IF NOT EXISTS public.student_code_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_student_code()
RETURNS TEXT AS $$
DECLARE
  current_yr TEXT := TO_CHAR(NOW(), 'YYYY');
  seq_val BIGINT := NEXTVAL('public.student_code_seq');
BEGIN
  RETURN 'CPA-' || current_yr || '-' || LPAD(seq_val::TEXT, 6, '0');
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL CHECK (slug IN ('super_admin', 'admin', 'instructor', 'student')),
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  module TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  granted_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  city TEXT,
  country TEXT DEFAULT 'Haïti',
  avatar_url TEXT,
  role_slug TEXT NOT NULL DEFAULT 'student' REFERENCES public.roles(slug),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role_slug);

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  icon_name TEXT,
  display_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.instructors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  title TEXT NOT NULL,
  specialties TEXT[] NOT NULL DEFAULT '{}',
  bio TEXT,
  photo_url TEXT,
  years_experience INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  cover_image_url TEXT,
  short_description TEXT NOT NULL,
  full_description TEXT NOT NULL,
  objectives TEXT[] NOT NULL DEFAULT '{}',
  skills_acquired TEXT[] NOT NULL DEFAULT '{}',
  admission_requirements TEXT[] NOT NULL DEFAULT '{}',
  target_audience TEXT,
  level TEXT NOT NULL CHECK (level IN ('Débutant', 'Intermédiaire', 'Avancé', 'Tous niveaux')),
  duration_hours INT NOT NULL CHECK (duration_hours > 0),
  duration_label TEXT NOT NULL,
  price_normal NUMERIC(12,2) NOT NULL CHECK (price_normal >= 0),
  price_promo NUMERIC(12,2) CHECK (price_promo >= 0),
  promo_starts_at TIMESTAMPTZ,
  promo_ends_at TIMESTAMPTZ,
  registration_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (registration_fee >= 0),
  currency TEXT NOT NULL DEFAULT 'HTG' CHECK (currency IN ('HTG', 'USD', 'EUR')),
  max_seats INT NOT NULL DEFAULT 30 CHECK (max_seats > 0),
  start_date DATE,
  end_date DATE,
  modality TEXT NOT NULL CHECK (modality IN ('Présentiel', 'En ligne', 'Hybride')),
  primary_instructor_id UUID REFERENCES public.instructors(id) ON DELETE SET NULL,
  certificate_available BOOLEAN NOT NULL DEFAULT TRUE,
  passing_score INT NOT NULL DEFAULT 70 CHECK (passing_score BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'draft',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_recommended BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_courses_status_cat ON public.courses(status, category_id);
CREATE INDEX IF NOT EXISTS idx_courses_slug ON public.courses(slug);

CREATE TABLE IF NOT EXISTS public.instructor_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id UUID NOT NULL REFERENCES public.instructors(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  is_lead BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (instructor_id, course_id)
);

CREATE TABLE IF NOT EXISTS public.course_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 1,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_modules_course ON public.course_modules(course_id, sort_order);

CREATE TABLE IF NOT EXISTS public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id UUID NOT NULL REFERENCES public.course_modules(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content_type TEXT NOT NULL,
  video_url TEXT,
  text_content TEXT,
  duration_minutes INT NOT NULL DEFAULT 15,
  sort_order INT NOT NULL DEFAULT 1,
  is_free_preview BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lessons_module ON public.lessons(module_id, sort_order);

CREATE TABLE IF NOT EXISTS public.lesson_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_url TEXT NOT NULL,
  file_size_kb INT,
  is_downloadable BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_code TEXT UNIQUE NOT NULL DEFAULT public.generate_student_code(),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  birth_date DATE,
  gender TEXT CHECK (gender IN ('F', 'M', 'Autre', NULL)),
  phone TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  address TEXT,
  city TEXT,
  country TEXT DEFAULT 'Haïti',
  education_level TEXT,
  photo_url TEXT,
  supporting_doc_url TEXT,
  terms_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'Nouveau' CHECK (
    status IN ('Nouveau', 'En attente de validation', 'En attente de paiement', 'Inscrit', 'Actif', 'Suspendu', 'Diplômé', 'Archivé')
  ),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(status);
CREATE INDEX IF NOT EXISTS idx_students_code ON public.students(student_code);

CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'En attente de validation' CHECK (
    status IN ('Nouveau', 'En attente de validation', 'En attente de paiement', 'Inscrit', 'Actif', 'Suspendu', 'Diplômé', 'Archivé')
  ),
  access_granted BOOLEAN NOT NULL DEFAULT FALSE,
  payment_plan TEXT NOT NULL DEFAULT 'full' CHECK (payment_plan IN ('full', 'installments', 'scholarship')),
  total_due NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  scholarship_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  validated_by UUID REFERENCES public.profiles(id),
  validated_at TIMESTAMPTZ,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_student ON public.enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON public.enrollments(course_id);

CREATE TABLE IF NOT EXISTS public.payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL CHECK (code IN ('moncash', 'natcash', 'bank_transfer', 'cash', 'card')),
  name TEXT NOT NULL,
  instructions TEXT,
  account_number TEXT,
  is_automated BOOLEAN NOT NULL DEFAULT FALSE,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.discounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  description TEXT,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  value NUMERIC(10,2) NOT NULL CHECK (value > 0),
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  max_uses INT,
  uses_count INT NOT NULL DEFAULT 0,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scholarships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  coverage_type TEXT NOT NULL CHECK (coverage_type IN ('percentage', 'fixed', 'full_exemption')),
  coverage_value NUMERIC(10,2) NOT NULL DEFAULT 0,
  approved_by UUID REFERENCES public.profiles(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  installment_number INT NOT NULL,
  amount_due NUMERIC(12,2) NOT NULL,
  amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'overdue', 'waived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT UNIQUE NOT NULL,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE SET NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'HTG',
  payment_method_code TEXT NOT NULL REFERENCES public.payment_methods(code),
  transaction_ref TEXT,
  proof_url TEXT,
  payment_kind TEXT NOT NULL DEFAULT 'tuition' CHECK (payment_kind IN ('registration', 'tuition', 'installment', 'deposit')),
  status TEXT NOT NULL DEFAULT 'En attente',
  rejection_reason TEXT,
  validated_by UUID REFERENCES public.profiles(id),
  validated_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_student ON public.payments(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);

CREATE TABLE IF NOT EXISTS public.lesson_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  last_position_seconds INT NOT NULL DEFAULT 0,
  time_spent_minutes INT NOT NULL DEFAULT 0,
  personal_notes TEXT,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS public.exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  module_id UUID REFERENCES public.course_modules(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  duration_minutes INT NOT NULL DEFAULT 45,
  passing_score INT NOT NULL DEFAULT 70,
  max_attempts INT NOT NULL DEFAULT 3,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL,
  prompt TEXT NOT NULL,
  options JSONB,
  correct_answers JSONB,
  points NUMERIC(6,2) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.exam_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL DEFAULT 1,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'pending_review', 'graded'))
);

CREATE TABLE IF NOT EXISTS public.answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  response JSONB NOT NULL,
  points_awarded NUMERIC(6,2) NOT NULL DEFAULT 0,
  instructor_comment TEXT,
  is_auto_graded BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.exam_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID UNIQUE NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  score_obtained NUMERIC(6,2) NOT NULL DEFAULT 0,
  score_max NUMERIC(6,2) NOT NULL DEFAULT 100,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  instructor_feedback TEXT,
  graded_by UUID REFERENCES public.profiles(id),
  graded_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number TEXT UNIQUE NOT NULL,
  verification_hash TEXT UNIQUE NOT NULL,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_full_name TEXT NOT NULL,
  course_title TEXT NOT NULL,
  duration_label TEXT NOT NULL,
  final_score NUMERIC(5,2) NOT NULL,
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
  authorized_signatory TEXT NOT NULL,
  issuance_mode TEXT NOT NULL DEFAULT 'automatic' CHECK (issuance_mode IN ('automatic', 'manual')),
  issued_by UUID REFERENCES public.profiles(id),
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, course_id)
);

CREATE TABLE IF NOT EXISTS public.certificate_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id UUID REFERENCES public.certificates(id) ON DELETE SET NULL,
  queried_code TEXT NOT NULL,
  is_valid BOOLEAN NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_role TEXT,
  notif_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'internal' CHECK (channel IN ('internal', 'email', 'sms', 'push')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  link_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  target_audience TEXT NOT NULL DEFAULT 'all',
  created_by UUID REFERENCES public.profiles(id),
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.testimonials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL,
  course_title TEXT,
  quote TEXT NOT NULL,
  outcome_summary TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.news (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  excerpt TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Actualité',
  cover_image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.site_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  institution_name TEXT NOT NULL DEFAULT 'Centre Professionnel Aliane',
  short_name TEXT NOT NULL DEFAULT 'CPA',
  slogan TEXT NOT NULL DEFAULT 'Apprendre aujourd''hui, réussir demain.',
  hero_title TEXT NOT NULL,
  hero_subtitle TEXT NOT NULL,
  about_text TEXT NOT NULL,
  address TEXT NOT NULL,
  map_url TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  secondary_phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  default_currency TEXT NOT NULL DEFAULT 'HTG',
  timezone TEXT NOT NULL DEFAULT 'America/Port-au-Prince',
  language TEXT NOT NULL DEFAULT 'fr',
  social_links JSONB NOT NULL DEFAULT '{}'::JSONB,
  legal_mentions TEXT,
  privacy_policy TEXT,
  terms_of_service TEXT,
  certificate_signatory TEXT NOT NULL DEFAULT 'Direction Générale CPA',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_name TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  reply_text TEXT,
  replied_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.auth_security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_email TEXT,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('login_success', 'login_failed', 'logout', 'account_created', 'role_changed', 'unauthorized_access_attempt', 'mfa_verified', 'account_suspended')
  ),
  target_route TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_events_created ON public.auth_security_events(created_at DESC);

-- ----------------------------------------------------------------------------
-- PARTIE 2 : ÉVOLUTIONS DE COLONNES & NOUVELLES TABLES 10.0 (004 + 005 + 006)
-- ----------------------------------------------------------------------------
ALTER TABLE public.courses
  DROP CONSTRAINT IF EXISTS courses_status_check;
ALTER TABLE public.courses
  ADD CONSTRAINT courses_status_check
  CHECK (status IN ('draft', 'preparing', 'in_review', 'approved', 'published', 'suspended', 'archived'));

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS review_feedback TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS submitted_for_review_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.course_modules
  ADD COLUMN IF NOT EXISTS objectives TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
  ADD COLUMN IF NOT EXISTS estimated_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prerequisite_module_id UUID REFERENCES public.course_modules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS completion_rule TEXT NOT NULL DEFAULT 'all_lessons';

ALTER TABLE public.course_modules
  DROP CONSTRAINT IF EXISTS course_modules_completion_rule_check;
ALTER TABLE public.course_modules
  ADD CONSTRAINT course_modules_completion_rule_check
  CHECK (completion_rule IN ('all_lessons', 'exam_passed', 'manual'));

ALTER TABLE public.lessons
  DROP CONSTRAINT IF EXISTS lessons_content_type_check;
ALTER TABLE public.lessons
  ADD CONSTRAINT lessons_content_type_check
  CHECK (content_type IN (
    'video', 'pdf', 'presentation', 'text', 'exercise', 'quiz', 'assignment',
    'document', 'interactive', 'case_study'
  ));

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS html_content TEXT,
  ADD COLUMN IF NOT EXISTS video_provider TEXT,
  ADD COLUMN IF NOT EXISTS video_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS video_sources JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS captions_url TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS transcript TEXT,
  ADD COLUMN IF NOT EXISTS min_watch_percent INT NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS interactive_data JSONB NOT NULL DEFAULT '{}'::JSONB,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published';

ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS lessons_video_provider_check;
ALTER TABLE public.lessons ADD CONSTRAINT lessons_video_provider_check
  CHECK (video_provider IS NULL OR video_provider IN ('youtube', 'vimeo', 'storage', 'external'));

ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS lessons_min_watch_percent_check;
ALTER TABLE public.lessons ADD CONSTRAINT lessons_min_watch_percent_check
  CHECK (min_watch_percent BETWEEN 0 AND 100);

ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS lessons_status_check;
ALTER TABLE public.lessons ADD CONSTRAINT lessons_status_check
  CHECK (status IN ('draft', 'published'));

ALTER TABLE public.lesson_resources DROP CONSTRAINT IF EXISTS lesson_resources_file_type_check;
ALTER TABLE public.lesson_resources ADD CONSTRAINT lesson_resources_file_type_check
  CHECK (file_type IN ('pdf', 'slides', 'image', 'archive', 'link', 'doc', 'ppt', 'video', 'audio'));
ALTER TABLE public.lesson_resources
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT;

ALTER TABLE public.lesson_progress
  ADD COLUMN IF NOT EXISTS watch_percent INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_duration_seconds INT NOT NULL DEFAULT 0;
ALTER TABLE public.lesson_progress DROP CONSTRAINT IF EXISTS lesson_progress_watch_percent_check;
ALTER TABLE public.lesson_progress ADD CONSTRAINT lesson_progress_watch_percent_check
  CHECK (watch_percent BETWEEN 0 AND 100);

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS favorites TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS wishlist TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS supporting_doc_name TEXT;

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_status_check
  CHECK (status IN (
    'En attente', 'En vérification', 'Validé', 'Refusé', 'Annulé', 'Remboursé', 'Partiellement payé'
  ));

ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS available_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS available_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS grading_mode TEXT NOT NULL DEFAULT 'mixed',
  ADD COLUMN IF NOT EXISTS results_published BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_grading_mode_check;
ALTER TABLE public.exams ADD CONSTRAINT exams_grading_mode_check
  CHECK (grading_mode IN ('auto', 'manual', 'mixed'));

ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_question_type_check;
ALTER TABLE public.questions ADD CONSTRAINT questions_question_type_check
  CHECK (question_type IN (
    'single_choice', 'multiple_choice', 'true_false', 'open_text',
    'short_answer', 'practical', 'case_study'
  ));
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS explanation TEXT;

ALTER TABLE public.news ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS map_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS secondary_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS hero_banner_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS auto_approve_enrollments BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS require_mfa_for_admins BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS newsletter_enabled BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  display_order INT NOT NULL DEFAULT 1,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sector TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_template TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'internal' CHECK (channel IN ('internal', 'email', 'sms', 'push')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.course_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  previous_price_normal NUMERIC(12,2),
  new_price_normal NUMERIC(12,2) NOT NULL,
  previous_price_promo NUMERIC(12,2),
  new_price_promo NUMERIC(12,2),
  previous_registration_fee NUMERIC(12,2),
  new_registration_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'HTG',
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_by_email TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_history_course ON public.course_price_history(course_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS public.course_modalities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  modality_code TEXT NOT NULL CHECK (modality_code IN ('online_video', 'online_text', 'in_person', 'hybrid')),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  custom_price NUMERIC(12,2) CHECK (custom_price IS NULL OR custom_price >= 0),
  max_seats INT CHECK (max_seats IS NULL OR max_seats > 0),
  schedule_summary TEXT,
  venue_details TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_id, modality_code)
);

CREATE INDEX IF NOT EXISTS idx_course_modalities_course ON public.course_modalities(course_id);

CREATE TABLE IF NOT EXISTS public.course_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  code TEXT NOT NULL,
  modality_code TEXT NOT NULL CHECK (modality_code IN ('online_video', 'online_text', 'in_person', 'hybrid')),
  start_date DATE NOT NULL,
  end_date DATE,
  schedule_text TEXT NOT NULL DEFAULT '',
  campus_location TEXT NOT NULL DEFAULT 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti',
  room_name TEXT DEFAULT '',
  max_seats INT NOT NULL DEFAULT 30 CHECK (max_seats > 0),
  instructor_id UUID REFERENCES public.instructors(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('planned', 'open', 'in_progress', 'completed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_id, code)
);

CREATE INDEX IF NOT EXISTS idx_course_sessions_course ON public.course_sessions(course_id, status);

CREATE TABLE IF NOT EXISTS public.instructor_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id UUID NOT NULL REFERENCES public.instructors(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.course_sessions(id) ON DELETE CASCADE,
  role_label TEXT NOT NULL DEFAULT 'Formateur principal',
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (instructor_id, session_id)
);

CREATE TABLE IF NOT EXISTS public.instructor_assignment_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id UUID NOT NULL REFERENCES public.instructors(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  session_id UUID REFERENCES public.course_sessions(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('assigned', 'unassigned', 'lead_changed')),
  acted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  acted_by_email TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.enrollments
  ADD COLUMN IF NOT EXISTS price_snapshot_normal NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS price_snapshot_promo NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS registration_fee_snapshot NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS currency_snapshot TEXT NOT NULL DEFAULT 'HTG',
  ADD COLUMN IF NOT EXISTS discount_code TEXT,
  ADD COLUMN IF NOT EXISTS chosen_modality TEXT,
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.course_sessions(id) ON DELETE SET NULL;

ALTER TABLE public.enrollments DROP CONSTRAINT IF EXISTS enrollments_chosen_modality_check;
ALTER TABLE public.enrollments ADD CONSTRAINT enrollments_chosen_modality_check
  CHECK (chosen_modality IS NULL OR chosen_modality IN ('online_video', 'online_text', 'in_person', 'hybrid'));
CREATE INDEX IF NOT EXISTS idx_enrollments_session ON public.enrollments(session_id);

ALTER TABLE public.announcements DROP CONSTRAINT IF EXISTS announcements_target_audience_check;
ALTER TABLE public.announcements ADD CONSTRAINT announcements_target_audience_check
  CHECK (target_audience IN ('all', 'students', 'instructors', 'course', 'session'));
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.course_sessions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.learning_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID UNIQUE NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.course_sessions(id) ON DELETE SET NULL,
  modality_code TEXT CHECK (modality_code IS NULL OR modality_code IN ('online_video', 'online_text', 'in_person', 'hybrid')),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  granted_reason TEXT,
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entitlements_student_course ON public.learning_entitlements(student_id, course_id);

CREATE TABLE IF NOT EXISTS public.student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.course_sessions(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  notes TEXT,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, student_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_session_date ON public.student_attendance(session_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_student ON public.student_attendance(student_id);

CREATE TABLE IF NOT EXISTS public.media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  bucket_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  public_url TEXT,
  title TEXT NOT NULL,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('video', 'image', 'document', 'audio', 'subtitle', 'other')),
  mime_type TEXT,
  file_size_bytes BIGINT,
  duration_seconds INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bucket_name, storage_path)
);

CREATE INDEX IF NOT EXISTS idx_media_assets_course ON public.media_assets(course_id, asset_type);

-- Déclencheurs updated_at sur toutes les tables concernées
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'roles', 'profiles', 'categories', 'instructors', 'courses',
    'course_modules', 'lessons', 'students', 'enrollments',
    'payment_methods', 'payments', 'lesson_progress', 'exams', 'support_messages',
    'faqs', 'notification_templates', 'course_modalities', 'course_sessions',
    'learning_entitlements', 'student_attendance', 'media_assets'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- PARTIE 3 : DONNÉES SYSTÈME & COORDONNÉES OFFICIELLES CPA (003 + 004)
-- ----------------------------------------------------------------------------
INSERT INTO public.roles (slug, name, description, is_system) VALUES
  ('super_admin', 'Super Administrateur', 'Contrôle technique, financier, pédagogique et sécurité global', TRUE),
  ('admin', 'Administrateur', 'Gestion opérationnelle selon les permissions attribuées', TRUE),
  ('instructor', 'Formateur', 'Gestion des formations attribuées, leçons et corrections', TRUE),
  ('student', 'Étudiant', 'Accès aux formations souscrites, examens et certificats', TRUE)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.permissions (code, module, description) VALUES
  ('dashboard.view', 'Vue générale', 'Consulter les indicateurs et graphiques du centre'),
  ('courses.manage', 'Formations', 'Créer, modifier, publier et archiver des formations'),
  ('pricing.manage', 'Tarifs & Finances', 'Modifier les tarifs, promotions et frais d''inscription'),
  ('students.view', 'Étudiants', 'Consulter les dossiers étudiants'),
  ('students.manage', 'Étudiants', 'Ajouter, modifier, suspendre ou archiver des étudiants'),
  ('instructors.manage', 'Formateurs', 'Gérer les comptes formateurs et leurs affectations'),
  ('enrollments.manage', 'Inscriptions', 'Valider ou refuser les demandes d''inscription'),
  ('payments.manage', 'Paiements', 'Consulter les transactions et émettre des reçus'),
  ('payments.validate', 'Paiements', 'Valider, refuser ou rembourser un paiement'),
  ('certificates.manage', 'Certificats', 'Délivrer ou révoquer des certificats officiels'),
  ('content.manage', 'Contenu du site', 'Gérer les actualités, témoignages, FAQ et bannières'),
  ('users.view', 'Utilisateurs', 'Consulter les comptes administratifs'),
  ('rbac.manage', 'Rôles & Permissions', 'Attribuer et retirer des permissions'),
  ('audit.view', 'Journaux', 'Consulter le journal d''audit des opérations'),
  ('security.view', 'Sécurité', 'Consulter les événements d''authentification et de sécurité'),
  ('settings.manage', 'Paramètres', 'Modifier les paramètres globaux de l''établissement')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.categories (name, slug, description, icon_name, display_order) VALUES
  ('Informatique', 'informatique', 'Réseaux, maintenance, systèmes et architectures logicielles', 'Cpu', 1),
  ('Bureautique', 'bureautique', 'Suites bureautiques, tableurs avancés et gestion documentaire', 'FileSpreadsheet', 2),
  ('Électricité', 'electricite', 'Installations résidentielles, industrielles et énergie solaire', 'Zap', 3),
  ('Plomberie', 'plomberie', 'Réseaux sanitaires, tuyauterie moderne et maintenance hydraulique', 'Droplets', 4),
  ('Carrelage', 'carrelage', 'Pose technique, calepinage laser et finitions architecturales', 'Grid', 5),
  ('Construction', 'construction', 'Génie civil pratique, lecture de plans et conduite de chantier', 'Building2', 6),
  ('Automobile et conduite', 'automobile-conduite', 'Diagnostic électronique, mécanique moderne et conduite professionnelle', 'Car', 7),
  ('Gestion et entrepreneuriat', 'gestion-entrepreneuriat', 'Création d''entreprise, comptabilité et management opérationnel', 'Briefcase', 8),
  ('Langues', 'langues', 'Français professionnel, anglais technique et communication d''affaires', 'Languages', 9),
  ('Métiers techniques', 'metiers-techniques', 'Soudure, froid et climatisation, maintenance industrielle', 'Wrench', 10),
  ('Développement numérique', 'developpement-numerique', 'Développement web, applications mobiles et outils numériques', 'Code2', 11)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.payment_methods (code, name, instructions, account_number, is_automated, is_enabled) VALUES
  ('moncash', 'MonCash', 'Effectuez le transfert vers le compte marchand CPA puis saisissez la référence de transaction pour validation administrative.', 'Configurer dans Super Admin', FALSE, TRUE),
  ('natcash', 'NatCash', 'Effectuez le transfert NatCash et joignez le numéro de référence reçu par SMS.', 'Configurer dans Super Admin', FALSE, TRUE),
  ('bank_transfer', 'Virement bancaire', 'Effectuez un dépôt ou virement et joignez le bordereau ou numéro de référence.', 'Configurer dans Super Admin', FALSE, TRUE),
  ('cash', 'Paiement en espèces', 'Réglez directement à la caisse du secrétariat CPA pour validation immédiate.', 'Secrétariat CPA', FALSE, TRUE),
  ('card', 'Carte bancaire', 'Paiement par carte (nécessite l''activation du prestataire Stripe côté serveur).', NULL, FALSE, FALSE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.site_settings (
  id, institution_name, short_name, slogan, hero_title, hero_subtitle,
  about_text, address, map_url, phone, secondary_phone, email,
  default_currency, timezone, language, social_links, certificate_signatory
) VALUES (
  1,
  'Centre Professionnel Aliane',
  'CPA',
  'Apprendre aujourd''hui, réussir demain.',
  'Formez-vous aux métiers d''avenir avec rigueur et pratique.',
  'Le Centre Professionnel Aliane (CPA) réunit formation technique en atelier, accompagnement personnalisé et environnement d''apprentissage numérique moderne.',
  'Établissement de référence dédié à la formation professionnelle, technique et numérique, le CPA prépare les apprenants aux exigences réelles du marché du travail.',
  'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti',
  '',
  '+509 3355 1309',
  '+509 4035 5128',
  '',
  'HTG',
  'America/Port-au-Prince',
  'fr',
  '{}'::JSONB,
  'Direction Générale — Centre Professionnel Aliane'
) ON CONFLICT (id) DO NOTHING;

UPDATE public.site_settings
SET
  institution_name = 'Centre Professionnel Aliane',
  short_name = 'CPA',
  address = 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti',
  phone = '+509 3355 1309',
  secondary_phone = '+509 4035 5128',
  email = CASE WHEN email = 'contact@cpa-aliane.edu' THEN '' ELSE COALESCE(email, '') END,
  updated_at = NOW()
WHERE id = 1;

-- ----------------------------------------------------------------------------
-- PARTIE 4 : FONCTIONS SECURITY DEFINER, RPC, GRANTS & RLS COMPLET (46 TABLES)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
  SELECT role_slug FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_permission(perm_code TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  u_role TEXT;
BEGIN
  SELECT role_slug INTO u_role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE;
  IF u_role IS NULL THEN RETURN FALSE; END IF;
  IF u_role = 'super_admin' THEN RETURN TRUE; END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    JOIN public.roles r ON r.id = rp.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.slug = u_role AND p.code = perm_code
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS UUID AS $$
  SELECT id FROM public.students WHERE profile_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_student_enrolled_active(target_course_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.students s ON s.id = e.student_id
    LEFT JOIN public.learning_entitlements le ON le.enrollment_id = e.id
    WHERE s.profile_id = auth.uid()
      AND e.course_id = target_course_id
      AND (e.access_granted = TRUE OR COALESCE(le.is_active, FALSE) = TRUE)
      AND e.status IN ('Inscrit', 'Actif', 'Diplômé')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_instructor_for_student(target_student_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.instructor_courses ic ON ic.course_id = e.course_id
    JOIN public.instructors i ON i.id = ic.instructor_id
    WHERE e.student_id = target_student_id
      AND i.profile_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.courses c ON c.id = e.course_id
    JOIN public.instructors i ON i.id = c.primary_instructor_id
    WHERE e.student_id = target_student_id
      AND i.profile_id = auth.uid()
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_instructor_for_course(target_course_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.instructor_courses ic
    JOIN public.instructors i ON i.id = ic.instructor_id
    WHERE i.profile_id = auth.uid() AND ic.course_id = target_course_id
  )
  OR EXISTS (
    SELECT 1
    FROM public.courses c
    JOIN public.instructors i ON i.id = c.primary_instructor_id
    WHERE c.id = target_course_id AND i.profile_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.course_sessions cs
    JOIN public.instructors i ON i.id = cs.instructor_id
    WHERE cs.course_id = target_course_id AND i.profile_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.instructor_sessions isess
    JOIN public.course_sessions cs ON cs.id = isess.session_id
    JOIN public.instructors i ON i.id = isess.instructor_id
    WHERE cs.course_id = target_course_id AND i.profile_id = auth.uid()
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.submit_course_for_review(
  p_course_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_role TEXT;
  v_course public.courses%ROWTYPE;
BEGIN
  v_role := public.current_user_role();
  IF v_role IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Authentification requise.');
  END IF;

  SELECT * INTO v_course FROM public.courses WHERE id = p_course_id;
  IF v_course.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Formation introuvable.');
  END IF;

  IF v_role <> 'super_admin' AND NOT public.has_permission('courses.manage') AND NOT public.is_instructor_for_course(p_course_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Vous n''êtes pas autorisé à soumettre cette formation.');
  END IF;

  UPDATE public.courses
  SET status = 'in_review',
      submitted_for_review_at = NOW(),
      review_feedback = COALESCE(NULLIF(TRIM(p_notes), ''), review_feedback)
  WHERE id = p_course_id;

  INSERT INTO public.notifications (recipient_role, notif_type, title, body, channel, link_path)
  VALUES (
    'super_admin',
    'new_course',
    'Formation soumise pour révision : ' || v_course.title,
    COALESCE(NULLIF(TRIM(p_notes), ''), 'Un formateur demande la révision et publication de cette formation.'),
    'internal',
    '/super-admin'
  );

  INSERT INTO public.audit_logs (actor_profile_id, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(), v_role, 'COURSE_SUBMITTED_FOR_REVIEW', 'courses', p_course_id::TEXT,
    jsonb_build_object('title', v_course.title, 'notes', p_notes)
  );

  RETURN jsonb_build_object('ok', TRUE, 'status', 'in_review');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_review_course(
  p_course_id UUID,
  p_decision TEXT,
  p_feedback TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_role TEXT;
  v_course public.courses%ROWTYPE;
  v_instr_profile_id UUID;
BEGIN
  v_role := public.current_user_role();
  IF v_role <> 'super_admin' AND NOT public.has_permission('courses.manage') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Permission courses.manage ou Super Admin requise.');
  END IF;

  IF p_decision NOT IN ('draft', 'preparing', 'in_review', 'approved', 'published', 'suspended', 'archived') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Statut cible invalide.');
  END IF;

  SELECT * INTO v_course FROM public.courses WHERE id = p_course_id;
  IF v_course.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Formation introuvable.');
  END IF;

  UPDATE public.courses
  SET status = p_decision,
      review_feedback = p_feedback,
      reviewed_by = auth.uid(),
      reviewed_at = NOW()
  WHERE id = p_course_id;

  SELECT profile_id INTO v_instr_profile_id
  FROM public.instructors
  WHERE id = v_course.primary_instructor_id;

  IF v_instr_profile_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_profile_id, recipient_role, notif_type, title, body, channel, link_path)
    VALUES (
      v_instr_profile_id,
      'instructor',
      'new_course',
      'Décision sur « ' || v_course.title || ' » : ' || p_decision,
      COALESCE(NULLIF(TRIM(p_feedback), ''), 'Le statut de la formation a été mis à jour par l''administration.'),
      'internal',
      '/formateur'
    );
  END IF;

  INSERT INTO public.audit_logs (actor_profile_id, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(), v_role, 'COURSE_REVIEW_' || UPPER(p_decision), 'courses', p_course_id::TEXT,
    jsonb_build_object('decision', p_decision, 'feedback', p_feedback)
  );

  RETURN jsonb_build_object('ok', TRUE, 'status', p_decision);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.confirm_payment_and_grant_access(
  p_payment_id UUID,
  p_action TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_role TEXT;
  v_payment public.payments%ROWTYPE;
  v_enrollment public.enrollments%ROWTYPE;
  v_student public.students%ROWTYPE;
  v_new_total_paid NUMERIC(12,2);
  v_grant_access BOOLEAN := FALSE;
BEGIN
  v_role := public.current_user_role();
  IF v_role <> 'super_admin' AND NOT public.has_permission('payments.validate') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Permission payments.validate ou Super Admin requise.');
  END IF;

  IF p_action NOT IN ('En vérification', 'Validé', 'Refusé', 'Remboursé', 'Partiellement payé') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Décision de paiement invalide.');
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id;
  IF v_payment.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Paiement introuvable.');
  END IF;

  UPDATE public.payments
  SET status = p_action,
      rejection_reason = CASE WHEN p_action = 'Refusé' THEN COALESCE(NULLIF(TRIM(p_reason), ''), 'Justificatif non conforme') ELSE NULL END,
      validated_by = CASE WHEN p_action IN ('Validé', 'Refusé', 'Remboursé', 'Partiellement payé') THEN auth.uid() ELSE validated_by END,
      validated_at = CASE WHEN p_action IN ('Validé', 'Refusé', 'Remboursé', 'Partiellement payé') THEN NOW() ELSE validated_at END
  WHERE id = p_payment_id;

  IF v_payment.enrollment_id IS NOT NULL THEN
    SELECT * INTO v_enrollment FROM public.enrollments WHERE id = v_payment.enrollment_id;
    SELECT COALESCE(SUM(amount), 0) INTO v_new_total_paid
    FROM public.payments
    WHERE enrollment_id = v_payment.enrollment_id
      AND status IN ('Validé', 'Partiellement payé');

    v_grant_access := (p_action IN ('Validé', 'Partiellement payé') AND v_new_total_paid > 0);

    IF v_enrollment.id IS NOT NULL THEN
      UPDATE public.enrollments
      SET total_paid = v_new_total_paid,
          access_granted = CASE WHEN p_action = 'Remboursé' THEN FALSE ELSE (access_granted OR v_grant_access) END,
          status = CASE
            WHEN p_action IN ('Validé', 'Partiellement payé') AND v_new_total_paid > 0 THEN 'Actif'
            WHEN p_action = 'Remboursé' THEN 'En attente de paiement'
            ELSE status
          END,
          validated_by = CASE WHEN v_grant_access THEN auth.uid() ELSE validated_by END,
          validated_at = CASE WHEN v_grant_access THEN NOW() ELSE validated_at END
      WHERE id = v_enrollment.id
      RETURNING * INTO v_enrollment;

      INSERT INTO public.learning_entitlements (
        enrollment_id, student_id, course_id, session_id, modality_code,
        is_active, granted_reason, granted_by, granted_at, revoked_at
      )
      VALUES (
        v_enrollment.id, v_enrollment.student_id, v_enrollment.course_id,
        v_enrollment.session_id, v_enrollment.chosen_modality,
        v_enrollment.access_granted,
        'Paiement ' || p_action || ' (' || v_payment.reference || ')',
        auth.uid(),
        CASE WHEN v_enrollment.access_granted THEN NOW() ELSE NULL END,
        CASE WHEN NOT v_enrollment.access_granted AND p_action = 'Remboursé' THEN NOW() ELSE NULL END
      )
      ON CONFLICT (enrollment_id) DO UPDATE SET
        is_active = EXCLUDED.is_active,
        session_id = EXCLUDED.session_id,
        modality_code = EXCLUDED.modality_code,
        granted_reason = EXCLUDED.granted_reason,
        granted_by = EXCLUDED.granted_by,
        granted_at = COALESCE(EXCLUDED.granted_at, learning_entitlements.granted_at),
        revoked_at = EXCLUDED.revoked_at;
    END IF;
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = v_payment.student_id;

  IF p_action IN ('Validé', 'Partiellement payé') AND v_student.id IS NOT NULL THEN
    UPDATE public.students SET status = 'Actif' WHERE id = v_student.id AND status <> 'Diplômé';
  END IF;

  IF v_student.profile_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_profile_id, recipient_role, notif_type, title, body, channel, link_path)
    VALUES (
      v_student.profile_id,
      'student',
      CASE WHEN p_action = 'Refusé' THEN 'payment_refused' ELSE 'payment_validated' END,
      'Paiement ' || v_payment.reference || ' : ' || p_action,
      CASE
        WHEN p_action IN ('Validé', 'Partiellement payé') THEN 'Votre paiement a été validé et votre accès pédagogique est actif.'
        WHEN p_action = 'En vérification' THEN 'Votre justificatif est en cours de vérification par le secrétariat CPA.'
        ELSE COALESCE(NULLIF(TRIM(p_reason), ''), 'Veuillez contacter le secrétariat CPA pour régulariser ce dossier.')
      END,
      'internal',
      '/etudiant'
    );
  END IF;

  INSERT INTO public.audit_logs (actor_profile_id, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(), v_role, 'PAYMENT_' || UPPER(REPLACE(p_action, ' ', '_')), 'payments', p_payment_id::TEXT,
    jsonb_build_object('reference', v_payment.reference, 'amount', v_payment.amount, 'action', p_action, 'reason', p_reason)
  );

  RETURN jsonb_build_object('ok', TRUE, 'status', p_action, 'accessGranted', v_grant_access);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.record_attendance_batch(
  p_session_id UUID,
  p_attendance_date DATE,
  p_records JSONB
)
RETURNS JSONB AS $$
DECLARE
  v_role TEXT;
  v_session public.course_sessions%ROWTYPE;
  v_rec JSONB;
  v_count INT := 0;
BEGIN
  v_role := public.current_user_role();
  SELECT * INTO v_session FROM public.course_sessions WHERE id = p_session_id;
  IF v_session.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Session introuvable.');
  END IF;

  IF v_role <> 'super_admin' AND NOT public.has_permission('students.manage') AND NOT public.is_instructor_for_course(v_session.course_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Droits insuffisants pour enregistrer les présences.');
  END IF;

  FOR v_rec IN SELECT * FROM jsonb_array_elements(COALESCE(p_records, '[]'::JSONB)) LOOP
    INSERT INTO public.student_attendance (
      session_id, course_id, student_id, attendance_date, status, notes, recorded_by
    )
    VALUES (
      p_session_id,
      v_session.course_id,
      (v_rec->>'studentId')::UUID,
      p_attendance_date,
      v_rec->>'status',
      NULLIF(v_rec->>'notes', ''),
      auth.uid()
    )
    ON CONFLICT (session_id, student_id, attendance_date) DO UPDATE SET
      status = EXCLUDED.status,
      notes = EXCLUDED.notes,
      recorded_by = auth.uid(),
      updated_at = NOW();
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', TRUE, 'savedCount', v_count);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP FUNCTION IF EXISTS public.register_student_dossier(
  UUID, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT
);

CREATE OR REPLACE FUNCTION public.register_student_dossier(
  p_user_id UUID,
  p_email TEXT,
  p_first_name TEXT,
  p_last_name TEXT,
  p_birth_date DATE,
  p_gender TEXT,
  p_phone TEXT,
  p_address TEXT,
  p_city TEXT,
  p_country TEXT,
  p_education_level TEXT,
  p_supporting_doc_name TEXT,
  p_course_id UUID,
  p_payment_plan TEXT,
  p_discount_code TEXT DEFAULT NULL,
  p_payment_method_code TEXT DEFAULT NULL,
  p_payment_amount NUMERIC DEFAULT NULL,
  p_transaction_ref TEXT DEFAULT NULL,
  p_chosen_modality TEXT DEFAULT NULL,
  p_session_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_auth_email TEXT;
  v_existing_role TEXT;
  v_course public.courses%ROWTYPE;
  v_session public.course_sessions%ROWTYPE;
  v_modality_row public.course_modalities%ROWTYPE;
  v_discount public.discounts%ROWTYPE;
  v_student_id UUID;
  v_student_code TEXT;
  v_enrollment_id UUID;
  v_tuition_base NUMERIC(12,2);
  v_reg_fee NUMERIC(12,2);
  v_discount_amount NUMERIC(12,2) := 0;
  v_net_due NUMERIC(12,2);
  v_auto_approve BOOLEAN := FALSE;
  v_status TEXT;
  v_pay_ref TEXT;
  v_session_enrolled_count INT := 0;
BEGIN
  SELECT email INTO v_auth_email FROM auth.users WHERE id = p_user_id;
  IF v_auth_email IS NULL OR LOWER(v_auth_email) <> LOWER(TRIM(p_email)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Compte authentifié introuvable ou e-mail incohérent.');
  END IF;

  SELECT role_slug INTO v_existing_role FROM public.profiles WHERE id = p_user_id;
  IF v_existing_role IS NOT NULL AND v_existing_role <> 'student' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Ce compte dispose déjà d''un rôle spécifique et ne peut pas s''inscrire comme nouvel étudiant.');
  END IF;

  SELECT * INTO v_course FROM public.courses WHERE id = p_course_id;
  IF v_course.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Formation introuvable.');
  END IF;
  IF v_course.status <> 'published' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Cette formation n''est pas ouverte aux inscriptions actuellement.');
  END IF;

  IF p_chosen_modality IS NOT NULL AND EXISTS (SELECT 1 FROM public.course_modalities WHERE course_id = p_course_id) THEN
    SELECT * INTO v_modality_row
    FROM public.course_modalities
    WHERE course_id = p_course_id AND modality_code = p_chosen_modality;

    IF v_modality_row.id IS NULL OR NOT v_modality_row.is_enabled THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'La modalité choisie n''est pas activée pour cette formation.');
    END IF;
  END IF;

  IF p_session_id IS NOT NULL THEN
    SELECT * INTO v_session FROM public.course_sessions WHERE id = p_session_id AND course_id = p_course_id;
    IF v_session.id IS NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Session de formation introuvable.');
    END IF;
    IF v_session.status NOT IN ('planned', 'open', 'in_progress') THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Cette session est fermée aux inscriptions.');
    END IF;
    SELECT COUNT(*) INTO v_session_enrolled_count
    FROM public.enrollments
    WHERE session_id = p_session_id AND status NOT IN ('Suspendu', 'Archivé');
    IF v_session_enrolled_count >= v_session.max_seats THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Cette cohorte a atteint sa capacité maximale.');
    END IF;
  END IF;

  INSERT INTO public.profiles (id, email, first_name, last_name, phone, address, city, country, role_slug, is_active)
  VALUES (p_user_id, LOWER(TRIM(p_email)), TRIM(p_first_name), TRIM(p_last_name), TRIM(p_phone), TRIM(p_address), TRIM(p_city), TRIM(p_country), 'student', TRUE)
  ON CONFLICT (id) DO UPDATE SET
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    phone = EXCLUDED.phone,
    address = EXCLUDED.address,
    city = EXCLUDED.city,
    country = EXCLUDED.country;

  IF v_modality_row.id IS NOT NULL AND v_modality_row.custom_price IS NOT NULL THEN
    v_tuition_base := v_modality_row.custom_price;
  ELSIF v_course.price_promo IS NOT NULL AND v_course.price_promo >= 0 AND v_course.price_promo < v_course.price_normal
     AND (v_course.promo_starts_at IS NULL OR v_course.promo_starts_at <= NOW())
     AND (v_course.promo_ends_at IS NULL OR v_course.promo_ends_at >= NOW()) THEN
    v_tuition_base := v_course.price_promo;
  ELSE
    v_tuition_base := v_course.price_normal;
  END IF;
  v_reg_fee := COALESCE(v_course.registration_fee, 0);

  IF p_discount_code IS NOT NULL AND LENGTH(TRIM(p_discount_code)) > 0 THEN
    SELECT * INTO v_discount
    FROM public.discounts
    WHERE UPPER(code) = UPPER(TRIM(p_discount_code))
      AND is_active = TRUE
      AND (course_id IS NULL OR course_id = v_course.id)
      AND (starts_at IS NULL OR starts_at <= NOW())
      AND (ends_at IS NULL OR ends_at >= NOW())
      AND (max_uses IS NULL OR uses_count < max_uses)
    LIMIT 1;

    IF v_discount.id IS NOT NULL THEN
      IF v_discount.discount_type = 'percentage' THEN
        v_discount_amount := ROUND((v_tuition_base * LEAST(100, v_discount.value)) / 100.0);
      ELSE
        v_discount_amount := LEAST(v_tuition_base, v_discount.value);
      END IF;
      UPDATE public.discounts SET uses_count = uses_count + 1 WHERE id = v_discount.id;
    END IF;
  END IF;

  v_net_due := GREATEST(0, v_tuition_base - v_discount_amount + v_reg_fee);

  SELECT COALESCE(auto_approve_enrollments, FALSE) INTO v_auto_approve FROM public.site_settings WHERE id = 1;
  v_auto_approve := v_auto_approve AND (v_net_due = 0);

  v_status := CASE
    WHEN v_auto_approve THEN 'Actif'
    WHEN p_payment_amount IS NOT NULL AND p_payment_amount > 0 THEN 'En attente de validation'
    ELSE 'En attente de paiement'
  END;

  SELECT id, student_code INTO v_student_id, v_student_code FROM public.students WHERE profile_id = p_user_id;
  IF v_student_id IS NULL THEN
    INSERT INTO public.students (
      profile_id, first_name, last_name, birth_date, gender, phone, email,
      address, city, country, education_level, supporting_doc_name, status
    )
    VALUES (
      p_user_id, TRIM(p_first_name), TRIM(p_last_name), p_birth_date,
      NULLIF(p_gender, ''), TRIM(p_phone), LOWER(TRIM(p_email)),
      TRIM(p_address), TRIM(p_city), TRIM(p_country), TRIM(p_education_level),
      NULLIF(p_supporting_doc_name, ''), v_status
    )
    RETURNING id, student_code INTO v_student_id, v_student_code;
  END IF;

  INSERT INTO public.enrollments (
    student_id, course_id, status, access_granted, payment_plan,
    total_due, total_paid, discount_amount, scholarship_amount,
    price_snapshot_normal, price_snapshot_promo, registration_fee_snapshot,
    currency_snapshot, discount_code, chosen_modality, session_id
  )
  VALUES (
    v_student_id, v_course.id, v_status, v_auto_approve, COALESCE(p_payment_plan, 'full'),
    v_tuition_base + v_reg_fee, 0, v_discount_amount, 0,
    v_course.price_normal, v_course.price_promo, v_reg_fee,
    v_course.currency, v_discount.code, NULLIF(TRIM(p_chosen_modality), ''), p_session_id
  )
  ON CONFLICT (student_id, course_id) DO NOTHING
  RETURNING id INTO v_enrollment_id;

  IF v_enrollment_id IS NOT NULL THEN
    INSERT INTO public.learning_entitlements (
      enrollment_id, student_id, course_id, session_id, modality_code,
      is_active, granted_reason, granted_at
    )
    VALUES (
      v_enrollment_id, v_student_id, v_course.id, p_session_id, NULLIF(TRIM(p_chosen_modality), ''),
      v_auto_approve,
      CASE WHEN v_auto_approve THEN 'Formation gratuite approuvée automatiquement' ELSE 'En attente de validation du paiement' END,
      CASE WHEN v_auto_approve THEN NOW() ELSE NULL END
    )
    ON CONFLICT (enrollment_id) DO NOTHING;
  END IF;

  IF v_enrollment_id IS NOT NULL AND p_payment_method_code IS NOT NULL AND p_payment_amount IS NOT NULL AND p_payment_amount > 0 THEN
    v_pay_ref := 'CPA-PAY-' || TO_CHAR(NOW(), 'YYYY') || '-' || UPPER(SUBSTRING(gen_random_uuid()::TEXT, 1, 6));
    INSERT INTO public.payments (
      reference, student_id, course_id, enrollment_id, amount, currency,
      payment_method_code, transaction_ref, payment_kind, status
    )
    VALUES (
      v_pay_ref, v_student_id, v_course.id, v_enrollment_id, p_payment_amount, v_course.currency,
      p_payment_method_code, COALESCE(NULLIF(TRIM(p_transaction_ref), ''), 'À vérifier au secrétariat'),
      CASE WHEN p_payment_plan = 'installments' THEN 'deposit' ELSE 'tuition' END,
      'En attente'
    );
  END IF;

  INSERT INTO public.notifications (recipient_role, notif_type, title, body, channel)
  VALUES (
    'super_admin',
    'new_enrollment',
    'Nouvelle inscription : ' || TRIM(p_first_name) || ' ' || TRIM(p_last_name),
    'Matricule ' || v_student_code || ' — Formation : ' || v_course.title,
    'internal'
  );

  INSERT INTO public.audit_logs (actor_profile_id, actor_email, actor_role, action, entity_type, entity_id, details)
  VALUES (
    p_user_id, LOWER(TRIM(p_email)), 'student', 'STUDENT_REGISTERED', 'students', v_student_id::TEXT,
    jsonb_build_object('studentCode', v_student_code, 'courseId', v_course.id, 'modality', p_chosen_modality, 'sessionId', p_session_id)
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'studentId', v_student_id,
    'studentCode', v_student_code,
    'enrollmentId', v_enrollment_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.handle_auth_user_created_profile()
RETURNS TRIGGER AS $$
DECLARE
  v_email TEXT;
  v_first_name TEXT;
  v_last_name TEXT;
  v_role TEXT;
BEGIN
  v_email := LOWER(TRIM(COALESCE(NEW.email, '')));
  IF v_email = '' THEN
    RETURN NEW;
  END IF;

  v_first_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'first_name'), ''), SPLIT_PART(v_email, '@', 1));
  v_last_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'last_name'), ''), 'CPA');

  v_role := LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'role_slug', 'student')));
  IF v_role NOT IN ('instructor', 'student') THEN
    v_role := 'student';
  END IF;
  IF EXISTS (SELECT 1 FROM public.instructors WHERE LOWER(email) = v_email) THEN
    v_role := 'instructor';
  END IF;

  INSERT INTO public.profiles (id, email, first_name, last_name, role_slug, is_active)
  VALUES (NEW.id, v_email, v_first_name, v_last_name, v_role, TRUE)
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.instructors SET profile_id = NEW.id WHERE LOWER(email) = v_email AND profile_id IS NULL;
  UPDATE public.students SET profile_id = NEW.id WHERE LOWER(email) = v_email AND profile_id IS NULL;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_created_profile();

CREATE OR REPLACE FUNCTION public.ensure_own_profile()
RETURNS JSONB AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user auth.users%ROWTYPE;
  v_email TEXT;
  v_role TEXT := 'student';
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE);
  END IF;
  SELECT * INTO v_user FROM auth.users WHERE id = v_uid;
  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE);
  END IF;
  v_email := LOWER(TRIM(COALESCE(v_user.email, '')));
  IF EXISTS (SELECT 1 FROM public.instructors WHERE profile_id = v_uid OR LOWER(email) = v_email)
     OR LOWER(TRIM(COALESCE(v_user.raw_user_meta_data->>'role_slug', ''))) = 'instructor' THEN
    v_role := 'instructor';
  END IF;
  INSERT INTO public.profiles (id, email, first_name, last_name, role_slug, is_active)
  VALUES (
    v_uid,
    v_email,
    COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'first_name'), ''), SPLIT_PART(v_email, '@', 1)),
    COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'last_name'), ''), 'CPA'),
    v_role,
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;
  UPDATE public.instructors SET profile_id = v_uid WHERE LOWER(email) = v_email AND profile_id IS NULL;
  UPDATE public.students SET profile_id = v_uid WHERE LOWER(email) = v_email AND profile_id IS NULL;
  RETURN jsonb_build_object('ok', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

CREATE OR REPLACE FUNCTION public.confirm_user_account_by_admin(p_user_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_role TEXT;
  v_user auth.users%ROWTYPE;
  v_email TEXT;
  v_target_role TEXT;
BEGIN
  v_role := public.current_user_role();
  IF v_role <> 'super_admin'
     AND NOT public.has_permission('instructors.manage')
     AND NOT public.has_permission('students.manage')
     AND NOT public.has_permission('users.view') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Privilèges insuffisants.');
  END IF;
  SELECT * INTO v_user FROM auth.users WHERE id = p_user_id;
  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Compte introuvable.');
  END IF;
  UPDATE auth.users SET email_confirmed_at = COALESCE(email_confirmed_at, NOW()) WHERE id = p_user_id;
  v_email := LOWER(TRIM(COALESCE(v_user.email, '')));
  v_target_role := LOWER(TRIM(COALESCE(v_user.raw_user_meta_data->>'role_slug', 'student')));
  IF v_target_role NOT IN ('admin', 'instructor', 'student') THEN
    v_target_role := 'student';
  END IF;
  IF EXISTS (SELECT 1 FROM public.instructors WHERE profile_id = p_user_id OR LOWER(email) = v_email) THEN
    v_target_role := 'instructor';
  END IF;
  INSERT INTO public.profiles (id, email, first_name, last_name, role_slug, is_active)
  VALUES (
    p_user_id,
    v_email,
    COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'first_name'), ''), SPLIT_PART(v_email, '@', 1)),
    COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'last_name'), ''), 'CPA'),
    v_target_role,
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN jsonb_build_object('ok', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

-- Droits PostgreSQL explicites
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT INSERT ON public.support_messages TO anon;
GRANT INSERT ON public.newsletter_subscribers TO anon;
GRANT INSERT ON public.certificate_verifications TO anon;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- Réinitialisation propre des politiques RLS sur toutes les tables public
DO $$
DECLARE
  t RECORD;
  pol RECORD;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t.tablename);
    FOR pol IN
      SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t.tablename
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, t.tablename);
    END LOOP;
  END LOOP;
END $$;

-- Politiques RLS : Rôles, Permissions, Profils
CREATE POLICY "roles_read_authenticated" ON public.roles
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "roles_super_admin_write" ON public.roles
  FOR ALL USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

CREATE POLICY "permissions_admin_read" ON public.permissions
  FOR SELECT USING (public.current_user_role() IN ('super_admin', 'admin'));
CREATE POLICY "permissions_super_admin_write" ON public.permissions
  FOR ALL USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

CREATE POLICY "role_permissions_read_auth" ON public.role_permissions
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "role_permissions_super_admin_write" ON public.role_permissions
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('rbac.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('rbac.manage'));

CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('students.view')
    OR public.has_permission('users.view')
  );
CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role_slug = public.current_user_role()
  );
CREATE POLICY "profiles_super_admin_all" ON public.profiles
  FOR ALL USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

-- Politiques RLS : Catalogue, Formateurs, Formations, Modules, Leçons, Modalités, Cohortes, Médias
CREATE POLICY "categories_public_read" ON public.categories
  FOR SELECT USING (is_active = TRUE OR public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));
CREATE POLICY "categories_admin_write" ON public.categories
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));

CREATE POLICY "instructors_public_read" ON public.instructors
  FOR SELECT USING (
    is_active = TRUE
    OR profile_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('instructors.manage')
  );
CREATE POLICY "instructors_admin_write" ON public.instructors
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'));

CREATE POLICY "courses_public_published_read" ON public.courses
  FOR SELECT USING (
    status = 'published'
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(id)
    OR EXISTS (SELECT 1 FROM public.enrollments e WHERE e.course_id = courses.id AND e.student_id = public.current_student_id())
  );
CREATE POLICY "courses_instructor_create_draft" ON public.courses
  FOR INSERT WITH CHECK (
    public.current_user_role() = 'instructor'
    AND status IN ('draft', 'preparing', 'in_review')
  );
CREATE POLICY "courses_instructor_update_assigned" ON public.courses
  FOR UPDATE USING (
    public.current_user_role() = 'instructor'
    AND public.is_instructor_for_course(id)
  )
  WITH CHECK (
    public.current_user_role() = 'instructor'
    AND public.is_instructor_for_course(id)
    AND status IN ('draft', 'preparing', 'in_review')
  );
CREATE POLICY "courses_admin_write" ON public.courses
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));

CREATE POLICY "course_modalities_public_read" ON public.course_modalities
  FOR SELECT USING (
    is_enabled = TRUE
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  );
CREATE POLICY "course_modalities_admin_write" ON public.course_modalities
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));

CREATE POLICY "course_sessions_read" ON public.course_sessions
  FOR SELECT USING (
    status IN ('open', 'in_progress', 'planned')
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
    OR public.is_student_enrolled_active(course_id)
  );
CREATE POLICY "course_sessions_admin_write" ON public.course_sessions
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));

CREATE POLICY "instructor_sessions_read" ON public.instructor_sessions
  FOR SELECT USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('instructors.manage')
    OR EXISTS (SELECT 1 FROM public.instructors i WHERE i.id = instructor_id AND i.profile_id = auth.uid())
  );
CREATE POLICY "instructor_sessions_write" ON public.instructor_sessions
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'));

CREATE POLICY "instructor_logs_read" ON public.instructor_assignment_logs
  FOR SELECT USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('instructors.manage')
    OR public.has_permission('audit.view')
  );
CREATE POLICY "instructor_logs_insert" ON public.instructor_assignment_logs
  FOR INSERT WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'));

CREATE POLICY "course_price_history_read" ON public.course_price_history
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage') OR public.has_permission('courses.manage'));
CREATE POLICY "course_price_history_write" ON public.course_price_history
  FOR INSERT WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage') OR public.has_permission('courses.manage'));

CREATE POLICY "instructor_courses_read" ON public.instructor_courses
  FOR SELECT USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('instructors.manage')
    OR EXISTS (SELECT 1 FROM public.instructors i WHERE i.id = instructor_id AND i.profile_id = auth.uid())
  );
CREATE POLICY "instructor_courses_write" ON public.instructor_courses
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'));

CREATE POLICY "modules_read_access" ON public.course_modules
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.status = 'published')
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('courses.manage')
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "modules_write_access" ON public.course_modules
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  );

CREATE POLICY "lessons_gated_read" ON public.lessons
  FOR SELECT USING (
    is_free_preview = TRUE
    OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.status = 'published')
    OR public.is_student_enrolled_active(course_id)
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('courses.manage')
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "lessons_write_access" ON public.lessons
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  );

CREATE POLICY "resources_gated_read" ON public.lesson_resources
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.lessons l
      WHERE l.id = lesson_id AND (
        l.is_free_preview = TRUE
        OR public.is_student_enrolled_active(l.course_id)
        OR public.is_instructor_for_course(l.course_id)
        OR public.has_permission('courses.manage')
        OR public.current_user_role() = 'super_admin'
      )
    )
  );
CREATE POLICY "resources_write_access" ON public.lesson_resources
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR EXISTS (SELECT 1 FROM public.lessons l WHERE l.id = lesson_id AND public.is_instructor_for_course(l.course_id))
  );

CREATE POLICY "media_assets_read_scoped" ON public.media_assets
  FOR SELECT USING (
    bucket_name IN ('course-thumbnails', 'instructor-avatars', 'lesson-images')
    OR owner_profile_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR (course_id IS NOT NULL AND (public.is_instructor_for_course(course_id) OR public.is_student_enrolled_active(course_id)))
  );
CREATE POLICY "media_assets_write_scoped" ON public.media_assets
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR owner_profile_id = auth.uid()
    OR (course_id IS NOT NULL AND public.is_instructor_for_course(course_id))
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.current_user_role() = 'instructor'
  );

-- Politiques RLS : Étudiants, Inscriptions, Droits LMS, Présences, Finances
CREATE POLICY "students_select_scoped" ON public.students
  FOR SELECT USING (
    profile_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('students.view')
    OR public.is_instructor_for_student(id)
  );
CREATE POLICY "students_self_insert" ON public.students
  FOR INSERT WITH CHECK (
    profile_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('students.manage')
  );
CREATE POLICY "students_self_update_safe" ON public.students
  FOR UPDATE USING (profile_id = auth.uid())
  WITH CHECK (profile_id = auth.uid());
CREATE POLICY "students_admin_manage" ON public.students
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('students.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('students.manage'));

CREATE POLICY "enrollments_select_scoped" ON public.enrollments
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('enrollments.manage')
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "enrollments_student_request" ON public.enrollments
  FOR INSERT WITH CHECK (
    student_id = public.current_student_id()
    AND access_granted = FALSE
    AND status IN ('Nouveau', 'En attente de validation', 'En attente de paiement')
  );
CREATE POLICY "enrollments_admin_manage" ON public.enrollments
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('enrollments.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('enrollments.manage'));

CREATE POLICY "entitlements_read_scoped" ON public.learning_entitlements
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('enrollments.manage')
    OR public.has_permission('payments.validate')
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "entitlements_admin_write" ON public.learning_entitlements
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('enrollments.manage')
    OR public.has_permission('payments.validate')
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('enrollments.manage')
    OR public.has_permission('payments.validate')
  );

CREATE POLICY "attendance_read_scoped" ON public.student_attendance
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('students.view')
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "attendance_write_scoped" ON public.student_attendance
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('students.manage')
    OR public.is_instructor_for_course(course_id)
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('students.manage')
    OR public.is_instructor_for_course(course_id)
  );

CREATE POLICY "payment_methods_public_read" ON public.payment_methods
  FOR SELECT USING (is_enabled = TRUE OR public.current_user_role() = 'super_admin' OR public.has_permission('payments.manage'));
CREATE POLICY "payment_methods_admin_write" ON public.payment_methods
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage'));

CREATE POLICY "discounts_read_active" ON public.discounts
  FOR SELECT USING (is_active = TRUE OR public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage'));
CREATE POLICY "discounts_admin_write" ON public.discounts
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage'));

CREATE POLICY "scholarships_read_scoped" ON public.scholarships
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('pricing.manage')
    OR public.has_permission('payments.manage')
  );
CREATE POLICY "scholarships_admin_write" ON public.scholarships
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('pricing.manage'));

CREATE POLICY "installments_read_scoped" ON public.installments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.enrollments e WHERE e.id = enrollment_id AND e.student_id = public.current_student_id())
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('payments.manage')
  );
CREATE POLICY "installments_admin_write" ON public.installments
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('payments.validate'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('payments.validate'));

CREATE POLICY "payments_select_scoped" ON public.payments
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('payments.manage')
  );
CREATE POLICY "payments_student_submit_pending" ON public.payments
  FOR INSERT WITH CHECK (
    student_id = public.current_student_id()
    AND status = 'En attente'
    AND validated_by IS NULL
  );
CREATE POLICY "payments_admin_manage" ON public.payments
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('payments.validate'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('payments.validate'));

-- Politiques RLS : Progression, Examens & Certificats
CREATE POLICY "lesson_progress_scoped" ON public.lesson_progress
  FOR ALL USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  )
  WITH CHECK (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "exams_read_scoped" ON public.exams
  FOR SELECT USING (
    is_published = TRUE
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('courses.manage')
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "exams_write_scoped" ON public.exams
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  );

CREATE POLICY "questions_read_scoped" ON public.questions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.exams ex WHERE ex.id = exam_id AND (
        ex.is_published = TRUE
        OR public.is_instructor_for_course(ex.course_id)
        OR public.has_permission('courses.manage')
        OR public.current_user_role() = 'super_admin'
      )
    )
  );
CREATE POLICY "questions_write_scoped" ON public.questions
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR EXISTS (SELECT 1 FROM public.exams ex WHERE ex.id = exam_id AND public.is_instructor_for_course(ex.course_id))
  );

CREATE POLICY "exam_attempts_read_scoped" ON public.exam_attempts
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "exam_attempts_student_insert" ON public.exam_attempts
  FOR INSERT WITH CHECK (student_id = public.current_student_id() OR public.current_user_role() = 'super_admin');
CREATE POLICY "exam_attempts_update_scoped" ON public.exam_attempts
  FOR UPDATE USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "answers_read_scoped" ON public.answers
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.exam_attempts ea WHERE ea.id = attempt_id AND (
        ea.student_id = public.current_student_id()
        OR public.is_instructor_for_course(ea.course_id)
        OR public.current_user_role() = 'super_admin'
      )
    )
  );
CREATE POLICY "answers_write_scoped" ON public.answers
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.exam_attempts ea WHERE ea.id = attempt_id AND (
        ea.student_id = public.current_student_id()
        OR public.is_instructor_for_course(ea.course_id)
        OR public.current_user_role() = 'super_admin'
      )
    )
  );

CREATE POLICY "exam_results_read_scoped" ON public.exam_results
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "exam_results_write_scoped" ON public.exam_results
  FOR ALL USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "certificates_read_scoped" ON public.certificates
  FOR SELECT USING (
    student_id = public.current_student_id()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('certificates.manage')
    OR status IN ('valid', 'revoked')
  );
CREATE POLICY "certificates_admin_or_earned_insert" ON public.certificates
  FOR INSERT WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('certificates.manage')
    OR (student_id = public.current_student_id() AND issuance_mode = 'automatic')
  );
CREATE POLICY "certificates_admin_update" ON public.certificates
  FOR UPDATE USING (public.current_user_role() = 'super_admin' OR public.has_permission('certificates.manage'));

CREATE POLICY "cert_verifications_insert_any" ON public.certificate_verifications
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "cert_verifications_admin_read" ON public.certificate_verifications
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('certificates.manage'));

-- Politiques RLS : Communication, Contenu public, Paramètres & Journaux
CREATE POLICY "notifications_read_scoped" ON public.notifications
  FOR SELECT USING (
    recipient_profile_id = auth.uid()
    OR recipient_role = 'all'
    OR recipient_role = public.current_user_role()
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "notifications_write_auth" ON public.notifications
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "notifications_update_own_or_admin" ON public.notifications
  FOR UPDATE USING (
    recipient_profile_id = auth.uid()
    OR recipient_role = public.current_user_role()
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "announcements_read" ON public.announcements
  FOR SELECT USING (is_published = TRUE OR public.current_user_role() = 'super_admin');
CREATE POLICY "announcements_admin_write" ON public.announcements
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "notification_templates_read" ON public.notification_templates
  FOR SELECT USING (public.current_user_role() IN ('super_admin', 'admin'));
CREATE POLICY "notification_templates_write" ON public.notification_templates
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('settings.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('settings.manage'));

CREATE POLICY "testimonials_public_read" ON public.testimonials
  FOR SELECT USING (status = 'approved' OR public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));
CREATE POLICY "testimonials_admin_write" ON public.testimonials
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "news_public_read" ON public.news
  FOR SELECT USING (is_published = TRUE OR public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));
CREATE POLICY "news_admin_write" ON public.news
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "faqs_public_read" ON public.faqs
  FOR SELECT USING (is_published = TRUE OR public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));
CREATE POLICY "faqs_admin_write" ON public.faqs
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "partners_public_read" ON public.partners
  FOR SELECT USING (is_active = TRUE OR public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));
CREATE POLICY "partners_admin_write" ON public.partners
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "support_messages_insert_public" ON public.support_messages
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "support_messages_read_scoped" ON public.support_messages
  FOR SELECT USING (
    sender_profile_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('content.manage')
  );
CREATE POLICY "support_messages_admin_update" ON public.support_messages
  FOR UPDATE USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "newsletter_insert_public" ON public.newsletter_subscribers
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "newsletter_admin_read" ON public.newsletter_subscribers
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "site_settings_public_read" ON public.site_settings
  FOR SELECT USING (TRUE);
CREATE POLICY "site_settings_super_admin_write" ON public.site_settings
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('settings.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('settings.manage'));

CREATE POLICY "audit_logs_read_admin" ON public.audit_logs
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('audit.view'));
CREATE POLICY "audit_logs_insert_auth" ON public.audit_logs
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "security_events_read_admin" ON public.auth_security_events
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('security.view'));
CREATE POLICY "security_events_insert_any" ON public.auth_security_events
  FOR INSERT WITH CHECK (TRUE);

-- ----------------------------------------------------------------------------
-- PARTIE 5 : BUCKETS STORAGE (7) & SUPABASE REALTIME
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('course-thumbnails', 'course-thumbnails', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('instructor-avatars', 'instructor-avatars', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('lesson-images', 'lesson-images', TRUE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']),
  ('course-videos', 'course-videos', FALSE, 524288000, ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'text/vtt']),
  ('course-documents', 'course-documents', FALSE, 52428800, ARRAY['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', 'text/plain', 'image/jpeg', 'image/png']),
  ('student-documents', 'student-documents', FALSE, 15728640, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('certificates', 'certificates', FALSE, 10485760, ARRAY['application/pdf', 'image/png'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "cpa_public_buckets_select" ON storage.objects;
CREATE POLICY "cpa_public_buckets_select" ON storage.objects
  FOR SELECT USING (bucket_id IN ('course-thumbnails', 'instructor-avatars', 'lesson-images'));

DROP POLICY IF EXISTS "cpa_private_course_media_select" ON storage.objects;
CREATE POLICY "cpa_private_course_media_select" ON storage.objects
  FOR SELECT USING (
    bucket_id IN ('course-videos', 'course-documents', 'certificates')
    AND auth.role() = 'authenticated'
  );

DROP POLICY IF EXISTS "cpa_student_docs_select" ON storage.objects;
CREATE POLICY "cpa_student_docs_select" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'student-documents'
    AND (
      owner = auth.uid()
      OR public.current_user_role() IN ('super_admin', 'admin')
      OR public.has_permission('students.view')
    )
  );

DROP POLICY IF EXISTS "cpa_staff_media_insert" ON storage.objects;
CREATE POLICY "cpa_staff_media_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    auth.role() = 'authenticated'
    AND (
      (bucket_id = 'student-documents')
      OR (
        bucket_id IN ('course-thumbnails', 'instructor-avatars', 'lesson-images', 'course-videos', 'course-documents', 'certificates')
        AND public.current_user_role() IN ('super_admin', 'admin', 'instructor')
      )
    )
  );

DROP POLICY IF EXISTS "cpa_staff_media_update_delete" ON storage.objects;
CREATE POLICY "cpa_staff_media_update_delete" ON storage.objects
  FOR DELETE USING (
    owner = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
  );

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'categories', 'instructors', 'courses', 'course_modules', 'lessons',
      'students', 'enrollments', 'payments', 'payment_methods', 'discounts',
      'scholarships', 'lesson_progress', 'exams', 'exam_attempts', 'exam_results',
      'certificates', 'notifications', 'announcements', 'testimonials', 'news',
      'faqs', 'partners', 'support_messages', 'site_settings', 'course_price_history',
      'course_modalities', 'course_sessions', 'instructor_sessions',
      'learning_entitlements', 'student_attendance', 'media_assets', 'installments'
    ] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- PARTIE 6 : LIAISON SUPER ADMIN (worvenskypierre40@gmail.com) + SAUVEGARDE
--            + PURGE DES DONNÉES DE DÉMONSTRATION EN PRODUCTION (BLOC ATOMIQUE)
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS backup_cpa_v10;
REVOKE ALL ON SCHEMA backup_cpa_v10 FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_target_email CONSTANT TEXT := 'worvenskypierre40@gmail.com';
  v_sa_id UUID;
  v_sa_count INT;
  v_remaining_sa INT;
  tbl TEXT;
BEGIN
  -- 6a. Rechercher le compte Super Admin dans auth.users
  SELECT id INTO v_sa_id
  FROM auth.users
  WHERE LOWER(TRIM(email)) = v_target_email
  LIMIT 1;

  IF v_sa_id IS NULL THEN
    RAISE EXCEPTION
      'SCHÉMA CPA 10.0 INSTALLÉ, MAIS COMPTE INTROUVABLE : "%" n''existe pas encore dans Supabase Auth (auth.users). Créez-le dans Supabase Dashboard -> Authentication -> Users -> Add user (cochez "Auto Confirm User"), puis réexécutez ce fichier pour activer le Super Admin et finaliser la purge.',
      v_target_email;
  END IF;

  -- 6b. Confirmer l'e-mail Auth et lier/activer public.profiles en super_admin
  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
  WHERE id = v_sa_id;

  INSERT INTO public.profiles (
    id, email, first_name, last_name, role_slug, is_active, mfa_enabled
  )
  VALUES (
    v_sa_id, v_target_email, 'Worvensky-Wadson', 'Pierre', 'super_admin', TRUE, TRUE
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    role_slug = 'super_admin',
    is_active = TRUE,
    mfa_enabled = TRUE,
    updated_at = NOW();

  -- 6c. Vérifier qu'exactement 1 Super Admin actif existe avant toute purge
  SELECT COUNT(*) INTO v_sa_count
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.role_slug = 'super_admin' AND p.is_active = TRUE;

  IF v_sa_count <> 1 THEN
    RAISE EXCEPTION
      'ABANDON SÉCURITAIRE : exactement 1 Super Admin actif est requis avant purge (trouvé : %). Vérifiez public.profiles.',
      v_sa_count;
  END IF;

  -- 6d. Sauvegarde complète dans backup_cpa_v10.*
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

  -- 6e. Suppression ordonnée (FK) des données de démonstration / test
  DELETE FROM public.certificate_verifications;
  DELETE FROM public.certificates;

  DELETE FROM public.answers;
  DELETE FROM public.exam_results;
  DELETE FROM public.exam_attempts;
  DELETE FROM public.questions;
  DELETE FROM public.exams;

  DELETE FROM public.lesson_progress;
  DELETE FROM public.lesson_resources;
  DELETE FROM public.lessons;
  DELETE FROM public.course_modules;
  DELETE FROM public.media_assets;

  DELETE FROM public.student_attendance;
  DELETE FROM public.learning_entitlements;
  DELETE FROM public.installments;
  DELETE FROM public.payments;
  DELETE FROM public.scholarships;
  DELETE FROM public.discounts;
  DELETE FROM public.enrollments;

  DELETE FROM public.instructor_assignment_logs;
  DELETE FROM public.instructor_sessions;
  DELETE FROM public.instructor_courses;
  DELETE FROM public.course_price_history;
  DELETE FROM public.course_sessions;
  DELETE FROM public.course_modalities;
  DELETE FROM public.courses;

  DELETE FROM public.announcements;
  DELETE FROM public.notifications;
  DELETE FROM public.testimonials;
  DELETE FROM public.news;
  DELETE FROM public.faqs;
  DELETE FROM public.partners;
  DELETE FROM public.support_messages;
  DELETE FROM public.newsletter_subscribers;

  DELETE FROM public.students WHERE profile_id IS DISTINCT FROM v_sa_id;
  DELETE FROM public.instructors WHERE profile_id IS DISTINCT FROM v_sa_id;

  DELETE FROM public.auth_security_events;
  DELETE FROM public.audit_logs;

  DELETE FROM public.profiles WHERE id <> v_sa_id AND role_slug <> 'super_admin';
  DELETE FROM auth.users WHERE id <> v_sa_id;

  EXECUTE 'ALTER SEQUENCE public.student_code_seq RESTART WITH 1;';

  UPDATE public.site_settings
  SET
    institution_name = 'Centre Professionnel Aliane',
    short_name = 'CPA',
    address = 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti',
    phone = '+509 3355 1309',
    secondary_phone = '+509 4035 5128',
    updated_at = NOW()
  WHERE id = 1;

  INSERT INTO public.audit_logs (
    actor_profile_id, actor_email, actor_role, action, entity_type, entity_id, details
  )
  VALUES (
    v_sa_id,
    v_target_email,
    'super_admin',
    'CPA_V10_PRODUCTION_ACTIVATED',
    'platform',
    '10.0',
    jsonb_build_object(
      'backup_schema', 'backup_cpa_v10',
      'super_admin_preserved', v_target_email,
      'activated_at', NOW()
    )
  );

  -- 6f. Vérification post-nettoyage
  SELECT COUNT(*) INTO v_remaining_sa
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.role_slug = 'super_admin' AND p.is_active = TRUE;

  IF v_remaining_sa <> 1 THEN
    RAISE EXCEPTION
      'CONTRÔLE POST-NETTOYAGE ÉCHOUÉ : Super Admin actif manquant (%). Rollback automatique.',
      v_remaining_sa;
  END IF;

  RAISE NOTICE 'CPA PLATFORM 10.0 ACTIVÉE EN PRODUCTION. Super Admin actif préservé : % (%)', v_target_email, v_sa_id;
END $$;
