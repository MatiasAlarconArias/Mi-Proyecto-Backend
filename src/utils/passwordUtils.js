import { HttpError } from '../utils/httpError.js'
import crypto from 'crypto'
import bcrypt from 'bcrypt'

const BCRYPT_ROUNDS = 12

const legacyHashPassword = (password) => {
    const salt = crypto.randomBytes(16).toString('hex')
    const hash = crypto.createHmac('sha256', salt).update(password).digest('hex')
    return `${salt}:${hash}`
}

const verifyLegacyPassword = (password, stored) => {
    const [salt, hash] = stored.split(':')
    if (!salt || !hash) return false

    const attempt = crypto.createHmac('sha256', salt).update(password).digest('hex')
    if (attempt.length !== hash.length) return false

    return crypto.timingSafeEqual(Buffer.from(attempt), Buffer.from(hash))
}

export const hashPassword = async (password) => {
    return bcrypt.hash(password, BCRYPT_ROUNDS)
}

export const verifyPassword = async (password, stored) => {
    if (!stored) return false

    if (stored.startsWith('$2a$') || stored.startsWith('$2b$') || stored.startsWith('$2y$')) {
        return bcrypt.compare(password, stored)
    }

    return verifyLegacyPassword(password, stored)
}

export const validatePasswordStrength = (password) => {
    if (!password || typeof password !== 'string') {
        throw new HttpError(400, 'La contrasena es requerida.')
    }

    if (password.length < 8) {
        throw new HttpError(400, 'La contrasena debe tener al menos 8 caracteres.')
    }

    if (!/[A-Z]/.test(password)) {
        throw new HttpError(400, 'La contrasena debe tener al menos una mayuscula.')
    }

    if (!/[a-z]/.test(password)) {
        throw new HttpError(400, 'La contrasena debe tener al menos una minuscula.')
    }

    if (!/[0-9]/.test(password)) {
        throw new HttpError(400, 'La contrasena debe tener al menos un numero.')
    }
}

export default {
    hashPassword,
    legacyHashPassword,
    verifyPassword,
    validatePasswordStrength,
}
