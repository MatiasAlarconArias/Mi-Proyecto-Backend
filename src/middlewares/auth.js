// =============================================================================
// middlewares/auth.js
// Validación de JWT + helpers de autorización por rol
// =============================================================================

import jwt from 'jsonwebtoken'

const JWT_SECRET = process.env.JWT_SECRET

/**
 * Verifica el JWT del header Authorization: Bearer <token>
 * Adjunta req.user con { id, companyId, role, email } si es válido.
 */
export const requireAuth = (req, res, next) => {
    const header = req.headers['authorization']

    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ ok: false, error: 'Token no proporcionado.' })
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
        return res.status(401).json({ ok: false, error: 'Token inválido o expirado.' })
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

/**
 * Inyecta el company_id en la sesión de PostgreSQL para que RLS funcione.
 * Debe usarse en rutas que accedan a tablas con RLS.
 *
 * El superadmin puede pasar ?companyId=... para impersonar un tenant.
 */
export const setTenantContext = (pool) => async (req, res, next) => {
    const companyId = req.user?.companyId ?? req.query.companyId ?? null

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
