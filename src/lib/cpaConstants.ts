import type { PermissionDef } from '../types/cpa';

export const ALL_PERMISSIONS: PermissionDef[] = [
  { code: 'dashboard.view', module: 'Vue générale', description: 'Consulter les indicateurs et graphiques' },
  { code: 'courses.manage', module: 'Formations', description: 'Créer, modifier, publier et archiver des formations' },
  { code: 'pricing.manage', module: 'Finances', description: 'Modifier les tarifs, promotions et frais' },
  { code: 'students.view', module: 'Étudiants', description: 'Consulter la liste et les dossiers étudiants' },
  { code: 'students.manage', module: 'Étudiants', description: 'Ajouter, modifier, suspendre ou archiver des comptes' },
  { code: 'instructors.manage', module: 'Formateurs', description: 'Créer et affecter des formateurs' },
  { code: 'enrollments.manage', module: 'Inscriptions', description: 'Valider ou refuser les inscriptions' },
  { code: 'payments.manage', module: 'Paiements', description: 'Consulter les transactions et reçus' },
  { code: 'payments.validate', module: 'Paiements', description: 'Valider, refuser ou rembourser un paiement' },
  { code: 'certificates.manage', module: 'Certificats', description: 'Délivrer et révoquer des certificats' },
  { code: 'content.manage', module: 'Contenu du site', description: 'Gérer bannières, actualités, FAQ et témoignages' },
  { code: 'users.view', module: 'Utilisateurs', description: 'Consulter les utilisateurs administratifs' },
  { code: 'rbac.manage', module: 'Rôles & Permissions', description: 'Gérer les rôles et permissions RBAC' },
  { code: 'audit.view', module: 'Journaux', description: 'Accéder au journal d’audit complet' },
  { code: 'security.view', module: 'Sécurité', description: 'Consulter les événements de sécurité' },
  { code: 'settings.manage', module: 'Paramètres', description: 'Modifier la configuration globale du centre' },
];

export const HERO_IMAGE_URL = '/src/assets/images/hero_cpa_campus_1796838142454.jpg';

export const EXPECTED_STORAGE_BUCKETS = [
  'course-thumbnails',
  'instructor-avatars',
  'lesson-images',
  'course-videos',
  'course-documents',
  'student-documents',
  'certificates',
] as const;

export const LEGACY_LOCAL_KEYS_TO_PURGE = [
  'cpa_platform_8_db_v1',
  'cpa_platform_8_session_v1',
] as const;
