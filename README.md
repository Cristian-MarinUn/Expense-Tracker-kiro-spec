# Seguidor de Gastos

Aplicación web con cuentas de usuario (correo y contraseña) para registrar, filtrar y resumir gastos personales, con presupuestos opcionales por categoría. Los datos se guardan en una base de datos SQLite local.

## Funcionalidades

- **Gastos**: crear, consultar, editar y eliminar (con confirmación en la interfaz).
- **Categorías**: crear, renombrar y eliminar categorías propias.
- **Filtros y búsqueda**: filtrado de la lista de gastos mediante parámetros de consulta en `GET /api/expenses`.
- **Resúmenes**: total por periodo (día, semana, mes o rango de fechas) y desglose por categoría.
- **Presupuestos** (se pueden desactivar con `BUDGETS_ENABLED=false`): límites por categoría y periodo, con alertas al alcanzar el 80 % y el 100 %.
- **Persistencia**: SQLite mediante `better-sqlite3`.
- **Ingresos**: la sección existe en la interfaz, pero es solo un marcador provisional ("disponible próximamente").

## Stack

- TypeScript en todo el monorepo (npm workspaces).
- Cliente: React 19, Vite 7, Tailwind CSS 4, TanStack Query.
- Servidor: Node.js, Express 5, better-sqlite3.
- Herramientas: ESLint, Vitest, fast-check, Testing Library, Supertest.

## Estructura

```
packages/
  shared/   Tipos, validadores, dinero, normalización y cálculo de periodos compartidos
  server/   API REST (Express), lógica de dominio y persistencia SQLite
  client/   Interfaz web (React + Vite)
.kiro/specs/expense-tracker/   Requisitos, diseño y plan de tareas
```

## Requisitos previos

- Node.js 20.19 o superior (requisito de Vite 7; el proyecto se ha desarrollado con Node 24) y npm.
- `better-sqlite3` es un módulo nativo: si no hay binario precompilado para tu plataforma, npm lo compilará y necesitará las herramientas de compilación de C++ (en Windows, Visual Studio Build Tools).

## Instalación

```bash
npm install
```

## Ejecución

**Desarrollo.** Compila y arranca el servidor en el puerto 3000 y el cliente Vite, que redirige `/api` a `localhost:3000`:

```bash
npm run dev
```

Abre http://localhost:5173. El servidor no recarga al cambiar el código del servidor; reinicia el comando para aplicar esos cambios.

**Servidor solo.** Compila y arranca la API en http://localhost:3000:

```bash
npm run start
```

`npm run start` no sirve el cliente; para la interfaz usa `npm run dev`. La compilación del cliente (`npm run build -w @expense-tracker/client`) genera `packages/client/dist-web`.

## Variables de entorno

Se leen en el servidor (`packages/server/src/config.ts`). Un valor no válido hace que el servidor falle al arrancar.

| Variable | Por defecto | Descripción |
|----------|-------------|-------------|
| `PORT` | `3000` | Puerto HTTP (0-65535) |
| `DB_PATH` | `data/expenses.db` | Archivo SQLite, relativo al directorio de trabajo |
| `BUDGETS_ENABLED` | `true` | Habilita presupuestos y alertas; si es `false`, `/api/budgets` responde 404 |
| `TZ` | zona local | Zona horaria IANA (por ejemplo `Europe/Madrid`) |

## Scripts

Desde la raíz:

| Script | Acción |
|--------|--------|
| `npm run dev` | Servidor y cliente en modo desarrollo |
| `npm run build` | Compila los paquetes (`tsc -b`) |
| `npm run start` | Compila y arranca el servidor |
| `npm run lint` | ESLint y comprobación de tipos |
| `npm test` | Ejecuta Vitest una vez |

## API REST

| Método y ruta | Descripción |
|---------------|-------------|
| `GET /api/status` | Estado de carga de datos |
| `GET /api/config` | Configuración visible para el cliente (`budgetsEnabled`) |
| `GET, POST /api/expenses` | Listar (con filtros) y crear gastos |
| `GET, PUT, DELETE /api/expenses/:id` | Consultar, editar y eliminar un gasto |

`GET /api/expenses` está paginado: `limit` (1 a 500, por defecto 200) y `cursor`. El cuerpo sigue siendo un array y, si quedan más gastos, la respuesta trae la cabecera `X-Next-Cursor` con el cursor de la página siguiente (el orden es el mismo: fecha desc, creación desc, id). Un `limit` o `cursor` inválidos dan `400 INVALID_PAGE_REQUEST`. Los resúmenes y alertas no dependen de la página. La búsqueda por texto se aplica antes del límite.
| `GET, POST /api/categories` | Listar y crear categorías |
| `PUT, DELETE /api/categories/:id` | Editar y eliminar una categoría |
| `GET /api/summary/total` | Total del periodo |
| `GET /api/summary/by-category` | Total por categoría del periodo |
| `GET, POST /api/budgets` | Listar y crear presupuestos |
| `GET /api/budgets/alerts` | Alertas de presupuesto (80 % y 100 %) |
| `GET, PUT, DELETE /api/budgets/:id` | Consultar, editar y eliminar un presupuesto |

