/**
 * Raccordement frontend ↔ API (étape 5), avec des réponses backend simulées
 * par des fixtures de TEST : une requête par observation, pas de chevauchement,
 * réponses obsolètes ignorées, rechargement au changement de modèle.
 */
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProviders, AppRoutes } from './App';
import {
  FORECAST_MODEL_UNAVAILABLE,
  deferred,
  forecastAvailable,
  health,
  history,
  jsonResponse,
  mockBackend,
  stepResponse,
  vm,
  vmList,
} from './test/fixtures';
import type { AutoscalingResponse } from './types/api';

function renderAt(path: string, healthPollMs = 0) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders healthPollMs={healthPollMs}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

type FetchMock = ReturnType<typeof mockBackend>;

/** Appels enregistrés pour une méthode + chemin donnés. */
function callsTo(fetchMock: FetchMock, method: string, path: string) {
  return fetchMock.mock.calls
    .map(([input, init]) => ({
      url: new URL(String(input), 'http://localhost'),
      init: init as RequestInit | undefined,
    }))
    .filter((c) => (c.init?.method ?? 'GET') === method && c.url.pathname === path);
}

const bodyOf = (init: RequestInit | undefined) => JSON.parse(String(init?.body)) as Record<string, unknown>;

const VMS = [vm('vm-01', 'web-01', 30, forecastAvailable(40)), vm('vm-02', 'db-02', 60, forecastAvailable(65))];

