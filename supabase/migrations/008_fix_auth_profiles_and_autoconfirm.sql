-- ============================================================================
-- CPA PLATFORM 10.0 — MIGRATION 008 : RÉPARATION CONNEXION ÉTUDIANTS & FORMATEURS
-- Projet Supabase : pzohxtbcrgfrdrvdgujr
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- ============================================================================
-- RÉSOUT :
--   1. Les comptes créés alors que "Confirm email" est actif dans Supabase Auth
--      (email_confirmed_at NULL bloquant toute connexion).
--   2. Les comptes présents dans auth.users sans ligne correspondante dans
--      public.profiles (ou sans liaison profile_id dans instructors / students).
--   3. L'auto-création automatique du profil pour tout nouvel utilisateur Auth
--      et la confirmation instantanée par le Super Admin lors de la création
--      de formateurs / administrateurs.
-- ============================================================================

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

  v_first_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'first_name'), ''),
    SPLIT_PART(v_email, '@', 1)
  );
  v_last_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'last_name'), ''),
    'CPA'
  );

  -- Par sécurité, seuls les rôles non privilégiés peuvent provenir des métadonnées d'inscription
  v_role := LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'role_slug', 'student')));
  IF v_role NOT IN ('instructor', 'student') THEN
    v_role := 'student';
  END IF;

  IF EXISTS (SELECT 1 FROM public.instructors WHERE LOWER(email) = v_email) THEN
    v_role := 'instructor';
  END IF;

  INSERT INTO public.profiles (
    id, email, first_name, last_name, role_slug, is_active
  )
  VALUES (
    NEW.id, v_email, v_first_name, v_last_name, v_role, TRUE
  )
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.instructors
  SET profile_id = NEW.id
  WHERE LOWER(email) = v_email AND profile_id IS NULL;

  UPDATE public.students
  SET profile_id = NEW.id
  WHERE LOWER(email) = v_email AND profile_id IS NULL;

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
    id, email, first_name, last_name, role_slug, is_active
  )
  VALUES (
    v_uid, v_email, v_first_name, v_last_name, v_role, TRUE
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
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Accès refusé : privilèges insuffisants.');
  END IF;

  SELECT * INTO v_user FROM auth.users WHERE id = p_user_id;
  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Compte introuvable dans Supabase Auth.');
  END IF;

  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
  WHERE id = p_user_id;

  v_email := LOWER(TRIM(COALESCE(v_user.email, '')));
  v_target_role := LOWER(TRIM(COALESCE(v_user.raw_user_meta_data->>'role_slug', 'student')));
  IF v_target_role NOT IN ('admin', 'instructor', 'student') THEN
    v_target_role := 'student';
  END IF;
  IF EXISTS (SELECT 1 FROM public.instructors WHERE profile_id = p_user_id OR LOWER(email) = v_email) THEN
    v_target_role := 'instructor';
  END IF;

  INSERT INTO public.profiles (
    id, email, first_name, last_name, role_slug, is_active
  )
  VALUES (
    p_user_id,
    v_email,
    COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'first_name'), ''), SPLIT_PART(v_email, '@', 1)),
    COALESCE(NULLIF(TRIM(v_user.raw_user_meta_data->>'last_name'), ''), 'CPA'),
    v_target_role,
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN jsonb_build_object('ok', TRUE, 'confirmedEmail', v_email);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.ensure_own_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_user_account_by_admin(UUID) TO authenticated;

-- Réparation immédiate des comptes existants (confirmation e-mail + profils + liaisons)
DO $$
DECLARE
  u RECORD;
  v_email TEXT;
  v_role TEXT;
BEGIN
  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
  WHERE email_confirmed_at IS NULL;

  FOR u IN SELECT * FROM auth.users LOOP
    v_email := LOWER(TRIM(COALESCE(u.email, '')));
    IF v_email <> '' THEN
      v_role := LOWER(TRIM(COALESCE(u.raw_user_meta_data->>'role_slug', 'student')));
      IF v_role NOT IN ('admin', 'instructor', 'student') THEN
        v_role := 'student';
      END IF;
      IF EXISTS (SELECT 1 FROM public.instructors WHERE profile_id = u.id OR LOWER(email) = v_email) THEN
        v_role := 'instructor';
      END IF;

      INSERT INTO public.profiles (
        id, email, first_name, last_name, role_slug, is_active
      )
      VALUES (
        u.id,
        v_email,
        COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'first_name'), ''), SPLIT_PART(v_email, '@', 1)),
        COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'last_name'), ''), 'CPA'),
        v_role,
        TRUE
      )
      ON CONFLICT (id) DO NOTHING;

      UPDATE public.instructors
      SET profile_id = u.id
      WHERE LOWER(email) = v_email AND profile_id IS NULL;

      UPDATE public.students
      SET profile_id = u.id
      WHERE LOWER(email) = v_email AND profile_id IS NULL;
    END IF;
  END LOOP;
END $$;
