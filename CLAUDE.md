# Expense Tracker

Monorepo npm workspaces: `packages/shared` (validación, dinero, periodos, errores), `packages/server` (Express 5 + better-sqlite3) y `packages/client` (React 19 + React Query + Vite + Tailwind). Specs en `.kiro/specs/expense-tracker/` (requirements, design, tasks). Idioma del código, commits y documentación: español.

## Comandos
- `npm test`: Vitest en los tres paquetes (`--project shared|server|client` para uno solo).
- `npm run lint`: ESLint, `tsc -b` y comprobación de tipos de las pruebas (`tsconfig.test.json` y `packages/client/tsconfig.test.json`).
- `npm run dev`: servidor (puerto 3000, recarga solo al cambiar el código: `tsc -b --watch` + `node --watch`) y cliente Vite con proxy `/api`.
- `npm run start:prod`: compila servidor y cliente y arranca el servidor, que sirve también el cliente.
- CI: `.github/workflows/ci.yml` (Node 22 y 24: lint, pruebas y `vite build` del cliente; más `npm audit --audit-level=high`) en `main`, `mejoras/**`, PR y a mano.

## Reglas de trabajo
- Trabajar en ramas `mejoras/...`. No hacer push sin preguntar.
- Archivos fuente siempre en UTF-8: `packages/shared/test/source-encoding.test.ts` falla si no.
- La carpeta `Claude-Brain-dev/` de la raíz es una copia sin seguimiento de la bóveda de Obsidian del usuario: no commitearla.

## Pruebas
- `shared/test`: unitarias y de propiedades (fast-check).
- `server/test/domain`: servicios sobre el almacén en memoria (`test/helpers/services.ts`, reloj fijo 2025-06-15).
- `server/test/persistence`: SQLite en archivos temporales.
- `server/test/http`: Supertest sobre SQLite (`test/helpers/app.ts`).
- `client/test`: Testing Library con `fetch` simulado (`mockApi` en `test/helpers.tsx`), fecha fija y `flush()` antes de comprobar que algo no llamó a la API.

## Estado (2026-12-12)
Plan: 1) vitest 5, CI y pruebas de shared y del dominio puro; 2) pruebas de servicios y API; 3) pruebas del frontend; 4) mejoras de producto.

- Pasos 1, 2 y 3 hechos y con push, en ramas apiladas: `mejoras/paso-1-vitest-ci-pruebas-base`, `mejoras/paso-2-pruebas-servicios-api` y `mejoras/paso-3-pruebas-frontend` (contiene todo). PR a `main` aún sin abrir. 350 pruebas en verde; ninguna tarea pendiente en tasks.md; `npm audit` sin vulnerabilidades.
- Rama actual `mejoras/paso-5-auth-usuarios` (rediseño oscuro, cuentas y sesiones, copias diarias, cliente servido por Express, ejemplo de HTTPS, errores de gasto acumulados, recarga en desarrollo y `vite build` en CI). Pruebas: ver `npm test`.
- En el paso 3 se corrigió un bug real: seis componentes del cliente mezclaban UTF-8 y Windows-1252 y la interfaz mostraba "Categor�a".

## Paso 4: mejoras de producto (en curso)
- Hecho: JSON malformado → 400 `INVALID_JSON`; un cuerpo de gasto con errores de tipo acumula también los errores de regla de los campos presentes (`parseExpenseBody` devuelve un `draft` y `ExpenseService.validateDraft` valida sus reglas).
- Pendiente: la sección Ingresos es solo un marcador en `client/src/App.tsx`; listados sin paginación. Licencia MIT (`LICENSE`, titular Cristian Camilo Marin Matute).

## Cuentas y sesiones (rama `mejoras/paso-5-auth-usuarios`: subida hasta el commit del login; copias, cliente servido, HTTPS y validación solo en local)
- Esquema v2: tablas `users` y `sessions`; `user_id` en categorías, gastos y presupuestos. Los repositorios SQLite se construyen por usuario (`new SqliteExpenseRepository(db, userId)`) y `createApp` recibe `forUser(userId)` en vez de servicios únicos; la puerta de sesión (`http/app.ts`) deja los servicios del usuario en `res.locals`.
- Contraseñas con scrypt (`server/src/auth/password.ts`); sesión en la cookie `sid` (HttpOnly, SameSite=Lax, Secure con `COOKIE_SECURE=true`); en la BD solo el SHA-256 del token. Sesiones de 14 días.
- Migración v1→v2: copia previa `<db>.pre-migracion-v1` y **los datos antiguos se descartan** (decisión del usuario): las tablas quedan vacías y cada persona nueva empieza con su categoría General. Para recuperar datos antiguos hay que abrir esa copia a mano.
- Variables: `HOST` (por defecto 127.0.0.1), `COOKIE_SECURE`, `TRUST_PROXY` (además de `PORT`, `DB_PATH`, `TZ`, `BUDGETS_ENABLED`).
- Pruebas HTTP: `createTestApp()` es asíncrono; `t.app` inyecta la cookie del usuario de prueba y `t.rawApp` no.
- Copias de seguridad (`server/src/persistence/backup.ts`): `db.backup()` al arrancar y cada 24 h en `BACKUP_DIR` (por defecto `data/backups`, ya ignorado por git vía `data/`) como `expenses-YYYY-MM-DD.db`; `BACKUP_KEEP` (por defecto 14, entero ≥ 1) y solo se borran archivos con ese patrón. Un fallo se registra y no tira el servidor; no se copian las BD en memoria. Son copias en el mismo disco: para protegerse de un fallo del disco hay que llevarlas fuera.
- Cliente servido por Express: si existe `CLIENT_DIR` (por defecto `packages/client/dist-web`) con `index.html`, `createApp` sirve los estáticos y hace fallback a `index.html` para GET que no sean /api y sin extensión; una ruta /api inexistente da 404 JSON `ROUTE_NOT_FOUND`. `npm run start:prod` compila servidor y cliente y arranca. En desarrollo se sigue usando `npm run dev` (proxy de Vite).
- HTTPS: `deploy/Caddyfile` (ejemplo con Caddy, no instalado) y sección «Despliegue con HTTPS» del README: `COOKIE_SECURE=true` y `TRUST_PROXY=true` detrás del proxy.
- Auditoría de arquitectura (2026-12-13): hechas las 4 correcciones de prioridad alta, en commits locales (sin push): `bootstrapDatabase` solo manda a cuarentena `.corrupt-*` un archivo ilegible o que falla `quick_check`; versión futura, tablas que faltan, fallo de copia previa o de migración abortan con `BootstrapError` y no tocan el archivo. Las copias se verifican, no sustituyen a una del día con más datos, no se hacen sin usuarios ni con `dataLoadError`; procedimiento de restauración en el README. `loadConfig` falla con `NODE_ENV=production` si `HOST` no es local y `COOKIE_SECURE=false` y `configWarnings` avisa (producción + HOST local + `TRUST_PROXY=false`). `http/context.ts` aloja `UserServices`, `AppDeps`, `AppConfig`, `RouterRegistration` y `userServices()` (sin ciclo con los routers; `app.ts` los reexporta).
- Pendiente de la auditoría (media/baja): rate limit por correo, limpieza de sesiones caducadas, `busy_timeout` explícito, paginación y debounce del buscador, comando para restablecer contraseña, migración v3 (FK compuestas), dividir `BudgetManagerView`. Pendiente: recuperación de contraseña.
