import type {
  AnnouncementItem,
  AttendanceStatus,
  AuditLog,
  Category,
  Certificate,
  Course,
  CourseLevel,
  CourseModality,
  CourseModalityCode,
  CourseModalityConfig,
  CourseModule,
  CoursePriceHistory,
  CourseSession,
  CourseStatus,
  CpaDatabaseState,
  CurrencyCode,
  DiscountCode,
  Enrollment,
  Exam,
  ExamAttempt,
  FaqItem,
  InstallmentRecord,
  Instructor,
  InstructorAssignmentLog,
  InstructorSessionAssignment,
  InteractiveLessonExercise,
  LearningEntitlement,
  Lesson,
  LessonContentType,
  LessonProgress,
  LessonVideoSource,
  MediaAsset,
  MediaAssetType,
  NewsItem,
  NotificationTemplate,
  PartnerItem,
  Payment,
  PaymentMethodCode,
  PaymentMethodConfig,
  PaymentStatus,
  PlatformNotification,
  RoleConfig,
  Scholarship,
  SecurityEvent,
  SessionStatus,
  SiteSettings,
  Student,
  StudentAttendance,
  StudentStatus,
  SupportMessage,
  Testimonial,
  UserAccount,
  UserRole,
  VideoProvider,
  NewsletterSubscriber,
} from '../types/cpa';
import { ALL_PERMISSIONS } from './cpaConstants';

export const OFFICIAL_CPA_ADDRESS = 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti';
export const OFFICIAL_CPA_PHONE_1 = '+509 3355 1309';
export const OFFICIAL_CPA_PHONE_2 = '+509 4035 5128';

export const DEFAULT_ROLES_CONFIG: RoleConfig[] = [
  {
    slug: 'super_admin',
    name: 'Super Administrateur',
    description: 'Propriétaire technique et fonctionnel avec autorisations globales.',
    permissions: ALL_PERMISSIONS.map((p) => p.code),
  },
  {
    slug: 'admin',
    name: 'Administrateur',
    description: 'Gestion opérationnelle selon les permissions attribuées par le Super Admin.',
    permissions: ['dashboard.view', 'students.view', 'enrollments.manage', 'payments.manage'],
  },
  {
    slug: 'instructor',
    name: 'Formateur',
    description: 'Gestion des cours attribués, leçons, examens et suivi pédagogique.',
    permissions: ['courses.manage'],
  },
  {
    slug: 'student',
    name: 'Étudiant',
    description: 'Accès à l’espace personnel, aux formations acquises et aux examens.',
    permissions: [],
  },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  institutionName: 'Centre Professionnel Aliane',
  shortName: 'CPA',
  slogan: "Apprendre aujourd'hui, réussir demain.",
  heroTitle: 'Maîtrisez un métier concret. Construisez votre avenir professionnel.',
  heroSubtitle:
    'Le Centre Professionnel Aliane (CPA) réunit ateliers pratiques, formateurs expérimentés et plateforme LMS moderne pour vous préparer efficacement au marché du travail.',
  heroBannerText:
    'Inscriptions ouvertes — Formations en présentiel, en ligne et hybrides.',
  aboutText:
    'Fondé pour répondre aux besoins réels de qualification technique, numérique et entrepreneuriale, le Centre Professionnel Aliane (CPA) accompagne chaque apprenant de l’inscription jusqu’à la certification vérifiable.',
  address: OFFICIAL_CPA_ADDRESS,
  mapUrl: '',
  phone: OFFICIAL_CPA_PHONE_1,
  secondaryPhone: OFFICIAL_CPA_PHONE_2,
  email: '',
  defaultCurrency: 'HTG',
  timezone: 'America/Port-au-Prince',
  language: 'fr',
  socialLinks: {},
  legalMentions:
    'Centre Professionnel Aliane (CPA) — Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti · Tél. : +509 3355 1309 / +509 4035 5128. Établissement de formation professionnelle et technique. Conception logicielle : ING. WORVENSKY-WADSON PIERRE.',
  privacyPolicy:
    'Les données personnelles des étudiants et formateurs sont strictement protégées et ne sont jamais exposées publiquement. L’accès administratif est isolé et journalisé.',
  termsOfService:
    'L’accès aux formations payantes est conditionné à la validation du dossier et du règlement financier selon le plan convenu.',
  certificateSignatory: 'Direction Générale — Centre Professionnel Aliane',
  autoApproveEnrollments: false,
  requireMfaForAdmins: true,
  newsletterEnabled: true,
};

