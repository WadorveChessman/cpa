-- ============================================================================
-- CPA PLATFORM 8.0 — Migration 004 : Actualisation des coordonnées officielles CPA
-- IMPORTANT : Cette migration ne modifie ni auth.users, ni public.profiles, ni les comptes existants.
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS map_url TEXT NOT NULL DEFAULT '';

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS secondary_phone TEXT NOT NULL DEFAULT '';

UPDATE public.site_settings
SET
  institution_name = 'Centre Professionnel Aliane',
  short_name = 'CPA',
  address = 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti',
  phone = '+509 3355 1309',
  secondary_phone = '+509 4035 5128',
  email = CASE
    WHEN email = 'contact@cpa-aliane.edu' THEN ''
    ELSE COALESCE(email, '')
  END,
  social_links = '{}'::JSONB,
  updated_at = NOW()
WHERE id = 1;
