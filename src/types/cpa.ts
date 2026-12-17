export type UserRole = 'super_admin' | 'admin' | 'instructor' | 'student';

export type CurrencyCode = 'HTG' | 'USD' | 'EUR';

export type CourseLevel = 'Débutant' | 'Intermédiaire' | 'Avancé' | 'Tous niveaux';
export type CourseModality = 'Présentiel' | 'En ligne' | 'Hybride';
export type CourseModalityCode = 'online_video' | 'online_text' | 'in_person' | 'hybrid';
export type CourseStatus =
  | 'draft'
  | 'preparing'
  | 'in_review'
  | 'approved'
  | 'published'
  | 'suspended'
  | 'archived';

export type StudentStatus =
  | 'Nouveau'
  | 'En attente de validation'
  | 'En attente de paiement'
  | 'Inscrit'
  | 'Actif'
  | 'Suspendu'
  | 'Diplômé'
  | 'Archivé';

export type PaymentStatus =
  | 'En attente'
  | 'En vérification'
  | 'Validé'
  | 'Refusé'
  | 'Annulé'
  | 'Remboursé'
  | 'Partiellement payé';

export type PaymentMethodCode = 'moncash' | 'natcash' | 'bank_transfer' | 'cash' | 'card';

export type LessonContentType =
  | 'video'
  | 'pdf'
  | 'presentation'
  | 'text'
  | 'exercise'
  | 'quiz'
  | 'assignment'
  | 'document'
  | 'interactive'
  | 'case_study';

export type VideoProvider = 'youtube' | 'vimeo' | 'storage' | 'external';
export type MediaAssetType = 'video' | 'image' | 'document' | 'audio' | 'subtitle' | 'other';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type SessionStatus = 'planned' | 'open' | 'in_progress' | 'completed' | 'cancelled';

export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'true_false'
  | 'open_text'
  | 'short_answer'
  | 'practical'
  | 'case_study';

export interface PermissionDef {
  code: string;
  module: string;
  description: string;
}

export interface RoleConfig {
  slug: UserRole;
  name: string;
  description: string;
  permissions: string[];
}

export interface UserAccount {
  id: string;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  avatarUrl?: string;
  role: UserRole;
  isActive: boolean;
  mfaEnabled: boolean;
  mfaCode?: string;
  createdAt: string;
  lastLoginAt?: string;
  isDemo?: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  iconName: string;
  displayOrder: number;
  isActive: boolean;
}

export interface Instructor {
  id: string;
  userId?: string;
  fullName: string;
  email: string;
  phone: string;
  title: string;
  specialties: string[];
  bio: string;
  photoUrl?: string;
  yearsExperience: number;
  isActive: boolean;
  isDemo?: boolean;
}

export interface LessonResource {
  id: string;
  title: string;
  fileType: 'pdf' | 'slides' | 'image' | 'archive' | 'link' | 'doc' | 'ppt' | 'video' | 'audio';
  fileUrl: string;
  storagePath?: string;
  mimeType?: string;
  fileSizeKb?: number;
  isDownloadable: boolean;
}

export interface InteractiveLessonExercise {
  instructions?: string;
  questions?: {
    id: string;
    prompt: string;
    options: string[];
    correctAnswer: string;
    explanation?: string;
  }[];
  checklistSteps?: string[];
  caseBrief?: string;
}

export interface LessonVideoSource {
  label: string;
  url: string;
}

