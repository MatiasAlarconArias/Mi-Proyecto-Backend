# Mi-Proyecto-Backend - Contexto y Arquitectura del Proyecto

API REST multitenant para la gestión de **Recursos Humanos (RRHH)** orientada a la legislación y operaciones laborales de Chile.  
Desarrollada en **Node.js (ES Modules) + Express 5 + PostgreSQL (`pg`)**, con arquitectura por capas (Rutas → Controladores → Servicios → Repositorios).

Soporta multitenancy con aislamiento por empresa (`company_id`), roles de usuario (RBAC), cálculo de vacaciones hábiles chilenas, flujos de onboarding, generación de certificados con Puppeteer y registro de auditoría.

---

## 📁 Mapa de Carpetas y Archivos

### Raíz del Proyecto
* **`package.json`**: Dependencias clave (`express@5`, `pg`, `jsonwebtoken`, `puppeteer`, `cors`, `dotenv`, `nodemon`).
* **`.env`**: Configuración de entorno (puerto, conexión PostgreSQL `DATABASE_URL`, `JWT_SECRET`, etc.).
* **`src/index.js`**: Punto de entrada de la aplicación. Inicializa la conexión a la base de datos (`connectDB()`) y levanta el servidor HTTP.
* **`src/app.js`**: Instancia Express, configura CORS, parseo JSON, monta los routers bajo `/api/*`, define el endpoint de salud (`/health`) y el middleware global de errores.

---

### `src/config/` (Configuración e Infraestructura)
* **`src/config/db.js`**: Crea y exporta el pool de conexiones de PostgreSQL (`pg.Pool`) y la función `connectDB` que valida la conectividad al arrancar.

---

### `src/middlewares/` (Seguridad y Contexto)
* **`src/middlewares/auth.js`**:
  * `requireAuth`: Valida el token JWT en `Authorization: Bearer <token>`, comprueba que el usuario esté activo y que la empresa no esté suspendida/cancelada. Adjunta `req.user` y resuelve `req.tenantId`.
  * `requireRole(...roles)`: Validador de RBAC (`superadmin`, `admin_rrhh`, `manager`, `employee`).
  * `requireTenant`: Asegura que la petición tenga un inquilino/empresa resuelta (el superadmin puede impersonar pasando `?companyId=...`).
  * `setTenantContext`: Inyecta el ID del inquilino en la sesión o en `res.locals.companyId`.

---

### `src/routes/` (Definición de Endpoints)
Montan los endpoints REST y aplican los middlewares de autenticación y rol:
* **`authRoutes.js`** (`/api/auth`): Login, registro de usuarios y consulta del usuario autenticado (`/me`).
* **`companyRoutes.js`** (`/api/companies`): CRUD de empresas, cambio de planes (`small`, `medium`, `large`), suspensión, reactivación y eliminación (exclusivo `superadmin`).
* **`employeeRoutes.js`** (`/api/employees`): Perfil del empleado (`/me`), CRUD de nómina, organigrama (subordinados y reportes directos), asignación de jefaturas y desactivación.
* **`leaveRequestRoutes.js`** (`/api/leave-requests`): Solicitud de vacaciones y permisos, aprobación/rechazo por manager o RRHH, cancelación y vista de ausencias del equipo.
* **`certificateRoutes.js`** (`/api/certificates`): Gestión de plantillas de certificados laborales y emisión/descarga de certificados.
* **`onboardingRoutes.js`** (`/api/onboarding`): Creación y administración de checklists de ingreso, asignación de procesos de inducción y completado de tareas.
* **`holidayRoutes.js`** (`/api/holidays`): Consulta y mantenimiento de feriados oficiales en Chile para cálculos de días hábiles.
* **`approvalLogRoutes.js`** (`/api/audit-log`): Historial y trazabilidad de eventos de aprobación o rechazo.
* **`superadminCompanyRoutes.js`** (`/api/superadmin/companies`): Importación masiva de empleados por CSV para una empresa (`/:companyId/employees/import`).
* **`superadminUserRoutes.js`** (`/api/superadmin/users`): Envío de enlaces de activación de cuenta (`/:userId/send-activation-link`).

---

