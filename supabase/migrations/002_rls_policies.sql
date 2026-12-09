-- ============================================================================
-- CPA PLATFORM 8.0 — Migration 002 : Row Level Security (RLS) & Fonctions Sécurisées
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- ============================================================================

-- Fonctions utilitaires de sécurité (SECURITY DEFINER)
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

CREATE OR REPLACE FUNCTION public.is_instructor_for_course(target_course_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.instructor_courses ic
    JOIN public.instructors i ON i.id = ic.instructor_id
    WHERE i.profile_id = auth.uid() AND ic.course_id = target_course_id
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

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

-- Activer RLS sur toutes les tables
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t.tablename);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- PROFILES : Aucun utilisateur ne peut modifier son propre role_slug
-- ----------------------------------------------------------------------------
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
    AND role_slug = (SELECT role_slug FROM public.profiles WHERE id = auth.uid())
  );

CREATE POLICY "profiles_super_admin_all" ON public.profiles
  FOR ALL USING (public.current_user_role() = 'super_admin');

-- ----------------------------------------------------------------------------
-- ROLES & PERMISSIONS
-- ----------------------------------------------------------------------------
CREATE POLICY "roles_read_authenticated" ON public.roles
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "roles_super_admin_write" ON public.roles
  FOR ALL USING (public.current_user_role() = 'super_admin');

CREATE POLICY "permissions_admin_read" ON public.permissions
  FOR SELECT USING (public.current_user_role() IN ('super_admin', 'admin'));

CREATE POLICY "role_permissions_super_admin" ON public.role_permissions
  FOR ALL USING (public.current_user_role() = 'super_admin');

-- ----------------------------------------------------------------------------
-- CATALOGUE PUBLIC (CATÉGORIES, FORMATEURS, FORMATIONS, MODULES, LEÇONS)
-- ----------------------------------------------------------------------------
CREATE POLICY "categories_public_read" ON public.categories
  FOR SELECT USING (is_active = TRUE OR public.has_permission('courses.manage'));

CREATE POLICY "categories_admin_write" ON public.categories
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));

CREATE POLICY "instructors_public_read" ON public.instructors
  FOR SELECT USING (is_active = TRUE OR public.has_permission('instructors.manage'));

CREATE POLICY "instructors_admin_write" ON public.instructors
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('instructors.manage'));

CREATE POLICY "courses_public_published_read" ON public.courses
  FOR SELECT USING (
    status = 'published'
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(id)
  );

CREATE POLICY "courses_admin_write" ON public.courses
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('courses.manage'));

CREATE POLICY "modules_read_access" ON public.course_modules
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.status = 'published')
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('courses.manage')
  );

CREATE POLICY "modules_write_access" ON public.course_modules
  FOR ALL USING (
    public.current_user_role() = 'super_admin'
    OR public.has_permission('courses.manage')
    OR public.is_instructor_for_course(course_id)
  );

CREATE POLICY "lessons_gated_read" ON public.lessons
  FOR SELECT USING (
    is_free_preview = TRUE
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
      )
    )
  );

-- ----------------------------------------------------------------------------
-- ÉTUDIANTS & INSCRIPTIONS (AUCUN ACCÈS PUBLIC)
-- ----------------------------------------------------------------------------
CREATE POLICY "students_self_or_authorized" ON public.students
  FOR SELECT USING (
    profile_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('students.view')
    OR EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.student_id = students.id AND public.is_instructor_for_course(e.course_id)
    )
  );

CREATE POLICY "students_self_insert" ON public.students
  FOR INSERT WITH CHECK (profile_id = auth.uid() OR public.has_permission('students.manage'));

CREATE POLICY "students_admin_manage" ON public.students
  FOR ALL USING (public.current_user_role() = 'super_admin' OR public.has_permission('students.manage'));

