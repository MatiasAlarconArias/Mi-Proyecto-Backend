import { HttpError } from '../utils/httpError.js'
import { pool, withTransaction } from '../config/db.js'
import {
    generateRawToken,
    generateVerificationCode,
    hashSecret,
} from '../utils/tokenUtils.js'

const CODE_EXPIRATION_MINUTES = 10
const TEMP_TOKEN_EXPIRATION_MINUTES = 10
const ACTIVATION_TOKEN_EXPIRATION_MINUTES = 48 * 60
const MAX_CODE_ATTEMPTS = 5

const getExpiresAt = (minutes) => new Date(Date.now() + minutes * 60 * 1000)

const runQuery = (client, text, params) => {
    return client.query(text, params)
}

export const invalidatePreviousTokens = async ({
    userId,
    purpose,
    client = pool,
    excludeTokenId = null,
}) => {
    const params = [userId, purpose]
    let excludeClause = ''

    if (excludeTokenId) {
        params.push(excludeTokenId)
        excludeClause = `AND id <> $${params.length}`
    }

    await runQuery(
        client,
        `UPDATE password_tokens
         SET used_at = NOW()
         WHERE user_id = $1
           AND purpose = COALESCE($2, purpose)
           AND used_at IS NULL
           ${excludeClause}`,
        params
    )
}

// Todas las operaciones adquieren primero la fila de la cuenta. Tras esperar
// por un cambio de correo, se vuelve a comprobar el destinatario o el token.
export async function lockAccount(client, userId, email) {
    const { rowCount } = await client.query(
        `SELECT id FROM users WHERE id = $1
           AND ($2::text IS NULL OR LOWER(email) = LOWER($2))
         FOR UPDATE`,
        [userId, email]
    )
    return rowCount === 1
}

const issueToken = ({ userId, email, client }, issue) => {
    const run = async connection => {
        if (!await lockAccount(connection, userId, email)) {
            throw new HttpError(409, 'La cuenta ha cambiado. Vuelve a intentarlo.')
        }
        return issue(connection)
    }
    return client ? run(client) : withTransaction(run)
}

export const createCodeToken = options => issueToken(options, async client => {
    const { userId, companyId, purpose } = options
    const code = generateVerificationCode()
    const codeHash = hashSecret(code)

    await invalidatePreviousTokens({ userId, purpose, client })

    await client.query(
        `INSERT INTO password_tokens (
            user_id, company_id, purpose, code_hash, expires_at
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, companyId, purpose, codeHash, getExpiresAt(CODE_EXPIRATION_MINUTES)]
    )

    return code
})

export const createLinkToken = options => issueToken(options, async client => {
    const { userId, companyId, purpose, expiresInMinutes = TEMP_TOKEN_EXPIRATION_MINUTES } = options
    const token = generateRawToken()
    const tokenHash = hashSecret(token)

    await invalidatePreviousTokens({ userId, purpose, client })

    await runQuery(
        client,
        `INSERT INTO password_tokens (
            user_id, company_id, purpose, token_hash, expires_at
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, companyId, purpose, tokenHash, getExpiresAt(expiresInMinutes)]
    )

    return token
})

export const createActivationLinkToken = async options => {
    return createLinkToken({
        ...options,
        purpose: 'account_activation',
        expiresInMinutes: ACTIVATION_TOKEN_EXPIRATION_MINUTES,
    })
}

export const verifyCodeAndCreateLinkToken = async ({ userId, companyId, purpose, code, email }) => {
    const client = await pool.connect()

    try {
        await client.query('BEGIN')
        if (!await lockAccount(client, userId, email)) {
            throw new HttpError(400, 'Codigo invalido o expirado.')
        }

        const { rows } = await client.query(
            `SELECT *
             FROM password_tokens
             WHERE user_id = $1
               AND purpose = $2
               AND code_hash IS NOT NULL
               AND used_at IS NULL
               AND expires_at > NOW()
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [userId, purpose]
        )

        const tokenRow = rows[0]
        if (!tokenRow || tokenRow.attempts >= MAX_CODE_ATTEMPTS) {
            throw new HttpError(400, 'Codigo invalido o expirado.')
        }

        if (hashSecret(code) !== tokenRow.code_hash) {
            await client.query(
                `UPDATE password_tokens
                 SET attempts = attempts + 1
                 WHERE id = $1`,
                [tokenRow.id]
            )
            throw new HttpError(400, 'Codigo invalido o expirado.')
        }

        await client.query(
            `UPDATE password_tokens SET used_at = NOW() WHERE id = $1`,
            [tokenRow.id]
        )

        const rawToken = await createLinkToken({
            userId,
            email,
            companyId,
            purpose,
            expiresInMinutes: TEMP_TOKEN_EXPIRATION_MINUTES,
            client,
        })

        await client.query('COMMIT')
        return rawToken
    } catch (error) {
        await client.query('ROLLBACK')
        throw error
    } finally {
        client.release()
    }
}

export const findActiveTokenByRawToken = async (rawToken, client = pool) => {
    const tokenHash = hashSecret(rawToken)
    const { rows } = await runQuery(
        client,
        `SELECT *
         FROM password_tokens
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > NOW()
         LIMIT 1`,
        [tokenHash]
    )

    return rows[0] ?? null
}

export const markTokenAsUsed = async (tokenId, client = pool) => {
    await runQuery(
        client,
        `UPDATE password_tokens SET used_at = NOW() WHERE id = $1`,
        [tokenId]
    )
}

export default {
    CODE_EXPIRATION_MINUTES,
    TEMP_TOKEN_EXPIRATION_MINUTES,
    ACTIVATION_TOKEN_EXPIRATION_MINUTES,
    lockAccount,
    createActivationLinkToken,
    createCodeToken,
    createLinkToken,
    findActiveTokenByRawToken,
    invalidatePreviousTokens,
    markTokenAsUsed,
    verifyCodeAndCreateLinkToken,
}
