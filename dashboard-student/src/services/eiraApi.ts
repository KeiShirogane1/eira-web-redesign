/**
 * EIRA Student Portal API & Route Contract Layer
 *
 * Mirrors the live EIRA Supabase REST + RPC endpoints audited on https://eira.erovoutika.ph
 * with built-in request deduplication & TTL caching to eliminate the live portal's
 * 3x duplicate fetches on navigation.
 *
 * When VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are configured, calls can be wired
 * directly to PostgREST without changing any UI components.
 */

export const EIRA_SUPABASE_ENDPOINTS = {
  auth: {
    user: '/auth/v1/user',
  },
  tables: {
    profiles: '/rest/v1/profiles',
    notifications: '/rest/v1/notifications',
    compilerAccessUsers: '/rest/v1/compiler_access_users',
    certifications: '/rest/v1/certifications',
    certificates: '/rest/v1/certificates',
    accessCodes: '/rest/v1/access_codes',
    examSessions: '/rest/v1/exam_sessions',
    classroomMembers: '/rest/v1/classroom_members',
    courseEnrollments: '/rest/v1/course_enrollments',
    courseSummary: '/rest/v1/course_summary',
    enrollmentRequests: '/rest/v1/enrollment_requests_with_details',
    trainingOfferedCourses: '/rest/v1/training_offered_courses',
    trainingAssessments: '/rest/v1/training_assessment_assignments',
    trainingAccessRequests: '/rest/v1/training_assessment_access_requests',
    trainingCoursePayments: '/rest/v1/training_course_payments',
    onlineReviewPayments: '/rest/v1/online_review_course_payments',
    certificationResources: '/rest/v1/certification_resources',
    paymentReceipts: '/rest/v1/payment_receipts',
  },
  rpcs: {
    certificationRequiresAccessCode: '/rest/v1/rpc/certification_requires_access_code',
    certificationQuestionSummary: '/rest/v1/rpc/certification_question_summary',
    getExamResultsHistory: '/rest/v1/rpc/get_exam_results_history',
    checkExamRetakeEligibility: '/rest/v1/rpc/check_exam_retake_eligibility',
    getUserQuizGrades: '/rest/v1/rpc/get_user_quiz_grades',
  },
} as const;

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const queryCache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export async function cachedQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = 30_000
): Promise<T> {
  const now = Date.now();
  const hit = queryCache.get(key) as CacheEntry<T> | undefined;
  if (hit && hit.expiresAt > now) {
    return hit.data;
  }

  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) {
    return pending;
  }

  const run = fetcher()
    .then((data) => {
      queryCache.set(key, { data, expiresAt: Date.now() + ttlMs });
      inflight.delete(key);
      return data;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });

  inflight.set(key, run);
  return run;
}

export function invalidateQuery(prefix?: string): void {
  if (!prefix) {
    queryCache.clear();
    return;
  }
  for (const key of queryCache.keys()) {
    if (key.startsWith(prefix)) {
      queryCache.delete(key);
    }
  }
}

export function formatPHP(amount: number): string {
  if (amount <= 0) return 'Free';
  return `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
