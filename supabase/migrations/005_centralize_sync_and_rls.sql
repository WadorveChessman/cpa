-- ============================================================================
-- CPA PLATFORM 8.0 — CENTRE PROFESSIONNEL ALIANE
-- Migration 005 : Centralisation complète Supabase, correction GRANTs & RLS,
--                 suppression récursion 42P17, tables manquantes, historique
--                 tarifs, snapshots d'inscription et publication Realtime.
-- IMPORTANT : Script 100% non destructif et idempotent. Ne supprime ni ne
--             réinitialise aucun compte Super Admin ni aucune donnée existante.
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ÉVOLUTION NON DESTRUCTIVE DES TABLES EXISTANTES
-- ----------------------------------------------------------------------------

-- 1a. Statuts de formation (ajout de 'preparing' et 'suspended')
ALTER TABLE public.courses
  DROP CONSTRAINT IF EXISTS courses_status_check;

ALTER TABLE public.courses
  ADD CONSTRAINT courses_status_check
  CHECK (status IN ('draft', 'preparing', 'published', 'suspended', 'archived'));

-- 1b. Snapshots tarifaires et code promo sur les inscriptions (historique figé)
ALTER TABLE public.enrollments
  ADD COLUMN IF NOT EXISTS price_snapshot_normal NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS price_snapshot_promo NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS registration_fee_snapshot NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS currency_snapshot TEXT NOT NULL DEFAULT 'HTG',
  ADD COLUMN IF NOT EXISTS discount_code TEXT;

-- 1c. Favoris, liste de souhaits et nom justificatif sur les dossiers étudiants
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS favorites TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS wishlist TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS supporting_doc_name TEXT;

-- 1d. Marqueur démo sur actualités
ALTER TABLE public.news
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

-- 1e. Champs complémentaires sur site_settings
ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS hero_banner_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS auto_approve_enrollments BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS require_mfa_for_admins BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS newsletter_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- ----------------------------------------------------------------------------
-- 2. CRÉATION DES TABLES MANQUANTES (FAQS, PARTENAIRES, NEWSLETTER, MODÈLES,
--    HISTORIQUE DES TARIFS)
-- ----------------------------------------------------------------------------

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

-- Triggers updated_at sur les nouvelles tables
DROP TRIGGER IF EXISTS trg_faqs_updated_at ON public.faqs;
CREATE TRIGGER trg_faqs_updated_at BEFORE UPDATE ON public.faqs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_notification_templates_updated_at ON public.notification_templates;
CREATE TRIGGER trg_notification_templates_updated_at BEFORE UPDATE ON public.notification_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. DROITS POSTGRESQL EXPLICITES (CORRECTION DU 401 / 42501 PERMISSION DENIED)
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Lecture publique contrôlée par RLS pour anon, accès CRUD contrôlé par RLS pour authenticated
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- Insertions publiques strictement limitées (vérifiées par RLS ci-dessous)
GRANT INSERT ON public.support_messages TO anon;
GRANT INSERT ON public.newsletter_subscribers TO anon;
GRANT INSERT ON public.certificate_verifications TO anon;

-- Séquences et fonctions
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. FONCTIONS UTILITAIRES SECURITY DEFINER (BRISER LA RÉCURSION 42P17)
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

