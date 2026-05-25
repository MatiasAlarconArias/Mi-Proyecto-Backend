// =============================================================================
// repositories/employeeRepo.js
// Acceso a datos de la tabla employees — sin lógica de negocio
// =============================================================================

import { pool } from '../config/db.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Establece el company_id en la sesión de PostgreSQL para activar RLS.
 */
const setTenantContext = async (client, companyId) => {
    await client.query(
        `SELECT set_config('app.current_company_id', $1, true)`,
        [companyId]
    )
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Retorna todos los empleados activos de una empresa.
 */
const findAll = async (companyId, { status, departamento } = {}) => {
    const conditions = [`company_id = $1`]
    const params = [companyId]

    if (status) {
        params.push(status)
        conditions.push(`status = $${params.length}`)
    }
    if (departamento) {
        params.push(departamento)
        conditions.push(`departamento = $${params.length}`)
    }

    const { rows } = await pool.query(
        `SELECT id, company_id, user_id, rut, nombre, apellido, email, telefono,
                cargo, departamento, fecha_contrato, manager_id,
                vacation_balance, status, created_at
         FROM employees
         WHERE ${conditions.join(' AND ')}
         ORDER BY apellido, nombre`,
        params
    )
    return rows
}

/**
 * Busca un empleado por ID.
 */
const findById = async (id, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM employees WHERE id = $1 AND company_id = $2`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Busca un empleado por user_id (para el endpoint /me).
 */
const findByUserId = async (userId, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM employees WHERE user_id = $1 AND company_id = $2`,
        [userId, companyId]
    )
    return rows[0] ?? null
}

/**
 * Busca un empleado por RUT dentro de una empresa.
 */
const findByRut = async (rut, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM employees WHERE rut = $1 AND company_id = $2`,
        [rut, companyId]
    )
    return rows[0] ?? null
}

const findByRuts = async (ruts, companyId) => {
    if (!ruts.length) return []

    const { rows } = await pool.query(
        `SELECT id, rut, email
         FROM employees
         WHERE company_id = $1 AND rut = ANY($2::text[])`,
        [companyId, ruts]
    )
    return rows
}

const findByEmails = async (emails, companyId) => {
    if (!emails.length) return []

    const { rows } = await pool.query(
        `SELECT id, rut, LOWER(email) AS email
         FROM employees
         WHERE company_id = $1 AND LOWER(email) = ANY($2::text[])`,
        [companyId, emails]
    )
    return rows
}

/**
 * Crea un empleado nuevo (CU-RRHH-01).
 */
const create = async ({
    companyId, userId, rut, nombre, apellido, email, telefono,
    fechaNacimiento, cargo, departamento, fechaContrato, managerId,
    vacationBalance, banco, tipoCuenta, numeroCuenta, afp, isapre,
}) => {
    const { rows } = await pool.query(
        `INSERT INTO employees (
            company_id, user_id, rut, nombre, apellido, email, telefono,
            fecha_nacimiento, cargo, departamento, fecha_contrato, manager_id,
            vacation_balance, banco, tipo_cuenta, numero_cuenta, afp, isapre
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        RETURNING *`,
        [companyId, userId, rut, nombre, apellido, email, telefono,
         fechaNacimiento, cargo, departamento, fechaContrato, managerId,
         vacationBalance ?? 15, banco, tipoCuenta, numeroCuenta, afp, isapre]
    )
    return rows[0]
}

/**
 * Actualiza datos generales de un empleado.
 */
const update = async (id, companyId, fields) => {
    const allowed = ['nombre', 'apellido', 'email', 'telefono', 'cargo',
                     'departamento', 'fecha_contrato', 'manager_id', 'status', 'vacation_balance']
    const setClauses = []
    const params = [id, companyId]

    for (const [key, value] of Object.entries(fields)) {
        if (allowed.includes(key) && value !== undefined) {
            params.push(value)
            setClauses.push(`${key} = $${params.length}`)
        }
    }

    if (setClauses.length === 0) return null

    const { rows } = await pool.query(
        `UPDATE employees
         SET ${setClauses.join(', ')}
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        params
    )
    return rows[0] ?? null
}

