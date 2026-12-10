import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import mockUsersRaw from '../data/mockUsers.json';
import { DIRECTORY_ORGANIZATIONS } from '../data/teacherCatalog';
import type {
  LmsContentItem,
  MockTeacherAccount,
  TeacherClassroom,
  TeacherPortalState,
  TeacherProfile,
  ThemeMode,
} from '../types/teacher';

const SESSION_KEY = 'eira_teacher_session_uid_v1';
const CUSTOM_USERS_KEY = 'eira_teacher_custom_users_v1';
const STATE_PREFIX = 'eira_teacher_state_v1_';
const THEME_KEY = 'eira_teacher_theme_v1';
const SHARED_PAYMENTS_KEY = 'eira_shared_payment_orders_v1';

export interface TeacherCheckoutTarget {
  courseId: string;
  courseTitle: string;
  amount: number;
}

export interface TeacherPaymentOrder {
  id: string;
  referenceCode: string;
  courseId: string;
  courseTitle: string;
  amount: number;
  method: string;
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
}

const SEEDED_TEACHERS = mockUsersRaw as MockTeacherAccount[];

interface TeacherContextValue {
  isAuthenticated: boolean;
  availableMockUsers: MockTeacherAccount[];
  state: TeacherPortalState;
  theme: ThemeMode;
  toggleTheme: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
  login: (email: string, password: string) => { ok: boolean; message: string };
  registerMockAccount: (fullName: string, email: string, password: string) => { ok: boolean; message: string };
  logout: () => void;
  joinOrganization: (rawToken: string) => { ok: boolean; message: string };
  createClassroom: (input: { name: string; subject: string; organizationId: string; schedule: string }) => {
    ok: boolean;
    message: string;
  };
  toggleClassroomStatus: (classroomId: string) => void;
  addLmsContent: (input: {
    classroomId: string;
    title: string;
    kind: LmsContentItem['kind'];
  }) => { ok: boolean; message: string };
  toggleLmsStatus: (itemId: string) => void;
  unlockFreeCourse: (courseId: string, title: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateProfileName: (fullName: string) => void;
  resetDemoState: () => void;
  checkoutTarget: TeacherCheckoutTarget | null;
  openCheckout: (target: TeacherCheckoutTarget) => void;
  closeCheckout: () => void;
  paymentOrders: TeacherPaymentOrder[];
  completeInstantPayment: (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: string;
    payerLabel: string;
  }) => TeacherPaymentOrder;
  submitPaymentReceipt: (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: string;
    senderName: string;
    transactionRef: string;
    receiptDataUrl: string;
    receiptFileName: string;
  }) => TeacherPaymentOrder;
  confirmPaymentOrder: (orderId: string) => void;
}

const TeacherContext = createContext<TeacherContextValue | null>(null);

