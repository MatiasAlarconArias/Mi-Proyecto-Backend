// =============================================================================
// repositories/userRepo.js
// Acceso a datos de la tabla users — sin lógica de negocio
// =============================================================================

import { pool } from '../config/db.js'

/**
 * Busca un usuario por email.
 */
const findByEmail = async (email, client = pool) => {
    const { rows } = await client.query(
        `SELECT * FROM users WHERE LOWER(email) = LOWER($1)`,
        [email]
    )
    return rows[0] ?? null
}

const findByEmails = async (emails) => {
    if (!emails.length) return []

    const { rows } = await pool.query(
        `SELECT LOWER(email) AS email FROM users
         WHERE LOWER(email) IN (SELECT LOWER(value) FROM unnest($1::text[]) AS t(value))`,
        [emails]
    )
    return rows
}

/**
 * Busca un usuario por ID.
 */
const findById = async (id, client = pool) => {
    const { rows } = await client.query(
        `SELECT id, company_id, email, role, is_active, must_change_password,
                password_set_at, last_login_at, created_at
         FROM users WHERE id = $1`,
        [id]
    )
    return rows[0] ?? null
}

/**
 * Crea un usuario nuevo.
 */
const create = async ({
    companyId,
    email,
    passwordHash,
    role,
    mustChangePassword = false,
    passwordSetAt = new Date(),
}, client = pool) => {
    const { rows } = await client.query(
        `INSERT INTO users (
            company_id, email, password_hash, role,
            must_change_password, password_set_at
         )
         VALUES ($1, LOWER($2), $3, $4, $5, $6)
         RETURNING id, company_id, email, role, is_active,
                   must_change_password, password_set_at, created_at`,
        [companyId, email, passwordHash, role, mustChangePassword, passwordSetAt]
    )
    return rows[0]
}

const updateEmail = async (userId, companyId, email, client) => {
    const { rowCount } = await client.query(
        `UPDATE users SET email = LOWER($3)
         WHERE id = $1 AND company_id = $2 AND LOWER(email) <> LOWER($3)`,
        [userId, companyId, email]
    )
    return rowCount === 1
}

const updatePassword = async ({ userId, passwordHash, client = pool }) => {
    const { rows } = await client.query(
        `UPDATE users
         SET password_hash = $2,
             must_change_password = FALSE,
             password_set_at = NOW()
         WHERE id = $1
         RETURNING id, company_id, email, role, is_active,
                   must_change_password, password_set_at`,
        [userId, passwordHash]
    )

    return rows[0] ?? null
}

/**
 * Actualiza el last_login_at al autenticar.
 */
const updateLastLogin = async (id) => {
    await pool.query(
        `UPDATE users
         SET last_login_at = NOW(),
             password_set_at = COALESCE(password_set_at, NOW())
         WHERE id = $1`,
        [id]
    )
}

/**
 * Desactiva un usuario (soft delete).
 */
const deactivate = async (id, companyId) => {
    const { rows } = await pool.query(
        `UPDATE users SET is_active = FALSE WHERE id = $1 AND company_id = $2
         RETURNING id, email, is_active`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Elimina un usuario de forma permanente.
 */
const remove = async (id, companyId) => {
    const { rows } = await pool.query(
        `DELETE FROM users WHERE id = $1 AND company_id = $2 RETURNING id, email`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Lista usuarios de una empresa (para admin_rrhh).
 */
const findByCompany = async (companyId) => {
    const { rows } = await pool.query(
        `SELECT id, company_id, email, role, is_active, last_login_at, created_at
         FROM users WHERE company_id = $1 ORDER BY created_at DESC`,
        [companyId]
    )
    return rows
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    findByEmail,
    findByEmails,
    findById,
    create,
    updateEmail,
    updatePassword,
    updateLastLogin,
    deactivate,
    remove,
    findByCompany,
}