### `src/controllers/` (Capa de Presentación HTTP)
Valida parámetros de entrada (`req.body`, `req.params`, `req.query`), invoca los servicios de negocio y formatea las respuestas JSON (`{ ok: true, data }`):
* **`authController.js`**: Manejo de login, registro y perfil actual.
* **`Companycontroller.js`**: Control de ciclo de vida de clientes/empresas.
* **`employeeController.js`**: Peticiones de ficha de empleado, jefaturas y nómina.
* **`employeeImportController.js`**: Recepción y procesamiento del archivo CSV de empleados para el superadmin.
* **`leaveRequestController.js`**: Gestión de solicitudes de ausencia y vacaciones.
* **`certificateController.js`**: Peticiones de plantillas y generación de certificados.
* **`onboardingController.js`**: Gestión de procesos y tareas de bienvenida.
* **`holidayController.js`**: Listado y creación de feriados.
* **`approvalLogController.js`**: Consulta de registros de auditoría.

---

### `src/service/` (Lógica de Negocio y Reglas del Dominio)
Concentra las validaciones de negocio, cálculos y orquestación:
* **`authService.js`**: Criptografía de contraseñas, generación y verificación de JWT.
* **`companyService.js`**: Reglas de suscripción, límites y cambios de estado de tenants.
* **`employeeService.js`**: Validaciones de RUT chileno, duplicidad de datos, alta de usuarios vinculados a empleados.
* **`leaveRequestService.js`**: Valida disponibilidad de días, solapamientos, flujo de estados (pendiente, aprobado, rechazado) y descuenta saldo de vacaciones.
* **`vacationAccrualService.js`**: Cálculo y acumulación de vacaciones según normativa chilena (15 días hábiles al año proporcionales por mes trabajado).
* **`certificateService.js`**: Sustitución de variables dinámicas en plantillas y renderizado a PDF mediante Puppeteer.
* **`onboardingService.js`**: Creación de instancias de inducción a partir de plantillas y seguimiento de hitos.
* **`holidayService.js`**: Identificación de días no hábiles para cálculo de periodos laborales.

---

### `src/repositories/` (Capa de Persistencia SQL)
Ejecuta sentencias SQL parametrizadas directas con PostgreSQL:
* **`companyRepo.js`**: Consultas a la tabla `companies`.
* **`userRepo.js`**: Consultas a la tabla `users`.
* **`employeeRepo.js`**: Consultas a la tabla `employees` con filtros por empresa, estado o departamento.
* **`leaveRequestRepo.js`**: Consultas a la tabla `leave_requests`.
* **`certificateRepo.js`**: Consultas a `certificate_templates` y `certificates`.
* **`onboardingRepo.js`**: Consultas a `onboarding_checklists`, `onboarding_tasks` y `employee_onboardings`.
* **`holidayRepo.js`**: Consultas a `holidays`.
* **`approvalLogRepo.js`**: Consultas a `approval_logs`.

---

### `src/db/` (Base de Datos)
* **`migrations/`**: Migraciones SQL versionadas:
  * `001_create_companies.sql`: Creación de tenants y planes.
  * `002_create_users.sql`: Credenciales, roles y vinculación con tenant.
  * `003_create_employees.sql`: Ficha de colaboradores y datos laborales.
  * `004_create_holidays.sql`: Tabla de feriados nacionales.
  * `005_create_leave_requests.sql`: Solicitudes de vacaciones y permisos.
  * `006_create_certificates.sql`: Plantillas y emisión de certificados.
  * `007_create_onboarding.sql`: Sistema de checklists y tareas de inducción.
  * `008_vacation_v1_chile.sql`: Soporte para cálculo de vacaciones en Chile.
  * `009_remove_deferred_sensitive_employee_data.sql`: Ajustes de privacidad y datos diferidos.
  * `010_create_password_tokens.sql`: Tokens para activación y recuperación de contraseña.
  * `011_scope_user_email_by_company.sql`: Unicidad de email por empresa (tenant).
* **`seeds/`**: Datos de prueba y arranque:
  * `002_create_companies_seed.sql`: Empresas de prueba.
  * `003_seed_users_employees.sql`: Superadmin inicial, administradores de RRHH, jefaturas y empleados.

---

## ⚙️ Comandos de Desarrollo y Ejecución
* `npm run dev`: Inicia el servidor con recarga automática usando `nodemon`.
* `npm start`: Inicia el servidor en modo normal con `node`.
* `npm run db:init`: Ejecuta scripts de inicialización de base de datos.