function buildPresetState(user: MockTeacherAccount): TeacherPortalState {
  const profile: TeacherProfile = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: 'teacher',
    accountStatus: user.accountStatus,
    department: user.department,
    joinedAt: user.joinedAt,
  };

  if (user.preset !== 'active') {
    return {
      profile,
      organizations: [],
      classrooms: [],
      lmsItems: [],
      assignedAssessments: [],
      unlockedCourseIds: [],
      certificates: [],
      notifications: [],
    };
  }

  const org1 = { ...DIRECTORY_ORGANIZATIONS['ORG-EIRA-2026'], joinedAt: '2025-09-01T08:00:00.000Z' };
  const org2 = { ...DIRECTORY_ORGANIZATIONS['ORG-TUP-LAB'], joinedAt: '2026-01-12T08:00:00.000Z' };

  return {
    profile,
    organizations: [org1, org2],
    classrooms: [
      {
        id: 'room-1',
        code: 'EIRA-LAB-2026',
        name: 'AI Robotics & Embedded Systems — Section A',
        subject: 'AI & Robotics',
        organizationId: org1.id,
        organizationName: org1.name,
        status: 'active',
        membersCount: 34,
        pendingSubmissions: 5,
        schedule: 'Thu 2:00 PM PHT · Lab Room B',
        createdAt: '2026-10-05',
      },
      {
        id: 'room-2',
        code: 'ABC123',
        name: 'Electronics Fundamentals Cohort',
        subject: 'Electronics',
        organizationId: org1.id,
        organizationName: org1.name,
        status: 'active',
        membersCount: 28,
        pendingSubmissions: 2,
        schedule: 'Sat 9:00 AM PHT · Online Lab',
        createdAt: '2026-10-18',
      },
      {
        id: 'room-3',
        code: 'TUP-MECH-04',
        name: 'Industrial PLC & Automation Lab',
        subject: 'Automation',
        organizationId: org2.id,
        organizationName: org2.name,
        status: 'active',
        membersCount: 24,
        pendingSubmissions: 0,
        schedule: 'Tue 4:00 PM PHT · TUP Robotics Bay',
        createdAt: '2026-11-02',
      },
    ],
    lmsItems: [
      {
        id: 'lms-1',
        classroomId: 'room-1',
        classroomName: 'AI Robotics & Embedded Systems — Section A',
        organizationName: org1.name,
        title: 'Module 01 — PID Line-Following Calibration Lab',
        kind: 'Lab Guide',
        status: 'active',
        updatedAt: '2026-12-07',
      },
      {
        id: 'lms-2',
        classroomId: 'room-1',
        classroomName: 'AI Robotics & Embedded Systems — Section A',
        organizationName: org1.name,
        title: 'Checkpoint Quiz — Sensor Fusion & IR Arrays',
        kind: 'Quiz',
        status: 'active',
        updatedAt: '2026-12-08',
      },
      {
        id: 'lms-3',
        classroomId: 'room-2',
        classroomName: 'Electronics Fundamentals Cohort',
        organizationName: org1.name,
        title: 'Flyback Protection & H-Bridge Driver Schematics',
        kind: 'Slide Deck',
        status: 'active',
        updatedAt: '2026-12-04',
      },
      {
        id: 'lms-4',
        classroomId: 'room-3',
        classroomName: 'Industrial PLC & Automation Lab',
        organizationName: org2.name,
        title: 'Ladder Logic Interlocks & Safety Relays',
        kind: 'Module',
        status: 'draft',
        updatedAt: '2026-12-09',
      },
    ],
    assignedAssessments: [
      {
        id: 'ta-1',
        source: 'training',
        title: 'AI Robotics & Electronics Level II Faculty Assessment',
        category: 'Training Assessment',
        questionsCount: 50,
        durationMin: 60,
        assignedDate: '2026-11-20',
        status: 'Active',
      },
      {
        id: 'tc-1',
        source: 'competition',
        title: 'eROBOLUTION : Physics C5 (Proctor & Coach Review)',
        category: 'Grades 11–12',
        questionsCount: 25,
        durationMin: 60,
        assignedDate: '2026-12-01',
        status: 'Active',
      },
    ],
    unlockedCourseIds: ['tr-ai-robotics-l2'],
    certificates: [
      {
        id: 'tcert-1',
        verifyCode: 'EIRA-2026-FAC-4410',
        title: 'AI Robotics & Electronics Level II',
        provider: 'Erovoutika Certification',
        issuedAt: '2026-04-12',
        expiresAt: '2028-04-12',
        status: 'active',
        scorePercent: 95,
      },
    ],
    notifications: [
      {
        id: 'tn-1',
        category: 'submission',
        title: '5 new lab submissions in Section A',
        detail: 'Students uploaded PID calibration logs for Module 01.',
        createdAt: '2026-12-09T09:15:00.000Z',
        read: false,
        actionPath: '/app/teacher/enrollments',
        actionLabel: 'Review rooms',
      },
      {
        id: 'tn-2',
        category: 'organization',
        title: 'Draft LMS module ready to publish',
        detail: 'Ladder Logic Interlocks & Safety Relays is still in draft in TUP Manila.',
        createdAt: '2026-12-09T06:00:00.000Z',
        read: false,
        actionPath: '/app/teacher/lms',
        actionLabel: 'Open LMS',
      },
    ],
  };
}

