-- ============================================================================
-- CPA PLATFORM 9.0 — CENTRE PROFESSIONNEL ALIANE
-- Migration 006 : Évolution LMS 9.0 (Studio Formateur, Modalités, Cohortes,
--                 Présences, Bibliothèque Multimédia, Évaluations étendues,
--                 Droits d'accès Learning Entitlements, Storage & RPC sécurisés)
-- IMPORTANT : 100% ADDITIVE & IDEMPOTENTE. Ne supprime ni ne réinitialise
--             aucun compte Super Admin ni aucune donnée de production.
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ÉVOLUTION NON DESTRUCTIVE DES TABLES EXISTANTES
-- ----------------------------------------------------------------------------

-- 1a. Workflow de validation éditoriale des formations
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

-- 1b. Chapitres / Modules enrichis (objectifs, prérequis, durée estimée)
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

-- 1c. Leçons multimodales (HTML riche, vidéo multi-sources, sous-titres, exercices interactifs)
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

ALTER TABLE public.lessons
  DROP CONSTRAINT IF EXISTS lessons_video_provider_check;

ALTER TABLE public.lessons
  ADD CONSTRAINT lessons_video_provider_check
  CHECK (video_provider IS NULL OR video_provider IN ('youtube', 'vimeo', 'storage', 'external'));

ALTER TABLE public.lessons
  DROP CONSTRAINT IF EXISTS lessons_min_watch_percent_check;

ALTER TABLE public.lessons
  ADD CONSTRAINT lessons_min_watch_percent_check
  CHECK (min_watch_percent BETWEEN 0 AND 100);

ALTER TABLE public.lessons
  DROP CONSTRAINT IF EXISTS lessons_status_check;

ALTER TABLE public.lessons
  ADD CONSTRAINT lessons_status_check
  CHECK (status IN ('draft', 'published'));

-- 1d. Ressources documentaires étendues
ALTER TABLE public.lesson_resources
  DROP CONSTRAINT IF EXISTS lesson_resources_file_type_check;

ALTER TABLE public.lesson_resources
  ADD CONSTRAINT lesson_resources_file_type_check
  CHECK (file_type IN ('pdf', 'slides', 'image', 'archive', 'link', 'doc', 'ppt', 'video', 'audio'));

ALTER TABLE public.lesson_resources
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT;

-- 1e. Progression vidéo réelle (pourcentage visionné + durée totale)
ALTER TABLE public.lesson_progress
  ADD COLUMN IF NOT EXISTS watch_percent INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_duration_seconds INT NOT NULL DEFAULT 0;

ALTER TABLE public.lesson_progress
  DROP CONSTRAINT IF EXISTS lesson_progress_watch_percent_check;

ALTER TABLE public.lesson_progress
  ADD CONSTRAINT lesson_progress_watch_percent_check
  CHECK (watch_percent BETWEEN 0 AND 100);

-- 1f. Paiements : ajout du statut 'En vérification'
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_status_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_status_check
  CHECK (status IN (
    'En attente', 'En vérification', 'Validé', 'Refusé', 'Annulé', 'Remboursé', 'Partiellement payé'
  ));

-- 1g. Examens & Questions étendus (fenêtre de disponibilité, mélange, correction, cas pratiques)
ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS available_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS available_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS grading_mode TEXT NOT NULL DEFAULT 'mixed',
  ADD COLUMN IF NOT EXISTS results_published BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.exams
  DROP CONSTRAINT IF EXISTS exams_grading_mode_check;

ALTER TABLE public.exams
  ADD CONSTRAINT exams_grading_mode_check
  CHECK (grading_mode IN ('auto', 'manual', 'mixed'));

ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_question_type_check;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_question_type_check
  CHECK (question_type IN (
    'single_choice', 'multiple_choice', 'true_false', 'open_text',
    'short_answer', 'practical', 'case_study'
  ));

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS explanation TEXT;

-- ----------------------------------------------------------------------------
-- 2. NOUVELLES TABLES 9.0 (MODALITÉS, SESSIONS, PRÉSENCES, DROITS D'ACCÈS, MÉDIAS)
-- ----------------------------------------------------------------------------

-- 2a. Modalités configurées par formation par le Super Admin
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

-- 2b. Sessions / Cohortes multiples par formation (sans dupliquer le programme)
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

-- 2c. Affectation formateurs <-> sessions et journal d'affectations RH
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

-- 2d. Lien inscription -> modalité choisie & session/cohorte
ALTER TABLE public.enrollments
  ADD COLUMN IF NOT EXISTS chosen_modality TEXT,
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.course_sessions(id) ON DELETE SET NULL;

ALTER TABLE public.enrollments
  DROP CONSTRAINT IF EXISTS enrollments_chosen_modality_check;

ALTER TABLE public.enrollments
  ADD CONSTRAINT enrollments_chosen_modality_check
  CHECK (chosen_modality IS NULL OR chosen_modality IN ('online_video', 'online_text', 'in_person', 'hybrid'));

CREATE INDEX IF NOT EXISTS idx_enrollments_session ON public.enrollments(session_id);

-- 2e. Annonces ciblées (tous, étudiants, formateurs, formation, cohorte)
ALTER TABLE public.announcements
  DROP CONSTRAINT IF EXISTS announcements_target_audience_check;

ALTER TABLE public.announcements
  ADD CONSTRAINT announcements_target_audience_check
  CHECK (target_audience IN ('all', 'students', 'instructors', 'course', 'session'));

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.course_sessions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- 2f. Droits d'accès LMS vérifiés côté serveur (learning_entitlements)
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

-- 2g. Suivi des présences en présentiel / séances synchrones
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

-- 2h. Bibliothèque multimédia centralisée (Storage + références)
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

-- Déclencheurs updated_at sur les nouvelles tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'course_modalities', 'course_sessions', 'learning_entitlements',
    'student_attendance', 'media_assets'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 3. INITIALISATION NON DESTRUCTIVE DES MODALITÉS & DROITS EXISTANTS
-- ----------------------------------------------------------------------------

-- Créer les modalités de base pour les formations déjà existantes si absentes
INSERT INTO public.course_modalities (course_id, modality_code, is_enabled)
SELECT c.id, m.code,
  CASE
    WHEN c.modality = 'Présentiel' AND m.code = 'in_person' THEN TRUE
    WHEN c.modality = 'En ligne' AND m.code IN ('online_video', 'online_text') THEN TRUE
    WHEN c.modality = 'Hybride' AND m.code IN ('hybrid', 'online_video', 'online_text', 'in_person') THEN TRUE
    ELSE FALSE
  END
FROM public.courses c
CROSS JOIN (VALUES ('online_video'), ('online_text'), ('in_person'), ('hybrid')) AS m(code)
ON CONFLICT (course_id, modality_code) DO NOTHING;

-- Backfill non destructif des entitlements pour les inscriptions déjà validées
INSERT INTO public.learning_entitlements (
  enrollment_id, student_id, course_id, session_id, modality_code,
  is_active, granted_reason, granted_by, granted_at
)
SELECT
  e.id, e.student_id, e.course_id, e.session_id, e.chosen_modality,
  e.access_granted,
  CASE WHEN e.access_granted THEN 'Migration 9.0 depuis inscription existante' ELSE 'En attente de validation' END,
  e.validated_by,
  e.validated_at
FROM public.enrollments e
ON CONFLICT (enrollment_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. DROITS POSTGRESQL EXPLICITES SUR TOUTES LES NOUVELLES TABLES
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. FONCTIONS HELPER & RPC SÉCURISÉS 9.0
-- ----------------------------------------------------------------------------

-- Étendre is_instructor_for_course pour inclure les formateurs affectés aux sessions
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

-- Vérification accès LMS étudiant (enrollments OU learning_entitlements)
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

-- Soumission d'une formation par le formateur pour révision Super Admin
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

-- Décision éditoriale du Super Admin / Admin habilité sur une formation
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

-- Confirmation atomique d'un paiement et ouverture des droits LMS (learning_entitlements)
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

-- Enregistrement groupé des présences d'une séance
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

-- Mise à jour de register_student_dossier avec modalité choisie + cohorte + entitlement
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

  -- Vérifier la modalité si configurée dans course_modalities
  IF p_chosen_modality IS NOT NULL AND EXISTS (SELECT 1 FROM public.course_modalities WHERE course_id = p_course_id) THEN
    SELECT * INTO v_modality_row
    FROM public.course_modalities
    WHERE course_id = p_course_id AND modality_code = p_chosen_modality;

    IF v_modality_row.id IS NULL OR NOT v_modality_row.is_enabled THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'La modalité choisie n''est pas activée pour cette formation.');
    END IF;
  END IF;

  -- Vérifier la session/cohorte et sa capacité maximale si fournie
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

GRANT EXECUTE ON FUNCTION public.submit_course_for_review(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_course(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_payment_and_grant_access(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_attendance_batch(UUID, DATE, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_student_dossier(
  UUID, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, UUID
) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. POLITIQUES RLS POUR LES NOUVELLES TABLES & WORKFLOW FORMATEUR
-- ----------------------------------------------------------------------------

-- Activer RLS et nettoyer les politiques des nouvelles tables avant recréation idempotente
DO $$
DECLARE
  tbl TEXT;
  pol RECORD;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'course_modalities', 'course_sessions', 'instructor_sessions',
    'instructor_assignment_logs', 'learning_entitlements',
    'student_attendance', 'media_assets'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
    END LOOP;
  END LOOP;
END $$;

-- Permettre aux formateurs actifs de créer des brouillons et d'éditer uniquement leurs brouillons/en révision
DROP POLICY IF EXISTS "courses_instructor_create_draft" ON public.courses;
CREATE POLICY "courses_instructor_create_draft" ON public.courses
  FOR INSERT WITH CHECK (
    public.current_user_role() = 'instructor'
    AND status IN ('draft', 'preparing', 'in_review')
  );

DROP POLICY IF EXISTS "courses_instructor_update_assigned" ON public.courses;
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

-- course_modalities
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

-- course_sessions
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

-- instructor_sessions
CREATE POLICY "instructor_sessions_read" ON public.instructor_sessions
  FOR SELECT USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('instructors.manage')
    OR EXISTS (SELECT 1 FROM public.instructors i WHERE i.id = instructor_id AND i.profile_id = auth.uid())
  );
CREATE POLICY "instructor_sessions_write" ON public.instructor_sessions
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'));

-- instructor_assignment_logs
CREATE POLICY "instructor_logs_read" ON public.instructor_assignment_logs
  FOR SELECT USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('instructors.manage')
    OR public.has_permission('audit.view')
  );
CREATE POLICY "instructor_logs_insert" ON public.instructor_assignment_logs
  FOR INSERT WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'));

-- learning_entitlements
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

-- student_attendance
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

-- media_assets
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

-- ----------------------------------------------------------------------------
-- 7. BUCKETS SUPABASE STORAGE & POLITIQUES STORAGE.OBJECTS (IDEMPOTENT)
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

-- Politiques Storage : lecture publique des visuels publics, upload encadré pour staff/formateurs/étudiants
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

-- ----------------------------------------------------------------------------
-- 8. REALTIME SUR LES NOUVELLES TABLES
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'course_modalities', 'course_sessions', 'instructor_sessions',
      'learning_entitlements', 'student_attendance', 'media_assets',
      'installments'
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
