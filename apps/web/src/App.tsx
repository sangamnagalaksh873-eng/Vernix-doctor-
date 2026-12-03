import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { APP_NAME, APP_ROUTES } from '@vinexa/shared';
import { EmergencyBar } from './components/ui/EmergencyBar';
import { KioskHeader } from './components/ui/KioskHeader';
import ConsentPage from './pages/ConsentPage';
import ComponentShowcase from './pages/ComponentShowcase';
import FallbackPage from './pages/FallbackPage';
import IntakePage from './pages/IntakePage';
import RashCameraPage from './pages/RashCameraPage';
import TriagePage from './pages/TriagePage';
import TestsPage from './pages/TestsPage';
import WelcomePage from './pages/WelcomePage';
import ReportPage from './pages/ReportPage';
import ClosurePage from './pages/ClosurePage';
import ClinicianLayout from './pages/rmp/ClinicianLayout';
import RmpLoginPage from './pages/rmp/RmpLoginPage';
import RmpQueuePage from './pages/rmp/RmpQueuePage';
import RmpCasePage from './pages/rmp/RmpCasePage';
import RmpSourcePage from './pages/rmp/RmpSourcePage';
import RmpPhotoPage from './pages/rmp/RmpPhotoPage';
import RmpSignPage from './pages/rmp/RmpSignPage';
import AdminLayout from './pages/admin/AdminLayout';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import { hasRequiredConsents, useSessionStore } from './store/useSessionStore';

const routeGroups = [
  { label: 'Kiosk', routes: APP_ROUTES.kiosk },
  { label: 'Clinician', routes: APP_ROUTES.clinician },
  { label: 'Admin', routes: APP_ROUTES.admin },
] as const;

function PlaceholderPage({ path }: { path: string }) {
  const title = path
    .split('/')
    .filter(Boolean)
    .map((part) => part.replace(':id', 'Case'))
    .join(' / ');

  return (
    <main className="page">
      <p className="eyebrow">{APP_NAME}</p>
      <h1>{title}</h1>
      <p>This screen is scaffolded and ready for implementation.</p>
    </main>
  );
}

function ConsentGate({ children }: { children: ReactNode }) {
  const consentGranted = useSessionStore((state) =>
    hasRequiredConsents(state.consents),
  );

  return consentGranted ? children : <Navigate replace to="/consent" />;
}

function App() {
  return (
    <div className="app-shell">
      <KioskHeader />
      <details className="route-browser">
        <summary>Developer route shortcuts</summary>
        <nav aria-label="Screen navigation">
          {routeGroups.map((group) => (
            <section className="nav-group" key={group.label}>
              <span>{group.label}</span>
              {group.routes.map((path) => (
                <Link key={path} to={path.replace(':id', 'demo')}>
                  {path}
                </Link>
              ))}
            </section>
          ))}
        </nav>
        <Link className="dev-route-link" to="/dev/components">
          Component preview
        </Link>
      </details>
      <Routes>
        <Route path="/" element={<Navigate to="/kiosk/welcome" replace />} />
        <Route path="/kiosk/welcome" element={<WelcomePage />} />
        <Route path="/consent" element={<ConsentPage />} />
        <Route path="/dev/components" element={<ComponentShowcase />} />
        {routeGroups.flatMap((group) =>
          group.routes
            .filter(
              (path) =>
                path !== '/kiosk/welcome' &&
                path !== '/consent' &&
                path !== '/intake' &&
                path !== '/camera' &&
                path !== '/fallback' &&
                path !== '/triage' &&
                path !== '/tests' &&
                path !== '/report' &&
                path !== '/closure' &&
                path !== '/admin' &&
                !path.startsWith('/rmp/'),
            )
            .map((path) => (
              <Route
                element={<PlaceholderPage path={path} />}
                key={path}
                path={path}
              />
            )),
        )}
        <Route
          element={
            <ConsentGate>
              <IntakePage />
            </ConsentGate>
          }
          path="/intake"
        />
        <Route
          element={
            <ConsentGate>
              <RashCameraPage />
            </ConsentGate>
          }
          path="/camera"
        />
        <Route
          element={
            <ConsentGate>
              <FallbackPage />
            </ConsentGate>
          }
          path="/fallback"
        />
        <Route
          element={
            <ConsentGate>
              <TriagePage />
            </ConsentGate>
          }
          path="/triage"
        />
        <Route
          element={
            <ConsentGate>
              <TestsPage />
            </ConsentGate>
          }
          path="/tests"
        />
        <Route
          element={
            <ConsentGate>
              <ReportPage />
            </ConsentGate>
          }
          path="/report"
        />
        <Route path="/closure" element={<ClosurePage />} />
        <Route path="/rmp/login" element={<RmpLoginPage />} />
        <Route element={<ClinicianLayout />}>
          <Route path="/rmp/queue" element={<RmpQueuePage />} />
          <Route path="/rmp/case/:id" element={<RmpCasePage />} />
          <Route path="/rmp/source/:id" element={<RmpSourcePage />} />
          <Route path="/rmp/photo/:id" element={<RmpPhotoPage />} />
          <Route path="/rmp/sign/:id" element={<RmpSignPage />} />
        </Route>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
        </Route>
        <Route
          path="*"
          element={
            <main className="page">
              <h1>Page not found</h1>
            </main>
          }
        />
      </Routes>
      <EmergencyBar />
    </div>
  );
}

export default App;