export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    code: 'moncash',
    name: 'MonCash',
    instructions: 'Envoyez le montant sur le numéro officiel CPA puis saisissez votre référence.',
    accountNumber: `${OFFICIAL_CPA_PHONE_1} (CPA Aliane)`,
    isAutomated: false,
    isEnabled: true,
  },
  {
    code: 'natcash',
    name: 'NatCash',
    instructions: 'Transférez via NatCash puis indiquez l’identifiant de transaction.',
    accountNumber: `${OFFICIAL_CPA_PHONE_2} (CPA Aliane)`,
    isAutomated: false,
    isEnabled: true,
  },
  {
    code: 'bank_transfer',
    name: 'Virement bancaire',
    instructions: 'Effectuez le virement au nom du Centre Professionnel Aliane et joignez le reçu.',
    accountNumber: 'Secrétariat CPA Port-de-Paix',
    isAutomated: false,
    isEnabled: true,
  },
  {
    code: 'cash',
    name: 'Espèces au secrétariat',
    instructions: 'Règlement direct au secrétariat du CPA à Port-de-Paix.',
    accountNumber: OFFICIAL_CPA_ADDRESS,
    isAutomated: false,
    isEnabled: true,
  },
];

/**
 * État initial vierge pour le mode centralisé Supabase :
 * aucune formation, actualité, témoignage ou compte fictif n'est injecté côté client.
 */
export function createEmptyCpaState(): CpaDatabaseState {
  return {
    version: 9,
    users: [],
    roles: DEFAULT_ROLES_CONFIG.map((r) => ({ ...r, permissions: [...r.permissions] })),
    categories: [],
    instructors: [],
    courses: [],
    courseModalities: [],
    courseSessions: [],
    instructorSessions: [],
    instructorAssignmentLogs: [],
    priceHistory: [],
    modules: [],
    lessons: [],
    students: [],
    enrollments: [],
    installments: [],
    learningEntitlements: [],
    studentAttendance: [],
    mediaAssets: [],
    paymentMethods: DEFAULT_PAYMENT_METHODS.map((pm) => ({ ...pm })),
    payments: [],
    discounts: [],
    scholarships: [],
    lessonProgress: [],
    exams: [],
    examAttempts: [],
    certificates: [],
    notifications: [],
    notificationTemplates: [],
    announcements: [],
    testimonials: [],
    news: [],
    faqs: [],
    partners: [],
    supportMessages: [],
    newsletterSubscribers: [],
    auditLogs: [],
    securityEvents: [],
    siteSettings: { ...DEFAULT_SITE_SETTINGS, socialLinks: {} },
  };
}

export function normalizeSiteSettings(
  raw: Partial<SiteSettings> | undefined,
  defaults: SiteSettings = DEFAULT_SITE_SETTINGS
): SiteSettings {
  const merged = { ...defaults, ...(raw ?? {}) };
  const isLegacyPlaceholderAddress =
    !merged.address || merged.address.trim() === 'Port-au-Prince, Haïti';
  const isLegacyPlaceholderPhone =
    !merged.phone ||
    merged.phone.trim() === '+509 3700-1000' ||
    merged.phone.trim() === '+509 0000-0000';
  const isLegacyFakeEmail = merged.email?.trim() === 'contact@cpa-aliane.edu';
  const social = merged.socialLinks ?? {};
  const isLegacyFakeSocials =
    social.facebook === 'https://facebook.com' ||
    social.linkedin === 'https://linkedin.com' ||
    social.youtube === 'https://youtube.com' ||
    social.whatsapp === '+50937001000';

  return {
    ...merged,
    address: isLegacyPlaceholderAddress ? OFFICIAL_CPA_ADDRESS : merged.address,
    mapUrl: merged.mapUrl ?? '',
    phone: isLegacyPlaceholderPhone ? OFFICIAL_CPA_PHONE_1 : merged.phone,
    secondaryPhone: merged.secondaryPhone?.trim() || OFFICIAL_CPA_PHONE_2,
    email: isLegacyFakeEmail ? '' : (merged.email ?? ''),
    socialLinks: isLegacyFakeSocials ? {} : social,
  };
}

type DbRow = Record<string, unknown>;

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const optStr = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const optNum = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const bool = (v: unknown, fallback = false): boolean =>
  typeof v === 'boolean' ? v : v == null ? fallback : Boolean(v);
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((item) => String(item)) : [];

