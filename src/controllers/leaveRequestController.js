// =============================================================================
// controllers/leaveRequestController.js
// Manejo de requests HTTP para vacaciones y permisos
// =============================================================================

import leaveRequestService from '../service/leaveRequestService.js'
import employeeRepository  from '../repositories/employeeRepo.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * GET /leave-requests
 * Para admin_rrhh/manager: ve todas. Para employee: solo las suyas.
 * Filtros: ?status= &type= &employeeId= &fromDate= &toDate=
 */
const getAll = asyncHandler(async (req, res) => {
    const { companyId, role, id: userId } = req.user
    const { status, type, employeeId, fromDate, toDate } = req.query

    let requests
    if (role === 'employee') {
        // Buscar el registro de empleado del usuario autenticado
        const emp = await employeeRepository.findByUserId(userId, companyId)
        if (!emp) return res.status(404).json({ ok: false, error: 'Perfil de empleado no encontrado.' })
        requests = await leaveRequestService.getMyRequests(companyId, emp.id, {
            status, type, fromDate, toDate,
        })
    } else {
        requests = await leaveRequestService.getRequests(companyId, {
            status, type, employeeId, fromDate, toDate,
        })
    }

    res.json({ ok: true, data: requests })
})

/**
 * GET /leave-requests/:id
 * Detalle de solicitud con contexto de vacaciones para aprobadores.
 */
const getById = asyncHandler(async (req, res) => {
    const { companyId, role, id: userId } = req.user
    const requesterEmployeeId = await resolverIdOf(userId, companyId)

    const request = await leaveRequestService.getRequestById(
        companyId,
        req.params.id,
        requesterEmployeeId,
        role
    )

    res.json({ ok: true, data: request })
})

/**
 * POST /leave-requests
 * CU-EMP-01 / CU-EMP-03 — Crear solicitud.
 * Body: { employeeId, type, startDate, endDate, employeeNotes?, documentUrl? }
 */
const create = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { employeeId, type, startDate, endDate, employeeNotes, documentUrl } = req.body

    const missing = []
    if (!employeeId) missing.push('employeeId')
    if (!startDate)  missing.push('startDate')
    if (!endDate)    missing.push('endDate')

    if (missing.length > 0) {
        return res.status(400).json({
            ok: false,
            error: `Campos requeridos faltantes: ${missing.join(', ')}`,
        })
    }

    const request = await leaveRequestService.createRequest(companyId, employeeId, {
        type, startDate, endDate, employeeNotes, documentUrl,
    })

    res.status(201).json({ ok: true, data: request })
})

/**
 * Resuelve el employeeId del usuario autenticado (para audit trail).
 * Devuelve null si el usuario no tiene registro de empleado (ej: superadmin externo).
 */
async function resolverIdOf(userId, companyId) {
    const emp = await employeeRepository.findByUserId(userId, companyId)
    return emp?.id ?? null
}

/**
 * PATCH /leave-requests/:id/approve
 * CU-JEF-01 / CU-JEF-02 — Aprobar solicitud.
 */
const approve = asyncHandler(async (req, res) => {
    const { companyId, role, id: userId } = req.user
    const resolverEmployeeId = await resolverIdOf(userId, companyId)

    const updated = await leaveRequestService.resolveRequest(
        companyId, req.params.id, resolverEmployeeId, role,
        { decision: 'approved' }
    )
    res.json({ ok: true, data: updated })
})

/**
 * PATCH /leave-requests/:id/reject
 * CU-JEF-01 / CU-JEF-02 — Rechazar solicitud.
 * Body: { rejectionReason }
 */
const reject = asyncHandler(async (req, res) => {
    const { companyId, role, id: userId } = req.user
    const { rejectionReason } = req.body

    if (!rejectionReason) {
        return res.status(400).json({ ok: false, error: 'rejectionReason es requerido.' })
    }

    const resolverEmployeeId = await resolverIdOf(userId, companyId)

    const updated = await leaveRequestService.resolveRequest(
        companyId, req.params.id, resolverEmployeeId, role,
        { decision: 'rejected', rejectionReason }
    )
    res.json({ ok: true, data: updated })
})

/**
 * PATCH /leave-requests/:id/cancel
 * El empleado cancela su propia solicitud pendiente.
 * Body: { employeeId }
 */
const cancel = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { employeeId } = req.body

    if (!employeeId) {
        return res.status(400).json({ ok: false, error: 'employeeId es requerido.' })
    }

    const cancelled = await leaveRequestService.cancelRequest(companyId, req.params.id, employeeId)
    res.json({ ok: true, data: cancelled })
})

/**
 * GET /leave-requests/team-absences?managerId=&fromDate=&toDate=
 * CU-EMP-07 / CU-JEF-03 — Calendario de ausencias del equipo.
 */
const teamAbsences = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { managerId, fromDate, toDate } = req.query

    if (!managerId) {
        return res.status(400).json({ ok: false, error: 'managerId es requerido.' })
    }

    const absences = await leaveRequestService.getTeamAbsences(companyId, managerId, fromDate, toDate)
    res.json({ ok: true, data: absences })
})

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default { getAll, getById, create, approve, reject, cancel, teamAbsences }
