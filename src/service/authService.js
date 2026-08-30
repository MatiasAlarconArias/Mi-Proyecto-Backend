// =============================================================================
// services/authService.js
// Lógica de negocio para autenticación JWT
// =============================================================================

import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import userRepository from '../repositories/userRepo.js'
import companyRepository from '../repositories/companyRepo.js'

const JWT_SECRET  = process.env.JWT_SECRET
const JWT_EXPIRES = process.env.JWT_EXPIRES ?? '8h'

// ---------------------------------------------------------------------------
// Helpers — hash de contraseña sin bcrypt (usa crypto nativo de Node)
// Para producción se puede cambiar a bcrypt sin tocar la interfaz
// ---------------------------------------------------------------------------

/**
 * Genera un hash SHA-256 con sal de la contraseña.
 * Formato: salt:hash
 */
const hashPassword = (password) => {
    const salt = crypto.randomBytes(16).toString('hex')
    const hash = crypto.createHmac('sha256', salt).update(password).digest('hex')
    return `${salt}:${hash}`
}

/**
 * Verifica una contraseña contra un hash almacenado.
 */
const verifyPassword = (password, stored) => {
    const [salt, hash] = stored.split(':')
    const attempt = crypto.createHmac('sha256', salt).update(password).digest('hex')
    return attempt === hash
}

/**
 * Genera un JWT firmado con el payload del usuario.
 */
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

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

/**
 * Registra un usuario nuevo. Usado por el superadmin al crear empresas
 * y por admin_rrhh al crear empleados con acceso al portal.
 */
const register = async ({ companyId = null, email, password, role = 'employee' }) => {
    const existe = await userRepository.findByEmail(email)
    if (existe) {
        throw new Error(`Ya existe un usuario con el email ${email}`)
    }

    const passwordHash = hashPassword(password)
    const user = await userRepository.create({ companyId, email, passwordHash, role })

    const token = signToken(user)
    return { user, token }
}

/**
 * Autentica un usuario con email y contraseña.
 * Retorna el token JWT.
 */
const login = async ({ email, password }) => {
    const user = await userRepository.findByEmail(email)

    if (!user) {
        throw new Error('Credenciales inválidas.')
    }

    if (!user.is_active) {
        throw new Error('Usuario desactivado. Contacte a RRHH.')
    }

    const valid = verifyPassword(password, user.password_hash)
    if (!valid) {
        throw new Error('Credenciales inválidas.')
    }

    if (user.company_id) {
        const company = await companyRepository.findById(user.company_id)
        if (!company || ['suspended', 'cancelled'].includes(company.status)) {
            const error = new Error('La empresa no tiene acceso habilitado.')
            error.statusCode = 403
            throw error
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

/**
 * Retorna los datos del usuario autenticado (para /me).
 */
const getMe = async (userId) => {
    const user = await userRepository.findById(userId)
    if (!user) {
        throw new Error('Usuario no encontrado.')
    }
    return user
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    register,
    login,
    getMe,
    hashPassword,
}
