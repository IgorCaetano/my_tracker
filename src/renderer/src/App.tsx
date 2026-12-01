import React from 'react';
import { AppStoreProvider, useAppStore } from './stores/AppStoreContext';
import { AppShell } from './components/layout/AppShell';
import { CrashRecoveryModal } from './components/modals/CrashRecoveryModal';
import { TimerAlertModal } from './components/modals/TimerAlertModal';
import { SafeCloseModal } from './components/modals/SafeCloseModal';
import { DashboardPage } from './pages/DashboardPage';
import { WorkPage } from './pages/WorkPage';
import { TimersPage } from './pages/TimersPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { AiSummaryPage } from './pages/AiSummaryPage';
import { SettingsPage } from './pages/SettingsPage';

const PageRouter: React.FC = () => {
  const { activePage } = useAppStore();

  switch (activePage) {
    case 'dashboard':
      return <DashboardPage />;
    case 'work':
      return <WorkPage />;
    case 'timers':
      return <TimersPage />;
    case 'projects':
      return <ProjectsPage />;
    case 'ai_summary':
      return <AiSummaryPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
};

export const App: React.FC = () => {
  return (
    <AppStoreProvider>
      <AppShell>
        <PageRouter />
      </AppShell>
      <CrashRecoveryModal />
      <TimerAlertModal />
      <SafeCloseModal />
    </AppStoreProvider>
  );
};

export default App;