CREATE OR REPLACE FUNCTION public.is_student_enrolled_active(target_course_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.students s ON s.id = e.student_id
    WHERE s.profile_id = auth.uid()
      AND e.course_id = target_course_id
      AND e.access_granted = TRUE
      AND e.status IN ('Inscrit', 'Actif', 'Diplômé')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS UUID AS $$
  SELECT id FROM public.students WHERE profile_id = auth.uid() LIMIT 1;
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
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- RPC sécurisé pour finaliser le dossier initial étudiant juste après auth.signUp()
-- (Permet la création atomique dans Supabase même si la confirmation e-mail retarde le JWT)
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
  p_transaction_ref TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_auth_email TEXT;
  v_existing_role TEXT;
  v_course public.courses%ROWTYPE;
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
BEGIN
  -- Vérifier que l'utilisateur existe réellement dans auth.users avec cet email
  SELECT email INTO v_auth_email
  FROM auth.users
  WHERE id = p_user_id;

  IF v_auth_email IS NULL OR LOWER(v_auth_email) <> LOWER(TRIM(p_email)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Compte authentifié introuvable ou e-mail incohérent.');
  END IF;

  -- Ne jamais rétrograder ni modifier un compte admin/super_admin/instructor existant
  SELECT role_slug INTO v_existing_role FROM public.profiles WHERE id = p_user_id;
  IF v_existing_role IS NOT NULL AND v_existing_role <> 'student' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Ce compte dispose déjà d''un rôle spécifique et ne peut pas s''inscrire comme nouvel étudiant.');
  END IF;

  -- Vérifier la formation et qu'elle est publiée
  SELECT * INTO v_course FROM public.courses WHERE id = p_course_id;
  IF v_course.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Formation introuvable.');
  END IF;
  IF v_course.status <> 'published' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Cette formation n''est pas ouverte aux inscriptions actuellement.');
  END IF;

  -- Créer ou mettre à jour le profil strictement au rôle student
  INSERT INTO public.profiles (id, email, first_name, last_name, phone, address, city, country, role_slug, is_active)
  VALUES (p_user_id, LOWER(TRIM(p_email)), TRIM(p_first_name), TRIM(p_last_name), TRIM(p_phone), TRIM(p_address), TRIM(p_city), TRIM(p_country), 'student', TRUE)
  ON CONFLICT (id) DO UPDATE SET
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    phone = EXCLUDED.phone,
    address = EXCLUDED.address,
    city = EXCLUDED.city,
    country = EXCLUDED.country;

  -- Calcul du tarif effectif figé au moment de l'inscription
  IF v_course.price_promo IS NOT NULL AND v_course.price_promo >= 0 AND v_course.price_promo < v_course.price_normal
     AND (v_course.promo_starts_at IS NULL OR v_course.promo_starts_at <= NOW())
     AND (v_course.promo_ends_at IS NULL OR v_course.promo_ends_at >= NOW()) THEN
    v_tuition_base := v_course.price_promo;
  ELSE
    v_tuition_base := v_course.price_normal;
  END IF;
  v_reg_fee := COALESCE(v_course.registration_fee, 0);

  -- Code promo éventuel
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

  -- Créer ou récupérer le dossier étudiant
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

  -- Créer l'inscription avec snapshot tarifaire
  INSERT INTO public.enrollments (
    student_id, course_id, status, access_granted, payment_plan,
    total_due, total_paid, discount_amount, scholarship_amount,
    price_snapshot_normal, price_snapshot_promo, registration_fee_snapshot,
    currency_snapshot, discount_code
  )
  VALUES (
    v_student_id, v_course.id, v_status, v_auto_approve, COALESCE(p_payment_plan, 'full'),
    v_tuition_base + v_reg_fee, 0, v_discount_amount, 0,
    v_course.price_normal, v_course.price_promo, v_reg_fee,
    v_course.currency, v_discount.code
  )
  ON CONFLICT (student_id, course_id) DO NOTHING
  RETURNING id INTO v_enrollment_id;

  -- Paiement déclaré éventuel (toujours strictement 'En attente')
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

  -- Notifications et journalisation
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
    p_user_id,
    LOWER(TRIM(p_email)),
    'student',
    'STUDENT_REGISTERED',
    'students',
    v_student_id::TEXT,
    jsonb_build_object('studentCode', v_student_code, 'courseId', v_course.id)
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'studentId', v_student_id,
    'studentCode', v_student_code,
    'enrollmentId', v_enrollment_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.register_student_dossier(
  UUID, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT
) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. RÉINITIALISATION PROPRE DES POLITIQUES RLS (TOUTES LES 39 TABLES)
-- ----------------------------------------------------------------------------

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

-- --- ROLES / PERMISSIONS / PROFILES ---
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

-- --- CATALOGUE, CATÉGORIES, FORMATEURS, MODULES, LEÇONS, PRIX ---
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
CREATE POLICY "courses_admin_write" ON public.courses
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));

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
    OR EXISTS (
      SELECT 1 FROM public.lessons l WHERE l.id = lesson_id AND public.is_instructor_for_course(l.course_id)
    )
  );

-- --- ÉTUDIANTS & INSCRIPTIONS (SANS RÉCURSION 42P17) ---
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
    OR status IN ('valid', 'revoked') -- permet aussi la vérification publique par code sans exposer les autres tables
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
-- 6. ACTIVATION DE SUPABASE REALTIME SUR LES TABLES MÉTIER
-- ----------------------------------------------------------------------------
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
      'faqs', 'partners', 'support_messages', 'site_settings', 'course_price_history'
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
