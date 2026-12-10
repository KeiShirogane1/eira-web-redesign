import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import mockUsersRaw from '../data/mockUsers.json';
import {
  COURSE_CATALOG,
  DIRECTORY_CLASSROOMS,
  INITIAL_PORTAL_STATE,
  VALID_ACCESS_CODES,
} from '../data/eiraCatalog';
import type {
  ClassroomMembership,
  ExamResultRecord,
  PaymentMethod,
  PaymentOrder,
  StudentPortalState,
  StudentProfile,
  ThemeMode,
} from '../types/eira';

export interface MockUserAccount extends StudentProfile {
  password: string;
  preset: 'fresh' | 'active';
  label: string;
}

const SESSION_KEY = 'eira_student_session_uid_v1';
const CUSTOM_USERS_KEY = 'eira_student_custom_users_v1';
const STATE_PREFIX = 'eira_student_state_v1_';
const THEME_KEY = 'eira_student_theme_v1';
export const SHARED_PAYMENTS_KEY = 'eira_shared_payment_orders_v1';

export interface CheckoutTarget {
  courseId: string;
  courseTitle: string;
  amount: number;
  catalogCourseId?: string;
}

export const SEEDED_MOCK_USERS: MockUserAccount[] = mockUsersRaw as MockUserAccount[];

