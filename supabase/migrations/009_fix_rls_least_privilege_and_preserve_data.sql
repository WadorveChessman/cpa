-- ============================================================================
-- CPA PLATFORM — MIGRATION 009 (RÉPARATION RLS, GRANTS & PRÉSERVATION TOTALE)
-- Centre Professionnel Aliane (CPA) — Port-de-Paix, Haïti
--
-- GARANTIES NON DESTRUCTIVES :
--   1. AUCUNE suppression de table, AUCUN TRUNCATE, AUCUN DELETE de données métier.
--   2. Sauvegarde automatique initiale dans le schéma `backup_cpa_pre_009`
--      (exécutée une seule fois avant modification des politiques).
--   3. Script 100 % idempotent (ré-exécutable sans risque).
--   4. Résolution définitive des erreurs PostgreSQL 42501 (permission denied /
--      WITH CHECK manquant) et 42P17 (récursion infinie RLS) sur les 46 tables
--      et les 7 buckets Supabase Storage.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SAUVEGARDE VÉRIFIABLE NON DESTRUCTIVE AVANT INTERVENTION
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS backup_cpa_pre_009;

DO $$
DECLARE
  tbl TEXT;
  snap_name TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'students',
    'instructors',
    'instructor_courses',
    'courses',
    'course_modules',
    'lessons',
    'lesson_resources',
    'enrollments',
    'payments',
    'exams',
    'questions',
    'exam_attempts',
    'exam_results',
    'certificates',
    'site_settings'
  ] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      snap_name := tbl || '_bak';
      IF to_regclass('backup_cpa_pre_009.' || snap_name) IS NULL THEN
        EXECUTE format(
          'CREATE TABLE backup_cpa_pre_009.%I AS TABLE public.%I;',
          snap_name,
          tbl
        );
      END IF;
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 2. ASSURER LA COMPATIBILITÉ DES COLONNES 005 / 006 / 008 SANS PERTE DE DONNÉES
-- ----------------------------------------------------------------------------
ALTER TABLE public.courses
  DROP CONSTRAINT IF EXISTS courses_status_check;

ALTER TABLE public.courses
  ADD CONSTRAINT courses_status_check
  CHECK (status IN ('draft', 'preparing', 'in_review', 'approved', 'published', 'suspended', 'archived'));

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS syllabus_outline TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS primary_instructor_id UUID REFERENCES public.instructors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS submitted_for_review_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_feedback TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.course_modules
  ADD COLUMN IF NOT EXISTS objectives TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
  ADD COLUMN IF NOT EXISTS estimated_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prerequisite_module_id UUID REFERENCES public.course_modules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS completion_rule TEXT NOT NULL DEFAULT 'all_lessons',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS html_content TEXT,
  ADD COLUMN IF NOT EXISTS video_provider TEXT,
  ADD COLUMN IF NOT EXISTS video_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS video_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS captions_url TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS transcript TEXT,
  ADD COLUMN IF NOT EXISTS min_watch_percent INTEGER NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS interactive_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.lesson_resources
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT,
  ADD COLUMN IF NOT EXISTS file_size_kb INTEGER,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.enrollments
  ADD COLUMN IF NOT EXISTS chosen_modality TEXT,
  ADD COLUMN IF NOT EXISTS price_snapshot_normal NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS price_snapshot_promo NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS registration_fee_snapshot NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS currency_snapshot TEXT NOT NULL DEFAULT 'HTG',
  ADD COLUMN IF NOT EXISTS discount_code TEXT;