describe('replay raccordé au backend', () => {
  it("chaque observation demande une seule fois /api/simulation/step avec le curseur du client", async () => {
    const pending = deferred<Response>();
    const fetchMock = mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () => jsonResponse(vmList(VMS)),
      'GET /api/vms/vm-01/history': () => jsonResponse(history('vm-01')),
      'POST /api/simulation/step': () => pending.promise,
    });
    renderAt('/monitoring/vm-01');
    const next = await screen.findByRole('button', { name: 'Observation suivante' });
    await waitFor(() => expect(next).toBeEnabled());

    fireEvent.click(next);
    fireEvent.click(next); // double clic : pas de seconde requête pour le même point
    expect(callsTo(fetchMock, 'POST', '/api/simulation/step')).toHaveLength(1);
    expect(bodyOf(callsTo(fetchMock, 'POST', '/api/simulation/step')[0].init)).toEqual({ cursor: 3 });

    await act(async () => {
      pending.resolve(jsonResponse(stepResponse(3, [{ id: 'vm-01', cpu: 50, forecast: forecastAvailable(55) }, { id: 'vm-02', cpu: 61, forecast: forecastAvailable(66) }])));
    });
    expect(await screen.findByText('55.0 %')).toBeInTheDocument(); // prévision renvoyée par le backend
    // L'historique n'est pas redemandé : le point arrive par le replay.
    expect(callsTo(fetchMock, 'GET', '/api/vms/vm-01/history')).toHaveLength(1);
  });

  it('lecture automatique : jamais deux requêtes simultanées, jamais deux fois le même curseur', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const fetchMock = mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () => jsonResponse(vmList(VMS)),
      'POST /api/simulation/step': async (_url, init) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 40));
        inFlight -= 1;
        const cursor = bodyOf(init).cursor as number;
        return jsonResponse(stepResponse(cursor, [{ id: 'vm-01', cpu: 30, forecast: forecastAvailable(40) }], cursor + 1 < 6));
      },
    });
    renderAt('/');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lecture' })).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox', { name: /Vitesse/ }), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lecture' }));

    await waitFor(() => expect(callsTo(fetchMock, 'POST', '/api/simulation/step')).toHaveLength(3), { timeout: 5000 });
    // Fin du replay atteinte : la lecture s'arrête d'elle-même.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lecture' })).toBeDisabled(), { timeout: 2000 });
    const cursors = callsTo(fetchMock, 'POST', '/api/simulation/step').map((c) => bodyOf(c.init).cursor);
    expect(cursors).toEqual([3, 4, 5]);
    expect(maxInFlight).toBe(1);
  });

  it('reset : la réponse en retard de l’ancien replay est ignorée et le replay repart du début', async () => {
    const pending = deferred<Response>();
    const fetchMock = mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () => jsonResponse(vmList(VMS)),
      'GET /api/vms/vm-01/history': () => jsonResponse(history('vm-01')),
      'POST /api/simulation/step': () => pending.promise,
    });
    renderAt('/monitoring/vm-01');
    const next = await screen.findByRole('button', { name: 'Observation suivante' });
    await waitFor(() => expect(next).toBeEnabled());
    fireEvent.click(next);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    await waitFor(() => expect(callsTo(fetchMock, 'GET', '/api/vms')).toHaveLength(2));
    expect(callsTo(fetchMock, 'GET', '/api/vms')[1].url.searchParams.get('cursor')).toBeNull(); // début du replay
    await act(async () => {
      pending.resolve(jsonResponse(stepResponse(3, [{ id: 'vm-01', cpu: 99, forecast: forecastAvailable(77) }])));
    });
    await waitFor(() => expect(screen.getByText('40.0 %')).toBeInTheDocument());
    expect(screen.queryByText('77.0 %')).not.toBeInTheDocument();
  });

  it('modèle chargé après coup : instantané rechargé une fois au même curseur', async () => {
    let modelReady = false; // bascule pilotée par le test (redémarrage du backend avec model.json)
    const fetchMock = mockBackend({
      'GET /api/health': () => jsonResponse(health(modelReady)),
      'GET /api/vms': () => {
        const forecast = modelReady ? forecastAvailable(64) : FORECAST_MODEL_UNAVAILABLE;
        return jsonResponse(vmList([vm('vm-01', 'web-01', 30, forecast)]));
      },
    });
    renderAt('/', 30);
    expect(await screen.findByText(/Modèle non fourni/)).toBeInTheDocument();
    await waitFor(() => expect(callsTo(fetchMock, 'GET', '/api/vms')).toHaveLength(1));
    modelReady = true;
    expect(await screen.findAllByText('64.0 %')).not.toHaveLength(0);
    await new Promise((r) => setTimeout(r, 150)); // plusieurs sondages de santé identiques
    const listCalls = callsTo(fetchMock, 'GET', '/api/vms');
    expect(listCalls).toHaveLength(2);
    expect(listCalls[1].url.searchParams.get('cursor')).toBe('3');
    expect(screen.queryByText(/Modèle non fourni/)).not.toBeInTheDocument();
  });
});

describe('bandeau modèle', () => {
  it('visible sur toutes les pages quand le modèle manque', async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(false)),
      'GET /api/vms': () => jsonResponse(vmList(VMS.map((v) => ({ ...v, forecast: FORECAST_MODEL_UNAVAILABLE })))),
    });
    renderAt('/placement');
    expect(await screen.findByText(/Modèle non fourni/)).toBeInTheDocument();
    expect(screen.getByText(/model.json absent/)).toBeInTheDocument();
  });

  it('backend perdu après chargement : affichage figé signalé et replay désactivé', async () => {
    let down = false;
    mockBackend({
      'GET /api/health': () => {
        if (down) throw new TypeError('Failed to fetch');
        return jsonResponse(health(true));
      },
      'GET /api/vms': () => jsonResponse(vmList(VMS)),
    });
    renderAt('/', 30);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lecture' })).toBeEnabled());
    down = true;
    expect(await screen.findByText(/affichage figé sur la dernière observation reçue/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lecture' })).toBeDisabled();
  });
});

