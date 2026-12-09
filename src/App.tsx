import React, { lazy, Suspense, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/common/Header';
import { SolarisBrand } from './components/common/SolarisBrand';
import { BottomNav } from './components/common/BottomNav';
import { Sidebar } from './components/common/Sidebar';
import { ConsentModal } from './components/common/ConsentModal';
import { AiAdvisorModal } from './components/common/AiAdvisorModal';

// Pages
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(module => ({ default: module.DashboardPage })));
const EnquiriesPage = lazy(() => import('./pages/EnquiriesPage').then(module => ({ default: module.EnquiriesPage })));
const InstallationPage = lazy(() => import('./pages/InstallationPage').then(module => ({ default: module.InstallationPage })));
const PerformancePage = lazy(() => import('./pages/PerformancePage').then(module => ({ default: module.PerformancePage })));
const SavingsPage = lazy(() => import('./pages/SavingsPage').then(module => ({ default: module.SavingsPage })));
const DocumentsPage = lazy(() => import('./pages/DocumentsPage').then(module => ({ default: module.DocumentsPage })));
const SupportPage = lazy(() => import('./pages/SupportPage').then(module => ({ default: module.SupportPage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then(module => ({ default: module.OnboardingPage })));
const AssessmentPage = lazy(() => import('./pages/AssessmentPage').then(module => ({ default: module.AssessmentPage })));
const CommunitySimulatorPage = lazy(() => import('./pages/PhaseTwoScenario').then(module => ({ default: module.CommunitySimulatorPage })));
const RegulationsPage = lazy(() => import('./pages/RegulationsPage').then(module => ({ default: module.RegulationsPage })));
const CommunityPage = lazy(() => import('./pages/CommunityPage').then(module => ({ default: module.CommunityPage })));
const OptimiserPage = lazy(() => import('./pages/OptimiserPage').then(module => ({ default: module.OptimiserPage })));
const CreditAllocationPage = lazy(() => import('./pages/CreditAllocationPage').then(module => ({ default: module.CreditAllocationPage })));
const MonitoringPage = lazy(() => import('./pages/MonitoringPage').then(module => ({ default: module.MonitoringPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then(module => ({ default: module.ReportsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then(module => ({ default: module.AdminPage })));

const staffPaths = new Set(['/community', '/optimiser', '/credit-allocation', '/monitoring', '/reports']);
const previewPaths = new Set(['/dashboard-preview', '/installation', '/performance', '/savings', '/documents', '/monitoring']);

const RouterView: React.FC = () => {
  const { currentPath, isAuthenticated, navigateTo, currentUser, isAiModalOpen, setIsAiModalOpen, session, isRestoringSession, sessionError, restoreSession, capabilities } = useApp();
  const isPlanningTool = currentPath === '/assessment' || currentPath === '/community-simulator' || currentPath === '/regulations';
  const isAccountEntry = currentPath === '/login' || currentPath === '/signup';
  const isPublicPath = currentPath === '/' || isAccountEntry || isPlanningTool;
  const needsOnboarding = currentUser?.needsOnboarding === true;
  const hasCompletedOnboarding = currentUser?.onboardingCompleted === true;

  const isStaff = session?.role === 'employee' || session?.role === 'admin';
  const restricted = (currentPath === '/admin' && session?.role !== 'admin') ||
    ((staffPaths.has(currentPath) || currentPath.startsWith('/community/')) && !isStaff);

  useEffect(() => {
    if (isRestoringSession || sessionError || !capabilities.workspace) return;
    if (!isAuthenticated && !isPublicPath) {
      if (currentPath !== '/') {
        navigateTo('/login');
      }
    } else if (isAuthenticated && !restricted && (currentPath === '/login' || currentPath === '/signup')) {
      navigateTo('/dashboard');
    } else if (isAuthenticated && !restricted && needsOnboarding && !hasCompletedOnboarding && !isPublicPath && currentPath !== '/onboarding') {
      // Redirect to onboarding only for new signups who have not yet completed onboarding
      navigateTo('/onboarding');
    } else if (isAuthenticated && hasCompletedOnboarding && currentPath === '/onboarding') {
      // Redirect away from onboarding once completed
      navigateTo('/dashboard');
    }
  }, [currentPath, isAuthenticated, isPublicPath, needsOnboarding, hasCompletedOnboarding, navigateTo, isRestoringSession, sessionError, restricted, capabilities.workspace]);

  const getSubtitle = () => {
    switch (currentPath) {
      case '/':
        return 'Public Showcase';
      case '/dashboard':
        return 'Solar Operations';
      case '/dashboard-preview':
        return 'Demonstration Dashboard';
      case '/installation':
        return 'My Solar Installation';
      case '/performance':
        return 'Generation & Performance';
      case '/savings':
        return 'Savings & Financials';
      case '/documents':
        return 'Documents & Warranties';
      case '/support':
        return 'Maintenance & Support Desk';
      case '/onboarding':
        return 'Location & Profile Setup';
      case '/assessment':
        return 'Solar Feasibility Calculator';
      case '/regulations':
        return 'Regulatory Eligibility Checker';
      case '/community':
        return 'Community Solar Workspace';
      case '/optimiser':
        return 'Smart Affordability Optimiser';
      case '/credit-allocation':
        return 'Credit Allocation Ledger';
      case '/monitoring':
        return 'Synthetic O&M Monitoring';
      case '/reports':
        return 'Reports & Statutory Statements';
      case '/admin':
        return 'Rules & Audit Ledger';
      default:
        if (currentPath.startsWith('/community')) {
          return 'Community Solar Workspace';
        }
        return 'Customer Solar Companion';
    }
  };

  const renderContent = () => {
    switch (currentPath) {
      case '/':
        return <LandingPage />;
      case '/login':
        return <LoginPage />;
      case '/signup':
        return <SignupPage />;
      case '/dashboard':
        return session ? <EnquiriesPage account={session} /> : null;
      case '/dashboard-preview':
        return <DashboardPage />;
      case '/installation':
        return <InstallationPage />;
      case '/performance':
        return <PerformancePage />;
      case '/savings':
        return <SavingsPage />;
      case '/documents':
        return <DocumentsPage />;
      case '/support':
        return <SupportPage />;
      case '/onboarding':
        return <OnboardingPage />;
      case '/assessment':
        return <AssessmentPage />;
      case '/community-simulator':
        return <CommunitySimulatorPage />;
      case '/regulations':
        return <RegulationsPage />;
      case '/community':
        return <CommunityPage />;
      case '/optimiser':
        return <OptimiserPage />;
      case '/credit-allocation':
        return <CreditAllocationPage />;
      case '/monitoring':
        return <MonitoringPage />;
      case '/reports':
        return <ReportsPage />;
      case '/admin':
        return <AdminPage />;
      default:
        if (currentPath.startsWith('/community')) {
          return <CommunityPage />;
        }
        return session ? <EnquiriesPage account={session} /> : null;
    }
  };

  const showAppShell = capabilities.workspace && isAuthenticated && (!isPublicPath || currentPath === '/assessment' || currentPath === '/regulations');
  const requiresSession = !isPublicPath;
  let content: React.ReactNode;
  if ((requiresSession || isAccountEntry) && isRestoringSession) {
    content = <p className="sol-session-state" role="status">Restoring your Solaris session…</p>;
  } else if (((requiresSession || isAccountEntry) && !capabilities.workspace)
    || (currentPath === '/signup' && !capabilities.registration)) {
    content = <section className="sol-session-state" aria-labelledby="portfolio-title">
      <h1 id="portfolio-title">{currentPath === '/signup' ? 'Registration is closed' : 'Workspace unavailable'}</h1>
      <p>Explore the planning tools without an account.</p>
      <button type="button" className="sol-button sol-button-primary" onClick={() => navigateTo('/assessment')}>Open the calculator</button>
    </section>;
  } else if (requiresSession && sessionError) {
    content = <section className="sol-session-state" aria-labelledby="session-title">
      <h1 id="session-title">Session unavailable</h1>
      <p role="alert">{sessionError}</p>
      <button type="button" className="sol-button sol-button-primary" onClick={restoreSession}>Retry session</button>
    </section>;
  } else if (requiresSession && !isAuthenticated) {
    content = null;
  } else if (restricted) {
    content = <section className="sol-session-state" aria-labelledby="access-title">
      <h1 id="access-title">Access restricted</h1>
      <p>This page requires a different Solaris role.</p>
      <button type="button" className="sol-button sol-button-primary" onClick={() => navigateTo('/dashboard')}>Back to workspace</button>
    </section>;
  } else {
    content = renderContent();
  }

  return (
    <div className="sol-app flex flex-col antialiased">
      {showAppShell ? (
        <>
          <Header subtitle={getSubtitle()} />
          <main className="flex-1 w-full pt-5 pb-20 md:pt-8 md:pb-8">
            {previewPaths.has(currentPath) && (
              <p className="mx-auto mb-3 max-w-5xl px-4 text-sm text-[#404846]">Demonstration data for installation, generation and savings.</p>
            )}
            <Suspense key={session?.id} fallback={<p className="sol-session-state" role="status">Loading workspace…</p>}>{content}</Suspense>
          </main>
          <Sidebar />
          <BottomNav />
          <ConsentModal />
          <AiAdvisorModal key={session?.id} isOpen={isAiModalOpen} onClose={() => setIsAiModalOpen(false)} />
        </>
      ) : (
        <main className="flex-1 w-full">
          {isPlanningTool && <header className="sol-public-header mb-5">
            <div className="sol-wrap sol-public-nav">
              <SolarisBrand />
              {capabilities.workspace && <button className="sol-button sol-button-outline" onClick={() => navigateTo(isAuthenticated ? '/dashboard' : '/login')}>{isAuthenticated ? 'Workspace' : 'Sign in'}</button>}
            </div>
          </header>}
          <Suspense key={session?.id ?? 'public'} fallback={<p className="sol-session-state" role="status">Loading Solaris…</p>}>{content}</Suspense></main>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <RouterView />
    </AppProvider>
  );
}