interface PortalContextValue {
  isAuthenticated: boolean;
  availableMockUsers: MockUserAccount[];
  state: StudentPortalState;
  theme: ThemeMode;
  toggleTheme: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
  login: (email: string, password: string) => { ok: boolean; message: string };
  registerMockAccount: (fullName: string, email: string, password: string) => { ok: boolean; message: string };
  logout: () => void;
  joinClassroomModalOpen: boolean;
  openJoinClassroom: () => void;
  closeJoinClassroom: () => void;
  joinClassroomByCode: (rawInput: string) => { ok: boolean; message: string; classroom?: ClassroomMembership };
  enrollInCourse: (courseId: string) => { ok: boolean; message: string };
  advanceCourseLesson: (courseId: string) => void;
  redeemAccessCode: (rawCode: string, expectedCertId?: string) => { ok: boolean; message: string };
  requestAssessmentAccess: (assessmentId: string, title: string) => void;
  recordExamAttempt: (attempt: Omit<ExamResultRecord, 'id' | 'submittedAt'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateProfileName: (fullName: string) => void;
  resetDemoState: () => void;
  checkoutTarget: CheckoutTarget | null;
  openCheckout: (target: CheckoutTarget) => void;
  closeCheckout: () => void;
  submitPaymentReceipt: (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: PaymentMethod;
    channelUsed: 'qr_gateway' | 'manual_fallback';
    senderName: string;
    transactionRef: string;
    receiptDataUrl: string;
    receiptFileName: string;
  }) => PaymentOrder;
  completeInstantPayment: (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: PaymentMethod;
    payerLabel: string;
  }) => PaymentOrder;
  confirmPaymentOrder: (orderId: string) => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function buildPresetState(user: MockUserAccount): StudentPortalState {
  const baseProfile: StudentProfile = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: 'student',
    accountStatus: user.accountStatus,
    school: user.school,
    joinedAt: user.joinedAt,
  };

  if (user.preset !== 'active') {
    return {
      ...INITIAL_PORTAL_STATE,
      profile: baseProfile,
    };
  }

  return {
    profile: baseProfile,
    classrooms: [
      {
        ...DIRECTORY_CLASSROOMS['EIRA-LAB-2026'],
        joinedAt: '2026-11-10T08:00:00.000Z',
      },
    ],
    enrollments: [
      {
        courseId: 'cat-ai-robotics-l2',
        enrolledAt: '2026-11-12T09:00:00.000Z',
        completedLessons: 24,
        totalLessons: 39,
        status: 'in_progress',
        lastAccessedAt: new Date().toISOString(),
      },
      {
        courseId: 'cat-electronics-foundations',
        enrolledAt: '2026-10-20T09:00:00.000Z',
        completedLessons: 20,
        totalLessons: 20,
        status: 'completed',
        lastAccessedAt: '2026-11-28T10:30:00.000Z',
      },
    ],
    accessCodes: [
      {
        id: 'code-seeded-1',
        code: 'EIRA-CERT-2026',
        certificationId: 'cert-ai-robotics-electronics-l2',
        certificationName: 'AI Robotics & Electronics Level II',
        status: 'active',
        issuedAt: '2026-12-01T07:00:00.000Z',
      },
    ],
    requestedAssessmentIds: ['assess-comptia-ai'],
    examResults: [
      {
        id: 'res-seeded-1',
        targetId: 'cert-electronics-fundamentals-entry',
        targetName: 'Electronics Fundamentals Entry Level',
        kind: 'certification',
        scorePercent: 88,
        passed: true,
        submittedAt: '2026-11-29T06:15:00.000Z',
        durationUsedMin: 44,
      },
      {
        id: 'res-seeded-2',
        targetId: 'cert-ai-robotics-electronics-l2',
        targetName: 'AI Robotics & Electronics Level II',
        kind: 'sample_exam',
        scorePercent: 100,
        passed: true,
        submittedAt: '2026-12-08T04:20:00.000Z',
        durationUsedMin: 3,
      },
    ],
    certificates: [
      {
        id: 'cert-earned-001',
        verifyCode: 'EIRA-2026-ELC-8841',
        certificationId: 'cert-electronics-fundamentals-entry',
        title: 'Electronics Fundamentals Entry Level',
        issuedAt: '2026-11-29',
        scorePercent: 88,
        holderName: user.fullName,
      },
    ],
    notifications: [
      {
        id: 'notif-seeded-1',
        category: 'certificate',
        title: 'Certificate issued — Electronics Fundamentals Entry Level',
        detail: 'Score: 88%. Your QR-verifiable credential (EIRA-2026-ELC-8841) is ready in My Certificates.',
        createdAt: '2026-11-29T06:20:00.000Z',
        read: false,
        actionPath: '/app/student/certificates',
        actionLabel: 'View certificate',
      },
      {
        id: 'notif-seeded-2',
        category: 'classroom',
        title: 'Upcoming lab session — Section A',
        detail: 'Engr. Marco Villanueva scheduled PID tuning calibration for Thu 2:00 PM PHT.',
        createdAt: '2026-12-09T02:00:00.000Z',
        read: false,
        actionPath: '/app/student/classroom',
        actionLabel: 'Open classroom',
      },
    ],
    activityDates: [
      daysAgoIso(0),
      daysAgoIso(1),
      daysAgoIso(3),
      daysAgoIso(5),
      daysAgoIso(7),
      daysAgoIso(10),
      daysAgoIso(14),
      daysAgoIso(18),
    ],
    paymentOrders: [],
  };
}

function loadCustomUsers(): MockUserAccount[] {
  try {
    const raw = localStorage.getItem(CUSTOM_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MockUserAccount[]) : [];
  } catch {
    return [];
  }
}

function loadUserState(user: MockUserAccount): StudentPortalState {
  try {
    const raw = localStorage.getItem(`${STATE_PREFIX}${user.id}`);
    if (!raw) return buildPresetState(user);
    const parsed = JSON.parse(raw) as Partial<StudentPortalState>;
    const fallback = buildPresetState(user);
    return {
      ...fallback,
      ...parsed,
      profile: { ...fallback.profile, ...(parsed.profile ?? {}) },
    };
  } catch {
    return buildPresetState(user);
  }
}