describe('autoscaling', () => {
  it('« Appliquer (simulation) » conserve la capacité côté client et l’envoie en current_instances', async () => {
    const response: AutoscalingResponse = {
      simulated: true,
      timestamp: '2024-03-01T10:00:00Z',
      decisions: [
        { vm_id: 'vm-01', name: 'web-01', current_cpu: 30, predicted_cpu: 90, current_instances: 2, recommended_instances: 3, action: 'scale_up', reason: 'test', limit_reached: false },
      ],
      log: [],
    };
    const fetchMock = mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () => jsonResponse(vmList(VMS)),
      'POST /api/autoscaling/recommend': () => jsonResponse(response),
    });
    renderAt('/autoscaling');
    const compute = await screen.findByRole('button', { name: 'Calculer les recommandations' });
    await waitFor(() => expect(compute).toBeEnabled());
    fireEvent.click(compute);
    const apply = await screen.findByRole('button', { name: 'Appliquer (simulation)' });
    await waitFor(() => expect(apply).toBeEnabled());
    fireEvent.click(apply);
    expect(await screen.findByText(/Recommandations appliquées à la capacité simulée/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Calculer les recommandations' }));

    await waitFor(() => expect(callsTo(fetchMock, 'POST', '/api/autoscaling/recommend')).toHaveLength(2));
    const [first, second] = callsTo(fetchMock, 'POST', '/api/autoscaling/recommend').map((c) => bodyOf(c.init));
    expect(first).not.toHaveProperty('current_instances');
    expect(first.cursor).toBe(3);
    expect(second.current_instances).toEqual({ 'vm-01': 3 });
  });
});

describe('Model Information', () => {
  const polynomial = (reference_check: Record<string, unknown> | null) => ({
    available: true,
    status: 'loaded',
    detail: 'Convention horaire à confirmer.',
    model: {
      name: 'test-poly',
      model_type: 'Polynomial Ridge Regression (degré 2)',
      prediction_horizon_minutes: 5,
      input_features: ['cpu_usage', 'mem_usage'],
      feature_names: ['cpu_usage', 'mem_usage', 'cpu_usage^2', 'cpu_usage*mem_usage', 'mem_usage^2'],
      polynomial_degree: 2,
      weights: [0.5, 0.1, 0.01, -0.02, 0.03],
      bias: 20,
      standardization: { enabled: true, means: [1, 1, 1, 1, 1], stds: [1, 1, 1, 1, 1] },
      time_convention: { timezone: 'UTC', hour_formula: 'hour = h + m/60', source: 'défaut (notebooks de préparation, à confirmer)' },
      source_format: 'notebook',
      warnings: ['Convention horaire à confirmer.'],
      reference_check,
    },
  });

  it('affiche le type réel, le degré, les avertissements et l’absence de vérification de référence', async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () => jsonResponse(vmList([])),
      'GET /api/model': () => jsonResponse(polynomial(null)),
    });
    renderAt('/model');
    expect(await screen.findByText('test-poly')).toBeInTheDocument();
    expect(screen.getAllByText('Polynomial Ridge Regression (degré 2)').length).toBeGreaterThanOrEqual(2); // badge + carte
    expect(screen.getByText('Degré 2 : 5 termes pondérés')).toBeInTheDocument();
    expect(screen.getByText(/Aucun exemple de référence/)).toBeInTheDocument();
    expect(screen.getByText('Convention horaire à confirmer.')).toBeInTheDocument();
    expect(screen.getByText(/Source : défaut/)).toBeInTheDocument();
    expect(screen.queryByText('MAE')).not.toBeInTheDocument();
  });

  it('signale des exemples de référence reproduits', async () => {
    mockBackend({
      'GET /api/health': () => jsonResponse(health(true)),
      'GET /api/vms': () => jsonResponse(vmList([])),
      'GET /api/model': () => jsonResponse(polynomial({ count: 3, failed_inputs: 0, max_abs_error: 1e-9, tolerance: 1e-6, passed: true })),
    });
    renderAt('/model');
    expect(await screen.findByText('Exemples de référence reproduits')).toBeInTheDocument();
  });
});