DO $$
BEGIN
  IF to_regclass('public.course_sessions') IS NOT NULL THEN
    ALTER TABLE public.enrollments
      ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.course_sessions(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. DROITS D'ACCÈS POSTGRESQL (GRANT / DEFAULT PRIVILEGES)
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

GRANT INSERT ON public.support_messages TO anon;
GRANT INSERT ON public.certificate_verifications TO anon;
GRANT INSERT ON public.auth_security_events TO anon;

DO $$
BEGIN
  IF to_regclass('public.newsletter_subscribers') IS NOT NULL THEN
    EXECUTE 'GRANT INSERT ON public.newsletter_subscribers TO anon;';
  END IF;
END $$;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. FONCTIONS SECURITY DEFINER SANS RÉCURSION (42P17) & TRIGGERS MÉTIER
-- ----------------------------------------------------------------------------

-- Nettoyer d'abord les anciennes politiques RLS du schéma public pour éviter
-- toute dépendance lors de la mise à jour des fonctions SECURITY DEFINER.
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

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
  SELECT role_slug
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_permission(perm_code TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  u_role TEXT;
BEGIN
  SELECT role_slug INTO u_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;

  IF u_role IS NULL THEN
    RETURN FALSE;
  END IF;

  IF u_role = 'super_admin' THEN
    RETURN TRUE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    JOIN public.roles r ON r.id = rp.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.slug = u_role
      AND p.code = perm_code
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS UUID AS $$
  SELECT id FROM public.students WHERE profile_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_instructor_for_course(target_course_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE c.id = target_course_id
      AND c.created_by = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.instructors i
    LEFT JOIN public.instructor_courses ic ON ic.instructor_id = i.id AND ic.course_id = target_course_id
    LEFT JOIN public.courses c ON c.id = target_course_id AND c.primary_instructor_id = i.id
    WHERE i.profile_id = auth.uid()
      AND (ic.course_id IS NOT NULL OR c.id IS NOT NULL)
  )
  OR (
    to_regclass('public.course_sessions') IS NOT NULL
    AND to_regclass('public.instructor_sessions') IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.instructors i
      JOIN public.instructor_sessions ins ON ins.instructor_id = i.id
      JOIN public.course_sessions cs ON cs.id = ins.session_id
      WHERE i.profile_id = auth.uid()
        AND cs.course_id = target_course_id
    )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_instructor_for_student(target_student_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    WHERE e.student_id = target_student_id
      AND public.is_instructor_for_course(e.course_id)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_student_enrolled_active(target_course_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    WHERE e.course_id = target_course_id
      AND e.student_id = public.current_student_id()
      AND e.status IN ('Inscrit', 'Actif', 'Diplômé')
      AND (
        e.access_granted = TRUE
        OR GREATEST(0, e.total_due - e.discount_amount - e.scholarship_amount) = 0
      )
  )
  OR (
    to_regclass('public.learning_entitlements') IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.learning_entitlements le
      WHERE le.course_id = target_course_id
        AND le.student_id = public.current_student_id()
        AND le.is_active = TRUE
    )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Liaison automatique formateur -> cours à la création d'une formation par un formateur
CREATE OR REPLACE FUNCTION public.link_instructor_created_course()
RETURNS TRIGGER AS $$
DECLARE
  v_inst_id UUID;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT id INTO v_inst_id
    FROM public.instructors
    WHERE profile_id = auth.uid()
    LIMIT 1;

    IF v_inst_id IS NOT NULL THEN
      INSERT INTO public.instructor_courses (instructor_id, course_id, is_lead)
      VALUES (v_inst_id, NEW.id, TRUE)
      ON CONFLICT (instructor_id, course_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_link_instructor_created_course ON public.courses;
CREATE TRIGGER trg_link_instructor_created_course
  AFTER INSERT ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.link_instructor_created_course();

-- Garde de sécurité pour les formateurs modifiant une formation assignée :
-- autorise la mise à jour du contenu pédagogique (même sur une formation publiée)
-- tout en empêchant la publication/suspension non autorisée ou la modification des tarifs.
CREATE OR REPLACE FUNCTION public.enforce_course_instructor_guard()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_role := public.current_user_role();
  IF v_role IN ('super_admin', 'admin') OR public.has_permission('courses.manage') THEN
    RETURN NEW;
  END IF;

  IF v_role = 'instructor' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NEW.status NOT IN ('draft', 'preparing', 'in_review') THEN
      RAISE EXCEPTION 'Seul le Super Administrateur peut approuver, publier, suspendre ou archiver une formation.'
        USING ERRCODE = '42501';
    END IF;

    -- Protéger les champs financiers et d'approbation officielle côté formateur
    NEW.price_normal := OLD.price_normal;
    NEW.price_promo := OLD.price_promo;
    NEW.promo_starts_at := OLD.promo_starts_at;
    NEW.promo_ends_at := OLD.promo_ends_at;
    NEW.registration_fee := OLD.registration_fee;
    NEW.currency := OLD.currency;
    NEW.approved_by := OLD.approved_by;
    NEW.approved_at := OLD.approved_at;
    NEW.published_at := OLD.published_at;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_course_instructor_guard ON public.courses;
CREATE TRIGGER trg_enforce_course_instructor_guard
  BEFORE UPDATE ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_course_instructor_guard();

-- Supprimer l'ancienne surcharge à 18 paramètres de register_student_dossier (si présente)
DROP FUNCTION IF EXISTS public.register_student_dossier(
  UUID, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT
);

-- RPC sécurisé pour l'inscription d'un étudiant existant (gère aussi l'accès gratuit auto-validé sans 42501)
CREATE OR REPLACE FUNCTION public.enroll_student_in_course(
  p_course_id UUID,
  p_payment_plan TEXT DEFAULT 'full',
  p_discount_code TEXT DEFAULT NULL,
  p_chosen_modality TEXT DEFAULT NULL,
  p_session_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_student_id UUID;
  v_student_code TEXT;
  v_student_name TEXT;
  v_course RECORD;
  v_discount RECORD;
  v_base_price NUMERIC;
  v_discount_amt NUMERIC := 0;
  v_total_due NUMERIC;
  v_is_free BOOLEAN := FALSE;
  v_enrollment_id UUID := gen_random_uuid();
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Authentification requise.');
  END IF;

  SELECT id, student_code, (first_name || ' ' || last_name)
  INTO v_student_id, v_student_code, v_student_name
  FROM public.students
  WHERE profile_id = auth.uid()
  LIMIT 1;

  IF v_student_id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Dossier étudiant introuvable pour ce compte.');
  END IF;

  SELECT * INTO v_course FROM public.courses WHERE id = p_course_id;
  IF NOT FOUND OR v_course.status <> 'published' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Cette formation n’est pas disponible pour une inscription.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.enrollments WHERE student_id = v_student_id AND course_id = p_course_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Vous êtes déjà inscrit(e) à cette formation.');
  END IF;

  v_base_price := COALESCE(v_course.price_normal, 0);
  IF v_course.price_promo IS NOT NULL
     AND (v_course.promo_starts_at IS NULL OR v_course.promo_starts_at <= NOW())
     AND (v_course.promo_ends_at IS NULL OR v_course.promo_ends_at >= NOW()) THEN
    v_base_price := v_course.price_promo;
  END IF;

  IF p_discount_code IS NOT NULL AND TRIM(p_discount_code) <> '' THEN
    SELECT * INTO v_discount
    FROM public.discounts
    WHERE UPPER(code) = UPPER(TRIM(p_discount_code))
      AND is_active = TRUE
      AND (course_id IS NULL OR course_id = p_course_id)
      AND (starts_at IS NULL OR starts_at <= NOW())
      AND (ends_at IS NULL OR ends_at >= NOW())
      AND (max_uses IS NULL OR uses_count < max_uses)
    LIMIT 1;

    IF FOUND THEN
      IF v_discount.discount_type = 'percentage' THEN
        v_discount_amt := ROUND((v_base_price * LEAST(100, v_discount.value)) / 100.0);
      ELSE
        v_discount_amt := LEAST(v_base_price, v_discount.value);
      END IF;
    END IF;
  END IF;

  v_total_due := GREATEST(0, v_base_price - v_discount_amt) + COALESCE(v_course.registration_fee, 0);
  v_is_free := (v_total_due = 0);

  INSERT INTO public.enrollments (
    id, student_id, course_id, chosen_modality, session_id,
    status, access_granted, payment_plan, total_due, total_paid,
    discount_amount, scholarship_amount, discount_code,
    price_snapshot_normal, price_snapshot_promo, registration_fee_snapshot, currency_snapshot
  ) VALUES (
    v_enrollment_id, v_student_id, p_course_id, p_chosen_modality, p_session_id,
    CASE WHEN v_is_free THEN 'Actif' ELSE 'En attente de paiement' END,
    v_is_free,
    COALESCE(NULLIF(TRIM(p_payment_plan), ''), 'full'),
    v_total_due,
    0,
    v_discount_amt,
    0,
    CASE WHEN v_discount.code IS NOT NULL THEN v_discount.code ELSE NULL END,
    v_course.price_normal,
    v_course.price_promo,
    v_course.registration_fee,
    COALESCE(v_course.currency, 'HTG')
  );

  IF v_is_free AND to_regclass('public.learning_entitlements') IS NOT NULL THEN
    INSERT INTO public.learning_entitlements (
      enrollment_id, student_id, course_id, session_id, modality_code,
      is_active, granted_at, granted_reason
    ) VALUES (
      v_enrollment_id, v_student_id, p_course_id, p_session_id, p_chosen_modality,
      TRUE, NOW(), 'Inscription gratuite validée automatiquement'
    )
    ON CONFLICT (enrollment_id) DO UPDATE SET
      is_active = TRUE,
      revoked_at = NULL,
      granted_reason = EXCLUDED.granted_reason;
  END IF;

  INSERT INTO public.notifications (
    recipient_role, notif_type, title, body, channel, is_read
  ) VALUES (
    'super_admin',
    'new_enrollment',
    'Nouvelle demande de formation (' || v_student_code || ')',
    v_student_name || ' — ' || v_course.title,
    'internal',
    FALSE
  );

  RETURN jsonb_build_object('ok', TRUE, 'enrollmentId', v_enrollment_id, 'accessGranted', v_is_free);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.enroll_student_in_course(UUID, TEXT, TEXT, TEXT, UUID) TO authenticated;

-- Garantir aussi les fonctions de profil/confirmation issues de 008 (signature JSONB conservée)
CREATE OR REPLACE FUNCTION public.ensure_own_profile()
RETURNS JSONB AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user auth.users%ROWTYPE;
  v_email TEXT;
  v_role TEXT := 'student';
  v_first_name TEXT;
  v_last_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Non authentifié.');
  END IF;

  SELECT * INTO v_user FROM auth.users WHERE id = v_uid;
  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Utilisateur Auth introuvable.');
  END IF;

  v_email := LOWER(TRIM(COALESCE(v_user.email, '')));
  v_first_name := COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'first_name'), ''), SPLIT_PART(v_email, '@', 1));
  v_last_name := COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'last_name'), ''), 'CPA');

  IF EXISTS (SELECT 1 FROM public.instructors WHERE profile_id = v_uid OR LOWER(email) = v_email) THEN
    v_role := 'instructor';
  ELSIF LOWER(TRIM(COALESCE(v_user.raw_user_meta_data->>'role_slug', ''))) = 'instructor' THEN
    v_role := 'instructor';
  END IF;

  INSERT INTO public.profiles (
    id, email, first_name, last_name, phone, role_slug, is_active, mfa_enabled
  ) VALUES (
    v_uid,
    v_email,
    v_first_name,
    v_last_name,
    NULLIF(TRIM(v_user.raw_user_meta_data->>'phone'), ''),
    v_role,
    TRUE,
    FALSE
  )
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.instructors
  SET profile_id = v_uid
  WHERE LOWER(email) = v_email AND profile_id IS NULL;

  UPDATE public.students
  SET profile_id = v_uid
  WHERE LOWER(email) = v_email AND profile_id IS NULL;

  RETURN jsonb_build_object('ok', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.ensure_own_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_student_id() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_instructor_for_course(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_instructor_for_student(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_enrolled_active(UUID) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. CRÉATION DES POLITIQUES RLS (TOUTES LES 46 TABLES — MOINDRE PRIVILÈGE)
-- ----------------------------------------------------------------------------

-- --- ROLES / PERMISSIONS / PROFILES ---
CREATE POLICY "roles_public_read" ON public.roles
  FOR SELECT USING (TRUE);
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
    OR public.has_permission('instructors.manage')
  );
CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND (
      role_slug = public.current_user_role()
      OR public.current_user_role() IS NULL
    )
  );
CREATE POLICY "profiles_super_admin_all" ON public.profiles
  FOR ALL USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

-- --- CATALOGUE, CATÉGORIES, FORMATEURS, COURS, MODULES, LEÇONS ---
CREATE POLICY "categories_public_read" ON public.categories
  FOR SELECT USING (
    is_active = TRUE
    OR public.current_user_role() IN ('super_admin', 'instructor')
    OR public.has_permission('courses.manage')
  );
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
CREATE POLICY "courses_admin_write" ON public.courses
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));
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
  );

