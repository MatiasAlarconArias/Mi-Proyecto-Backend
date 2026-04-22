// =============================================================================
// controllers/employeeController.js
// Manejo de requests HTTP para gestión de empleados y organigrama
// =============================================================================

import employeeService from '../service/employeeService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

const resolveCompanyId = (req) => req.query.companyId ?? req.user.companyId

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * GET /employees/me
 * CU-EMP-05 — El empleado autenticado obtiene su propio perfil.
 */
const getMe = asyncHandler(async (req, res) => {
    const { id: userId } = req.user
    const companyId = resolveCompanyId(req)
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
            vacationBalance, banco, tipoCuenta, numeroCuenta, afp, isapre,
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
        vacationBalance, banco, tipoCuenta, numeroCuenta, afp, isapre,
        createUser: createUser ?? true,
        password,
        role,
    })

    res.status(201).json({ ok: true, data: employee })
})

/**
 * PATCH /employees/me
 * CU-EMP-05 — El empleado actualiza sus datos no sensibles (ej: teléfono).
 */
const updateMe = asyncHandler(async (req, res) => {
    const { id: userId } = req.user
    const companyId = resolveCompanyId(req)
    const employee = await employeeService.getMyProfile(userId, companyId)
    const updated  = await employeeService.updateEmployee(companyId, employee.id, req.body)
    res.json({ ok: true, data: updated })
})

/**
 * POST /employees/me/data-change-request
 * CU-EMP-05 — El empleado solicita cambio de datos sensibles (banco, AFP, etc).
 * Queda pendiente hasta que RRHH apruebe.
 */
const requestDataChange = asyncHandler(async (req, res) => {
    const { id: userId } = req.user
    const companyId = resolveCompanyId(req)
    const { banco, tipoCuenta, numeroCuenta, afp, isapre } = req.body
    const updated = await employeeService.requestDataChange(userId, companyId, {
        banco, tipoCuenta, numeroCuenta, afp, isapre,
    })
    res.json({ ok: true, data: updated })
})

/**
 * GET /employees/pending-data-changes
 * CU-RRHH-04 — Lista empleados con solicitudes de cambio pendientes.
 */
const getPendingDataChanges = asyncHandler(async (req, res) => {
    const list = await employeeService.getEmployeesWithPendingChanges(resolveCompanyId(req))
    res.json({ ok: true, data: list })
})

/**
 * PATCH /employees/:id/approve-data-change
 * CU-RRHH-04 — RRHH aprueba los cambios de datos de un empleado.
 */
const approveDataChange = asyncHandler(async (req, res) => {
    const updated = await employeeService.approveDataChange(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: updated })
})

/**
 * PATCH /employees/:id/reject-data-change
 * CU-RRHH-04 — RRHH rechaza los cambios de datos de un empleado.
 */
const rejectDataChange = asyncHandler(async (req, res) => {
    const updated = await employeeService.rejectDataChange(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: updated })
})

/**
 * PATCH /employees/:id
 * CU-EMP-05 — Actualizar datos no sensibles.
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
    const tree = await employeeService.getSubordinates(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: tree })
})

/**
 * GET /employees/:id/direct-reports
 * CU-JEF-03 — Subordinados directos de un manager.
 */
const getDirectReports = asyncHandler(async (req, res) => {
    const reports = await employeeService.getDirectReports(resolveCompanyId(req), req.params.id)
    res.json({ ok: true, data: reports })
})

/**
 * DELETE /employees/:id
 * Elimina un empleado de forma permanente.
 */
const remove = asyncHandler(async (req, res) => {
    const hardDeleteUser = req.user.role === 'superadmin'
    const deleted = await employeeService.deleteEmployee(
        resolveCompanyId(req),
        req.params.id,
        { hardDeleteUser }
    )
    res.json({ ok: true, data: deleted })
})

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    getMe,
    updateMe,
    requestDataChange,
    getPendingDataChanges,
    approveDataChange,
    rejectDataChange,
    getAll,
    getById,
    create,
    update,
    deactivate,
    remove,
    reassignManager,
    getSubordinates,
    getDirectReports,
}
