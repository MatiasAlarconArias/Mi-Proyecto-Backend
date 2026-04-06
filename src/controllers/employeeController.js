// =============================================================================
// controllers/employeeController.js
// Manejo de requests HTTP para gestión de empleados y organigrama
// =============================================================================

import employeeService from '../service/employeeService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * GET /employees
 * Lista empleados de la empresa. Filtros opcionales: ?status= &departamento=
 */
const getAll = asyncHandler(async (req, res) => {
    const companyId = req.user.companyId
    const { status, departamento } = req.query
    const employees = await employeeService.getEmployees(companyId, { status, departamento })
    res.json({ ok: true, data: employees })
})

/**
 * GET /employees/:id
 */
const getById = asyncHandler(async (req, res) => {
    const employee = await employeeService.getEmployeeById(req.user.companyId, req.params.id)
    res.json({ ok: true, data: employee })
})

/**
 * POST /employees
 * CU-RRHH-01 — Crear empleado.
 */
const create = asyncHandler(async (req, res) => {
    const { rut, nombre, apellido, email, telefono,
            cargo, departamento, fechaContrato, managerId,
            createUser, password } = req.body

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

    const employee = await employeeService.createEmployee(req.user.companyId, {
        rut, nombre, apellido, email, telefono,
        cargo, departamento, fechaContrato, managerId,
        createUser: createUser ?? true,
        password,
    })

    res.status(201).json({ ok: true, data: employee })
})

/**
 * PATCH /employees/:id
 * CU-EMP-05 — Actualizar datos no sensibles.
 */
const update = asyncHandler(async (req, res) => {
    const updated = await employeeService.updateEmployee(
        req.user.companyId,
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
    const updated = await employeeService.deactivateEmployee(req.user.companyId, req.params.id)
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
        req.user.companyId,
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
    const tree = await employeeService.getSubordinates(req.user.companyId, req.params.id)
    res.json({ ok: true, data: tree })
})

/**
 * GET /employees/:id/direct-reports
 * CU-JEF-03 — Subordinados directos de un manager.
 */
const getDirectReports = asyncHandler(async (req, res) => {
    const reports = await employeeService.getDirectReports(req.user.companyId, req.params.id)
    res.json({ ok: true, data: reports })
})

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    getAll,
    getById,
    create,
    update,
    deactivate,
    reassignManager,
    getSubordinates,
    getDirectReports,
}
