// =============================================================================
// middlewares/auth.js
// Validación de JWT + helpers de autorización por rol
// =============================================================================

import jwt from 'jsonwebtoken'
import userRepository from '../repositories/userRepo.js'
import companyRepository from '../repositories/companyRepo.js'

const JWT_SECRET = process.env.JWT_SECRET

/**
 * Verifica el JWT del header Authorization: Bearer <token>
 * Adjunta req.user con { id, companyId, role, email } si es válido.
 */
export const requireAuth = async (req, res, next) => {
    const header = req.headers['authorization']

    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ ok: false, error: 'Token no proporcionado.' })
    }

    const token = header.slice(7)

    try {
        const payload = jwt.verify(token, JWT_SECRET)
        const user = await userRepository.findById(payload.sub)
        if (!user || !user.is_active) {
            return res.status(401).json({ ok: false, error: 'Usuario inexistente o desactivado.' })
        }

        if (user.company_id) {
            const company = await companyRepository.findById(user.company_id)
            if (!company || ['suspended', 'cancelled'].includes(company.status)) {
                return res.status(403).json({ ok: false, error: 'La empresa no tiene acceso habilitado.' })
            }
        }

        const requestedCompanyId = req.query?.companyId ?? req.body?.companyId ?? null
        if (user.role !== 'superadmin' && requestedCompanyId && requestedCompanyId !== user.company_id) {
            return res.status(403).json({ ok: false, error: 'No puede seleccionar otro tenant.' })
        }

        req.user = {
            id:        user.id,
            companyId: user.company_id ?? null,
            role:      user.role,
            email:     user.email,
        }
        req.tenantId = user.role === 'superadmin'
            ? (req.query?.companyId ?? null)
            : user.company_id
        next()
    } catch (err) {
        if (err instanceof jwt.JsonWebTokenError || err instanceof jwt.TokenExpiredError) {
            return res.status(401).json({ ok: false, error: 'Token inválido o expirado.' })
        }
        return next(err)
    }
}

export const optionalAuth = (req, res, next) => {
    const header = req.headers['authorization']

    if (!header) {
        return next()
    }

    if (!header.startsWith('Bearer ')) {
        return res.status(401).json({ ok: false, error: 'Token invalido o expirado.' })
    }

    const token = header.slice(7)

    try {
        const payload = jwt.verify(token, JWT_SECRET)
        req.user = {
            id:        payload.sub,
            companyId: payload.companyId ?? null,
            role:      payload.role,
            email:     payload.email,
        }
        next()
    } catch (err) {
        return res.status(401).json({ ok: false, error: 'Token invalido o expirado.' })
    }
}

/**
 * Verifica que el usuario tenga al menos uno de los roles indicados.
 * Debe usarse después de requireAuth.
 *
 * Ejemplo: requireRole('admin_rrhh', 'superadmin')
 */
export const requireRole = (...roles) => (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ ok: false, error: 'No autenticado.' })
    }

    if (!roles.includes(req.user.role)) {
        return res.status(403).json({ ok: false, error: 'Sin permisos suficientes.' })
    }

    next()
}

/** Exige un tenant resuelto. Los superadmin deben seleccionarlo explícitamente. */
export const requireTenant = (req, res, next) => {
    if (!req.tenantId) {
        return res.status(400).json({ ok: false, error: 'Debe seleccionar un tenant.' })
    }
    next()
}

/**
 * Inyecta el company_id en la sesión de PostgreSQL para que RLS funcione.
 * Debe usarse en rutas que accedan a tablas con RLS.
 *
 * El superadmin puede pasar ?companyId=... para impersonar un tenant.
 */
export const setTenantContext = (pool) => async (req, res, next) => {
    const companyId = req.tenantId ?? null

    if (!companyId) {
        // Superadmin sin tenant específico: continuar sin contexto
        req.tenantId = null
        return next()
    }

    req.tenantId = companyId

    // Guardar en res.locals para que los repos puedan usarlo sin pasar por pool
    res.locals.companyId = companyId

    next()
}
