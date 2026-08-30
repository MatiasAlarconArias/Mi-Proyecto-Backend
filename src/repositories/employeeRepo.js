// =============================================================================
// repositories/employeeRepo.js
// Acceso a datos de la tabla employees — sin lógica de negocio
// =============================================================================

import { pool } from '../config/db.js'

const EMPLOYEE_COLUMNS = `
    id, company_id, user_id, rut, nombre, apellido, email, telefono,
    fecha_nacimiento, cargo, departamento, fecha_contrato, manager_id,
    vacation_balance, vacation_balance_cutoff_date, vacation_last_accrual_date,
    status, created_at, updated_at
`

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
                vacation_balance, vacation_balance_cutoff_date,
                vacation_last_accrual_date, status, created_at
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
        `SELECT ${EMPLOYEE_COLUMNS} FROM employees WHERE id = $1 AND company_id = $2`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Busca un empleado por user_id (para el endpoint /me).
 */
const findByUserId = async (userId, companyId) => {
    const { rows } = await pool.query(
        `SELECT ${EMPLOYEE_COLUMNS} FROM employees WHERE user_id = $1 AND company_id = $2`,
        [userId, companyId]
    )
    return rows[0] ?? null
}

/**
 * Busca un empleado por RUT dentro de una empresa.
 */
const findByRut = async (rut, companyId) => {
    const { rows } = await pool.query(
        `SELECT ${EMPLOYEE_COLUMNS} FROM employees WHERE rut = $1 AND company_id = $2`,
        [rut, companyId]
    )
    return rows[0] ?? null
}

/**
 * Crea un empleado nuevo (CU-RRHH-01).
 */
const create = async ({
    companyId, userId, rut, nombre, apellido, email, telefono,
    fechaNacimiento, cargo, departamento, fechaContrato, managerId,
    vacationBalance, vacationBalanceCutoffDate, vacationLastAccrualDate,
}) => {
    const { rows } = await pool.query(
        `INSERT INTO employees (
            company_id, user_id, rut, nombre, apellido, email, telefono,
            fecha_nacimiento, cargo, departamento, fecha_contrato, manager_id,
            vacation_balance, vacation_balance_cutoff_date, vacation_last_accrual_date
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
        RETURNING ${EMPLOYEE_COLUMNS}`,
        [companyId, userId, rut, nombre, apellido, email, telefono,
         fechaNacimiento, cargo, departamento, fechaContrato, managerId,
         vacationBalance ?? 0, vacationBalanceCutoffDate, vacationLastAccrualDate]
    )
    return rows[0]
}

/**
 * Actualiza datos generales de un empleado.
 */
const update = async (id, companyId, fields) => {
    const allowed = ['nombre', 'apellido', 'email', 'telefono', 'cargo',
                     'departamento', 'fecha_contrato', 'manager_id', 'status',
                     'vacation_balance', 'vacation_balance_cutoff_date',
                     'vacation_last_accrual_date']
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
         RETURNING ${EMPLOYEE_COLUMNS}`,
        params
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
         RETURNING ${EMPLOYEE_COLUMNS}`,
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
         RETURNING ${EMPLOYEE_COLUMNS}`,
        [id, companyId, managerId]
    )
    return rows[0] ?? null
}

/**
 * Retorna el árbol de subordinados usando el CTE recursivo de la DB.
 */
const findSubordinates = async (managerId, companyId) => {
    const { rows } = await pool.query(
        `WITH RECURSIVE org AS (
            SELECT e.id, e.nombre, e.apellido, e.cargo, e.manager_id, 1 AS depth
            FROM employees e
            WHERE e.manager_id = $1 AND e.company_id = $2 AND e.status = 'active'

            UNION ALL

            SELECT e.id, e.nombre, e.apellido, e.cargo, e.manager_id, org.depth + 1
            FROM employees e
            INNER JOIN org ON e.manager_id = org.id
            WHERE e.company_id = $2 AND e.status = 'active'
         )
         SELECT * FROM org`,
        [managerId, companyId]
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
 * Empleados activos que pueden acumular vacaciones.
 */
const findActiveForVacationAccrual = async (companyId = null) => {
    const params = []
    const conditions = [`status = 'active'`, `vacation_last_accrual_date IS NOT NULL`]

    if (companyId) {
        params.push(companyId)
        conditions.push(`company_id = $${params.length}`)
    }

    const { rows } = await pool.query(
        `SELECT id, company_id, vacation_balance, vacation_last_accrual_date
         FROM employees
         WHERE ${conditions.join(' AND ')}
         ORDER BY company_id, apellido, nombre`,
        params
    )
    return rows
}

/**
 * Suma dias acumulados y avanza la fecha de ultima acumulacion.
 */
const accrueVacationBalance = async (id, companyId, daysToAdd, newLastAccrualDate, expectedLastAccrualDate) => {
    const { rows } = await pool.query(
        `UPDATE employees
         SET vacation_balance = vacation_balance + $3,
             vacation_last_accrual_date = $4::date
         WHERE id = $1
           AND company_id = $2
           AND vacation_last_accrual_date = $5::date
         RETURNING ${EMPLOYEE_COLUMNS}`,
        [id, companyId, daysToAdd, newLastAccrualDate, expectedLastAccrualDate]
    )
    return rows[0] ?? null
}

/**
 * Verifica si el empleado B es subordinado (directo o indirecto) del empleado A.
 * Previene ciclos en el organigrama (CU-RRHH-02).
 */
const isSubordinate = async (potentialSubordinateId, managerId, companyId) => {
    const { rows } = await pool.query(
        `WITH RECURSIVE org AS (
            SELECT e.id
            FROM employees e
            WHERE e.manager_id = $1 AND e.company_id = $3

            UNION ALL

            SELECT e.id
            FROM employees e
            INNER JOIN org ON e.manager_id = org.id
            WHERE e.company_id = $3
         )
         SELECT id FROM org WHERE id = $2`,
        [managerId, potentialSubordinateId, companyId]
    )
    return rows.length > 0
}

/**
 * Elimina un empleado de forma permanente.
 */
const remove = async (id, companyId) => {
    const { rows } = await pool.query(
        `DELETE FROM employees WHERE id = $1 AND company_id = $2 RETURNING ${EMPLOYEE_COLUMNS}`,
        [id, companyId]
    )
    return rows[0] ?? null
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    setTenantContext,
    findAll,
    findById,
    findByRut,
    findByUserId,
    create,
    update,
    updateStatus,
    updateManager,
    findSubordinates,
    findDirectReports,
    findActiveForVacationAccrual,
    accrueVacationBalance,
    isSubordinate,
    remove,
}