export interface Lesson {
  id: string;
  moduleId: string;
  courseId: string;
  title: string;
  description?: string;
  contentType: LessonContentType;
  videoUrl?: string;
  videoProvider?: VideoProvider;
  videoStoragePath?: string;
  videoSources?: LessonVideoSource[];
  captionsUrl?: string;
  thumbnailUrl?: string;
  transcript?: string;
  minWatchPercent?: number;
  textContent: string;
  htmlContent?: string;
  interactiveData?: InteractiveLessonExercise;
  durationMinutes: number;
  sortOrder: number;
  isFreePreview: boolean;
  isPublished: boolean;
  status?: 'draft' | 'published';
  updatedAt?: string;
  resources: LessonResource[];
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  description: string;
  objectives?: string[];
  coverImageUrl?: string;
  estimatedMinutes?: number;
  prerequisiteModuleId?: string;
  completionRule?: 'all_lessons' | 'exam_passed' | 'manual';
  sortOrder: number;
  isPublished: boolean;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  slug: string;
  categoryId: string;
  coverImageUrl: string;
  shortDescription: string;
  fullDescription: string;
  objectives: string[];
  skillsAcquired: string[];
  admissionRequirements: string[];
  targetAudience: string;
  level: CourseLevel;
  durationHours: number;
  durationLabel: string;
  priceNormal: number;
  pricePromo?: number;
  promoStartsAt?: string;
  promoEndsAt?: string;
  registrationFee: number;
  currency: CurrencyCode;
  maxSeats: number;
  startDate: string;
  endDate: string;
  modality: CourseModality;
  instructorId: string;
  certificateAvailable: boolean;
  passingScore: number;
  status: CourseStatus;
  reviewFeedback?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  submittedForReviewAt?: string;
  createdBy?: string;
  isFeatured: boolean;
  isRecommended: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CourseModalityConfig {
  id: string;
  courseId: string;
  modalityCode: CourseModalityCode;
  isEnabled: boolean;
  customPrice?: number;
  maxSeats?: number;
  scheduleSummary?: string;
  venueDetails?: string;
  notes?: string;
}

export interface CourseSession {
  id: string;
  courseId: string;
  title: string;
  code: string;
  modalityCode: CourseModalityCode;
  startDate: string;
  endDate?: string;
  scheduleText: string;
  campusLocation: string;
  roomName?: string;
  maxSeats: number;
  instructorId?: string;
  status: SessionStatus;
  notes?: string;
}

export interface InstructorSessionAssignment {
  id: string;
  instructorId: string;
  sessionId: string;
  roleLabel: string;
  assignedAt: string;
}

export interface InstructorAssignmentLog {
  id: string;
  instructorId: string;
  courseId?: string;
  sessionId?: string;
  action: 'assigned' | 'unassigned' | 'lead_changed';
  actedByEmail?: string;
  notes?: string;
  createdAt: string;
}

export interface Student {
  id: string;
  userId?: string;
  studentCode: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  gender?: 'F' | 'M' | 'Autre';
  phone: string;
  email: string;
  address: string;
  city: string;
  country: string;
  educationLevel: string;
  photoUrl?: string;
  supportingDocName?: string;
  termsAcceptedAt: string;
  status: StudentStatus;
  favorites: string[];
  wishlist: string[];
  isDemo?: boolean;
  createdAt: string;
}

export interface CoursePriceHistory {
  id: string;
  courseId: string;
  previousPriceNormal?: number;
  newPriceNormal: number;
  previousPricePromo?: number;
  newPricePromo?: number;
  previousRegistrationFee?: number;
  newRegistrationFee: number;
  currency: CurrencyCode;
  changedByEmail?: string;
  reason?: string;
  changedAt: string;
}

export interface Enrollment {
  id: string;
  studentId: string;
  courseId: string;
  chosenModality?: CourseModalityCode;
  sessionId?: string;
  status: StudentStatus;
  accessGranted: boolean;
  paymentPlan: 'full' | 'installments' | 'scholarship';
  totalDue: number;
  totalPaid: number;
  discountAmount: number;
  scholarshipAmount: number;
  discountCode?: string;
  priceSnapshotNormal?: number;
  priceSnapshotPromo?: number;
  registrationFeeSnapshot?: number;
  currencySnapshot?: CurrencyCode;
  validatedBy?: string;
  validatedAt?: string;
  enrolledAt: string;
}

export interface InstallmentRecord {
  id: string;
  enrollmentId: string;
  installmentNumber: number;
  amountDue: number;
  amountPaid: number;
  dueDate: string;
  status: 'pending' | 'paid' | 'overdue' | 'waived';
}

export interface LearningEntitlement {
  id: string;
  enrollmentId: string;
  studentId: string;
  courseId: string;
  sessionId?: string;
  modalityCode?: CourseModalityCode;
  isActive: boolean;
  grantedReason?: string;
  grantedAt?: string;
  revokedAt?: string;
}

export interface StudentAttendance {
  id: string;
  sessionId: string;
  courseId: string;
  studentId: string;
  attendanceDate: string;
  status: AttendanceStatus;
  notes?: string;
  recordedBy?: string;
  updatedAt: string;
}

export interface MediaAsset {
  id: string;
  ownerProfileId?: string;
  courseId?: string;
  bucketName: string;
  storagePath: string;
  publicUrl?: string;
  title: string;
  assetType: MediaAssetType;
  mimeType?: string;
  fileSizeBytes?: number;
  durationSeconds?: number;
  createdAt: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  targetAudience: 'all' | 'students' | 'instructors' | 'course' | 'session';
  courseId?: string;
  sessionId?: string;
  expiresAt?: string;
  createdBy?: string;
  isPublished: boolean;
  createdAt: string;
}

export interface PaymentMethodConfig {
  code: PaymentMethodCode;
  name: string;
  instructions: string;
  accountNumber: string;
  isAutomated: boolean;
  isEnabled: boolean;
}

export interface Payment {
  id: string;
  reference: string;
  studentId: string;
  courseId: string;
  enrollmentId: string;
  amount: number;
  currency: CurrencyCode;
  paymentMethodCode: PaymentMethodCode;
  transactionRef: string;
  proofName?: string;
  paymentKind: 'registration' | 'tuition' | 'installment' | 'deposit';
  status: PaymentStatus;
  rejectionReason?: string;
  validatedBy?: string;
  validatedAt?: string;
  paidAt: string;
  isDemo?: boolean;
}

export interface DiscountCode {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  value: number;
  courseId?: string;
  maxUses?: number;
  usesCount: number;
  startsAt?: string;
  endsAt?: string;
  isActive: boolean;
}

export interface Scholarship {
  id: string;
  studentId: string;
  courseId?: string;
  title: string;
  coverageType: 'percentage' | 'fixed' | 'full_exemption';
  coverageValue: number;
  approvedBy: string;
  status: 'active' | 'revoked';
  notes?: string;
  createdAt: string;
}

export interface LessonProgress {
  id: string;
  studentId: string;
  lessonId: string;
  courseId: string;
  isCompleted: boolean;
  lastPositionSeconds: number;
  watchPercent?: number;
  videoDurationSeconds?: number;
  timeSpentMinutes: number;
  personalNotes: string;
  completedAt?: string;
  updatedAt: string;
}

export interface ExamQuestion {
  id: string;
  examId: string;
  questionType: QuestionType;
  prompt: string;
  options: string[];
  correctAnswers: string[];
  explanation?: string;
  points: number;
  sortOrder: number;
}

export interface Exam {
  id: string;
  courseId: string;
  moduleId?: string;
  title: string;
  description: string;
  durationMinutes: number;
  passingScore: number;
  maxAttempts: number;
  availableFrom?: string;
  availableUntil?: string;
  shuffleQuestions?: boolean;
  gradingMode?: 'auto' | 'manual' | 'mixed';
  resultsPublished?: boolean;
  isPublished: boolean;
  questions: ExamQuestion[];
}

export interface ExamAnswerRecord {
  questionId: string;
  response: string[];
  pointsAwarded: number;
  instructorComment?: string;
  isAutoGraded: boolean;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  studentId: string;
  courseId: string;
  attemptNumber: number;
  startedAt: string;
  submittedAt?: string;
  status: 'in_progress' | 'submitted' | 'pending_review' | 'graded';
  answers: ExamAnswerRecord[];
  scoreObtained: number;
  scoreMax: number;
  percentage: number;
  passed: boolean;
  instructorFeedback?: string;
  gradedBy?: string;
  gradedAt?: string;
}

export interface Certificate {
  id: string;
  certificateNumber: string;
  verificationHash: string;
  studentId: string;
  courseId: string;
  studentFullName: string;
  courseTitle: string;
  durationLabel: string;
  finalScore: number;
  issuedAt: string;
  authorizedSignatory: string;
  issuanceMode: 'automatic' | 'manual';
  issuedBy?: string;
  status: 'valid' | 'revoked';
  isDemo?: boolean;
}

export interface PlatformNotification {
  id: string;
  recipientUserId?: string;
  recipientRole?: UserRole | 'all';
  notifType:
    | 'new_enrollment'
    | 'enrollment_validated'
    | 'payment_received'
    | 'payment_validated'
    | 'payment_refused'
    | 'new_course'
    | 'new_lesson'
    | 'exam_available'
    | 'result_published'
    | 'certificate_issued'
    | 'instructor_message'
    | 'announcement';
  title: string;
  body: string;
  channel: 'internal' | 'email' | 'sms' | 'push';
  isRead: boolean;
  linkPath?: string;
  createdAt: string;
}

export interface NotificationTemplate {
  id: string;
  code: string;
  title: string;
  subject: string;
  bodyTemplate: string;
  channel: 'internal' | 'email' | 'sms' | 'push';
  isActive: boolean;
}

export interface Testimonial {
  id: string;
  authorName: string;
  authorRole: string;
  courseTitle: string;
  quote: string;
  outcomeSummary: string;
  status: 'pending' | 'approved' | 'rejected';
  isDemo?: boolean;
  createdAt: string;
}

export interface NewsItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  category: string;
  isPublished: boolean;
  publishedAt: string;
  isDemo?: boolean;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  displayOrder: number;
  isPublished: boolean;
}

