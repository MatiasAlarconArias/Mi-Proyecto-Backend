// =============================================================================
// controllers/employeeController.js
// Manejo de requests HTTP para gestión de empleados y organigrama
// =============================================================================

import employeeService from '../service/employeeService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

const resolveCompanyId = (req) => {
    if (!req.tenantId) {
        const error = new Error('Debe seleccionar un tenant válido.')
        error.statusCode = 400
        throw error
    }
    return req.tenantId
}

const requireOwnManagerScope = async (req) => {
    if (req.user.role !== 'manager') return

    const manager = await employeeService.getMyProfile(req.user.id, req.user.companyId)
    if (manager.id !== req.params.id) {
        const error = new Error('No puede consultar el equipo de otro manager.')
        error.statusCode = 403
        throw error
    }
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * GET /employees/me
 * CU-EMP-05 — El empleado autenticado obtiene su propio perfil.
 */
const getMe = asyncHandler(async (req, res) => {
    const { id: userId, companyId } = req.user
    const employee = await employeeService.getMyProfile(userId, companyId)
    res.json({ ok: true, data: employee })
})

/**
 * GET /employees
 * Lista empleados de la empresa. Filtros opcionales: ?status= &departamento=
 */
const getAll = asyncHandler(async (req, res) => {
    const companyId = resolveCompanyId(req)
    const { status, departamento } = req.query
    const employees = await employeeService.getEmployees(companyId, { status, departamento })
    res.json({ ok: true, data: employees })
})

/**
 * GET /employees/:id
 */
const getById = asyncHandler(async (req, res) => {
    const employee = await employeeService.getEmployeeById(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: employee })
})

/**
 * POST /employees
 * CU-RRHH-01 — Crear empleado.
 */
const create = asyncHandler(async (req, res) => {
    const { rut, nombre, apellido, email, telefono,
            fechaNacimiento, cargo, departamento, fechaContrato, managerId,
            vacationBalance, vacationBalanceCutoffDate, vacationLastAccrualDate,
            vacation_balance, vacation_balance_cutoff_date, vacation_last_accrual_date,
            imported, isImported, source,
            createUser, password, role } = req.body

    const missing = []
    if (!rut)           missing.push('rut')
    if (!nombre)        missing.push('nombre')
    if (!apellido)      missing.push('apellido')
    if (!email)         missing.push('email')
    if (!cargo)         missing.push('cargo')
    if (!fechaContrato) missing.push('fechaContrato')

    if (missing.length > 0) {
        return res.status(400).json({
            ok: false,
            error: `Campos requeridos faltantes: ${missing.join(', ')}`,
        })
    }

    const employee = await employeeService.createEmployee(resolveCompanyId(req), {
        rut, nombre, apellido, email, telefono,
        fechaNacimiento, cargo, departamento, fechaContrato, managerId,
        vacationBalance, vacationBalanceCutoffDate, vacationLastAccrualDate,
        vacation_balance, vacation_balance_cutoff_date, vacation_last_accrual_date,
        imported, isImported, source,
        createUser: createUser ?? true,
        password,
        role,
    }, req.user.role)

    res.status(201).json({ ok: true, data: employee })
})

/**
 * PATCH /employees/me
 * CU-EMP-05 — El empleado actualiza sus datos de perfil (ej: teléfono).
 */
const updateMe = asyncHandler(async (req, res) => {
    const { id: userId, companyId } = req.user
    const updated = await employeeService.updateMyProfile(userId, companyId, req.body)
    res.json({ ok: true, data: updated })
})

/**
 * PATCH /employees/:id
 * CU-EMP-05 — Actualizar datos de perfil.
 */
const update = asyncHandler(async (req, res) => {
    const updated = await employeeService.updateEmployee(
        resolveCompanyId(req),
        req.params.id,
        req.body
    )
    res.json({ ok: true, data: updated })
})

/**
 * PATCH /employees/:id/deactivate
 * CU-RRHH-01 — Baja de empleado.
 */
const deactivate = asyncHandler(async (req, res) => {
    const updated = await employeeService.deactivateEmployee(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: updated })
})

/**
 * PATCH /employees/:id/manager
 * CU-RRHH-02 — Reasignar manager.
 * Body: { managerId }
 */
const reassignManager = asyncHandler(async (req, res) => {
    const { managerId } = req.body
    const updated = await employeeService.reassignManager(
        resolveCompanyId(req),
        req.params.id,
        managerId ?? null
    )
    res.json({ ok: true, data: updated })
})

/**
 * GET /employees/:id/subordinates
 * CU-RRHH-02 — Organigrama completo bajo un manager.
 */
const getSubordinates = asyncHandler(async (req, res) => {
    await requireOwnManagerScope(req)
    const tree = await employeeService.getSubordinates(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: tree })
})

/**
 * GET /employees/:id/direct-reports
 * CU-JEF-03 — Subordinados directos de un manager.
 */
const getDirectReports = asyncHandler(async (req, res) => {
    await requireOwnManagerScope(req)
    const reports = await employeeService.getDirectReports(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: reports })
})


// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    getMe,
    updateMe,
    getAll,
    getById,
    create,
    update,
    deactivate,
    reassignManager,
    getSubordinates,
    getDirectReports,
}
