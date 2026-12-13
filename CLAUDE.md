# Expense Tracker

Monorepo npm workspaces: `packages/shared` (validación, dinero, periodos, errores), `packages/server` (Express 5 + better-sqlite3) y `packages/client` (React 19 + React Query + Vite + Tailwind). Specs en `.kiro/specs/expense-tracker/` (requirements, design, tasks). Idioma del código, commits y documentación: español.

## Comandos
- `npm test`: Vitest en los tres paquetes (`--project shared|server|client` para uno solo).
- `npm run lint`: ESLint, `tsc -b` y comprobación de tipos de las pruebas (`tsconfig.test.json` y `packages/client/tsconfig.test.json`).
- `npm run dev`: servidor (puerto 3000, recarga solo al cambiar el código: `tsc -b --watch` + `node --watch`) y cliente Vite con proxy `/api`.
- `npm run start:prod`: compila servidor y cliente y arranca el servidor, que sirve también el cliente (en producción exporta `NODE_ENV=production`).
- `npm run reset-password -- <correo>`: restablece la contraseña de una cuenta y cierra sus sesiones (usa `DB_PATH`).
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

## Estado (2026-12-13)
Plan: 1) vitest 5, CI y pruebas de shared y del dominio puro; 2) pruebas de servicios y API; 3) pruebas del frontend; 4) mejoras de producto.

- Pasos 1, 2 y 3 hechos y con push, en ramas apiladas: `mejoras/paso-1-vitest-ci-pruebas-base`, `mejoras/paso-2-pruebas-servicios-api` y `mejoras/paso-3-pruebas-frontend` (contiene todo). PR a `main` aún sin abrir. 350 pruebas en verde; ninguna tarea pendiente en tasks.md; `npm audit` sin vulnerabilidades.
- Rama actual `mejoras/paso-6-frontend-gastos` (rediseño visual de la pestaña Gastos, abajo). Paso 5 (`mejoras/paso-5-auth-usuarios`, ya en `main` por el PR 3): rediseño oscuro, cuentas y sesiones, copias diarias, cliente servido por Express, ejemplo de HTTPS, errores de gasto acumulados, recarga en desarrollo y `vite build` en CI). Pruebas: ver `npm test`.
- En el paso 3 se corrigió un bug real: seis componentes del cliente mezclaban UTF-8 y Windows-1252 y la interfaz mostraba "Categor�a".

## Paso 4: mejoras de producto (en curso)
- Hecho: JSON malformado → 400 `INVALID_JSON`; un cuerpo de gasto con errores de tipo acumula también los errores de regla de los campos presentes (`parseExpenseBody` devuelve un `draft` y `ExpenseService.validateDraft` valida sus reglas).
- Pendiente: la sección Ingresos es solo un marcador en `client/src/App.tsx`. Licencia MIT (`LICENSE`, titular Cristian Camilo Marin Matute).

## Paso 6: rediseño visual de la pestaña Gastos (rama `mejoras/paso-6-frontend-gastos`, solo local)
- Alcance: solo cliente y solo la pestaña Gastos; sin cambios de API, servidor ni BD. Ingresos sigue siendo un aviso «próximamente» (no hay lógica).
- Dependencia nueva: `motion` (MIT; `motion/react`) para animaciones. Gráficos en SVG y CSS propios en `client/src/viz/` (`DonutChart`, `BarChart`, `AnimatedNumber`, `Reveal`, `formatCop`, `palette`); no se instaló Tailwind extra ni shadcn: los patrones de 21st.dev (tarjetas con entrada suave, cifras que cuentan, botones con micro-interacción) se adaptaron al CSS actual.
- Accesibilidad y movimiento: `MotionConfig reducedMotion="user"` en `App.tsx`, regla `prefers-reduced-motion` en `styles.css`; los gráficos exponen texto (lista de barras con descripción, `role="img"` en el donut, cifra final en `sr-only`).
- `ExpensesOverview` (sobre el listado): «Dinero restante» = suma de límites de los presupuestos vigentes menos lo gastado en cada uno dentro de su periodo (`useBudgetProgress`, `api/budget-progress.ts`), con donut gastado/disponible y barras por presupuesto. No existe ingreso, así que no hay «dinero restante» real: sin presupuestos vigentes (o con `BUDGETS_ENABLED=false`) muestra «Gastado este mes» con el reparto por categoría. Si falla el resumen no dibuja nada.
- Formato COP: `formatCop` (`$ 416.000 cop`, coma para céntimos) en tarjetas y en la columna Monto del listado; los `aria-label` de Editar/Eliminar conservan el formato decimal `60000.00`.
- Cabecera: título «Daily Expense Tracker» y selector Gastos | Ingresos con indicador animado (`layoutId`). Formulario de gasto: orden categoría, monto (símbolo `$`), fecha (icono de calendario); etiquetas y botón «Agregar gasto» sin cambios.
- Pendiente: mostrar el formulario siempre visible como en el boceto (hoy se abre con «Nuevo gasto»), enlace «editar» del boceto, restilizar Resumen/Categorías/Presupuestos, Ingresos y Ahorro.