export interface PartnerItem {
  id: string;
  name: string;
  sector: string;
  isActive: boolean;
}

export interface SupportMessage {
  id: string;
  senderUserId?: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  replyText?: string;
  repliedBy?: string;
  createdAt: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  subscribedAt: string;
}

export interface AuditLog {
  id: string;
  actorUserId?: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface SecurityEvent {
  id: string;
  userEmail: string;
  eventType:
    | 'login_success'
    | 'login_failed'
    | 'logout'
    | 'account_created'
    | 'role_changed'
    | 'unauthorized_access_attempt'
    | 'mfa_verified'
    | 'account_suspended';
  targetRoute: string;
  details?: string;
  createdAt: string;
}

export interface SiteSettings {
  institutionName: string;
  shortName: string;
  slogan: string;
  heroTitle: string;
  heroSubtitle: string;
  heroBannerText: string;
  aboutText: string;
  address: string;
  mapUrl?: string;
  phone: string;
  secondaryPhone?: string;
  email: string;
  defaultCurrency: CurrencyCode;
  timezone: string;
  language: 'fr';
  socialLinks: {
    facebook?: string;
    linkedin?: string;
    youtube?: string;
    whatsapp?: string;
  };
  legalMentions: string;
  privacyPolicy: string;
  termsOfService: string;
  certificateSignatory: string;
  autoApproveEnrollments: boolean;
  requireMfaForAdmins: boolean;
  newsletterEnabled: boolean;
}

export interface CpaDatabaseState {
  version: number;
  users: UserAccount[];
  roles: RoleConfig[];
  categories: Category[];
  instructors: Instructor[];
  courses: Course[];
  courseModalities: CourseModalityConfig[];
  courseSessions: CourseSession[];
  instructorSessions: InstructorSessionAssignment[];
  instructorAssignmentLogs: InstructorAssignmentLog[];
  priceHistory: CoursePriceHistory[];
  modules: CourseModule[];
  lessons: Lesson[];
  students: Student[];
  enrollments: Enrollment[];
  installments: InstallmentRecord[];
  learningEntitlements: LearningEntitlement[];
  studentAttendance: StudentAttendance[];
  mediaAssets: MediaAsset[];
  paymentMethods: PaymentMethodConfig[];
  payments: Payment[];
  discounts: DiscountCode[];
  scholarships: Scholarship[];
  lessonProgress: LessonProgress[];
  exams: Exam[];
  examAttempts: ExamAttempt[];
  certificates: Certificate[];
  notifications: PlatformNotification[];
  notificationTemplates: NotificationTemplate[];
  announcements: AnnouncementItem[];
  testimonials: Testimonial[];
  news: NewsItem[];
  faqs: FaqItem[];
  partners: PartnerItem[];
  supportMessages: SupportMessage[];
  newsletterSubscribers: NewsletterSubscriber[];
  auditLogs: AuditLog[];
  securityEvents: SecurityEvent[];
  siteSettings: SiteSettings;
}

export type SyncHealthStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface MutationResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
  queuedOffline?: boolean;
}

