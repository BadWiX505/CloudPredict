import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AppProviders, AppRoutes } from './App';
import {
  FORECAST_MODEL_UNAVAILABLE,
  forecastAvailable,
  health,
  history,
  jsonResponse,
  mockBackend,
  mockBackendDown,
  vm,
  vmList,
} from './test/fixtures';

function LocationProbe() {
  const loc = useLocation();
  return <output data-testid="location">{loc.pathname}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders healthPollMs={0}>
        <AppRoutes />
        <LocationProbe />
      </AppProviders>
    </MemoryRouter>,
  );
}

const PAGES: Array<{ path: string; title: string }> = [
  { path: '/', title: 'Overview' },
  { path: '/monitoring', title: 'VM Monitoring' },
  { path: '/simulator', title: 'Workload Simulator' },
  { path: '/placement', title: 'Intelligent Placement' },
  { path: '/autoscaling', title: 'Autoscaling' },
  { path: '/model', title: 'Model Information' },
];

describe('navigation sans backend', () => {
  it.each(PAGES)('rend $title sur $path avec un état backend explicite', async ({ path, title }) => {
    mockBackendDown();
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    // La barre supérieure signale la simulation hors ligne.
    await waitFor(() => expect(screen.getAllByText('Hors ligne').length).toBeGreaterThan(0));
    // Chaque page indique explicitement l'absence du backend.
    expect(screen.getAllByText(/Backend indisponible/).length).toBeGreaterThan(0);
    // Aucune prévision chiffrée n'est inventée.
    expect(screen.queryByText(/Prévue pour/)).not.toBeInTheDocument();
  });

  it('navigue entre les six pages via la barre latérale', async () => {
    mockBackendDown();
    renderAt('/');
    const nav = screen.getAllByRole('navigation', { name: 'Navigation principale' })[0];
    for (const { path, title } of [...PAGES.slice(1), PAGES[0]]) {
      fireEvent.click(within(nav).getByRole('link', { name: new RegExp(title) }));
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent(path);
    }
  });

  it('désactive les actions qui dépendent du backend', async () => {
    mockBackendDown();
    renderAt('/simulator');
    await waitFor(() => expect(screen.getByRole('button', { name: /^Prédire$/ })).toBeDisabled());
  });

  it('affiche une page 404 pour une route inconnue', () => {
    mockBackendDown();
    renderAt('/inexistant');
    expect(screen.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeInTheDocument();
  });
});

describe('avec un backend simulé (fixtures de test)', () => {
  it('Overview : modèle indisponible visible, y compris dans les agrégats', async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(false)),
      'GET /api/vms': () => jsonResponse(vmList([vm('vm-01', 'web-01', 30, FORECAST_MODEL_UNAVAILABLE), vm('vm-02', 'db-02', 60, FORECAST_MODEL_UNAVAILABLE)])),
    });
    renderAt('/');
    expect(await screen.findByText('web-01', { selector: 'a' })).toBeInTheDocument();
    expect(screen.getByText('Indisponible', { selector: 'span' })).toBeInTheDocument(); // badge modèle
    // Carte « CPU moyen prédit » et « VMs à risque » : pas de valeur inventée.
    expect(screen.getAllByText('Modèle indisponible').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('45.0 %')).toBeInTheDocument(); // CPU moyen actuel (mesuré)
  });

  it('Overview → Monitoring ouvre la VM cliquée', async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(false)),
      'GET /api/vms': () => jsonResponse(vmList([vm('vm-01', 'web-01', 30, FORECAST_MODEL_UNAVAILABLE), vm('vm-02', 'db-02', 60, FORECAST_MODEL_UNAVAILABLE)])),
      'GET /api/vms/vm-02/history': () => jsonResponse(history('vm-02')),
    });
    renderAt('/');
    const row = (await screen.findByText('db-02', { selector: 'a' })).closest('tr')!;
    fireEvent.click(row);
    expect(await screen.findByRole('heading', { level: 1, name: 'VM Monitoring' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/monitoring/vm-02');
    expect(screen.getByLabelText('Machine virtuelle')).toHaveValue('vm-02');
  });

  it('Overview : alertes triées par CPU prédit décroissant', async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () =>
        jsonResponse(vmList([vm('vm-01', 'web-01', 30, forecastAvailable(70)), vm('vm-02', 'db-02', 60, forecastAvailable(92)), vm('vm-03', 'idle-03', 2, forecastAvailable(3))])),
    });
    renderAt('/');
    const alerts = await screen.findByRole('list', { name: 'Alertes de CPU prédit' });
    const items = within(alerts).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining('db-02'), expect.stringContaining('web-01')]);
  });

  it('Model Information : contrat attendu sans métriques inventées quand le modèle manque', async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(false)),
      'GET /api/vms': () => jsonResponse(vmList([])),
      'GET /api/model': () => jsonResponse({ error: { code: 'model_unavailable', message: 'model.json introuvable' } }, 503),
    });
    renderAt('/model');
    expect(await screen.findByText('model.json introuvable')).toBeInTheDocument();
    expect(screen.getByText(/Contrat attendu/)).toBeInTheDocument();
    expect(screen.queryByText('MAE')).not.toBeInTheDocument();
  });

  it("Model Information : n'affiche que les métriques fournies", async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () => jsonResponse(vmList([])),
      'GET /api/model': () =>
        jsonResponse({
          available: true,
          status: 'loaded',
          model: {
            name: 'test-fixture',
            model_type: 'Multiple Linear Regression',
            prediction_horizon_minutes: 5,
            feature_names: ['cpu_usage', 'mem_usage'],
            weights: [0.9, -0.1],
            bias: 1.5,
            standardization: { enabled: false },
            evaluation: { mae: 1.23 },
          },
        }),
    });
    renderAt('/model');
    expect(await screen.findByText('test-fixture')).toBeInTheDocument();
    expect(screen.getByText('MAE')).toBeInTheDocument();
    expect(screen.queryByText('RMSE')).not.toBeInTheDocument();
    expect(screen.queryByText('R²')).not.toBeInTheDocument();
    expect(screen.getAllByText('Non fournie.').length).toBe(2); // courbe de perte + comparaison sklearn
  });
});
