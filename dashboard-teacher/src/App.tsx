import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { TeacherProvider, useTeacher } from './context/TeacherContext';
import { TeacherShell } from './components/TeacherShell';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ClassroomsPage } from './pages/ClassroomsPage';
import { LmsPage } from './pages/LmsPage';
import { OrganizationPage } from './pages/OrganizationPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { CertificationDetailPage, TeacherCertificationsPage } from './pages/CertificationsPages';
import { TeacherCompetitionPage, TeacherTrainingPage } from './pages/TrainingAndCompetitionPages';
import {
  TeacherCertificatesPage,
  TeacherNotificationsPage,
  TeacherProfilePage,
} from './pages/CertificatesAndProfilePages';

function RequireTeacherAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useTeacher();
  const location = useLocation();
  if (!isAuthenticated) {
    return <Navigate to="/auth" replace state={{ from: location.pathname + location.search }} />;
  }
  return <TeacherShell>{children}</TeacherShell>;
}

const Router = import.meta.env.VITE_USE_HASH_ROUTER === 'true' ? HashRouter : BrowserRouter;

export function App() {
  return (
    <TeacherProvider>
      <Router>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/" element={<Navigate to="/app/teacher/dashboard" replace />} />
          <Route path="/app/teacher/dashboard" element={<RequireTeacherAuth><DashboardPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/certifications" element={<RequireTeacherAuth><TeacherCertificationsPage /></RequireTeacherAuth>} />
          <Route path="/app/certifications/:id" element={<RequireTeacherAuth><CertificationDetailPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/training-assessment" element={<RequireTeacherAuth><TeacherTrainingPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/competition" element={<RequireTeacherAuth><TeacherCompetitionPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/enrollments" element={<RequireTeacherAuth><ClassroomsPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/lms" element={<RequireTeacherAuth><LmsPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/certificates" element={<RequireTeacherAuth><TeacherCertificatesPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/profile" element={<RequireTeacherAuth><TeacherProfilePage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/organization" element={<RequireTeacherAuth><OrganizationPage /></RequireTeacherAuth>} />
          <Route path="/app/teacher/payments" element={<RequireTeacherAuth><PaymentsPage /></RequireTeacherAuth>} />
          <Route path="/app/notifications" element={<RequireTeacherAuth><TeacherNotificationsPage /></RequireTeacherAuth>} />
          <Route path="*" element={<Navigate to="/app/teacher/dashboard" replace />} />
        </Routes>
      </Router>
    </TeacherProvider>
  );
}

export default App;