CREATE POLICY "enrollments_self_or_authorized" ON public.enrollments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.profile_id = auth.uid())
    OR public.is_instructor_for_course(course_id)
    OR public.has_permission('enrollments.manage')
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "enrollments_student_request" ON public.enrollments
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.profile_id = auth.uid())
    AND access_granted = FALSE
    AND status IN ('Nouveau', 'En attente de validation', 'En attente de paiement')
  );

CREATE POLICY "enrollments_admin_manage" ON public.enrollments
  FOR UPDATE USING (public.current_user_role() = 'super_admin' OR public.has_permission('enrollments.manage'));

-- ----------------------------------------------------------------------------
-- PAIEMENTS & FINANCES (VALIDATION SERVEUR UNIQUEMENT)
-- ----------------------------------------------------------------------------
CREATE POLICY "payment_methods_public_read" ON public.payment_methods
  FOR SELECT USING (is_enabled = TRUE OR public.current_user_role() = 'super_admin');

CREATE POLICY "payment_methods_super_admin" ON public.payment_methods
  FOR ALL USING (public.current_user_role() = 'super_admin');

CREATE POLICY "payments_self_or_finance" ON public.payments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.profile_id = auth.uid())
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('payments.manage')
  );

-- Un étudiant ne peut soumettre un paiement qu'au statut 'En attente'
CREATE POLICY "payments_student_submit_pending" ON public.payments
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.profile_id = auth.uid())
    AND status = 'En attente'
    AND validated_by IS NULL
  );

CREATE POLICY "payments_finance_manage" ON public.payments
  FOR UPDATE USING (public.current_user_role() = 'super_admin' OR public.has_permission('payments.validate'));

-- ----------------------------------------------------------------------------
-- PROGRESSION, EXAMENS, CERTIFICATS, JOURNAUX
-- ----------------------------------------------------------------------------
CREATE POLICY "lesson_progress_self_or_instructor" ON public.lesson_progress
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.profile_id = auth.uid())
    OR public.is_instructor_for_course(course_id)
    OR public.current_user_role() = 'super_admin'
  );

CREATE POLICY "certificates_self_or_admin" ON public.certificates
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.profile_id = auth.uid())
    OR public.current_user_role() = 'super_admin'
    OR public.has_permission('certificates.manage')
  );

-- Vérification publique sécurisée d'un certificat sans exposer la table complète
CREATE OR REPLACE FUNCTION public.verify_certificate_by_code(cert_code TEXT)
RETURNS TABLE (
  certificate_number TEXT,
  student_full_name TEXT,
  course_title TEXT,
  duration_label TEXT,
  final_score NUMERIC,
  issued_at DATE,
  authorized_signatory TEXT,
  status TEXT
) AS $$
BEGIN
  RETURN QUERY
  SELECT c.certificate_number, c.student_full_name, c.course_title,
         c.duration_label, c.final_score, c.issued_at, c.authorized_signatory, c.status
  FROM public.certificates c
  WHERE c.certificate_number = cert_code OR c.verification_hash = cert_code
  LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Journaux & Sécurité : lecture réservée au Super Admin / auditeurs autorisés
CREATE POLICY "audit_logs_super_admin_only" ON public.audit_logs
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('audit.view'));

CREATE POLICY "security_events_super_admin_only" ON public.auth_security_events
  FOR SELECT USING (public.current_user_role() = 'super_admin' OR public.has_permission('security.view'));

-- Contenu public administrable
CREATE POLICY "testimonials_public_approved" ON public.testimonials
  FOR SELECT USING (status = 'approved' OR public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "news_public_published" ON public.news
  FOR SELECT USING (is_published = TRUE OR public.current_user_role() = 'super_admin' OR public.has_permission('content.manage'));

CREATE POLICY "site_settings_public_read" ON public.site_settings
  FOR SELECT USING (TRUE);

CREATE POLICY "site_settings_super_admin_write" ON public.site_settings
  FOR ALL USING (public.current_user_role() = 'super_admin');
