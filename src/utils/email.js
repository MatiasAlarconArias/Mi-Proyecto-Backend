import { HttpError } from './httpError.js'

const LOCAL_PART = /^[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~.-]+$/u
const DOMAIN_LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{N}])?$/u

// La ficha conserva las mayúsculas. PostgreSQL normaliza el correo de acceso.
export function validateEmail(value) {
    const email = typeof value === 'string' ? value.trim() : ''
    const [local, domain, extra] = email.split('@')
    if ([...email].length > 255 || extra !== undefined || !domain?.includes('.')
        || !LOCAL_PART.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')
        || !domain.split('.').every(label => DOMAIN_LABEL.test(label))) {
        throw new HttpError(400, 'Email invalido.')
    }
    return email
}
