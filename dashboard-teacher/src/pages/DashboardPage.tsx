import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, Layers, School, Users } from 'lucide-react';
import { useTeacher } from '../context/TeacherContext';

export function DashboardPage() {
  const { state } = useTeacher();

  const activeRooms = state.classrooms.filter((r) => r.status === 'active').length;
  const totalMembers = state.classrooms.reduce((sum, r) => sum + r.membersCount, 0);
  const totalPendingSubmissions = state.classrooms.reduce((sum, r) => sum + r.pendingSubmissions, 0);
  const draftLmsCount = state.lmsItems.filter((i) => i.status === 'draft').length;

  const kpis = [
    {
      label: 'Assigned organizations',
      value: String(state.organizations.length),
      meta: state.organizations.length === 0 ? 'Join via invite token' : 'Active faculty access',
      icon: Building2,
      to: '/app/teacher/organization',
    },
    {
      label: 'Teaching classrooms',
      value: String(state.classrooms.length),
      meta: `${activeRooms} active`,
      icon: School,
      to: '/app/teacher/enrollments',
    },
    {
      label: 'Total students',
      value: String(totalMembers),
      meta: totalPendingSubmissions > 0 ? `${totalPendingSubmissions} pending review` : 'Across all rooms',
      icon: Users,
      to: '/app/teacher/enrollments',
    },
    {
      label: 'LMS content items',
      value: String(state.lmsItems.length),
      meta: draftLmsCount > 0 ? `${draftLmsCount} draft${draftLmsCount === 1 ? '' : 's'}` : 'All published',
      icon: Layers,
      to: '/app/teacher/lms',
    },
  ];

  // Honest action queue: never fabricate "4 items awaiting action" when orgs/classrooms are empty
  const actionItems: { title: string; detail: string; to: string; cta: string; urgent?: boolean }[] = [];
  if (state.organizations.length === 0) {
    actionItems.push({
      title: 'Join an organization',
      detail: 'Connect to your school or EIRA lab using an invite token (demo: ORG-EIRA-2026).',
      to: '/app/teacher/organization',
      cta: 'Join org',
      urgent: true,
    });
  }
  if (state.organizations.length > 0 && state.classrooms.length === 0) {
    actionItems.push({
      title: 'Create your first classroom',
      detail: 'Set up a room and share the generated invite code with your students.',
      to: '/app/teacher/enrollments',
      cta: 'Create room',
      urgent: true,
    });
  }
  if (totalPendingSubmissions > 0) {
    actionItems.push({
      title: `Review ${totalPendingSubmissions} pending student submissions`,
      detail: 'Students uploaded new lab logs across your active teaching rooms.',
      to: '/app/teacher/enrollments',
      cta: 'Open rooms',
      urgent: true,
    });
  }
  if (draftLmsCount > 0) {
    actionItems.push({
      title: `Publish ${draftLmsCount} draft LMS module${draftLmsCount === 1 ? '' : 's'}`,
      detail: 'Draft materials are hidden from enrolled students until published.',
      to: '/app/teacher/lms',
      cta: 'Open LMS',
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)] sm:text-[28px]">
            Welcome back, {state.profile.fullName}
          </h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Manage your assigned organizations, teaching classrooms, LMS materials, and student rosters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/app/teacher/organization"
            className="rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
          >
            Organization
          </Link>
          <Link
            to="/app/teacher/lms"
            className="rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
          >
            Open LMS
          </Link>
        </div>
      </div>

      {/* Unified 4-Column Architectural KPI Ledger */}
      <section
        aria-label="Teacher overview metrics"
        className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              to={kpi.to}
              className="block px-3.5 py-3.5 transition-colors odd:border-r odd:border-[var(--eira-hairline)] hover:bg-[var(--eira-raised)]/45 sm:px-5 sm:py-4 sm:odd:border-r-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-[var(--eira-ink-muted)] sm:text-xs">{kpi.label}</span>
                <Icon className="h-4 w-4 shrink-0 text-[var(--eira-blue)]" />
              </div>
              <p className="tabular-nums mt-2 font-display text-2xl font-semibold text-[var(--eira-ink)] sm:text-3xl">
                {kpi.value}
              </p>
              <p className="mt-1 text-[11px] text-[var(--eira-ink-muted)] sm:text-[11.5px]">{kpi.meta}</p>
            </Link>
          );
        })}
      </section>

      {/* Monitor Sequence: 8 / 4 Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Teaching Classrooms */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-5 py-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">
                  Teaching classrooms
                </h2>
                <p className="text-xs text-[var(--eira-ink-muted)]">Active cohorts and invite codes</p>
              </div>
              <Link to="/app/teacher/enrollments" className="text-xs font-medium text-[var(--eira-blue)] hover:underline">
                Manage rooms
              </Link>
            </div>

            {state.classrooms.length === 0 ? (
              <div className="flex flex-col items-start justify-between gap-4 px-5 py-6 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-medium text-[var(--eira-ink)]">No teaching classrooms yet</p>
                  <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                    {state.organizations.length === 0
                      ? 'Join an organization first to unlock classroom creation.'
                      : 'Create your first classroom to generate a student invite code.'}
                  </p>
                </div>
                <Link
                  to={state.organizations.length === 0 ? '/app/teacher/organization' : '/app/teacher/enrollments'}
                  className="shrink-0 rounded-lg bg-[var(--eira-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                >
                  {state.organizations.length === 0 ? 'Join organization' : 'Create room'}
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[var(--eira-hairline)]">
                {state.classrooms.map((room) => (
                  <div
                    key={room.id}
                    className="flex flex-col gap-2.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--eira-ink)]">{room.name}</p>
                        <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 font-mono text-[11px] text-[var(--eira-ink-soft)]">
                          {room.code}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">
                        {room.organizationName} · {room.schedule}
                      </p>
                    </div>
                    <div className="tabular-nums flex shrink-0 items-center gap-4 text-xs">
                      <span className="font-mono text-[var(--eira-ink-soft)]">{room.membersCount} students</span>
                      {room.pendingSubmissions > 0 && (
                        <span className="rounded bg-[var(--eira-warn-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--eira-warn)]">
                          {room.pendingSubmissions} pending
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Assigned Organizations */}
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-5 py-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">
                  Assigned organizations
                </h2>
                <p className="text-xs text-[var(--eira-ink-muted)]">Your institutional access groups</p>
              </div>
              <Link to="/app/teacher/organization" className="text-xs font-medium text-[var(--eira-blue)] hover:underline">
                Manage organizations
              </Link>
            </div>

            {state.organizations.length === 0 ? (
              <div className="px-5 py-6 text-xs text-[var(--eira-ink-muted)]">
                No organizations assigned yet. Enter an invite token such as{' '}
                <code className="font-mono text-[var(--eira-ink)]">ORG-EIRA-2026</code> on the Organization page.
              </div>
            ) : (
              <div className="divide-y divide-[var(--eira-hairline)]">
                {state.organizations.map((org) => (
                  <div key={org.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                    <div>
                      <p className="text-sm font-semibold text-[var(--eira-ink)]">{org.name}</p>
                      <p className="text-xs text-[var(--eira-ink-muted)]">
                        {org.region} · {org.roleLabel}
                      </p>
                    </div>
                    <span className="rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-success)]">
                      Active
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Rail: Honest Action Queue & Quick Links */}
        <div className="space-y-6 lg:col-span-4">
          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-5 py-3.5">
              <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">Action queue</h2>
              <span className="tabular-nums font-mono text-xs text-[var(--eira-ink-muted)]">
                {actionItems.length} item{actionItems.length === 1 ? '' : 's'}
              </span>
            </div>

            {actionItems.length === 0 ? (
              <div className="flex items-center gap-2.5 px-5 py-5 text-xs text-[var(--eira-ink-soft)]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--eira-success)]" />
                <span>All classrooms and LMS materials are up to date.</span>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--eira-hairline)]">
                {actionItems.map((item) => (
                  <li key={item.title} className="px-5 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[var(--eira-ink)]">{item.title}</p>
                        <p className="mt-0.5 text-xs text-[var(--eira-ink-muted)]">{item.detail}</p>
                      </div>
                    </div>
                    <Link
                      to={item.to}
                      className={`mt-2.5 inline-block rounded-md px-3 py-1 text-xs font-semibold ${
                        item.urgent
                          ? 'bg-[var(--eira-accent)] text-white hover:bg-[var(--eira-accent-hover)]'
                          : 'border border-[var(--eira-hairline-strong)] text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]'
                      }`}
                    >
                      {item.cta}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
            <div className="border-b border-[var(--eira-hairline)] px-5 py-3">
              <h2 className="font-display text-sm font-semibold text-[var(--eira-ink)]">Quick navigation</h2>
            </div>
            <div className="divide-y divide-[var(--eira-hairline)] text-xs">
              {[
                { label: 'Classrooms & invite codes', to: '/app/teacher/enrollments' },
                { label: 'LMS content library', to: '/app/teacher/lms' },
                { label: 'Faculty certifications', to: '/app/teacher/certifications' },
                { label: 'Teacher profile', to: '/app/teacher/profile' },
              ].map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="block px-5 py-3 font-medium text-[var(--eira-ink-soft)] transition-colors hover:bg-[var(--eira-raised)]/45 hover:text-[var(--eira-ink)]"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
