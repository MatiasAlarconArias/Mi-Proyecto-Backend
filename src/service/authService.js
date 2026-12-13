import { validateEmail } from '../utils/email.js'
import { HttpError } from '../utils/httpError.js'
// =============================================================================
// services/authService.js
// Logica de negocio para autenticacion JWT y flujos de contrasena
// =============================================================================

import jwt from 'jsonwebtoken'
import { pool } from '../config/db.js'
import companyRepository from '../repositories/companyRepo.js'
import userRepository from '../repositories/userRepo.js'
import emailService from './emailService.js'
import passwordTokenService from './passwordTokenService.js'
import {
    hashPassword,
    validatePasswordStrength,
    verifyPassword,
} from '../utils/passwordUtils.js'


const JWT_SECRET  = process.env.JWT_SECRET
const JWT_EXPIRES = process.env.JWT_EXPIRES ?? '8h'

const signToken = (user) => {
    return jwt.sign(
        {
            sub:       user.id,
            companyId: user.company_id,
            role:      user.role,
            email:     user.email,
        },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES }
    )
}

const assertCompanyAllowsLogin = async (companyId, client) => {
    if (!companyId) return

    const company = await companyRepository.findById(companyId, client)
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.')
    }

    if (['suspended', 'cancelled'].includes(company.status)) {
        throw new HttpError(403, 'Empresa suspendida o cancelada.')
    }
}

const getGenericPasswordResetMessage = () => ({
    message: 'Si el correo existe, enviaremos un codigo de verificacion.',
})

const getUserForPasswordFlow = async (userId, client) => {
    const user = await userRepository.findById(userId, client)
    if (!user) {
        throw new HttpError(404, 'Usuario no encontrado.')
    }

    if (!user.is_active) {
        throw new HttpError(403, 'Usuario desactivado. Contacte a RRHH.')
    }

    await assertCompanyAllowsLogin(user.company_id, client)
    return user
}

const register = async ({
    companyId = null,
    email,
    password,
    role = 'employee',
    mustChangePassword = false,
    passwordSetAt = new Date(),
}, client) => {
    email = validateEmail(email)
    const existe = await userRepository.findByEmail(email, client)
    if (existe) {
        throw new HttpError(409, 'Email no disponible.')
    }

    const passwordHash = await hashPassword(password)
    const user = await userRepository.create({
        companyId,
        email,
        passwordHash,
        role,
        mustChangePassword,
        passwordSetAt,
    }, client)

    const token = signToken(user)
    return { user, token }
}

const login = async ({ email, password }) => {
    const user = await userRepository.findByEmail(email)

    if (!user) {
        throw new HttpError(401, 'Credenciales invalidas.')
    }

    if (!user.is_active) {
        throw new HttpError(403, 'Usuario desactivado. Contacte a RRHH.')
    }

    await assertCompanyAllowsLogin(user.company_id)

    const valid = await verifyPassword(password, user.password_hash)
    if (!valid) {
        throw new HttpError(401, 'Credenciales invalidas.')
    }

    if (Boolean(user.must_change_password)) {
        throw new HttpError(403, 'Debes definir tu contrasena antes de ingresar.')
    }

    if (user.company_id) {
        const company = await companyRepository.findById(user.company_id)
        if (!company || ['suspended', 'cancelled'].includes(company.status)) {
            throw new HttpError(403, 'La empresa no tiene acceso habilitado.')
        }
    }

    await userRepository.updateLastLogin(user.id)

    const token = signToken(user)
    return {
        token,
        user: {
            id:        user.id,
            companyId: user.company_id,
            email:     user.email,
            role:      user.role,
        },
    }
}

const getMe = async (userId) => {
    const user = await userRepository.findById(userId)
    if (!user) {
        throw new HttpError(404, 'Usuario no encontrado.')
    }
    return user
}