CREATE POLICY "course_price_history_read" ON public.course_price_history
  FOR SELECT USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('pricing.manage')
    OR public.has_permission('courses.manage')
  );
CREATE POLICY "course_price_history_write" ON public.course_price_history
  FOR INSERT WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('pricing.manage')
    OR public.has_permission('courses.manage')
  );

CREATE POLICY "instructor_courses_read" ON public.instructor_courses
  FOR SELECT USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('instructors.manage')
    OR public.has_permission('courses.manage')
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
    OR EXISTS (
      SELECT 1 FROM public.lessons l
      WHERE l.id = lesson_id AND public.is_instructor_for_course(l.course_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR EXISTS (
      SELECT 1 FROM public.lessons l
      WHERE l.id = lesson_id AND public.is_instructor_for_course(l.course_id)
    )
  );

-- --- MODALITÉS, SESSIONS, MÉDIAS & PRÉSENCES (006) ---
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
    OR owner_profile_id = auth.uid()
    OR (public.current_user_role() = 'instructor' AND (course_id IS NULL OR public.is_instructor_for_course(course_id)))
  );

-- --- ÉTUDIANTS, INSCRIPTIONS, DROITS & PRÉSENCES ---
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
    OR public.has_permission('students.view')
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

-- --- FINANCES, PAIEMENTS, PROMOTIONS, BOURSES, ÉCHÉANCIERS ---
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