export function mapProfileRowToUser(row: DbRow): UserAccount {
  return {
    id: str(row.id),
    email: str(row.email),
    passwordHash: '',
    firstName: str(row.first_name),
    lastName: str(row.last_name),
    phone: optStr(row.phone),
    address: optStr(row.address),
    city: optStr(row.city),
    country: optStr(row.country),
    avatarUrl: optStr(row.avatar_url),
    role: (str(row.role_slug, 'student') as UserRole),
    isActive: bool(row.is_active, true),
    mfaEnabled: bool(row.mfa_enabled, false),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapCategoryRow(row: DbRow): Category {
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    description: str(row.description),
    iconName: str(row.icon_name, 'BookOpen'),
    displayOrder: num(row.display_order, 1),
    isActive: bool(row.is_active, true),
  };
}

export function mapInstructorRow(row: DbRow): Instructor {
  return {
    id: str(row.id),
    userId: optStr(row.profile_id),
    fullName: str(row.full_name),
    email: str(row.email),
    phone: str(row.phone),
    title: str(row.title),
    specialties: strArr(row.specialties),
    bio: str(row.bio),
    photoUrl: optStr(row.photo_url),
    yearsExperience: num(row.years_experience, 0),
    isActive: bool(row.is_active, true),
  };
}

export function mapCourseRow(row: DbRow): Course {
  return {
    id: str(row.id),
    code: str(row.code),
    title: str(row.title),
    slug: str(row.slug),
    categoryId: str(row.category_id),
    coverImageUrl: str(row.cover_image_url),
    shortDescription: str(row.short_description),
    fullDescription: str(row.full_description),
    objectives: strArr(row.objectives),
    skillsAcquired: strArr(row.skills_acquired),
    admissionRequirements: strArr(row.admission_requirements),
    targetAudience: str(row.target_audience),
    level: (str(row.level, 'Débutant') as CourseLevel),
    durationHours: num(row.duration_hours, 40),
    durationLabel: str(row.duration_label, '4 semaines'),
    priceNormal: num(row.price_normal, 0),
    pricePromo: optNum(row.price_promo),
    promoStartsAt: optStr(row.promo_starts_at),
    promoEndsAt: optStr(row.promo_ends_at),
    registrationFee: num(row.registration_fee, 0),
    currency: (str(row.currency, 'HTG') as CurrencyCode),
    maxSeats: num(row.max_seats, 25),
    startDate: str(row.start_date),
    endDate: str(row.end_date),
    modality: (str(row.modality, 'Hybride') as CourseModality),
    instructorId: str(row.primary_instructor_id ?? row.instructor_id),
    certificateAvailable: bool(row.certificate_available, true),
    passingScore: num(row.passing_score, 70),
    status: (str(row.status, 'draft') as CourseStatus),
    reviewFeedback: optStr(row.review_feedback),
    reviewedBy: optStr(row.reviewed_by),
    reviewedAt: optStr(row.reviewed_at),
    submittedForReviewAt: optStr(row.submitted_for_review_at),
    createdBy: optStr(row.created_by),
    isFeatured: bool(row.is_featured, false),
    isRecommended: bool(row.is_recommended, false),
    isDemo: bool(row.is_demo, false),
    createdAt: str(row.created_at, new Date().toISOString()),
    updatedAt: str(row.updated_at, new Date().toISOString()),
  };
}

export function mapCourseToRow(course: Course): DbRow {
  return {
    id: course.id,
    code: course.code,
    title: course.title,
    slug: course.slug,
    category_id: course.categoryId || null,
    cover_image_url: course.coverImageUrl || null,
    short_description: course.shortDescription,
    full_description: course.fullDescription,
    objectives: course.objectives,
    skills_acquired: course.skillsAcquired,
    admission_requirements: course.admissionRequirements,
    target_audience: course.targetAudience,
    level: course.level,
    duration_hours: course.durationHours,
    duration_label: course.durationLabel,
    price_normal: course.priceNormal,
    price_promo: course.pricePromo ?? null,
    promo_starts_at: course.promoStartsAt || null,
    promo_ends_at: course.promoEndsAt || null,
    registration_fee: course.registrationFee,
    currency: course.currency,
    max_seats: course.maxSeats,
    start_date: course.startDate || null,
    end_date: course.endDate || null,
    modality: course.modality,
    primary_instructor_id: course.instructorId || null,
    certificate_available: course.certificateAvailable,
    passing_score: course.passingScore,
    status: course.status,
    review_feedback: course.reviewFeedback ?? null,
    reviewed_by: course.reviewedBy || null,
    reviewed_at: course.reviewedAt || null,
    submitted_for_review_at: course.submittedForReviewAt || null,
    created_by: course.createdBy || null,
    is_featured: course.isFeatured,
    is_recommended: course.isRecommended,
    is_demo: Boolean(course.isDemo),
  };
}

export function mapPriceHistoryRow(row: DbRow): CoursePriceHistory {
  return {
    id: str(row.id),
    courseId: str(row.course_id),
    previousPriceNormal: optNum(row.previous_price_normal),
    newPriceNormal: num(row.new_price_normal, 0),
    previousPricePromo: optNum(row.previous_price_promo),
    newPricePromo: optNum(row.new_price_promo),
    previousRegistrationFee: optNum(row.previous_registration_fee),
    newRegistrationFee: num(row.new_registration_fee, 0),
    currency: (str(row.currency, 'HTG') as CurrencyCode),
    changedByEmail: optStr(row.changed_by_email),
    reason: optStr(row.reason),
    changedAt: str(row.changed_at, new Date().toISOString()),
  };
}

export function mapCourseModalityRow(row: DbRow): CourseModalityConfig {
  return {
    id: str(row.id),
    courseId: str(row.course_id),
    modalityCode: str(row.modality_code, 'hybrid') as CourseModalityCode,
    isEnabled: bool(row.is_enabled, true),
    customPrice: optNum(row.custom_price),
    maxSeats: optNum(row.max_seats),
    scheduleSummary: optStr(row.schedule_summary),
    venueDetails: optStr(row.venue_details),
    notes: optStr(row.notes),
  };
}

export function mapCourseSessionRow(row: DbRow): CourseSession {
  return {
    id: str(row.id),
    courseId: str(row.course_id),
    title: str(row.title),
    code: str(row.code),
    modalityCode: str(row.modality_code, 'in_person') as CourseModalityCode,
    startDate: str(row.start_date),
    endDate: optStr(row.end_date),
    scheduleText: str(row.schedule_text),
    campusLocation: str(row.campus_location, OFFICIAL_CPA_ADDRESS),
    roomName: optStr(row.room_name),
    maxSeats: num(row.max_seats, 30),
    instructorId: optStr(row.instructor_id),
    status: str(row.status, 'open') as SessionStatus,
    notes: optStr(row.notes),
  };
}

export function mapInstructorSessionRow(row: DbRow): InstructorSessionAssignment {
  return {
    id: str(row.id),
    instructorId: str(row.instructor_id),
    sessionId: str(row.session_id),
    roleLabel: str(row.role_label, 'Formateur principal'),
    assignedAt: str(row.assigned_at, new Date().toISOString()),
  };
}

export function mapInstructorAssignmentLogRow(row: DbRow): InstructorAssignmentLog {
  return {
    id: str(row.id),
    instructorId: str(row.instructor_id),
    courseId: optStr(row.course_id),
    sessionId: optStr(row.session_id),
    action: str(row.action, 'assigned') as InstructorAssignmentLog['action'],
    actedByEmail: optStr(row.acted_by_email),
    notes: optStr(row.notes),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapModuleRow(row: DbRow): CourseModule {
  return {
    id: str(row.id),
    courseId: str(row.course_id),
    title: str(row.title),
    description: str(row.description),
    objectives: strArr(row.objectives),
    coverImageUrl: optStr(row.cover_image_url),
    estimatedMinutes: optNum(row.estimated_minutes),
    prerequisiteModuleId: optStr(row.prerequisite_module_id),
    completionRule: (optStr(row.completion_rule) as CourseModule['completionRule']) ?? 'all_lessons',
    sortOrder: num(row.sort_order, 1),
    isPublished: bool(row.is_published, true),
  };
}

export function mapLessonRow(row: DbRow, resources: Lesson['resources'] = []): Lesson {
  const rawSources = Array.isArray(row.video_sources) ? (row.video_sources as LessonVideoSource[]) : undefined;
  const rawInteractive =
    row.interactive_data && typeof row.interactive_data === 'object'
      ? (row.interactive_data as InteractiveLessonExercise)
      : undefined;
  return {
    id: str(row.id),
    moduleId: str(row.module_id),
    courseId: str(row.course_id),
    title: str(row.title),
    description: optStr(row.description),
    contentType: (str(row.content_type, 'text') as LessonContentType),
    videoUrl: optStr(row.video_url),
    videoProvider: optStr(row.video_provider) as VideoProvider | undefined,
    videoStoragePath: optStr(row.video_storage_path),
    videoSources: rawSources,
    captionsUrl: optStr(row.captions_url),
    thumbnailUrl: optStr(row.thumbnail_url),
    transcript: optStr(row.transcript),
    minWatchPercent: optNum(row.min_watch_percent) ?? 80,
    textContent: str(row.text_content),
    htmlContent: optStr(row.html_content),
    interactiveData: rawInteractive,
    durationMinutes: num(row.duration_minutes, 15),
    sortOrder: num(row.sort_order, 1),
    isFreePreview: bool(row.is_free_preview, false),
    isPublished: bool(row.is_published, true),
    status: (optStr(row.status) as Lesson['status']) ?? 'published',
    updatedAt: optStr(row.updated_at),
    resources,
  };
}

export function mapStudentRow(row: DbRow): Student {
  return {
    id: str(row.id),
    userId: optStr(row.profile_id),
    studentCode: str(row.student_code),
    firstName: str(row.first_name),
    lastName: str(row.last_name),
    birthDate: str(row.birth_date, '2000-01-01'),
    gender: optStr(row.gender) as Student['gender'],
    phone: str(row.phone),
    email: str(row.email),
    address: str(row.address),
    city: str(row.city, 'Port-de-Paix'),
    country: str(row.country, 'Haïti'),
    educationLevel: str(row.education_level),
    photoUrl: optStr(row.photo_url),
    supportingDocName: optStr(row.supporting_doc_name),
    termsAcceptedAt: str(row.terms_accepted_at, str(row.created_at, new Date().toISOString())),
    status: (str(row.status, 'Nouveau') as StudentStatus),
    favorites: strArr(row.favorites),
    wishlist: strArr(row.wishlist),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapEnrollmentRow(row: DbRow): Enrollment {
  return {
    id: str(row.id),
    studentId: str(row.student_id),
    courseId: str(row.course_id),
    chosenModality: optStr(row.chosen_modality) as CourseModalityCode | undefined,
    sessionId: optStr(row.session_id),
    status: (str(row.status, 'En attente de validation') as StudentStatus),
    accessGranted: bool(row.access_granted, false),
    paymentPlan: (str(row.payment_plan, 'full') as Enrollment['paymentPlan']),
    totalDue: num(row.total_due, 0),
    totalPaid: num(row.total_paid, 0),
    discountAmount: num(row.discount_amount, 0),
    scholarshipAmount: num(row.scholarship_amount, 0),
    discountCode: optStr(row.discount_code),
    priceSnapshotNormal: optNum(row.price_snapshot_normal),
    priceSnapshotPromo: optNum(row.price_snapshot_promo),
    registrationFeeSnapshot: optNum(row.registration_fee_snapshot),
    currencySnapshot: optStr(row.currency_snapshot) as CurrencyCode | undefined,
    validatedBy: optStr(row.validated_by),
    validatedAt: optStr(row.validated_at),
    enrolledAt: str(row.enrolled_at, new Date().toISOString()),
  };
}

export function mapInstallmentRow(row: DbRow): InstallmentRecord {
  return {
    id: str(row.id),
    enrollmentId: str(row.enrollment_id),
    installmentNumber: num(row.installment_number, 1),
    amountDue: num(row.amount_due, 0),
    amountPaid: num(row.amount_paid, 0),
    dueDate: str(row.due_date),
    status: str(row.status, 'pending') as InstallmentRecord['status'],
  };
}

export function mapLearningEntitlementRow(row: DbRow): LearningEntitlement {
  return {
    id: str(row.id),
    enrollmentId: str(row.enrollment_id),
    studentId: str(row.student_id),
    courseId: str(row.course_id),
    sessionId: optStr(row.session_id),
    modalityCode: optStr(row.modality_code) as CourseModalityCode | undefined,
    isActive: bool(row.is_active, false),
    grantedReason: optStr(row.granted_reason),
    grantedAt: optStr(row.granted_at),
    revokedAt: optStr(row.revoked_at),
  };
}

export function mapStudentAttendanceRow(row: DbRow): StudentAttendance {
  return {
    id: str(row.id),
    sessionId: str(row.session_id),
    courseId: str(row.course_id),
    studentId: str(row.student_id),
    attendanceDate: str(row.attendance_date),
    status: str(row.status, 'present') as AttendanceStatus,
    notes: optStr(row.notes),
    recordedBy: optStr(row.recorded_by),
    updatedAt: str(row.updated_at, new Date().toISOString()),
  };
}

export function mapMediaAssetRow(row: DbRow): MediaAsset {
  return {
    id: str(row.id),
    ownerProfileId: optStr(row.owner_profile_id),
    courseId: optStr(row.course_id),
    bucketName: str(row.bucket_name, 'course-documents'),
    storagePath: str(row.storage_path),
    publicUrl: optStr(row.public_url),
    title: str(row.title),
    assetType: str(row.asset_type, 'other') as MediaAssetType,
    mimeType: optStr(row.mime_type),
    fileSizeBytes: optNum(row.file_size_bytes),
    durationSeconds: optNum(row.duration_seconds),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapAnnouncementRow(row: DbRow): AnnouncementItem {
  return {
    id: str(row.id),
    title: str(row.title),
    content: str(row.content),
    targetAudience: str(row.target_audience, 'all') as AnnouncementItem['targetAudience'],
    courseId: optStr(row.course_id),
    sessionId: optStr(row.session_id),
    expiresAt: optStr(row.expires_at),
    createdBy: optStr(row.created_by),
    isPublished: bool(row.is_published, true),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapPaymentMethodRow(row: DbRow): PaymentMethodConfig {
  return {
    code: str(row.code) as PaymentMethodCode,
    name: str(row.name),
    instructions: str(row.instructions),
    accountNumber: str(row.account_number),
    isAutomated: bool(row.is_automated, false),
    isEnabled: bool(row.is_enabled, true),
  };
}

export function mapPaymentRow(row: DbRow): Payment {
  return {
    id: str(row.id),
    reference: str(row.reference),
    studentId: str(row.student_id),
    courseId: str(row.course_id),
    enrollmentId: str(row.enrollment_id),
    amount: num(row.amount, 0),
    currency: (str(row.currency, 'HTG') as CurrencyCode),
    paymentMethodCode: (str(row.payment_method_code, 'moncash') as PaymentMethodCode),
    transactionRef: str(row.transaction_ref),
    proofName: optStr(row.proof_url),
    paymentKind: (str(row.payment_kind, 'tuition') as Payment['paymentKind']),
    status: (str(row.status, 'En attente') as PaymentStatus),
    rejectionReason: optStr(row.rejection_reason),
    validatedBy: optStr(row.validated_by),
    validatedAt: optStr(row.validated_at),
    paidAt: str(row.paid_at, new Date().toISOString()),
  };
}

export function mapDiscountRow(row: DbRow): DiscountCode {
  return {
    id: str(row.id),
    code: str(row.code),
    description: str(row.description),
    discountType: (str(row.discount_type, 'percentage') as DiscountCode['discountType']),
    value: num(row.value, 0),
    courseId: optStr(row.course_id),
    maxUses: optNum(row.max_uses),
    usesCount: num(row.uses_count, 0),
    startsAt: optStr(row.starts_at),
    endsAt: optStr(row.ends_at),
    isActive: bool(row.is_active, true),
  };
}

export function mapScholarshipRow(row: DbRow): Scholarship {
  return {
    id: str(row.id),
    studentId: str(row.student_id),
    courseId: optStr(row.course_id),
    title: str(row.title),
    coverageType: (str(row.coverage_type, 'fixed') as Scholarship['coverageType']),
    coverageValue: num(row.coverage_value, 0),
    approvedBy: str(row.approved_by),
    status: (str(row.status, 'active') as Scholarship['status']),
    notes: optStr(row.notes),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapLessonProgressRow(row: DbRow): LessonProgress {
  return {
    id: str(row.id),
    studentId: str(row.student_id),
    lessonId: str(row.lesson_id),
    courseId: str(row.course_id),
    isCompleted: bool(row.is_completed, false),
    lastPositionSeconds: num(row.last_position_seconds, 0),
    watchPercent: optNum(row.watch_percent),
    videoDurationSeconds: optNum(row.video_duration_seconds),
    timeSpentMinutes: num(row.time_spent_minutes, 0),
    personalNotes: str(row.personal_notes),
    completedAt: optStr(row.completed_at),
    updatedAt: str(row.updated_at, new Date().toISOString()),
  };
}

export function mapExamRow(row: DbRow, questions: Exam['questions'] = []): Exam {
  return {
    id: str(row.id),
    courseId: str(row.course_id),
    moduleId: optStr(row.module_id),
    title: str(row.title),
    description: str(row.description),
    durationMinutes: num(row.duration_minutes, 30),
    passingScore: num(row.passing_score, 70),
    maxAttempts: num(row.max_attempts, 2),
    availableFrom: optStr(row.available_from),
    availableUntil: optStr(row.available_until),
    shuffleQuestions: bool(row.shuffle_questions, false),
    gradingMode: (optStr(row.grading_mode) as Exam['gradingMode']) ?? 'mixed',
    resultsPublished: row.results_published === undefined ? true : bool(row.results_published, true),
    isPublished: bool(row.is_published, true),
    questions,
  };
}

export function mapExamAttemptRow(
  row: DbRow,
  answersRows: DbRow[] = [],
  resultRow?: DbRow
): ExamAttempt {
  const answers: ExamAttempt['answers'] = answersRows.map((a) => ({
    questionId: str(a.question_id),
    response: Array.isArray(a.response) ? a.response.map(String) : [],
    pointsAwarded: num(a.points_awarded, 0),
    instructorComment: optStr(a.instructor_comment),
    isAutoGraded: bool(a.is_auto_graded, false),
  }));
  return {
    id: str(row.id),
    examId: str(row.exam_id),
    studentId: str(row.student_id),
    courseId: str(row.course_id),
    attemptNumber: num(row.attempt_number, 1),
    startedAt: str(row.started_at, new Date().toISOString()),
    submittedAt: optStr(row.submitted_at),
    status: (str(row.status, 'submitted') as ExamAttempt['status']),
    answers,
    scoreObtained: num(resultRow?.score_obtained ?? row.score_obtained, 0),
    scoreMax: num(resultRow?.score_max ?? row.score_max, 0),
    percentage: num(resultRow?.percentage ?? row.percentage, 0),
    passed: bool(resultRow?.passed ?? row.passed, false),
    instructorFeedback: optStr(resultRow?.instructor_feedback ?? row.instructor_feedback),
    gradedBy: optStr(resultRow?.graded_by ?? row.graded_by),
    gradedAt: optStr(resultRow?.graded_at ?? row.graded_at),
  };
}

export function mapCertificateRow(row: DbRow): Certificate {
  return {
    id: str(row.id),
    certificateNumber: str(row.certificate_number),
    verificationHash: str(row.verification_hash),
    studentId: str(row.student_id),
    courseId: str(row.course_id),
    studentFullName: str(row.student_full_name),
    courseTitle: str(row.course_title),
    durationLabel: str(row.duration_label),
    finalScore: num(row.final_score, 0),
    issuedAt: str(row.issued_at, new Date().toISOString()),
    authorizedSignatory: str(row.authorized_signatory),
    issuanceMode: (str(row.issuance_mode, 'automatic') as Certificate['issuanceMode']),
    issuedBy: optStr(row.issued_by),
    status: (str(row.status, 'valid') as Certificate['status']),
  };
}

export function mapNotificationRow(row: DbRow): PlatformNotification {
  return {
    id: str(row.id),
    recipientUserId: optStr(row.recipient_profile_id ?? row.recipient_user_id),
    recipientRole: (optStr(row.recipient_role) as PlatformNotification['recipientRole']),
    notifType: str(row.notif_type, 'announcement') as PlatformNotification['notifType'],
    title: str(row.title),
    body: str(row.body),
    channel: (str(row.channel, 'internal') as PlatformNotification['channel']),
    isRead: bool(row.is_read, false),
    linkPath: optStr(row.link_path),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapNotificationTemplateRow(row: DbRow): NotificationTemplate {
  return {
    id: str(row.id),
    code: str(row.code),
    title: str(row.title),
    subject: str(row.subject),
    bodyTemplate: str(row.body_template),
    channel: (str(row.channel, 'internal') as NotificationTemplate['channel']),
    isActive: bool(row.is_active, true),
  };
}

export function mapTestimonialRow(row: DbRow): Testimonial {
  return {
    id: str(row.id),
    authorName: str(row.author_name),
    authorRole: str(row.author_role),
    courseTitle: str(row.course_title),
    quote: str(row.quote),
    outcomeSummary: str(row.outcome_summary),
    status: (str(row.status, 'pending') as Testimonial['status']),
    isDemo: bool(row.is_demo, false),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapNewsRow(row: DbRow): NewsItem {
  return {
    id: str(row.id),
    title: str(row.title),
    slug: str(row.slug),
    excerpt: str(row.excerpt),
    body: str(row.body),
    category: str(row.category, 'Institutionnel'),
    isPublished: bool(row.is_published, true),
    publishedAt: str(row.published_at, new Date().toISOString().slice(0, 10)),
    isDemo: bool(row.is_demo, false),
  };
}

export function mapFaqRow(row: DbRow): FaqItem {
  return {
    id: str(row.id),
    question: str(row.question),
    answer: str(row.answer),
    displayOrder: num(row.display_order, 1),
    isPublished: bool(row.is_published, true),
  };
}

export function mapPartnerRow(row: DbRow): PartnerItem {
  return {
    id: str(row.id),
    name: str(row.name),
    sector: str(row.sector),
    isActive: bool(row.is_active, true),
  };
}

export function mapSupportMessageRow(row: DbRow): SupportMessage {
  return {
    id: str(row.id),
    senderUserId: optStr(row.sender_profile_id ?? row.sender_user_id),
    senderName: str(row.sender_name),
    senderEmail: str(row.sender_email),
    subject: str(row.subject),
    message: str(row.message),
    status: (str(row.status, 'open') as SupportMessage['status']),
    replyText: optStr(row.reply_text),
    repliedBy: optStr(row.replied_by),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapNewsletterRow(row: DbRow): NewsletterSubscriber {
  return {
    id: str(row.id),
    email: str(row.email),
    subscribedAt: str(row.subscribed_at, new Date().toISOString()),
  };
}

export function mapAuditLogRow(row: DbRow): AuditLog {
  return {
    id: str(row.id),
    actorUserId: optStr(row.actor_profile_id),
    actorEmail: str(row.actor_email),
    actorRole: str(row.actor_role),
    action: str(row.action),
    entityType: str(row.entity_type),
    entityId: optStr(row.entity_id),
    details: (row.details && typeof row.details === 'object' ? (row.details as Record<string, unknown>) : {}),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapSecurityEventRow(row: DbRow): SecurityEvent {
  const meta = row.metadata && typeof row.metadata === 'object' ? (row.metadata as Record<string, unknown>) : {};
  return {
    id: str(row.id),
    userEmail: str(row.user_email),
    eventType: str(row.event_type, 'login_success') as SecurityEvent['eventType'],
    targetRoute: str(row.target_route),
    details: optStr(row.details ?? meta.details),
    createdAt: str(row.created_at, new Date().toISOString()),
  };
}

export function mapSiteSettingsRow(row: DbRow, currentDefaults = DEFAULT_SITE_SETTINGS): SiteSettings {
  return normalizeSiteSettings(
    {
      institutionName: optStr(row.institution_name) ?? currentDefaults.institutionName,
      shortName: optStr(row.short_name) ?? currentDefaults.shortName,
      slogan: optStr(row.slogan) ?? currentDefaults.slogan,
      heroTitle: optStr(row.hero_title) ?? currentDefaults.heroTitle,
      heroSubtitle: optStr(row.hero_subtitle) ?? currentDefaults.heroSubtitle,
      heroBannerText: optStr(row.hero_banner_text) ?? currentDefaults.heroBannerText,
      aboutText: optStr(row.about_text) ?? currentDefaults.aboutText,
      address: optStr(row.address) ?? currentDefaults.address,
      mapUrl: str(row.map_url, currentDefaults.mapUrl ?? ''),
      phone: optStr(row.phone) ?? currentDefaults.phone,
      secondaryPhone: str(row.secondary_phone, currentDefaults.secondaryPhone ?? ''),
      email: str(row.email, currentDefaults.email),
      defaultCurrency: (optStr(row.default_currency) as CurrencyCode | undefined) ?? currentDefaults.defaultCurrency,
      timezone: optStr(row.timezone) ?? currentDefaults.timezone,
      socialLinks:
        row.social_links && typeof row.social_links === 'object'
          ? (row.social_links as SiteSettings['socialLinks'])
          : currentDefaults.socialLinks,
      legalMentions: optStr(row.legal_mentions) ?? currentDefaults.legalMentions,
      privacyPolicy: optStr(row.privacy_policy) ?? currentDefaults.privacyPolicy,
      termsOfService: optStr(row.terms_of_service) ?? currentDefaults.termsOfService,
      certificateSignatory: optStr(row.certificate_signatory) ?? currentDefaults.certificateSignatory,
      autoApproveEnrollments:
        row.auto_approve_enrollments === undefined
          ? currentDefaults.autoApproveEnrollments
          : bool(row.auto_approve_enrollments),
      requireMfaForAdmins:
        row.require_mfa_for_admins === undefined
          ? currentDefaults.requireMfaForAdmins
          : bool(row.require_mfa_for_admins),
      newsletterEnabled:
        row.newsletter_enabled === undefined
          ? currentDefaults.newsletterEnabled
          : bool(row.newsletter_enabled),
    },
    currentDefaults
  );
}
