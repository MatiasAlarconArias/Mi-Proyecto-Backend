// =============================================================================
// repositories/approvalLogRepo.js
// Audit trail inmutable — solo inserts, nunca updates ni deletes
// =============================================================================

import { pool } from '../config/db.js'

/**
 * Inserta una entrada en el audit trail (CU-RRHH-06).
 * Nunca lanza si falla — el log no debe interrumpir el flujo principal.
 */
const log = async ({
    companyId,
    entityType,
    entityId,
    action,
    actorId    = null,
    actorRole,
    oldData    = null,
    newData    = null,
    notes      = null,
}) => {
    try {
        const { rows } = await pool.query(
            `INSERT INTO approval_log
                (company_id, entity_type, entity_id, action, actor_id, actor_role, old_data, new_data, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
             RETURNING *`,
            [
                companyId, entityType, entityId, action,
                actorId, actorRole,
                oldData ? JSON.stringify(oldData) : null,
                newData ? JSON.stringify(newData) : null,
                notes,
            ]
        )
        return rows[0]
    } catch (err) {
        console.error('[approval_log] Error al registrar:', err.message)
        return null
    }
}

/**
 * Retorna entradas del log con filtros opcionales (CU-RRHH-06).
 */
const findAll = async (companyId, { entityType, entityId, actorId, fromDate, toDate, limit = 100, offset = 0 } = {}) => {
    const conditions = [`al.company_id = $1`]
    const params     = [companyId]

    if (entityType) { params.push(entityType); conditions.push(`al.entity_type = $${params.length}`) }
    if (entityId)   { params.push(entityId);   conditions.push(`al.entity_id = $${params.length}`) }
    if (actorId)    { params.push(actorId);    conditions.push(`al.actor_id = $${params.length}`) }
    if (fromDate)   { params.push(fromDate);   conditions.push(`al.created_at >= $${params.length}`) }
    if (toDate)     { params.push(toDate);     conditions.push(`al.created_at <= $${params.length}`) }

    params.push(limit, offset)

    const { rows } = await pool.query(
        `SELECT al.*,
                e.nombre || ' ' || e.apellido AS actor_name
         FROM approval_log al
         LEFT JOIN employees e ON e.id = al.actor_id AND e.company_id = al.company_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY al.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
    )
    return rows
}

/**
 * Retorna el historial completo de una entidad (ej: una leave_request).
 */
const findByEntity = async (companyId, entityType, entityId) => {
    const { rows } = await pool.query(
        `SELECT al.*,
                e.nombre || ' ' || e.apellido AS actor_name
         FROM approval_log al
         LEFT JOIN employees e ON e.id = al.actor_id AND e.company_id = al.company_id
         WHERE al.company_id = $1 AND al.entity_type = $2 AND al.entity_id = $3
         ORDER BY al.created_at ASC`,
        [companyId, entityType, entityId]
    )
    return rows
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default { log, findAll, findByEntity }
