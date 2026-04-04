// =============================================================================
// middlewares/auth.js
// Stub temporal para desarrollo — reemplazar con JWT real
// =============================================================================

/**
 * Verifica que el request esté autenticado.
 * Por ahora simula un superadmin para poder probar los endpoints.
 * TODO: validar JWT real cuando implementemos el módulo de auth.
 */
export const requireAuth = (req, res, next) => {
    // Simular usuario autenticado
    req.user = {
        id: '00000000-0000-0000-0000-000000000001',
        role: 'superadmin',
        companyId: null, // superadmin no pertenece a ningún tenant
    }
    next()
}

/**
 * Verifica que el usuario tenga el rol requerido.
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