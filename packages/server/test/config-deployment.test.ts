// Validación de la configuración de despliegue (HOST, COOKIE_SECURE, TRUST_PROXY, NODE_ENV).
import { describe, expect, it } from 'vitest';
import { configWarnings, isLoopbackHost, loadConfig } from '../src/config.js';

describe('isLoopbackHost', () => {
  it.each(['127.0.0.1', '127.1.2.3', 'localhost', '::1', '[::1]'])('%s es local', (h) => {
    expect(isLoopbackHost(h)).toBe(true);
  });
  it.each(['0.0.0.0', '192.168.1.5', '::', 'ejemplo.com'])('%s no es local', (h) => {
    expect(isLoopbackHost(h)).toBe(false);
  });
});

describe('loadConfig con NODE_ENV=production', () => {
  it('falla con HOST no local y COOKIE_SECURE=false, con un mensaje claro', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', HOST: '0.0.0.0' })).toThrow(/COOKIE_SECURE/);
    expect(() => loadConfig({ NODE_ENV: 'production', HOST: '0.0.0.0', COOKIE_SECURE: 'false' })).toThrow(
      /inseguro|insegura/i,
    );
  });

  it('arranca con HOST no local si COOKIE_SECURE=true', () => {
    expect(loadConfig({ NODE_ENV: 'production', HOST: '0.0.0.0', COOKIE_SECURE: 'true' }).host).toBe('0.0.0.0');
  });

  it('arranca con HOST local aunque COOKIE_SECURE sea false (proxy delante)', () => {
    expect(loadConfig({ NODE_ENV: 'production' }).host).toBe('127.0.0.1');
  });

  it('fuera de producción no falla con HOST no local (solo avisa)', () => {
    const config = loadConfig({ HOST: '0.0.0.0' });
    expect(config.host).toBe('0.0.0.0');
    expect(configWarnings(config, undefined)).toEqual([expect.stringContaining('COOKIE_SECURE')]);
  });
});

describe('configWarnings', () => {
  it('avisa de producción con HOST local y TRUST_PROXY=false (probable proxy delante)', () => {
    const config = loadConfig({ NODE_ENV: 'production' });
    expect(configWarnings(config, 'production')).toEqual([expect.stringContaining('TRUST_PROXY')]);
  });

  it('sin avisos con la configuración recomendada tras Caddy', () => {
    const config = loadConfig({ NODE_ENV: 'production', COOKIE_SECURE: 'true', TRUST_PROXY: 'true' });
    expect(configWarnings(config, 'production')).toEqual([]);
  });

  it('sin avisos en desarrollo con los valores por defecto', () => {
    expect(configWarnings(loadConfig({}), undefined)).toEqual([]);
  });
});
