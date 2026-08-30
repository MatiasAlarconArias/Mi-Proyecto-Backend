// =============================================================================
// repositories/leaveRequestRepo.js
// Acceso a datos de leave_requests — sin lógica de negocio
// =============================================================================

import { pool } from '../config/db.js'

/**
 * Lista solicitudes con filtros opcionales.
 */
const findAll = async (companyId, { employeeId, managerId, status, type, fromDate, toDate } = {}) => {
    const conditions = [`lr.company_id = $1`]
    const params     = [companyId]

    if (employeeId) { params.push(employeeId); conditions.push(`lr.employee_id = $${params.length}`) }
    if (managerId)  { params.push(managerId);  conditions.push(`e.manager_id = $${params.length}`) }
    if (status)     { params.push(status);     conditions.push(`lr.status = $${params.length}`) }
    if (type)       { params.push(type);       conditions.push(`lr.type = $${params.length}`) }
    if (fromDate)   { params.push(fromDate);   conditions.push(`lr.start_date >= $${params.length}`) }
    if (toDate)     { params.push(toDate);     conditions.push(`lr.end_date <= $${params.length}`) }

    const { rows } = await pool.query(
        `SELECT lr.*,
                e.nombre || ' ' || e.apellido AS employee_name,
                e.cargo                        AS employee_cargo,
                e.fecha_contrato,
                e.vacation_balance
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY lr.created_at DESC`,
        params
    )
    return rows
}

/**
 * Busca una solicitud por ID.
 */
const findById = async (id, companyId) => {
    const { rows } = await pool.query(
        `SELECT lr.*,
                e.nombre || ' ' || e.apellido AS employee_name,
                e.cargo                        AS employee_cargo,
                e.fecha_contrato,
                e.vacation_balance,
                e.manager_id
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
         WHERE lr.id = $1 AND lr.company_id = $2`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Calcula dias habiles con la misma funcion usada por el trigger de DB.
 */
const calculateBusinessDays = async (companyId, startDate, endDate) => {
    const { rows } = await pool.query(
        `SELECT business_days($1, $2, $3) AS days_count`,
        [startDate, endDate, companyId]
    )
    return Number(rows[0]?.days_count ?? 0)
}

/**
 * Crea una solicitud nueva (CU-EMP-01, CU-EMP-03).
 * El trigger de DB calculará days_count automáticamente.
 */
const create = async ({ companyId, employeeId, type, startDate, endDate, employeeNotes, documentUrl }) => {
    const { rows } = await pool.query(
        `INSERT INTO leave_requests
            (company_id, employee_id, type, start_date, end_date, employee_notes, document_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING *`,
        [companyId, employeeId, type, startDate, endDate, employeeNotes, documentUrl]
    )
    return rows[0]
}

/**
 * Cambia el status de la solicitud y registra quién la resolvió.
 * El trigger de DB descuenta el saldo si status = 'approved'.
 */
const updateStatus = async (id, companyId, { status, resolvedBy, rejectionReason }) => {
    const { rows } = await pool.query(
        `UPDATE leave_requests
         SET status           = $3,
             resolved_by      = $4,
             resolved_at      = NOW(),
             rejection_reason = $5
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId, status, resolvedBy, rejectionReason]
    )
    return rows[0] ?? null
}

/**
 * Cancela una solicitud (solo si está pendiente).
 */
const cancel = async (id, companyId, employeeId) => {
    const { rows } = await pool.query(
        `UPDATE leave_requests
         SET status = 'cancelled'
         WHERE id = $1 AND company_id = $2 AND employee_id = $3
           AND status = 'pending'
         RETURNING *`,
        [id, companyId, employeeId]
    )
    return rows[0] ?? null
}

/**
 * Ausencias aprobadas del equipo de un manager en un rango de fechas.
 * Usado para el calendario (CU-EMP-07, CU-JEF-03).
 */
const findTeamAbsences = async (companyId, managerId, fromDate, toDate) => {
    const { rows } = await pool.query(
        `SELECT lr.id, lr.employee_id, lr.type, lr.start_date, lr.end_date, lr.days_count,
                e.nombre || ' ' || e.apellido AS employee_name
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
         WHERE lr.company_id = $1
           AND e.manager_id = $2
           AND lr.status = 'approved'
           AND lr.start_date <= $4
           AND lr.end_date >= $3
         ORDER BY lr.start_date ASC`,
        [companyId, managerId, fromDate, toDate]
    )
    return rows
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    findAll,
    findById,
    calculateBusinessDays,
    create,
    updateStatus,
    cancel,
    findTeamAbsences,
}