export type OfflineAllowedActionType = 'lesson_progress_toggle' | 'lesson_notes_update';

export interface PendingOfflineAction {
  clientMutationId: string;
  actionType: OfflineAllowedActionType;
  studentId: string;
  courseId: string;
  lessonId: string;
  completed?: boolean;
  notes?: string;
  clientUpdatedAt: string;
}

export type DiagnosticTableCategory =
  | 'Sécurité & Auth'
  | 'Catalogue & LMS'
  | 'Finances & Certificats'
  | 'Contenu & Audit';

export type DiagnosticRlsState =
  | 'accessible'
  | 'rls_blocked'
  | 'rls_recursion'
  | 'missing_table'
  | 'network_error'
  | 'not_configured';

export interface TableDiagnosticResult {
  table: string;
  label: string;
  category: DiagnosticTableCategory;
  ok: boolean;
  rlsState: DiagnosticRlsState;
  statusCode?: number;
  errorCode?: string;
  errorMessage?: string;
  rowCount?: number;
  latencyMs?: number;
}

export interface StorageDiagnosticResult {
  checked: boolean;
  ok: boolean;
  expectedBuckets: string[];
  accessibleBuckets: string[];
  missingOrInaccessibleBuckets: string[];
  listingRestrictedByPolicy?: boolean;
  errorMessage?: string;
}

export interface SupabaseDiagnosticReport {
  checkedAt: string;
  isConfigured: boolean;
  projectRef: string;
  supabaseUrlHost: string;
  databaseReachable: boolean;
  authSessionActive: boolean;
  authUserId?: string;
  authEmail?: string;
  authenticatedRole: string;
  verifiedProfileFound: boolean;
  verifiedProfileRole?: UserRole | null;
  superAdminCount?: number | null;
  realtimeConnected: boolean;
  storage: StorageDiagnosticResult;
  tables: TableDiagnosticResult[];
  summary: {
    totalTables: number;
    okCount: number;
    errorCount: number;
    rlsBlockedCount: number;
    hasRlsRecursion: boolean;
    hasGrantError: boolean;
    hasMissingTables: boolean;
    overallHealth: 'healthy' | 'degraded' | 'critical' | 'unconfigured';
  };
}
