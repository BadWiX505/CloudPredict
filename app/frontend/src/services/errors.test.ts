import { describe, expect, it, vi } from 'vitest';
import { classifyHttpError, toApiError } from './errors';
import { api } from './api';
import { jsonResponse } from '../test/fixtures';

describe('classifyHttpError — distinction des 503', () => {
  it('503 + error.code "model_unavailable" → model_unavailable', () => {
    const e = classifyHttpError(503, { error: { code: 'model_unavailable', message: 'Aucun modèle chargé' } });
    expect(e.kind).toBe('model_unavailable');
    expect(e.message).toBe('Aucun modèle chargé');
  });

  it('503 avec une autre enveloppe CloudPredict → service_unavailable', () => {
    const e = classifyHttpError(503, { error: { code: 'simulation_busy', message: 'Réessayez' } });
    expect(e.kind).toBe('service_unavailable');
    expect(e.code).toBe('simulation_busy');
  });

  it('503 sans enveloppe JSON (proxy) → backend_unavailable', () => {
    expect(classifyHttpError(503, undefined).kind).toBe('backend_unavailable');
    expect(classifyHttpError(503, { detail: 'Service Unavailable' }).kind).toBe('backend_unavailable');
  });

  it('502 / 504 / 500 sans enveloppe → backend_unavailable', () => {
    for (const s of [500, 502, 504]) expect(classifyHttpError(s, undefined).kind).toBe('backend_unavailable');
  });

  it('422 → validation, avec le détail FastAPI natif', () => {
    const e = classifyHttpError(422, { detail: [{ loc: ['body', 'timestamp'], msg: 'Field required' }] });
    expect(e.kind).toBe('validation');
    expect(e.message).toContain('body.timestamp');
  });

  it('404 → not_found', () => {
    expect(classifyHttpError(404, { error: { code: 'vm_not_found', message: 'VM inconnue' } }).kind).toBe('not_found');
  });

  it('2xx non JSON → backend_unavailable', () => {
    expect(classifyHttpError(200, undefined).kind).toBe('backend_unavailable');
  });

  it('TypeError réseau → backend_unavailable ; AbortError → aborted', () => {
    expect(toApiError(new TypeError('Failed to fetch')).kind).toBe('backend_unavailable');
    expect(toApiError(new DOMException('aborted', 'AbortError')).kind).toBe('aborted');
  });
});

describe('client API', () => {
  it('lit une réponse 503 model_unavailable du backend', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: { code: 'model_unavailable', message: 'Modèle absent' } }, 503)));
    await expect(api.predict({ timestamp: '2024-01-01T00:00:00Z', metrics: { cpu_usage: 1, mem_usage: 1, disk_read: 0, disk_write: 0, net_rx: 0, net_tx: 0 }, cpu_history: [] })).rejects.toMatchObject({
      kind: 'model_unavailable',
    });
  });

  it('classe une réponse texte du proxy (backend arrêté) en backend_unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500, headers: { 'content-type': 'text/plain' } })));
    await expect(api.health()).rejects.toMatchObject({ kind: 'backend_unavailable' });
  });

  it('classe une page HTML 200 en backend_unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })));
    await expect(api.listVms(null)).rejects.toMatchObject({ kind: 'backend_unavailable' });
  });

  it('transmet le curseur du client en paramètre de requête', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ simulated: true, vm_id: 'vm-01', cursor: 7, interval_minutes: 5, points: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await api.vmHistory('vm-01', 7);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe('/api/vms/vm-01/history?cursor=7');
  });
});