function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export function PortalProvider({ children }: { children: ReactNode }) {
  const [customUsers, setCustomUsers] = useState<MockUserAccount[]>(loadCustomUsers);
  const availableMockUsers = useMemo(() => [...SEEDED_MOCK_USERS, ...customUsers], [customUsers]);

  const [sessionUserId, setSessionUserId] = useState<string | null>(() => {
    try {
      const allUsers = [...SEEDED_MOCK_USERS, ...loadCustomUsers()];
      const demoParam = new URLSearchParams(window.location.search).get('demoUser')?.trim().toLowerCase();
      if (demoParam) {
        const matched = allUsers.find((u) => u.email.toLowerCase() === demoParam) ?? SEEDED_MOCK_USERS[0];
        localStorage.setItem(SESSION_KEY, matched.id);
        const cleanUrl = `${window.location.pathname}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
        return matched.id;
      }
      const saved = localStorage.getItem(SESSION_KEY);
      if (saved && allUsers.some((u) => u.id === saved)) {
        return saved;
      }
    } catch {
      // ignore
    }
    return null;
  });

  const activeUser = useMemo(
    () => availableMockUsers.find((u) => u.id === sessionUserId) ?? null,
    [availableMockUsers, sessionUserId]
  );

  const [state, setState] = useState<StudentPortalState>(() =>
    activeUser ? loadUserState(activeUser) : INITIAL_PORTAL_STATE
  );
  const [theme, setTheme] = useState<ThemeMode>(loadTheme);
  const [toast, setToast] = useState<string | null>(null);
  const [joinClassroomModalOpen, setJoinClassroomModalOpen] = useState(false);
  const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);

  // Sync theme
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Persist custom mock users
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_USERS_KEY, JSON.stringify(customUsers));
    } catch {
      // ignore
    }
  }, [customUsers]);

  // Persist active user's portal state
  useEffect(() => {
    if (!sessionUserId) return;
    try {
      localStorage.setItem(`${STATE_PREFIX}${sessionUserId}`, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [sessionUserId, state]);

  // Listen for cross-tab manual confirmations from Teacher/Verifier portal on same origin (GitHub Pages)
  useEffect(() => {
    const syncSharedOrders = () => {
      try {
        const raw = localStorage.getItem(SHARED_PAYMENTS_KEY);
        if (!raw) return;
        const shared = JSON.parse(raw) as PaymentOrder[];
        if (!Array.isArray(shared)) return;

        setState((prev) => {
          let changed = false;
          const nextOrders = prev.paymentOrders.map((localOrder) => {
            const match = shared.find((s) => s.id === localOrder.id);
            if (match && match.status !== localOrder.status) {
              changed = true;
              return match;
            }
            return localOrder;
          });
          if (!changed) return prev;

          const newlyConfirmed = nextOrders.filter(
            (o) =>
              o.status === 'confirmed' &&
              prev.paymentOrders.some((p) => p.id === o.id && p.status !== 'confirmed')
          );

          let nextEnrollments = [...prev.enrollments];
          let nextNotifs = [...prev.notifications];
          for (const ord of newlyConfirmed) {
            const catCourse =
              COURSE_CATALOG.find((c) => c.id === ord.courseId) ??
              COURSE_CATALOG.find((c) => c.title.toLowerCase() === ord.courseTitle.toLowerCase());
            const enrollId = catCourse?.id ?? ord.courseId;
            if (!nextEnrollments.some((e) => e.courseId === enrollId)) {
              const now = new Date().toISOString();
              nextEnrollments = [
                {
                  courseId: enrollId,
                  enrolledAt: now,
                  completedLessons: 1,
                  totalLessons: catCourse?.lessonsCount ?? 12,
                  status: 'in_progress',
                  lastAccessedAt: now,
                },
                ...nextEnrollments,
              ];
            }
            nextNotifs = [
              {
                id: `notif-pay-conf-${ord.id}`,
                category: 'classroom',
                title: `Payment confirmed — ${ord.courseTitle}`,
                detail: `Receipt ${ord.referenceCode} verified by Erovoutika. Course access is now unlocked.`,
                createdAt: new Date().toISOString(),
                read: false,
                actionPath: '/app/student/classroom',
                actionLabel: 'Open course',
              },
              ...nextNotifs,
            ];
          }

          return {
            ...prev,
            paymentOrders: nextOrders,
            enrollments: nextEnrollments,
            notifications: nextNotifs,
          };
        });
      } catch {
        // ignore
      }
    };

    window.addEventListener('storage', syncSharedOrders);
    return () => window.removeEventListener('storage', syncSharedOrders);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);
  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const login = (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const user = availableMockUsers.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!user || user.password !== password) {
      return { ok: false, message: 'Invalid email or password. Use one of the mock JSON accounts below.' };
    }
    setSessionUserId(user.id);
    setState(loadUserState(user));
    try {
      localStorage.setItem(SESSION_KEY, user.id);
    } catch {
      // ignore
    }
    showToast(`Signed in as ${user.fullName}`);
    return { ok: true, message: `Signed in as ${user.fullName}` };
  };

  const registerMockAccount = (fullName: string, email: string, password: string) => {
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName || !cleanEmail || password.length < 6) {
      return { ok: false, message: 'Enter your name, a valid email, and a password (min 6 characters).' };
    }
    if (availableMockUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, message: 'An account with this email already exists in the mock directory.' };
    }

    const newUser: MockUserAccount = {
      id: `stu-custom-${Date.now()}`,
      fullName: cleanName,
      email: cleanEmail,
      password,
      role: 'student',
      accountStatus: 'pending_verification',
      school: 'Erovoutika International Academy',
      joinedAt: todayIsoDate(),
      preset: 'fresh',
      label: 'Custom local mock account',
    };

    setCustomUsers((prev) => [...prev, newUser]);
    setSessionUserId(newUser.id);
    setState(buildPresetState(newUser));
    try {
      localStorage.setItem(SESSION_KEY, newUser.id);
    } catch {
      // ignore
    }
    showToast(`Created mock account for ${cleanName}`);
    return { ok: true, message: `Account created for ${cleanName}` };
  };

  const logout = () => {
    setSessionUserId(null);
    setJoinClassroomModalOpen(false);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    showToast('Signed out');
  };

  const joinClassroomByCode = (rawInput: string) => {
    const cleaned = rawInput
      .trim()
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/app\/join-classroom\//i, '')
      .replace(/^\/+/, '')
      .toUpperCase();

    if (!cleaned) {
      return { ok: false, message: 'Enter a classroom invite code or link.' };
    }

    const match = DIRECTORY_CLASSROOMS[cleaned];
    if (!match) {
      return {
        ok: false,
        message: `Classroom "${cleaned}" was not found. Try EIRA-LAB-2026 or ABC123.`,
      };
    }

    if (state.classrooms.some((c) => c.code === match.code)) {
      return { ok: false, message: `Already enrolled in ${match.name}.` };
    }

    const joined: ClassroomMembership = { ...match, joinedAt: new Date().toISOString() };
    const today = todayIsoDate();

    setState((prev) => ({
      ...prev,
      classrooms: [joined, ...prev.classrooms],
      activityDates: prev.activityDates.includes(today) ? prev.activityDates : [...prev.activityDates, today],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          category: 'classroom',
          title: `Joined ${joined.name}`,
          detail: `Instructor: ${joined.instructor}. Next session: ${joined.nextSession}.`,
          createdAt: new Date().toISOString(),
          read: false,
          actionPath: '/app/student/classroom',
          actionLabel: 'Open classroom',
        },
        ...prev.notifications,
      ],
    }));

    showToast(`Joined ${joined.name}`);
    return { ok: true, message: `Joined ${joined.name}`, classroom: joined };
  };

  const enrollInCourse = (courseId: string) => {
    const course = COURSE_CATALOG.find((c) => c.id === courseId);
    if (!course) return { ok: false, message: 'Course not found.' };
    if (state.enrollments.some((e) => e.courseId === courseId)) {
      return { ok: false, message: `Already enrolled in ${course.title}.` };
    }

    const now = new Date().toISOString();
    const today = todayIsoDate();

    setState((prev) => ({
      ...prev,
      enrollments: [
        {
          courseId,
          enrolledAt: now,
          completedLessons: 1,
          totalLessons: course.lessonsCount,
          status: 'in_progress',
          lastAccessedAt: now,
        },
        ...prev.enrollments,
      ],
      activityDates: prev.activityDates.includes(today) ? prev.activityDates : [...prev.activityDates, today],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          category: 'classroom',
          title: `Enrolled in ${course.title}`,
          detail: `${course.modulesCount} modules (${course.lessonsCount} lessons) unlocked in your workspace.`,
          createdAt: now,
          read: false,
          actionPath: '/app/student/classroom',
          actionLabel: 'Continue learning',
        },
        ...prev.notifications,
      ],
    }));

    showToast(`Enrolled in ${course.title}`);
    return { ok: true, message: `Enrolled in ${course.title}` };
  };

  const advanceCourseLesson = (courseId: string) => {
    const today = todayIsoDate();
    setState((prev) => ({
      ...prev,
      activityDates: prev.activityDates.includes(today) ? prev.activityDates : [...prev.activityDates, today],
      enrollments: prev.enrollments.map((enr) => {
        if (enr.courseId !== courseId) return enr;
        const nextCount = Math.min(enr.totalLessons, enr.completedLessons + 1);
        return {
          ...enr,
          completedLessons: nextCount,
          status: nextCount >= enr.totalLessons ? 'completed' : 'in_progress',
          lastAccessedAt: new Date().toISOString(),
        };
      }),
    }));
    showToast('Lesson progress saved');
  };

  const redeemAccessCode = (rawCode: string, expectedCertId?: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) return { ok: false, message: 'Enter an access code to continue.' };
    const found = VALID_ACCESS_CODES[code];
    if (!found) {
      return { ok: false, message: 'Access code not recognized. Try EIRA-CERT-2026 or EIRA-AI-2026.' };
    }
    if (expectedCertId && found.certificationId !== expectedCertId) {
      return { ok: false, message: `Code ${code} is assigned to ${found.certificationName}.` };
    }
    if (state.accessCodes.some((a) => a.code === code)) {
      return { ok: false, message: `Code ${code} is already saved to your account.` };
    }

    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      accessCodes: [
        {
          id: `code-${Date.now()}`,
          code,
          certificationId: found.certificationId,
          certificationName: found.certificationName,
          status: 'active',
          issuedAt: now,
        },
        ...prev.accessCodes,
      ],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          category: 'exam',
          title: `Access code activated (${code})`,
          detail: `Exam seat unlocked for ${found.certificationName}.`,
          createdAt: now,
          read: false,
          actionPath: `/preview/certification/${found.certificationId}`,
          actionLabel: 'Open exam',
        },
        ...prev.notifications,
      ],
    }));

    showToast(`Access code ${code} activated`);
    return { ok: true, message: `Access code ${code} activated for ${found.certificationName}.` };
  };

  const requestAssessmentAccess = (assessmentId: string, title: string) => {
    if (state.requestedAssessmentIds.includes(assessmentId)) {
      showToast('Access request already pending');
      return;
    }
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      requestedAssessmentIds: [...prev.requestedAssessmentIds, assessmentId],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          category: 'exam',
          title: 'Assessment access requested',
          detail: `Your request for "${title}" has been queued for EIRA administrator approval.`,
          createdAt: now,
          read: false,
          actionPath: '/app/student/training-assessment',
          actionLabel: 'View training',
        },
        ...prev.notifications,
      ],
    }));
    showToast(`Requested access for ${title}`);
  };

  const recordExamAttempt = (attempt: Omit<ExamResultRecord, 'id' | 'submittedAt'>) => {
    const now = new Date().toISOString();
    const today = todayIsoDate();
    const record: ExamResultRecord = {
      ...attempt,
      id: `res-${Date.now()}`,
      submittedAt: now,
    };

    setState((prev) => ({
      ...prev,
      examResults: [record, ...prev.examResults],
      activityDates: prev.activityDates.includes(today) ? prev.activityDates : [...prev.activityDates, today],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          category: 'exam',
          title: `Sample exam graded — ${attempt.scorePercent}%`,
          detail: `${attempt.targetName} (${attempt.passed ? 'Passed benchmark' : 'Below passing benchmark'}).`,
          createdAt: now,
          read: false,
          actionPath: '/app/learn/grades',
          actionLabel: 'View grades',
        },
        ...prev.notifications,
      ],
    }));
  };

  const markNotificationRead = (id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  };

  const markAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    showToast('All notifications marked as read');
  };

  const updateProfileName = (fullName: string) => {
    const trimmed = fullName.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, fullName: trimmed },
    }));
    showToast('Profile name updated');
  };

  const resetDemoState = () => {
    if (!activeUser) return;
    setState(buildPresetState(activeUser));
    showToast('Workspace reset to default preset');
  };

  const writeSharedOrder = (order: PaymentOrder) => {
    try {
      const raw = localStorage.getItem(SHARED_PAYMENTS_KEY);
      const list: PaymentOrder[] = raw ? (JSON.parse(raw) as PaymentOrder[]) : [];
      const next = [order, ...list.filter((o) => o.id !== order.id)];
      localStorage.setItem(SHARED_PAYMENTS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const submitPaymentReceipt = (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: PaymentMethod;
    channelUsed: 'qr_gateway' | 'manual_fallback';
    senderName: string;
    transactionRef: string;
    receiptDataUrl: string;
    receiptFileName: string;
  }): PaymentOrder => {
    const now = new Date().toISOString();
    const order: PaymentOrder = {
      id: `pay-${Date.now()}`,
      referenceCode: `EIRA-PAY-${Math.floor(10000 + Math.random() * 90000)}`,
      courseId: input.courseId,
      courseTitle: input.courseTitle,
      amount: input.amount,
      method: input.method,
      channelUsed: input.channelUsed,
      senderName: input.senderName.trim(),
      transactionRef: input.transactionRef.trim(),
      receiptDataUrl: input.receiptDataUrl,
      receiptFileName: input.receiptFileName,
      studentName: state.profile.fullName,
      studentEmail: state.profile.email,
      status: 'pending_verification',
      submittedAt: now,
    };

    writeSharedOrder(order);

    setState((prev) => ({
      ...prev,
      paymentOrders: [order, ...prev.paymentOrders],
      notifications: [
        {
          id: `notif-pay-sub-${order.id}`,
          category: 'system',
          title: `Payment receipt submitted (${order.referenceCode})`,
          detail: `Waiting for Erovoutika manual confirmation for ${order.courseTitle}.`,
          createdAt: now,
          read: false,
          actionPath: '/app/student/training-assessment',
          actionLabel: 'View status',
        },
        ...prev.notifications,
      ],
    }));

    showToast(`Receipt submitted (${order.referenceCode}) — awaiting Erovoutika confirmation`);
    return order;
  };

  const completeInstantPayment = (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: PaymentMethod;
    payerLabel: string;
  }): PaymentOrder => {
    const now = new Date().toISOString();
    const today = todayIsoDate();
    const order: PaymentOrder = {
      id: `pay-inst-${Date.now()}`,
      referenceCode: `EIRA-INST-${Math.floor(10000 + Math.random() * 90000)}`,
      courseId: input.courseId,
      courseTitle: input.courseTitle,
      amount: input.amount,
      method: input.method,
      channelUsed: 'qr_gateway',
      senderName: input.payerLabel,
      transactionRef: `INST-${Math.floor(100000000 + Math.random() * 900000000)}`,
      receiptDataUrl: '',
      receiptFileName: 'instant-gateway-receipt',
      studentName: state.profile.fullName,
      studentEmail: state.profile.email,
      status: 'confirmed',
      submittedAt: now,
      confirmedAt: now,
    };

    writeSharedOrder(order);

    const catCourse =
      COURSE_CATALOG.find((c) => c.id === input.courseId) ??
      COURSE_CATALOG.find((c) => c.title.toLowerCase() === input.courseTitle.toLowerCase());
    const enrollId = catCourse?.id ?? input.courseId;

    setState((prev) => {
      const alreadyEnrolled = prev.enrollments.some((e) => e.courseId === enrollId);
      return {
        ...prev,
        paymentOrders: [order, ...prev.paymentOrders],
        enrollments: alreadyEnrolled
          ? prev.enrollments
          : [
              {
                courseId: enrollId,
                enrolledAt: now,
                completedLessons: 1,
                totalLessons: catCourse?.lessonsCount ?? 12,
                status: 'in_progress',
                lastAccessedAt: now,
              },
              ...prev.enrollments,
            ],
        activityDates: prev.activityDates.includes(today) ? prev.activityDates : [...prev.activityDates, today],
        notifications: [
          {
            id: `notif-inst-${order.id}`,
            category: 'classroom',
            title: `Payment confirmed — ${input.courseTitle}`,
            detail: `Instant payment (${order.referenceCode}) completed. Course access is now unlocked.`,
            createdAt: now,
            read: false,
            actionPath: '/app/student/classroom',
            actionLabel: 'Open course',
          },
          ...prev.notifications,
        ],
      };
    });

    showToast(`Payment completed (${order.referenceCode}) — course unlocked!`);
    return order;
  };

  const confirmPaymentOrder = (orderId: string) => {
    const now = new Date().toISOString();
    const today = todayIsoDate();
    const target = state.paymentOrders.find((o) => o.id === orderId);
    if (!target || target.status === 'confirmed') return;

    const confirmedOrder: PaymentOrder = {
      ...target,
      status: 'confirmed',
      confirmedAt: now,
    };
    writeSharedOrder(confirmedOrder);

    const catCourse =
      COURSE_CATALOG.find((c) => c.id === target.courseId) ??
      COURSE_CATALOG.find((c) => c.title.toLowerCase() === target.courseTitle.toLowerCase());
    const enrollId = catCourse?.id ?? target.courseId;

    setState((prev) => {
      const alreadyEnrolled = prev.enrollments.some((e) => e.courseId === enrollId);
      return {
        ...prev,
        paymentOrders: prev.paymentOrders.map((o) => (o.id === orderId ? confirmedOrder : o)),
        enrollments: alreadyEnrolled
          ? prev.enrollments
          : [
              {
                courseId: enrollId,
                enrolledAt: now,
                completedLessons: 1,
                totalLessons: catCourse?.lessonsCount ?? 12,
                status: 'in_progress',
                lastAccessedAt: now,
              },
              ...prev.enrollments,
            ],
        activityDates: prev.activityDates.includes(today) ? prev.activityDates : [...prev.activityDates, today],
        notifications: [
          {
            id: `notif-pay-ok-${orderId}`,
            category: 'classroom',
            title: `Payment confirmed — ${target.courseTitle}`,
            detail: `Reference ${target.referenceCode} verified by Erovoutika. You are now enrolled.`,
            createdAt: now,
            read: false,
            actionPath: '/app/student/classroom',
            actionLabel: 'Open course',
          },
          ...prev.notifications,
        ],
      };
    });

    showToast(`Payment confirmed — ${target.courseTitle} unlocked!`);
  };

  const value = useMemo<PortalContextValue>(
    () => ({
      isAuthenticated: Boolean(activeUser),
      availableMockUsers,
      state,
      theme,
      toggleTheme,
      toast,
      showToast,
      login,
      registerMockAccount,
      logout,
      joinClassroomModalOpen,
      openJoinClassroom: () => setJoinClassroomModalOpen(true),
      closeJoinClassroom: () => setJoinClassroomModalOpen(false),
      joinClassroomByCode,
      enrollInCourse,
      advanceCourseLesson,
      redeemAccessCode,
      requestAssessmentAccess,
      recordExamAttempt,
      markNotificationRead,
      markAllNotificationsRead,
      updateProfileName,
      resetDemoState,
      checkoutTarget,
      openCheckout: (target) => setCheckoutTarget(target),
      closeCheckout: () => setCheckoutTarget(null),
      submitPaymentReceipt,
      completeInstantPayment,
      confirmPaymentOrder,
    }),
    [activeUser, availableMockUsers, state, theme, toast, joinClassroomModalOpen, checkoutTarget]
  );

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used inside PortalProvider');
  return ctx;
}