function loadCustomUsers(): MockTeacherAccount[] {
  try {
    const raw = localStorage.getItem(CUSTOM_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MockTeacherAccount[]) : [];
  } catch {
    return [];
  }
}

function loadUserState(user: MockTeacherAccount): TeacherPortalState {
  try {
    const raw = localStorage.getItem(`${STATE_PREFIX}${user.id}`);
    if (!raw) return buildPresetState(user);
    const parsed = JSON.parse(raw) as Partial<TeacherPortalState>;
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

export function TeacherProvider({ children }: { children: ReactNode }) {
  const [customUsers, setCustomUsers] = useState<MockTeacherAccount[]>(loadCustomUsers);
  const availableMockUsers = useMemo(() => [...SEEDED_TEACHERS, ...customUsers], [customUsers]);

  const [sessionUserId, setSessionUserId] = useState<string | null>(() => {
    try {
      const allUsers = [...SEEDED_TEACHERS, ...loadCustomUsers()];
      const demoParam = new URLSearchParams(window.location.search).get('demoUser')?.trim().toLowerCase();
      if (demoParam) {
        const matched = allUsers.find((u) => u.email.toLowerCase() === demoParam) ?? SEEDED_TEACHERS[0];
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

  const [state, setState] = useState<TeacherPortalState>(() =>
    activeUser ? loadUserState(activeUser) : buildPresetState(SEEDED_TEACHERS[0])
  );
  const [theme, setTheme] = useState<ThemeMode>(loadTheme);
  const [toast, setToast] = useState<string | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<TeacherCheckoutTarget | null>(null);
  const [paymentOrders, setPaymentOrders] = useState<TeacherPaymentOrder[]>(() => {
    try {
      const raw = localStorage.getItem(SHARED_PAYMENTS_KEY);
      return raw ? (JSON.parse(raw) as TeacherPaymentOrder[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_USERS_KEY, JSON.stringify(customUsers));
    } catch {
      // ignore
    }
  }, [customUsers]);

  useEffect(() => {
    if (!sessionUserId) return;
    try {
      localStorage.setItem(`${STATE_PREFIX}${sessionUserId}`, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [sessionUserId, state]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);
  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const login = (email: string, password: string) => {
    const normalized = email.trim().toLowerCase();
    const user = availableMockUsers.find((u) => u.email.toLowerCase() === normalized);
    if (!user || user.password !== password) {
      return { ok: false, message: 'Invalid email or password. Pick a mock teacher account below.' };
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
      return { ok: false, message: 'Enter your name, valid email, and password (min 6 characters).' };
    }
    if (availableMockUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, message: 'A teacher account with that email already exists.' };
    }
    const nextUser: MockTeacherAccount = {
      id: `tch-custom-${Date.now()}`,
      fullName: cleanName,
      email: cleanEmail,
      password,
      role: 'teacher',
      accountStatus: 'pending_verification',
      department: 'EIRA Partner Faculty',
      joinedAt: new Date().toISOString().slice(0, 10),
      preset: 'fresh',
      label: 'Custom local mock teacher',
    };
    setCustomUsers((prev) => [...prev, nextUser]);
    setSessionUserId(nextUser.id);
    setState(buildPresetState(nextUser));
    try {
      localStorage.setItem(SESSION_KEY, nextUser.id);
    } catch {
      // ignore
    }
    showToast(`Created mock teacher account for ${cleanName}`);
    return { ok: true, message: `Created account for ${cleanName}` };
  };

  const logout = () => {
    setSessionUserId(null);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    showToast('Signed out');
  };

  const joinOrganization = (rawToken: string) => {
    const token = rawToken
      .trim()
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^.*\/join-org\//i, '')
      .replace(/^\/+/, '')
      .toUpperCase();

    if (!token) return { ok: false, message: 'Paste an organization invite URL or token.' };
    const found = DIRECTORY_ORGANIZATIONS[token];
    if (!found) {
      return { ok: false, message: `Token "${token}" not found. Try ORG-EIRA-2026 or ORG-TUP-LAB.` };
    }
    if (state.organizations.some((o) => o.id === found.id)) {
      return { ok: false, message: `Already a member of ${found.name}.` };
    }

    const joined = { ...found, joinedAt: new Date().toISOString() };
    setState((prev) => ({
      ...prev,
      organizations: [joined, ...prev.organizations],
      notifications: [
        {
          id: `tn-${Date.now()}`,
          category: 'organization',
          title: `Joined ${joined.name}`,
          detail: 'You can now create teaching classrooms and publish LMS modules for this organization.',
          createdAt: new Date().toISOString(),
          read: false,
          actionPath: '/app/teacher/enrollments',
          actionLabel: 'Create classroom',
        },
        ...prev.notifications,
      ],
    }));
    showToast(`Joined ${joined.name}`);
    return { ok: true, message: `Joined ${joined.name}` };
  };

  const createClassroom = (input: { name: string; subject: string; organizationId: string; schedule: string }) => {
    const org = state.organizations.find((o) => o.id === input.organizationId);
    if (!org) return { ok: false, message: 'Join an organization first before creating a room.' };
    if (!input.name.trim() || !input.subject.trim()) {
      return { ok: false, message: 'Room name and subject are required.' };
    }

    const code = `EIRA-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const room: TeacherClassroom = {
      id: `room-${Date.now()}`,
      code,
      name: input.name.trim(),
      subject: input.subject.trim(),
      organizationId: org.id,
      organizationName: org.name,
      status: 'active',
      membersCount: 0,
      pendingSubmissions: 0,
      schedule: input.schedule.trim() || 'Schedule TBD',
      createdAt: new Date().toISOString().slice(0, 10),
    };

    setState((prev) => ({
      ...prev,
      classrooms: [room, ...prev.classrooms],
      notifications: [
        {
          id: `tn-${Date.now()}`,
          category: 'classroom',
          title: `Classroom created (${code})`,
          detail: `${room.name} is active under ${org.name}. Share code ${code} with your students.`,
          createdAt: new Date().toISOString(),
          read: false,
          actionPath: '/app/teacher/enrollments',
          actionLabel: 'View classrooms',
        },
        ...prev.notifications,
      ],
    }));
    showToast(`Created room ${room.name} (${code})`);
    return { ok: true, message: `Created ${room.name}` };
  };

  const toggleClassroomStatus = (classroomId: string) => {
    setState((prev) => ({
      ...prev,
      classrooms: prev.classrooms.map((r) =>
        r.id === classroomId ? { ...r, status: r.status === 'active' ? 'archived' : 'active' } : r
      ),
    }));
    showToast('Classroom status updated');
  };

  const addLmsContent = (input: { classroomId: string; title: string; kind: LmsContentItem['kind'] }) => {
    const room = state.classrooms.find((r) => r.id === input.classroomId);
    if (!room) return { ok: false, message: 'Select a valid classroom.' };
    if (!input.title.trim()) return { ok: false, message: 'Enter a content title.' };

    const item: LmsContentItem = {
      id: `lms-${Date.now()}`,
      classroomId: room.id,
      classroomName: room.name,
      organizationName: room.organizationName,
      title: input.title.trim(),
      kind: input.kind,
      status: 'active',
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setState((prev) => ({ ...prev, lmsItems: [item, ...prev.lmsItems] }));
    showToast(`Published "${item.title}"`);
    return { ok: true, message: 'Content published' };
  };

  const toggleLmsStatus = (itemId: string) => {
    setState((prev) => ({
      ...prev,
      lmsItems: prev.lmsItems.map((it) =>
        it.id === itemId ? { ...it, status: it.status === 'active' ? 'draft' : 'active' } : it
      ),
    }));
    showToast('LMS item status updated');
  };

  const unlockFreeCourse = (courseId: string, title: string) => {
    if (state.unlockedCourseIds.includes(courseId)) return;
    setState((prev) => ({ ...prev, unlockedCourseIds: [...prev.unlockedCourseIds, courseId] }));
    showToast(`Unlocked free access to ${title}`);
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
    setState((prev) => ({ ...prev, profile: { ...prev.profile, fullName: trimmed } }));
    showToast('Profile name updated');
  };

  const resetDemoState = () => {
    if (!activeUser) return;
    setState(buildPresetState(activeUser));
    showToast('Workspace reset to default preset');
  };

  const writeSharedOrder = (order: TeacherPaymentOrder) => {
    setPaymentOrders((prev) => {
      const next = [order, ...prev.filter((o) => o.id !== order.id)];
      try {
        localStorage.setItem(SHARED_PAYMENTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const completeInstantPayment = (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: string;
    payerLabel: string;
  }): TeacherPaymentOrder => {
    const now = new Date().toISOString();
    const order: TeacherPaymentOrder = {
      id: `tpay-inst-${Date.now()}`,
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
    setState((prev) => ({
      ...prev,
      unlockedCourseIds: prev.unlockedCourseIds.includes(input.courseId)
        ? prev.unlockedCourseIds
        : [...prev.unlockedCourseIds, input.courseId],
    }));
    showToast(`Payment completed (${order.referenceCode}) — course unlocked!`);
    return order;
  };

  const submitPaymentReceipt = (input: {
    courseId: string;
    courseTitle: string;
    amount: number;
    method: string;
    senderName: string;
    transactionRef: string;
    receiptDataUrl: string;
    receiptFileName: string;
  }): TeacherPaymentOrder => {
    const now = new Date().toISOString();
    const order: TeacherPaymentOrder = {
      id: `tpay-${Date.now()}`,
      referenceCode: `EIRA-PAY-${Math.floor(10000 + Math.random() * 90000)}`,
      courseId: input.courseId,
      courseTitle: input.courseTitle,
      amount: input.amount,
      method: input.method,
      channelUsed: 'manual_fallback',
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
    showToast(`Receipt submitted (${order.referenceCode}) — awaiting Erovoutika confirmation`);
    return order;
  };

  const confirmPaymentOrder = (orderId: string) => {
    const target = paymentOrders.find((o) => o.id === orderId);
    if (!target || target.status === 'confirmed') return;
    const confirmed: TeacherPaymentOrder = {
      ...target,
      status: 'confirmed',
      confirmedAt: new Date().toISOString(),
    };
    writeSharedOrder(confirmed);
    setState((prev) => ({
      ...prev,
      unlockedCourseIds: prev.unlockedCourseIds.includes(target.courseId)
        ? prev.unlockedCourseIds
        : [...prev.unlockedCourseIds, target.courseId],
    }));
    showToast(`Payment confirmed — ${target.courseTitle} unlocked!`);
  };

  const value = useMemo<TeacherContextValue>(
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
      joinOrganization,
      createClassroom,
      toggleClassroomStatus,
      addLmsContent,
      toggleLmsStatus,
      unlockFreeCourse,
      markNotificationRead,
      markAllNotificationsRead,
      updateProfileName,
      resetDemoState,
      checkoutTarget,
      openCheckout: (t) => setCheckoutTarget(t),
      closeCheckout: () => setCheckoutTarget(null),
      paymentOrders,
      completeInstantPayment,
      submitPaymentReceipt,
      confirmPaymentOrder,
    }),
    [activeUser, availableMockUsers, state, theme, toast, checkoutTarget, paymentOrders]
  );

  return <TeacherContext.Provider value={value}>{children}</TeacherContext.Provider>;
}

export function useTeacher() {
  const ctx = useContext(TeacherContext);
  if (!ctx) throw new Error('useTeacher must be used inside TeacherProvider');
  return ctx;
}