## Cuentas y sesiones (rama `mejoras/paso-5-auth-usuarios`, fusionada en `main` con el PR 3; incluye la segunda tanda de la auditoría: reset-password, límites, paginación)
- Esquema v2: tablas `users` y `sessions`; `user_id` en categorías, gastos y presupuestos. Los repositorios SQLite se construyen por usuario (`new SqliteExpenseRepository(db, userId)`) y `createApp` recibe `forUser(userId)` en vez de servicios únicos; la puerta de sesión (`http/app.ts`) deja los servicios del usuario en `res.locals`.
- Contraseñas con scrypt (`server/src/auth/password.ts`); sesión en la cookie `sid` (HttpOnly, SameSite=Lax, Secure con `COOKIE_SECURE=true`); en la BD solo el SHA-256 del token. Sesiones de 14 días.
- Migración v1→v2: copia previa `<db>.pre-migracion-v1` y **los datos antiguos se descartan** (decisión del usuario): las tablas quedan vacías y cada persona nueva empieza con su categoría General. Para recuperar datos antiguos hay que abrir esa copia a mano.
- Variables: `HOST` (por defecto 127.0.0.1), `COOKIE_SECURE`, `TRUST_PROXY` (además de `PORT`, `DB_PATH`, `TZ`, `BUDGETS_ENABLED`).
- Pruebas HTTP: `createTestApp()` es asíncrono; `t.app` inyecta la cookie del usuario de prueba y `t.rawApp` no.
- Copias de seguridad (`server/src/persistence/backup.ts`): `db.backup()` al arrancar y cada 24 h en `BACKUP_DIR` (por defecto `data/backups`, ya ignorado por git vía `data/`) como `expenses-YYYY-MM-DD.db`; `BACKUP_KEEP` (por defecto 14, entero ≥ 1) y solo se borran archivos con ese patrón. Un fallo se registra y no tira el servidor; no se copian las BD en memoria. Son copias en el mismo disco: para protegerse de un fallo del disco hay que llevarlas fuera.
- Cliente servido por Express: si existe `CLIENT_DIR` (por defecto `packages/client/dist-web`) con `index.html`, `createApp` sirve los estáticos y hace fallback a `index.html` para GET que no sean /api y sin extensión; una ruta /api inexistente da 404 JSON `ROUTE_NOT_FOUND`. `npm run start:prod` compila servidor y cliente y arranca. En desarrollo se sigue usando `npm run dev` (proxy de Vite).
- HTTPS: `deploy/Caddyfile` (ejemplo con Caddy, no instalado) y sección «Despliegue con HTTPS» del README: `COOKIE_SECURE=true` y `TRUST_PROXY=true` detrás del proxy.
- Auditoría de arquitectura (2026-12-13): hechas las 4 correcciones de prioridad alta, en commits locales (sin push): `bootstrapDatabase` solo manda a cuarentena `.corrupt-*` un archivo ilegible o que falla `quick_check`; versión futura, tablas que faltan, fallo de copia previa o de migración abortan con `BootstrapError` y no tocan el archivo. Las copias se verifican, no sustituyen a una del día con más datos, no se hacen sin usuarios ni con `dataLoadError`; procedimiento de restauración en el README. `loadConfig` falla con `NODE_ENV=production` si `HOST` no es local y `COOKIE_SECURE=false` y `configWarnings` avisa (producción + HOST local + `TRUST_PROXY=false`). `http/context.ts` aloja `UserServices`, `AppDeps`, `AppConfig`, `RouterRegistration` y `userServices()` (sin ciclo con los routers; `app.ts` los reexporta).
- Auditoría, segunda tanda (hecha, en commits locales): `npm run reset-password -- <correo>` (`server/src/reset-password.ts`; contraseña por entrada oculta o `RESET_PASSWORD_NEW` sin TTY, mismas reglas que el registro, cierra todas las sesiones de la cuenta, no crea la BD si no existe). Límites de intentos: registro y login con contadores por IP separados (`RateLimiter` en `http/rate-limit.ts`, barrido de entradas caducadas una vez por ventana) y fallos de login por correo normalizado (10 cada 15 min, 429 igual exista o no la cuenta; un login correcto lo reinicia). Las sesiones caducadas se borran al arrancar y cada 24 h desde `server.ts` (temporizador propio, porque el de copias no corre sin usuarios ni tras un error de carga). `busy_timeout = 5000` explícito antes de activar WAL.
- Paginación de gastos: `GET /api/expenses` acepta `limit` (1 a 500, por defecto 200) y `cursor`; el cuerpo sigue siendo un array y `X-Next-Cursor` trae el cursor de la siguiente página (posición en el orden fecha desc, creación desc, id asc; `ExpenseService.listPage`, `domain/pure/pagination.ts`). Error nuevo `INVALID_PAGE_REQUEST` (400). La búsqueda de texto sigue en el dominio (`matchesSearch` es la única definición de «sin mayúsculas ni acentos») y se aplica antes del límite; el repositorio sigue leyendo todos los gastos del usuario que cumplan categoría y fechas. Cliente: `useExpenses` es `useInfiniteQuery` (botón «Cargar más») y el buscador espera 275 ms (`useDebouncedValue`). Resúmenes y alertas no dependen de la página.
- Comandos nuevos: `npm run reset-password -- <correo>`. Para arrancar en producción exporta `NODE_ENV=production` (activa la validación de `HOST`/`COOKIE_SECURE`).
- Pendiente de la auditoría (media/baja): migración v3 con claves foráneas compuestas `(category_id, user_id)` y `UNIQUE` con `user_id`; dividir `BudgetManagerView` (476 líneas) y revisar `ExpenseListView`; CSP en el Caddyfile y cabeceras de seguridad al servir el cliente desde Express; Dockerfile o unidad systemd; permisos 0700 de `data/` y `data/backups`; botón «Reintentar» si falla `/api/me`; prueba de humo del servidor compilado en CI y `npm audit` sin bloquear PRs; Ingresos; recuperación de contraseña por correo (hoy solo el comando de administración). Búsqueda en SQL: descartada por ahora (ver arriba).