Los resúmenes y las alertas aceptan `periodType`, `referenceDate`, `dateFrom` y `dateTo`.

## Especificación

- [Requisitos](.kiro/specs/expense-tracker/requirements.md)
- [Diseño](.kiro/specs/expense-tracker/design.md)
- [Tareas](.kiro/specs/expense-tracker/tasks.md)

## Estado del proyecto

Proyecto en desarrollo (versión 0.1.0). La API, la lógica de dominio y la interfaz de gastos, categorías, resúmenes y presupuestos están implementadas. Los tres paquetes tienen pruebas automatizadas que se ejecutan en GitHub Actions: unitarias y de propiedades (fast-check), de integración de la API (Supertest sobre SQLite) y de componentes del cliente (Testing Library). La sección Ingresos no está implementada. Licencia: [MIT](LICENSE).

## Despliegue con HTTPS

La aplicación escucha por defecto en `127.0.0.1` y sirve también el cliente compilado, así que un solo proceso basta. Para exponerla en internet pon un proxy inverso con HTTPS delante; en [`deploy/Caddyfile`](deploy/Caddyfile) hay un ejemplo con Caddy (certificado automático). Pasos:

1. Apunta tu dominio (registro DNS) a este equipo y abre los puertos 80 y 443.
2. Arranca la aplicación solo en local, con estas variables de entorno (el servidor no lee archivos `.env`):

   | Variable | Valor | Para qué |
   |---|---|---|
   | `COOKIE_SECURE` | `true` | La cookie de sesión solo viaja por HTTPS. |
   | `TRUST_PROXY` | `true` | Express usa `X-Forwarded-For`/`-Proto` del proxy (límite de intentos por IP real). |
   | `HOST` / `PORT` | `127.0.0.1` / `3000` | Solo accesible a través del proxy. |
   | `NODE_ENV` | `production` | Endurece la validación: si `HOST` no es local y `COOKIE_SECURE` es `false`, el servidor no arranca; con `HOST` local y `TRUST_PROXY=false` avisa (probable proxy delante). |
   | `DB_PATH`, `BACKUP_DIR`, `BACKUP_KEEP` | opcional | Ruta de la base y de las copias diarias. |

   ```bash
   NODE_ENV=production COOKIE_SECURE=true TRUST_PROXY=true npm run start:prod
   ```

3. Ejecuta `caddy run --config deploy/Caddyfile` (con tu dominio en el archivo).

No actives `TRUST_PROXY` si la aplicación es accesible directamente sin proxy: cualquiera podría falsear su IP. Las copias de `BACKUP_DIR` están en el mismo disco que la base; llévalas también a otro sitio.

## Arranque seguro de la base y copias de seguridad

- **Archivo ilegible o dañado** (no es SQLite o falla `quick_check`): se mueve a `<DB_PATH>.corrupt-<fecha>` y el servidor arranca con una base vacía, avisando en la interfaz.
- **Cualquier otro fallo** (versión de esquema desconocida o posterior, tablas que faltan, error al copiar antes de migrar, migración que falla, base bloqueada): el servidor **no arranca** y muestra el motivo. El archivo no se mueve ni se borra. Si hay una migración pendiente, antes se guarda `<DB_PATH>.pre-migracion-vN`.
- **Copias diarias** (`BACKUP_DIR`): la copia se verifica con `quick_check` antes de sustituir a la del día; no sustituye a una copia del mismo día con más datos; no se hacen copias sin usuarios registrados ni en un arranque con `dataLoadError`.

Para **restaurar** una copia:

1. Para el servidor.
2. Mueve a un lado `data/expenses.db` y borra `data/expenses.db-wal` y `data/expenses.db-shm` (o los de tu `DB_PATH`).
3. Copia `data/backups/expenses-AAAA-MM-DD.db` a `DB_PATH`.
4. Arranca el servidor y comprueba que puedes iniciar sesión y ves tus datos.

## Restablecer una contraseña

No hay recuperación por correo. Si alguien olvida su contraseña, quien administra el servidor puede restablecerla desde el equipo donde corre la aplicación (usa `DB_PATH`, igual que el servidor):

```bash
npm run reset-password -- persona@example.com
```

Pide la contraseña nueva dos veces, sin mostrarla en pantalla, con las mismas reglas que el registro (8 a 128 caracteres). Cambia la contraseña y **cierra todas las sesiones** de esa cuenta. Si no hay terminal, se puede pasar con la variable `RESET_PASSWORD_NEW` (queda en el entorno del proceso: úsala solo en un equipo de confianza). Si el correo no existe no cambia nada. Funciona con el servidor encendido o apagado; no crea la base si no existe.