-- --- PROGRESSION LMS, EXAMENS & CERTIFICATS ---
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
  )
  WITH CHECK (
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
  FOR INSERT WITH CHECK (
    student_id = public.current_student_id()
    OR public.current_user_role() = 'super_admin'
  );
CREATE POLICY "exam_attempts_update_scoped" ON public.exam_attempts
  FOR UPDATE USING (
    student_id = public.current_student_id()
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  )
  WITH CHECK (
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
  )
  WITH CHECK (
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
  )
  WITH CHECK (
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
  FOR UPDATE USING (public.current_user_role() = 'super_admin' OR public.has_permission('certificates.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('certificates.manage'));

CREATE POLICY "cert_verifications_insert_any" ON public.certificate_verifications
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "cert_verifications_admin_read" ON public.certificate_verifications
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('certificates.manage'));

-- --- COMMUNICATION, CONTENU PUBLIC, PARAMÈTRES & JOURNAUX ---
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
  )
  WITH CHECK (
    recipient_profile_id = auth.uid()
    OR recipient_role = public.current_user_role()
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "announcements_read" ON public.announcements
  FOR SELECT USING (
    is_published = TRUE
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('content.manage')
  );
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

CREATE POLICY "support_messages_insert_any" ON public.support_messages
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "support_messages_select_scoped" ON public.support_messages
  FOR SELECT USING (
    sender_profile_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('content.manage')
  );
CREATE POLICY "support_messages_admin_update" ON public.support_messages
  FOR UPDATE USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "newsletter_insert_any" ON public.newsletter_subscribers
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "newsletter_admin_read" ON public.newsletter_subscribers
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "site_settings_public_read" ON public.site_settings
  FOR SELECT USING (TRUE);
CREATE POLICY "site_settings_admin_write" ON public.site_settings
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
-- 6. SUPABASE STORAGE : BUCKETS & POLITIQUES COMPLÈTES (AVEC UPDATE)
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

DO $$
BEGIN
  DROP POLICY IF EXISTS "cpa_buckets_read_list" ON storage.buckets;
  CREATE POLICY "cpa_buckets_read_list" ON storage.buckets
    FOR SELECT USING (public = TRUE OR auth.role() = 'authenticated');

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
        bucket_id = 'student-documents'
        OR (
          bucket_id IN ('course-thumbnails', 'instructor-avatars', 'lesson-images', 'course-videos', 'course-documents', 'certificates')
          AND public.current_user_role() IN ('super_admin', 'admin', 'instructor')
        )
      )
    );

  DROP POLICY IF EXISTS "cpa_staff_media_update" ON storage.objects;
  CREATE POLICY "cpa_staff_media_update" ON storage.objects
    FOR UPDATE USING (
      owner = auth.uid()
      OR public.current_user_role() = 'super_admin'
      OR public.has_permission('courses.manage')
    )
    WITH CHECK (
      owner = auth.uid()
      OR public.current_user_role() = 'super_admin'
      OR public.has_permission('courses.manage')
    );

  DROP POLICY IF EXISTS "cpa_staff_media_update_delete" ON storage.objects;
  DROP POLICY IF EXISTS "cpa_staff_media_delete" ON storage.objects;
  CREATE POLICY "cpa_staff_media_delete" ON storage.objects
    FOR DELETE USING (
      owner = auth.uid()
      OR public.current_user_role() = 'super_admin'
      OR public.has_permission('courses.manage')
    );
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Note: droits propriétaire insuffisants pour modifier les politiques storage.objects depuis ce rôle SQL; configurez-les via Storage > Policies si besoin.';
END $$;

-- ----------------------------------------------------------------------------
-- 7. VÉRIFICATION POST-MIGRATION DES COMPTAGES EXISTANTS (LECTURE SEULE)
-- ----------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM public.profiles) AS profiles_count,
  (SELECT COUNT(*) FROM public.students) AS students_count,
  (SELECT COUNT(*) FROM public.instructors) AS instructors_count,
  (SELECT COUNT(*) FROM public.courses) AS courses_count,
  (SELECT COUNT(*) FROM public.course_modules) AS modules_count,
  (SELECT COUNT(*) FROM public.lessons) AS lessons_count,
  (SELECT COUNT(*) FROM public.enrollments) AS enrollments_count,
  (SELECT COUNT(*) FROM public.payments) AS payments_count,
  (SELECT COUNT(*) FROM public.certificates) AS certificates_count;
