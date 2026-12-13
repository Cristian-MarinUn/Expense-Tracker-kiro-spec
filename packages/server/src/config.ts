// Configuración del servidor leída de variables de entorno (design.md, "Budget_Manager > Flag
// budgetsEnabled" y "Lógica de dominio > Clock").
//
// - BUDGETS_ENABLED: habilita la funcionalidad opcional de presupuestos. Por defecto `true`.
// - DB_PATH: ruta del archivo SQLite. Por defecto `data/expenses.db` (relativa al cwd).
// - TZ: zona horaria IANA usada por el Clock del sistema. Node la aplica de forma nativa;
//   aquí solo se valida y se expone. Si falta, se usa la zona local del sistema.
// - PORT: puerto HTTP. Por defecto 3000.
// - HOST: interfaz en la que escucha. Por defecto 127.0.0.1 (solo local); usa 0.0.0.0 para exponerlo.
// - COOKIE_SECURE: marca la cookie de sesión como Secure (actívalo detrás de HTTPS). Por defecto false.
// - CLIENT_DIR: carpeta del cliente compilado (`vite build`) que sirve el servidor. Por defecto
//   `packages/client/dist-web` del monorepo; si no existe, solo se sirve la API.
// - BACKUP_DIR: directorio de las copias diarias de la BD. Por defecto `data/backups`.
// - BACKUP_KEEP: cuántas copias se conservan (entero >= 1). Por defecto 14.
// - TRUST_PROXY: confía en X-Forwarded-For de un proxy inverso (para el límite de peticiones por IP).
// - NODE_ENV=production: endurece la validación (ver `validateDeployment`): falla si el servidor
//   escucha fuera de loopback con COOKIE_SECURE=false y avisa si parece haber un proxy sin TRUST_PROXY.

import { fileURLToPath } from 'node:url';

export interface ServerConfig {
  budgetsEnabled: boolean;
  dbPath: string;
  /** Zona horaria IANA (p. ej. "Europe/Madrid"); `undefined` = zona local del sistema. */
  timeZone: string | undefined;
  port: number;
  host: string;
  cookieSecure: boolean;
  trustProxy: boolean;
  backupDir: string;
  backupKeep: number;
  clientDir: string;
}

export const DEFAULT_DB_PATH = 'data/expenses.db';
export const DEFAULT_PORT = 3000;
export const DEFAULT_HOST = '127.0.0.1';
/** `packages/client/dist-web`, relativo a este archivo (src/ y dist/ están a la misma altura). */
export const DEFAULT_CLIENT_DIR = fileURLToPath(new URL('../../client/dist-web', import.meta.url));
export const DEFAULT_BACKUP_DIR = 'data/backups';
export const DEFAULT_BACKUP_KEEP = 14;

const TRUE_VALUES = new Set(['true', '1', 'yes', 'on']);
const FALSE_VALUES = new Set(['false', '0', 'no', 'off']);

/**
 * Lee la configuración de `env`. Lanza un Error con un mensaje descriptivo si algún valor
 * está presente pero no es válido, para que el servidor falle al arrancar en lugar de
 * funcionar con una configuración inesperada.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const config: ServerConfig = {
    budgetsEnabled: parseBoolean(env.BUDGETS_ENABLED, 'BUDGETS_ENABLED', true),
    dbPath: nonEmpty(env.DB_PATH) ?? DEFAULT_DB_PATH,
    timeZone: parseTimeZone(env.TZ),
    port: parsePort(env.PORT),
    host: nonEmpty(env.HOST) ?? DEFAULT_HOST,
    cookieSecure: parseBoolean(env.COOKIE_SECURE, 'COOKIE_SECURE', false),
    trustProxy: parseBoolean(env.TRUST_PROXY, 'TRUST_PROXY', false),
    backupDir: nonEmpty(env.BACKUP_DIR) ?? DEFAULT_BACKUP_DIR,
    backupKeep: parseBackupKeep(env.BACKUP_KEEP),
    clientDir: nonEmpty(env.CLIENT_DIR) ?? DEFAULT_CLIENT_DIR,
  };
  validateDeployment(config, env.NODE_ENV);
  return config;
}

/** true para `localhost`, `::1` y cualquier `127.x.x.x`. */
export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || /^127(\.\d{1,3}){3}$/.test(h);
}

/**
 * Combinaciones peligrosas de HOST / COOKIE_SECURE / TRUST_PROXY. Si el servidor escucha fuera de
 * loopback y la cookie de sesión no es `Secure`, viajaría también por HTTP. Con NODE_ENV=production
 * es un error de arranque; en los demás casos (desarrollo) solo se avisa en `configWarnings`.
 */
export function validateDeployment(config: ServerConfig, nodeEnv: string | undefined): void {
  if (nodeEnv === 'production' && !isLoopbackHost(config.host) && !config.cookieSecure) {
    throw new Error(
      `Configuración insegura en producción: HOST="${config.host}" no es local y COOKIE_SECURE es false, ` +
        'así que la cookie de sesión viajaría sin cifrar. Pon COOKIE_SECURE=true (detrás de HTTPS) o ' +
        'HOST=127.0.0.1 con un proxy inverso delante.',
    );
  }
}

/** Avisos (no fatales) sobre la configuración, para imprimir al arrancar. */
export function configWarnings(config: ServerConfig, nodeEnv: string | undefined): string[] {
  const warnings: string[] = [];
  const production = nodeEnv === 'production';
  if (!production && !isLoopbackHost(config.host) && !config.cookieSecure) {
    warnings.push(
      `HOST="${config.host}" no es local y COOKIE_SECURE es false: la cookie de sesión viajaría sin cifrar. ` +
        'Con NODE_ENV=production esto impediría arrancar.',
    );
  }
  if (production && isLoopbackHost(config.host) && !config.trustProxy) {
    warnings.push(
      'NODE_ENV=production con HOST local y TRUST_PROXY=false: si hay un proxy inverso delante (Caddy), ' +
        'todas las peticiones parecerán venir de 127.0.0.1 y el límite de intentos por IP será global. ' +
        'Activa TRUST_PROXY=true solo si el proxy es el único acceso.',
    );
  }
  return warnings;
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseBoolean(raw: string | undefined, name: string, fallback: boolean): boolean {
  const value = nonEmpty(raw)?.toLowerCase();
  if (value === undefined) return fallback;
  if (TRUE_VALUES.has(value)) return true;
  if (FALSE_VALUES.has(value)) return false;
  throw new Error(`${name} no válido: "${raw ?? ''}". Usa true/false.`);
}

function parseTimeZone(raw: string | undefined): string | undefined {
  const value = nonEmpty(raw);
  if (value === undefined) return undefined;
  try {
    // Intl lanza RangeError para identificadores de zona horaria desconocidos.
    new Intl.DateTimeFormat('en-US', { timeZone: value });
  } catch {
    throw new Error(`TZ no válida: "${value}". Usa un identificador IANA, p. ej. "Europe/Madrid".`);
  }
  return value;
}

function parsePort(raw: string | undefined): number {
  const value = nonEmpty(raw);
  if (value === undefined) return DEFAULT_PORT;
  const port = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error(`PORT no válido: "${value}". Debe ser un entero entre 0 y 65535.`);
  }
  return port;
}

function parseBackupKeep(raw: string | undefined): number {
  const value = nonEmpty(raw);
  if (value === undefined) return DEFAULT_BACKUP_KEEP;
  const keep = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(keep) || keep < 1) {
    throw new Error(`BACKUP_KEEP no válido: "${value}". Debe ser un entero mayor o igual que 1.`);
  }
  return keep;
}
