import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { OverviewPage } from './pages/OverviewPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { PlacementPage } from './pages/PlacementPage';
import { AutoscalingPage } from './pages/AutoscalingPage';
import { ModelInfoPage } from './pages/ModelInfoPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ThemeProvider } from './state/ThemeContext';
import { SettingsProvider } from './state/SettingsContext';
import { AppStatusProvider } from './state/AppStatusContext';
import { SimulationProvider } from './state/SimulationContext';

export function AppProviders({ children, healthPollMs }: { children: ReactNode; healthPollMs?: number }) {
  return (
    <ThemeProvider>
      <SettingsProvider>
        <AppStatusProvider pollMs={healthPollMs}>
          <SimulationProvider>{children}</SimulationProvider>
        </AppStatusProvider>
      </SettingsProvider>
    </ThemeProvider>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="monitoring" element={<MonitoringPage />} />
        <Route path="monitoring/:vmId" element={<MonitoringPage />} />
        <Route path="simulator" element={<SimulatorPage />} />
        <Route path="placement" element={<PlacementPage />} />
        <Route path="autoscaling" element={<AutoscalingPage />} />
        <Route path="model" element={<ModelInfoPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
