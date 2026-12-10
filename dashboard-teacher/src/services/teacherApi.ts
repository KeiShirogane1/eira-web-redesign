/**
 * EIRA Teacher Portal API & Route Contract Layer
 *
 * Mirrors the audited Teacher Supabase REST + RPC endpoints on https://eira.erovoutika.ph
 * with built-in request deduplication & TTL caching to eliminate the live portal's
 * 3x duplicate fetches on dashboard load and route changes.
 */

export const TEACHER_SUPABASE_ENDPOINTS = {
  auth: {
    user: '/auth/v1/user',
  },
  tables: {
    profiles: '/rest/v1/profiles',
    notifications: '/rest/v1/notifications',
    compilerAccessUsers: '/rest/v1/compiler_access_users?role=eq.teacher',
    organizationMembers: '/rest/v1/organization_members',
    certifications: '/rest/v1/certifications',
    certificates: '/rest/v1/certificates',
    trainingOfferedCourses: '/rest/v1/training_offered_courses',
    courseSummary: '/rest/v1/course_summary',
    courseEnrollments: '/rest/v1/course_enrollments',
    trainingCoursePayments: '/rest/v1/training_course_payments',
    onlineReviewPayments: '/rest/v1/online_review_course_payments',
    trainingAssessments: '/rest/v1/training_assessment_assignments?role=eq.teacher',
  },
  rpcs: {
    getTeacherClassroomsWithCounts: '/rest/v1/rpc/get_teacher_classrooms_with_counts',
  },
} as const;

const cache = new Map<string, { data: unknown; expiresAt: number }>();
const inflight = new Map<string, Promise<unknown>>();

export async function cachedTeacherQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = 30_000
): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit.data as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const run = fetcher()
    .then((data) => {
      cache.set(key, { data, expiresAt: Date.now() + ttlMs });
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

export function formatPHP(amount: number): string {
  if (amount <= 0) return 'Free';
  return `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
