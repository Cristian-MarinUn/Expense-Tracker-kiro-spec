// Configuración común de las pruebas del cliente.
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { TODAY } from './helpers.js';

beforeEach(() => {
  // Solo se simula Date (fecha fija); los temporizadores reales siguen funcionando para React Query.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
