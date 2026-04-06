// =============================================================================
// controllers/authController.js
// Manejo de requests HTTP para autenticación
// =============================================================================

import authService from '../service/authService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * POST /auth/login
 * Body: { email, password }
 */
const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body

    if (!email || !password) {
        return res.status(400).json({ ok: false, error: 'email y password son requeridos.' })
    }

    const result = await authService.login({ email, password })
    res.json({ ok: true, data: result })
})

/**
 * POST /auth/register
 * Solo el superadmin puede crear usuarios directamente.
 * El flujo normal es que el admin_rrhh crea empleados y el sistema crea el user.
 * Body: { companyId?, email, password, role }
 */
const register = asyncHandler(async (req, res) => {
    const { companyId, email, password, role } = req.body

    const missing = []
    if (!email)    missing.push('email')
    if (!password) missing.push('password')
    if (!role)     missing.push('role')

    if (missing.length > 0) {
        return res.status(400).json({
            ok: false,
            error: `Campos requeridos faltantes: ${missing.join(', ')}`,
        })
    }

    const result = await authService.register({ companyId, email, password, role })
    res.status(201).json({ ok: true, data: result })
})

/**
 * GET /auth/me
 * Retorna el usuario autenticado.
 */
const me = asyncHandler(async (req, res) => {
    const user = await authService.getMe(req.user.id)
    res.json({ ok: true, data: user })
})

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default { login, register, me }
