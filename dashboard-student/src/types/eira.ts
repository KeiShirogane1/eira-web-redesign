export type ThemeMode = 'light' | 'dark';

export interface StudentProfile {
  id: string;
  fullName: string;
  email: string;
  role: 'student';
  accountStatus: 'pending_verification' | 'verified';
  school: string;
  joinedAt: string;
}

export interface CoverageArea {
  name: string;
  weight: number;
  summary: string;
}

export interface SampleQuestion {
  id: string;
  prompt: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
}

export interface CertificationItem {
  id: string;
  title: string;
  level: 'Entry Level' | 'Level II';
  track: 'AI & Robotics' | 'AI Fundamentals' | 'Electronics' | 'Automation' | 'Web Development';
  questionsCount: number;
  durationMin: number;
  passingScore: number;
  price: number;
  currency: 'PHP';
  status: 'Active';
  requiresAccessCode: boolean;
  maxAttempts: number;
  about: string;
  examFormat: string;
  whoItsFor: string;
  whatYouGain: string;
  coverage: CoverageArea[];
  resources: { title: string; type: 'PDF Guide' | 'Checklist' | 'Lab Sheet'; size: string }[];
  sampleQuestions: SampleQuestion[];
}

export interface TrainingCourseItem {
  id: string;
  title: string;
  kind: 'training' | 'online_review';
  modulesCount: number;
  price: number;
  currency: 'PHP';
  track: string;
  summary: string;
  durationHours: number;
}

export interface TrainingAssessmentItem {
  id: string;
  title: string;
  questionsCount: number;
  durationMin: number;
  status: 'Active';
  accessState: 'open' | 'restricted' | 'requested' | 'granted';
  provider: string;
  about: string;
  coverage: CoverageArea[];
  sampleQuestions: SampleQuestion[];
}

export type CompetitionSubject = 'Biology' | 'Chemistry' | 'Mathematics' | 'Physics';

export interface CompetitionItem {
  id: string;
  title: string;
  subject: CompetitionSubject;
  category: 'C1' | 'C2' | 'C3' | 'C4' | 'C5';
  gradeBand: string;
  questionsCount: number;
  durationMin: number;
  passingScore: number;
  status: 'Active';
  isAssignedParticipant: boolean;
  maxAttempts: number;
  proctoringNote: string;
  coverage: CoverageArea[];
  sampleQuestions: SampleQuestion[];
}

export interface ClassroomMembership {
  id: string;
  code: string;
  name: string;
  instructor: string;
  term: string;
  joinedAt: string;
  studentsCount: number;
  nextSession: string;
}

export interface CourseCatalogItem {
  id: string;
  title: string;
  category: 'Robotics' | 'Electronics' | 'AI' | 'Review' | 'Automation';
  modulesCount: number;
  lessonsCount: number;
  estimatedHours: number;
  price: number;
  summary: string;
  instructor: string;
}

export interface CourseEnrollment {
  courseId: string;
  enrolledAt: string;
  completedLessons: number;
  totalLessons: number;
  status: 'in_progress' | 'completed';
  lastAccessedAt: string;
}

export interface AccessCodeRecord {
  id: string;
  code: string;
  certificationId: string;
  certificationName: string;
  status: 'active' | 'used';
  issuedAt: string;
}

export interface ExamResultRecord {
  id: string;
  targetId: string;
  targetName: string;
  kind: 'certification' | 'assessment' | 'competition' | 'sample_exam';
  scorePercent: number;
  passed: boolean;
  submittedAt: string;
  durationUsedMin: number;
}

export interface EarnedCertificate {
  id: string;
  verifyCode: string;
  certificationId: string;
  title: string;
  issuedAt: string;
  scorePercent: number;
  holderName: string;
}

export interface NotificationItem {
  id: string;
  category: 'classroom' | 'exam' | 'certificate' | 'system';
  title: string;
  detail: string;
  createdAt: string;
  read: boolean;
  actionPath?: string;
  actionLabel?: string;
}

export type PaymentMethod =
  | 'gcash_app'
  | 'maya_app'
  | 'credit_card'
  | 'online_banking'
  | 'instapay_qr_manual'
  | 'gcash_qr_manual'
  | 'maya_qr_manual'
  | 'bank_manual';

export interface PaymentOrder {
  id: string;
  referenceCode: string;
  courseId: string;
  courseTitle: string;
  amount: number;
  method: PaymentMethod;
  channelUsed: 'qr_gateway' | 'manual_fallback';
  senderName: string;
  transactionRef: string;
  receiptDataUrl: string;
  receiptFileName: string;
  studentName: string;
  studentEmail: string;
  status: 'pending_verification' | 'confirmed' | 'rejected';
  submittedAt: string;
  confirmedAt?: string;
  note?: string;
}

export interface StudentPortalState {
  profile: StudentProfile;
  classrooms: ClassroomMembership[];
  enrollments: CourseEnrollment[];
  accessCodes: AccessCodeRecord[];
  requestedAssessmentIds: string[];
  examResults: ExamResultRecord[];
  certificates: EarnedCertificate[];
  notifications: NotificationItem[];
  activityDates: string[];
  paymentOrders: PaymentOrder[];
}
