import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { PortalProvider, usePortal } from './context/PortalContext';
import { AppShell } from './components/AppShell';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { CertificationsPage } from './pages/CertificationsPage';
import { CertificationPreviewPage } from './pages/CertificationPreviewPage';
import { TrainingPage } from './pages/TrainingPage';
import { CompetitionPage } from './pages/CompetitionPage';
import { CompetitionPreviewPage } from './pages/CompetitionPreviewPage';
import { ClassroomsPage, JoinClassroomRoutePage } from './pages/ClassroomsPage';
import { AnalyticsPage, CoursesCatalogPage, GradesPage } from './pages/LearnPages';
import { CertificatesPage } from './pages/CertificatesPage';
import { ProfilePage } from './pages/ProfilePage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated } = usePortal();
  const location = useLocation();
  if (!isAuthenticated) {
    return <Navigate to="/auth" replace state={{ from: location.pathname + location.search }} />;
  }
  return <AppShell>{children}</AppShell>;
}

const Router = import.meta.env.VITE_USE_HASH_ROUTER === 'true' ? HashRouter : BrowserRouter;

export function App() {
  return (
    <PortalProvider>
      <Router>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/" element={<Navigate to="/app/student/dashboard" replace />} />
          <Route
            path="/app/student/dashboard"
            element={
              <RequireAuth>
                <DashboardPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/notifications"
            element={
              <RequireAuth>
                <NotificationsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/student/certifications"
            element={
              <RequireAuth>
                <CertificationsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/preview/certification/:id"
            element={
              <RequireAuth>
                <CertificationPreviewPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/student/training-assessment"
            element={
              <RequireAuth>
                <TrainingPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/student/competition"
            element={
              <RequireAuth>
                <CompetitionPage />
              </RequireAuth>
            }
          />
          <Route
            path="/preview/competition/:id"
            element={
              <RequireAuth>
                <CompetitionPreviewPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/student/classroom"
            element={
              <RequireAuth>
                <ClassroomsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/join-classroom/:code"
            element={
              <RequireAuth>
                <JoinClassroomRoutePage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/learn/courses"
            element={
              <RequireAuth>
                <CoursesCatalogPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/learn/grades"
            element={
              <RequireAuth>
                <GradesPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/learn/analytics"
            element={
              <RequireAuth>
                <AnalyticsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/student/certificates"
            element={
              <RequireAuth>
                <CertificatesPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/student/profile"
            element={
              <RequireAuth>
                <ProfilePage />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/app/student/dashboard" replace />} />
        </Routes>
      </Router>
    </PortalProvider>
  );
}

export default App;
