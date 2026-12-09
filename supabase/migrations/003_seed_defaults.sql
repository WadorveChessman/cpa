-- ============================================================================
-- CPA PLATFORM 8.0 — Migration 003 : Données initiales système (Rôles, Permissions, Catégories)
-- ============================================================================

INSERT INTO public.roles (slug, name, description, is_system) VALUES
  ('super_admin', 'Super Administrateur', 'Contrôle technique, financier, pédagogique et sécurité global', TRUE),
  ('admin', 'Administrateur', 'Gestion opérationnelle selon les permissions attribuées', TRUE),
  ('instructor', 'Formateur', 'Gestion des formations attribuées, leçons et corrections', TRUE),
  ('student', 'Étudiant', 'Accès aux formations souscrites, examens et certificats', TRUE)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.permissions (code, module, description) VALUES
  ('dashboard.view', 'Vue générale', 'Consulter les indicateurs et graphiques du centre'),
  ('courses.manage', 'Formations', 'Créer, modifier, publier et archiver des formations'),
  ('pricing.manage', 'Tarifs & Finances', 'Modifier les prix, promotions et frais d''inscription'),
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