const forgotPassword = async ({ email }) => {
    const user = await userRepository.findByEmail(email)

    if (!user || !user.is_active) {
        return getGenericPasswordResetMessage()
    }

    try {
        await assertCompanyAllowsLogin(user.company_id)
    } catch {
        return getGenericPasswordResetMessage()
    }

    const code = await passwordTokenService.createCodeToken({
        userId: user.id,
        email: user.email,
        companyId: user.company_id,
        purpose: 'password_reset',
    }).catch(error => {
        if (error instanceof HttpError && error.statusCode === 409) return null
        throw error
    })
    if (!code) return getGenericPasswordResetMessage()

    await emailService.sendVerificationCodeEmail({
        to: user.email,
        code,
    })

    return getGenericPasswordResetMessage()
}

const requestPasswordChangeCode = async ({ userId }) => {
    const user = await getUserForPasswordFlow(userId)

    const code = await passwordTokenService.createCodeToken({
        userId: user.id,
        email: user.email,
        companyId: user.company_id,
        purpose: 'password_change',
    })

    await emailService.sendVerificationCodeEmail({
        to: user.email,
        code,
    })

    return { message: 'Codigo enviado a tu correo.' }
}

const verifyPasswordCode = async ({ email, code, purpose, requester }) => {
    if (!['password_reset', 'password_change'].includes(purpose)) {
        throw new HttpError(400, 'Proposito de codigo invalido.')
    }

    let user = null

    if (purpose === 'password_reset') {
        if (!email) throw new HttpError(400, 'email es requerido.')
        user = await userRepository.findByEmail(email)
        if (!user) throw new HttpError(400, 'Codigo invalido o expirado.')
    }

    if (purpose === 'password_change') {
        if (!requester?.id) throw new HttpError(401, 'Token no proporcionado.')
        user = await getUserForPasswordFlow(requester.id)
    }

    if (!user.is_active) {
        throw new HttpError(400, 'Codigo invalido o expirado.')
    }

    await assertCompanyAllowsLogin(user.company_id)

    const resetToken = await passwordTokenService.verifyCodeAndCreateLinkToken({
        userId: user.id,
        email: user.email,
        companyId: user.company_id,
        purpose,
        code,
    })

    return { resetToken }
}

const setPassword = async ({ token, newPassword }) => {
    validatePasswordStrength(newPassword)

    const client = await pool.connect()

    try {
        await client.query('BEGIN')

        const candidate = await passwordTokenService.findActiveTokenByRawToken(token, client)
        const locked = candidate && await passwordTokenService.lockAccount(client, candidate.user_id)
        const tokenRow = locked && await passwordTokenService.findActiveTokenByRawToken(token, client)
        if (!tokenRow) {
            throw new HttpError(401, 'Token invalido o expirado.')
        }

        const user = await getUserForPasswordFlow(tokenRow.user_id, client)
        const passwordHash = await hashPassword(newPassword)

        await userRepository.updatePassword({
            userId: user.id,
            passwordHash,
            client,
        })

        await passwordTokenService.markTokenAsUsed(tokenRow.id, client)
        await passwordTokenService.invalidatePreviousTokens({
            userId: user.id,
            purpose: tokenRow.purpose,
            client,
            excludeTokenId: tokenRow.id,
        })

        await client.query('COMMIT')

        return { message: 'Contrasena actualizada correctamente.' }
    } catch (error) {
        await client.query('ROLLBACK')
        throw error
    } finally {
        client.release()
    }
}

const sendActivationLink = async ({ userId }) => {
    const user = await getUserForPasswordFlow(userId)

    const token = await passwordTokenService.createActivationLinkToken({
        userId: user.id,
        email: user.email,
        companyId: user.company_id,
    })

    await emailService.sendActivationLinkEmail({
        to: user.email,
        token,
    })

    return { message: 'Link de activacion enviado correctamente.' }
}

export default {
    forgotPassword,
    register,
    login,
    getMe,
    requestPasswordChangeCode,
    sendActivationLink,
    setPassword,
    verifyPasswordCode,
    hashPassword,
}