/**
 * Guarda una solicitud de cambio de datos sensibles como pendiente.
 * Requiere columna: ALTER TABLE employees ADD COLUMN IF NOT EXISTS pending_changes JSONB;
 */
const storePendingChanges = async (id, companyId, changes) => {
    const { rows } = await pool.query(
        `UPDATE employees
         SET pending_changes = $3
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId, JSON.stringify(changes)]
    )
    return rows[0] ?? null
}

/**
 * Aplica los cambios pendientes a los campos reales y limpia pending_changes.
 */
const applyPendingChanges = async (id, companyId) => {
    const { rows } = await pool.query(
        `UPDATE employees
         SET banco            = COALESCE((pending_changes->>'banco'),         banco),
             tipo_cuenta      = COALESCE((pending_changes->>'tipoCuenta'),    tipo_cuenta),
             numero_cuenta    = COALESCE((pending_changes->>'numeroCuenta'),  numero_cuenta),
             afp              = COALESCE((pending_changes->>'afp'),           afp),
             isapre           = COALESCE((pending_changes->>'isapre'),        isapre),
             pending_changes  = NULL
         WHERE id = $1 AND company_id = $2 AND pending_changes IS NOT NULL
         RETURNING *`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Rechaza los cambios pendientes (limpia pending_changes sin aplicar).
 */
const clearPendingChanges = async (id, companyId) => {
    const { rows } = await pool.query(
        `UPDATE employees
         SET pending_changes = NULL
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Lista empleados con solicitudes de datos pendientes.
 */
const findAllWithPending = async (companyId) => {
    const { rows } = await pool.query(
        `SELECT id, rut, nombre, apellido, cargo, departamento, pending_changes, status
         FROM employees
         WHERE company_id = $1 AND pending_changes IS NOT NULL
         ORDER BY apellido, nombre`,
        [companyId]
    )
    return rows
}

/**
 * Actualiza datos sensibles (banco, AFP, ISAPRE) — solo tras aprobación de RRHH.
 */
const updateSensitiveData = async (id, companyId, { banco, tipoCuenta, numeroCuenta, afp, isapre }) => {
    const { rows } = await pool.query(
        `UPDATE employees
         SET banco         = COALESCE($3, banco),
             tipo_cuenta   = COALESCE($4, tipo_cuenta),
             numero_cuenta = COALESCE($5, numero_cuenta),
             afp           = COALESCE($6, afp),
             isapre        = COALESCE($7, isapre)
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId, banco, tipoCuenta, numeroCuenta, afp, isapre]
    )
    return rows[0] ?? null
}

/**
 * Cambia el status del empleado (active/inactive/on_leave).
 */
const updateStatus = async (id, companyId, status) => {
    const { rows } = await pool.query(
        `UPDATE employees SET status = $3
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId, status]
    )
    return rows[0] ?? null
}

/**
 * Actualiza el manager de un empleado (reorganiza el organigrama).
 */
const updateManager = async (id, companyId, managerId) => {
    const { rows } = await pool.query(
        `UPDATE employees SET manager_id = $3
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId, managerId]
    )
    return rows[0] ?? null
}

/**
 * Retorna el árbol de subordinados usando el CTE recursivo de la DB.
 */
const findSubordinates = async (managerId) => {
    const { rows } = await pool.query(
        `SELECT * FROM get_subordinates($1)`,
        [managerId]
    )
    return rows
}

/**
 * Retorna los subordinados directos de un manager.
 */
const findDirectReports = async (managerId, companyId) => {
    const { rows } = await pool.query(
        `SELECT id, rut, nombre, apellido, cargo, departamento, status
         FROM employees
         WHERE manager_id = $1 AND company_id = $2 AND status = 'active'
         ORDER BY apellido, nombre`,
        [managerId, companyId]
    )
    return rows
}

/**
 * Verifica si el empleado B es subordinado (directo o indirecto) del empleado A.
 * Previene ciclos en el organigrama (CU-RRHH-02).
 */
const isSubordinate = async (potentialSubordinateId, managerId) => {
    const { rows } = await pool.query(
        `SELECT id FROM get_subordinates($1) WHERE id = $2`,
        [managerId, potentialSubordinateId]
    )
    return rows.length > 0
}

/**
 * Elimina un empleado de forma permanente.
 */
const remove = async (id, companyId) => {
    const { rows } = await pool.query(
        `DELETE FROM employees WHERE id = $1 AND company_id = $2 RETURNING *`,
        [id, companyId]
    )
    return rows[0] ?? null
}

const bulkCreateWithUsers = async (companyId, employees) => {
    const client = await pool.connect()

    try {
        await client.query('BEGIN')

        const userPayload = employees.map(employee => ({
            email: employee.email,
            passwordHash: employee.passwordHash,
            role: 'employee',
            mustChangePassword: true,
        }))

        const { rows: userRows } = await client.query(
            `WITH input AS (
                SELECT *
                FROM jsonb_to_recordset($1::jsonb)
                AS x(email text, "passwordHash" text, role text, "mustChangePassword" boolean)
             )
             INSERT INTO users (
                company_id, email, password_hash, role,
                must_change_password, password_set_at
             )
             SELECT
                $2, LOWER(email), "passwordHash", role::user_role,
                "mustChangePassword", NULL
             FROM input
             RETURNING id, LOWER(email) AS email, company_id`,
            [JSON.stringify(userPayload), companyId]
        )

        const userIdByEmail = new Map(userRows.map(user => [user.email, user.id]))
        const employeePayload = employees.map(employee => ({
            rut: employee.rut,
            userId: userIdByEmail.get(employee.email),
            nombre: employee.nombre,
            apellido: employee.apellido,
            email: employee.email,
            cargo: employee.cargo,
            departamento: employee.departamento,
            fechaContrato: employee.fechaIngreso,
            status: employee.status,
        }))

        const { rows: employeeRows } = await client.query(
            `WITH input AS (
                SELECT *
                FROM jsonb_to_recordset($1::jsonb)
                AS x(
                    rut text,
                    "userId" uuid,
                    nombre text,
                    apellido text,
                    email text,
                    cargo text,
                    departamento text,
                    "fechaContrato" date,
                    status text
                )
             )
             INSERT INTO employees (
                company_id, user_id, rut, nombre, apellido, email,
                cargo, departamento, fecha_contrato, status
             )
             SELECT
                $2, "userId", rut, nombre, apellido, LOWER(email),
                cargo, NULLIF(departamento, ''), "fechaContrato", status::employee_status
             FROM input
             RETURNING id, rut`,
            [JSON.stringify(employeePayload), companyId]
        )

        const employeeIdByRut = new Map(employeeRows.map(employee => [employee.rut, employee.id]))
        const managerPayload = employees
            .filter(employee => employee.managerRut)
            .map(employee => ({
                rut: employee.rut,
                managerId: employee.managerId ?? employeeIdByRut.get(employee.managerRut),
            }))

        if (managerPayload.length) {
            await client.query(
                `WITH input AS (
                    SELECT *
                    FROM jsonb_to_recordset($1::jsonb)
                    AS x(rut text, "managerId" uuid)
                 )
                 UPDATE employees e
                 SET manager_id = input."managerId"
                 FROM input
                 WHERE e.company_id = $2 AND e.rut = input.rut`,
                [JSON.stringify(managerPayload), companyId]
            )
        }

        await client.query('COMMIT')

        return {
            createdEmployees: employeeRows.length,
            createdUsers: userRows.length,
            users: userRows,
        }
    } catch (error) {
        await client.query('ROLLBACK')
        throw error
    } finally {
        client.release()
    }
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    setTenantContext,
    findAll,
    findById,
    findByRut,
    findByRuts,
    findByEmails,
    findByUserId,
    create,
    update,
    updateSensitiveData,
    storePendingChanges,
    applyPendingChanges,
    clearPendingChanges,
    findAllWithPending,
    updateStatus,
    updateManager,
    findSubordinates,
    findDirectReports,
    isSubordinate,
    remove,
    bulkCreateWithUsers,
}
