// =============================================================================
// repositories/holidayRepo.js
// Acceso a datos de la tabla holidays
// =============================================================================

import { pool } from '../config/db.js'

/**
 * Retorna los feriados visibles para una empresa:
 * los nacionales (company_id IS NULL) + los propios.
 */
const findByCompany = async (companyId, year) => {
    const params = [companyId]
    let yearFilter = ''

    if (year) {
        params.push(year)
        yearFilter = `AND EXTRACT(YEAR FROM date) = $${params.length}`
    }

    const { rows } = await pool.query(
        `SELECT * FROM holidays
         WHERE (company_id IS NULL OR company_id = $1)
         ${yearFilter}
         ORDER BY date ASC`,
        params
    )
    return rows
}

/**
 * Busca un feriado por fecha y empresa (para validar duplicados).
 */
const findByDate = async (date, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM holidays
         WHERE date = $1 AND (company_id = $2 OR company_id IS NULL)`,
        [date, companyId]
    )
    return rows[0] ?? null
}

/**
 * Crea un feriado propio de la empresa (CU-RRHH-03).
 */
const create = async ({ companyId, date, name }) => {
    const { rows } = await pool.query(
        `INSERT INTO holidays (company_id, date, name, type)
         VALUES ($1, $2, $3, 'company')
         RETURNING *`,
        [companyId, date, name]
    )
    return rows[0]
}

/**
 * Actualiza un feriado de empresa (solo company holidays, no nacionales).
 */
const update = async (id, companyId, { date, name }) => {
    const { rows } = await pool.query(
        `UPDATE holidays
         SET date = $3, name = $4
         WHERE id = $1 AND company_id = $2 AND type = 'company'
         RETURNING *`,
        [id, companyId, date, name]
    )
    return rows[0] ?? null
}

/**
 * Elimina un feriado de empresa (solo company holidays, no nacionales).
 */
const remove = async (id, companyId) => {
    const { rows } = await pool.query(
        `DELETE FROM holidays
         WHERE id = $1 AND company_id = $2 AND type = 'company'
         RETURNING *`,
        [id, companyId]
    )
    return rows[0] ?? null
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    findByCompany,
    findByDate,
    create,
    update,
    remove,
}
