-- ============================================================================
-- CPA PLATFORM 10.0 — LIAISON / ACTIVATION SÉCURISÉE DU SUPER ADMINISTRATEUR
-- Projet Supabase : pzohxtbcrgfrdrvdgujr
-- Développeur : ING. WORVENSKY-WADSON PIERRE
-- ============================================================================
-- QUAND EXÉCUTER CE SCRIPT ?
-- Si la migration 007 affiche "Trouvé : 0", c'est soit :
--   (A) Le compte existe déjà dans Supabase Auth (auth.users), mais pas encore
--       dans public.profiles ou avec un autre rôle (ex: student/admin) ;
--   (B) Aucun utilisateur n'a encore été créé dans Authentication -> Users.
--
-- ÉTAPES :
-- 1. Si aucun compte Super Admin n'existe dans Authentication -> Users :
--    créez-le dans Supabase Dashboard -> Authentication -> Users -> Add user
--    (cochez "Auto Confirm User" avec votre e-mail et un mot de passe fort).
-- 2. Ce script est déjà préconfiguré avec worvenskypierre40@gmail.com
--    (modifiez v_target_email ci-dessous uniquement si vous changez d'e-mail).
-- 3. Vérifiez ensuite que active_super_admins = 1 avec 002_audit_v10_inventory.sql,
--    puis exécutez 007_cleanup_demo_data_preserve_super_admin.sql (ou utilisez
--    directement supabase/migrations/ALL_IN_ONE_CPA_V10_PRODUCTION.sql).
-- ============================================================================

DO $$
DECLARE
  v_target_email TEXT := LOWER(TRIM('worvenskypierre40@gmail.com'));
  v_first_name TEXT := 'Worvensky-Wadson';
  v_last_name TEXT := 'Pierre';
  v_auth_user_id UUID;
BEGIN
  IF v_target_email = '' OR v_target_email LIKE '%exemple.com%' THEN
    RAISE EXCEPTION
      'ACTION REQUISE : renseignez l''e-mail réel de votre compte Super Admin créé dans Supabase Auth.';
  END IF;

  -- Garantir la présence du rôle super_admin dans public.roles
  INSERT INTO public.roles (slug, name, description, is_system)
  VALUES (
    'super_admin',
    'Super Administrateur',
    'Contrôle technique, financier, pédagogique et sécurité global',
    TRUE
  )
  ON CONFLICT (slug) DO NOTHING;

  -- Rechercher l'utilisateur dans auth.users
  SELECT id INTO v_auth_user_id
  FROM auth.users
  WHERE LOWER(email) = v_target_email
  LIMIT 1;

  IF v_auth_user_id IS NULL THEN
    RAISE EXCEPTION
      'Compte introuvable dans auth.users pour "%". Créez d''abord cet utilisateur dans Supabase Dashboard -> Authentication -> Users -> Add user (Auto Confirm User), puis relancez ce script.',
      v_target_email;
  END IF;

  -- S'assurer que l'e-mail Auth est confirmé
  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
  WHERE id = v_auth_user_id;

  -- Créer ou promouvoir le profil public.profiles correspondant en super_admin actif
  INSERT INTO public.profiles (
    id, email, first_name, last_name, role_slug, is_active, mfa_enabled
  )
  VALUES (
    v_auth_user_id, v_target_email, v_first_name, v_last_name, 'super_admin', TRUE, TRUE
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    role_slug = 'super_admin',
    is_active = TRUE,
    mfa_enabled = TRUE,
    updated_at = NOW();

  RAISE NOTICE 'Super Admin lié et activé avec succès : % (%)', v_target_email, v_auth_user_id;
END $$;
