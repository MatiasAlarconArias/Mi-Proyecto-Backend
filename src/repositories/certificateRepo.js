// =============================================================================
// repositories/certificateRepo.js
// Acceso a datos de certificates y certificate_templates
// =============================================================================

import { pool } from '../config/db.js'

// ---------------------------------------------------------------------------
// Templates (CU-RRHH-05)
// ---------------------------------------------------------------------------

/**
 * Retorna las plantillas activas para una empresa:
 * las del sistema (company_id IS NULL) + las propias.
 */
const findTemplates = async (companyId, type) => {
    const params = [companyId]
    let typeFilter = ''

    if (type) {
        params.push(type)
        typeFilter = `AND type = $${params.length}`
    }

    const { rows } = await pool.query(
        `SELECT * FROM certificate_templates
         WHERE (company_id IS NULL OR company_id = $1)
           AND is_active = TRUE
         ${typeFilter}
         ORDER BY company_id NULLS FIRST, name`,
        params
    )
    return rows
}

/**
 * Busca una plantilla por ID.
 */
const findTemplateById = async (id) => {
    const { rows } = await pool.query(
        `SELECT * FROM certificate_templates WHERE id = $1`,
        [id]
    )
    return rows[0] ?? null
}

/**
 * Crea una plantilla propia de la empresa.
 */
const createTemplate = async ({ companyId, type, name, htmlContent }) => {
    const { rows } = await pool.query(
        `INSERT INTO certificate_templates (company_id, type, name, html_content)
         VALUES ($1,$2,$3,$4)
         RETURNING *`,
        [companyId, type, name, htmlContent]
    )
    return rows[0]
}

/**
 * Actualiza el HTML de una plantilla.
 */
const updateTemplate = async (id, companyId, { name, htmlContent, isActive }) => {
    const { rows } = await pool.query(
        `UPDATE certificate_templates
         SET name         = COALESCE($3, name),
             html_content = COALESCE($4, html_content),
             is_active    = COALESCE($5, is_active)
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId, name, htmlContent, isActive]
    )
    return rows[0] ?? null
}

// ---------------------------------------------------------------------------
// Certificates (CU-EMP-04, CU-SIS-03)
// ---------------------------------------------------------------------------

/**
 * Crea un registro de certificado con status 'pending'.
 */
const create = async ({ companyId, employeeId, templateId, type, snapshotData }) => {
    const { rows } = await pool.query(
        `INSERT INTO certificates (company_id, employee_id, template_id, type, snapshot_data)
         VALUES ($1,$2,$3,$4,$5)
         RETURNING *`,
        [companyId, employeeId, templateId, type, JSON.stringify(snapshotData)]
    )
    return rows[0]
}

/**
 * Actualiza el certificado tras la generación del PDF.
 */
const updateAfterGeneration = async (id, { r2Key, r2Url, sha256Hash, status, errorMessage }) => {
    const { rows } = await pool.query(
        `UPDATE certificates
         SET r2_key        = $2,
             r2_url        = $3,
             sha256_hash   = $4,
             status        = $5,
             error_message = $6,
             generated_at  = CASE WHEN $5 = 'generated' THEN NOW() ELSE NULL END
         WHERE id = $1
         RETURNING *`,
        [id, r2Key, r2Url, sha256Hash, status, errorMessage]
    )
    return rows[0] ?? null
}

/**
 * Lista certificados de un empleado o empresa.
 */
const findAll = async (companyId, { employeeId, type, status } = {}) => {
    const conditions = [`company_id = $1`]
    const params     = [companyId]

    if (employeeId) { params.push(employeeId); conditions.push(`employee_id = $${params.length}`) }
    if (type)       { params.push(type);       conditions.push(`type = $${params.length}`) }
    if (status)     { params.push(status);     conditions.push(`status = $${params.length}`) }

    const { rows } = await pool.query(
        `SELECT c.*,
                e.nombre || ' ' || e.apellido AS employee_name
         FROM certificates c
         JOIN employees e ON e.id = c.employee_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY c.created_at DESC`,
        params
    )
    return rows
}

/**
 * Busca un certificado por ID.
 */
const findById = async (id, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM certificates WHERE id = $1 AND company_id = $2`,
        [id, companyId]
    )
    return rows[0] ?? null
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    findTemplates,
    findTemplateById,
    createTemplate,
    updateTemplate,
    create,
    updateAfterGeneration,
    findAll,
    findById,
}
