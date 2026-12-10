export type ThemeMode = 'light' | 'dark';

export interface TeacherProfile {
  id: string;
  fullName: string;
  email: string;
  role: 'teacher';
  accountStatus: 'pending_verification' | 'verified';
  department: string;
  joinedAt: string;
}

export interface MockTeacherAccount extends TeacherProfile {
  password: string;
  preset: 'fresh' | 'active';
  label: string;
}

export interface OrganizationRecord {
  id: string;
  token: string;
  name: string;
  region: string;
  roleLabel: string;
  joinedAt: string;
}

export interface TeacherClassroom {
  id: string;
  code: string;
  name: string;
  subject: string;
  organizationId: string;
  organizationName: string;
  status: 'active' | 'archived';
  membersCount: number;
  pendingSubmissions: number;
  schedule: string;
  createdAt: string;
}

export interface LmsContentItem {
  id: string;
  classroomId: string;
  classroomName: string;
  organizationName: string;
  title: string;
  kind: 'Lab Guide' | 'Module' | 'Quiz' | 'Slide Deck';
  status: 'active' | 'draft';
  updatedAt: string;
}

export interface CertificationItem {
  id: string;
  title: string;
  provider: string;
  level: 'Beginner' | 'Intermediate';
  track: 'AI & Robotics' | 'AI Fundamentals' | 'Electronics' | 'Automation' | 'Web Development';
  questionsCount: number;
  durationMin: number;
  passingScore: number;
  price: number;
  maxAttempts: number;
  validMonths: number;
  proctoringRequired: boolean;
  rules: string[];
  about: string;
}

export interface TrainingCourseItem {
  id: string;
  title: string;
  kind: 'training' | 'online_review';
  modulesCount: number;
  price: number;
  track: string;
  summary: string;
}

export interface AssignedAssessment {
  id: string;
  source: 'training' | 'competition';
  title: string;
  category: string;
  questionsCount: number;
  durationMin: number;
  assignedDate: string;
  status: 'Active';
}

export interface EarnedCertificate {
  id: string;
  verifyCode: string;
  title: string;
  provider: string;
  issuedAt: string;
  expiresAt: string;
  status: 'active' | 'expiring_soon';
  scorePercent: number;
}

export interface TeacherNotification {
  id: string;
  category: 'classroom' | 'organization' | 'submission' | 'system';
  title: string;
  detail: string;
  createdAt: string;
  read: boolean;
  actionPath?: string;
  actionLabel?: string;
}

export interface TeacherPortalState {
  profile: TeacherProfile;
  organizations: OrganizationRecord[];
  classrooms: TeacherClassroom[];
  lmsItems: LmsContentItem[];
  assignedAssessments: AssignedAssessment[];
  unlockedCourseIds: string[];
  certificates: EarnedCertificate[];
  notifications: TeacherNotification[];
}
