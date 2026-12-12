import { HttpError } from '../utils/httpError.js'
// =============================================================================
// services/leaveRequestService.js
// Lógica de negocio para vacaciones y permisos
// =============================================================================

import leaveRequestRepository from '../repositories/leaveRequestRepo.js'
import employeeRepository     from '../repositories/employeeRepo.js'
import approvalLogRepository  from '../repositories/approvalLogRepo.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_TYPES   = ['vacation', 'medical', 'personal', 'other']
const VALID_STATUSES = ['pending', 'approved', 'rejected', 'cancelled']

const parseDateOnly = (value) => {
    if (!value) return null
    if (value instanceof Date) {
        return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()))
    }
    return new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`)
}

const completedMonthsBetween = (fromDate, toDate = new Date()) => {
    const from = parseDateOnly(fromDate)
    const to = parseDateOnly(toDate)
    if (!from || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return 0

    let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12
        + (to.getUTCMonth() - from.getUTCMonth())

    if (to.getUTCDate() < from.getUTCDate()) months -= 1
    return Math.max(months, 0)
}

const toNumber = (value) => Number(value ?? 0)

const enrichRequestForApproval = (request) => {
    if (!request) return request

    const monthsWorked = completedMonthsBetween(request.fecha_contrato)
    const requestedDays = toNumber(request.days_count)
    const currentVacationBalance = toNumber(request.vacation_balance)
    const balanceAfterApproval = request.type === 'vacation' && request.status !== 'approved'
        ? currentVacationBalance - requestedDays
        : currentVacationBalance

    return {
        ...request,
        monthsWorked,
        yearsWorked: Math.floor(monthsWorked / 12),
        currentVacationBalance,
        requestedDays,
        balanceAfterApproval,
    }
}

const enrichRequestsForApproval = (requests) => requests.map(enrichRequestForApproval)

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

/**
 * CU-EMP-01 / CU-EMP-03 — Crear solicitud de vacación o permiso.
 */
const createRequest = async (companyId, employeeId, {
    type = 'vacation', startDate, endDate, employeeNotes, documentUrl,
}) => {
    if (!VALID_TYPES.includes(type)) {
        throw new HttpError(400, `Tipo de solicitud inválido: ${type}`)
    }

    if (new Date(endDate) < new Date(startDate)) {
        throw new HttpError(400, 'La fecha de fin no puede ser anterior a la fecha de inicio.')
    }

    // Verificar que el empleado exista y esté activo
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee || employee.status !== 'active') {
        throw new HttpError(404, 'Empleado no encontrado o inactivo.')
    }

    if (type === 'vacation') {
        const requestedDays = await leaveRequestRepository.calculateBusinessDays(companyId, startDate, endDate)
        const currentVacationBalance = toNumber(employee.vacation_balance)

        if (requestedDays > currentVacationBalance) {
            throw new HttpError(400, `Saldo de vacaciones insuficiente. Disponible: ${currentVacationBalance} días, solicitado: ${requestedDays} días.`)
        }
    }

    const request = await leaveRequestRepository.create({
        companyId, employeeId, type, startDate, endDate, employeeNotes, documentUrl,
    })

    // Registrar en audit trail
    await approvalLogRepository.log({
        companyId,
        entityType: 'leave_request',
        entityId:   request.id,
        action:     'created',
        actorId:    employeeId,
        actorRole:  'employee',
        newData:    request,
    })

    return request
}

/**
 * CU-EMP-02 — Historial de solicitudes de un empleado.
 */
const getMyRequests = async (companyId, employeeId, filters = {}) => {
    const requests = await leaveRequestRepository.findAll(companyId, { ...filters, employeeId })
    return enrichRequestsForApproval(requests)
}

/**
 * Detalle de una solicitud con contexto para aprobadores.
 */
const getRequestById = async (companyId, requestId, requesterEmployeeId, requesterRole) => {
    const request = await leaveRequestRepository.findById(requestId, companyId)
    if (!request) throw new HttpError(404, 'Solicitud no encontrada.')

    if (requesterRole === 'employee' && request.employee_id !== requesterEmployeeId) {
        throw new HttpError(403, 'No tienes permiso para ver esta solicitud.')
    }

    if (requesterRole === 'manager' && request.manager_id !== requesterEmployeeId) {
        throw new HttpError(403, 'Solo el manager directo puede ver esta solicitud.')
    }

    return enrichRequestForApproval(request)
}

/**
 * CU-JEF-01 / CU-JEF-02 — Aprobar o rechazar una solicitud.
 * Solo el manager directo o admin_rrhh puede resolver.
 */
const resolveRequest = async (companyId, requestId, resolverEmployeeId, resolverRole, {
    decision, rejectionReason,
}) => {
    if (!['approved', 'rejected'].includes(decision)) {
        throw new HttpError(400, 'decision debe ser "approved" o "rejected".')
    }

    const request = await leaveRequestRepository.findById(requestId, companyId)
    if (!request) throw new HttpError(404, 'Solicitud no encontrada.')

    if (request.status !== 'pending') {
        throw new HttpError(409, `La solicitud ya fue resuelta (estado actual: ${request.status}).`)
    }

    // Verificar autorización: debe ser el manager directo del empleado o admin_rrhh
    if (resolverRole === 'manager') {
        if (request.manager_id !== resolverEmployeeId) {
            throw new HttpError(403, 'Solo el manager directo puede resolver esta solicitud.')
        }
    }

    if (decision === 'rejected' && !rejectionReason) {
        throw new HttpError(400, 'Debe indicar un motivo de rechazo.')
    }

    const updated = await leaveRequestRepository.updateStatus(requestId, companyId, {
        status:          decision,
        resolvedBy:      resolverEmployeeId,
        rejectionReason: decision === 'rejected' ? rejectionReason : null,
    })

    // Audit trail
    await approvalLogRepository.log({
        companyId,
        entityType: 'leave_request',
        entityId:   requestId,
        action:     decision,
        actorId:    resolverEmployeeId,
        actorRole:  resolverRole,
        oldData:    { status: 'pending' },
        newData:    { status: decision, rejectionReason },
        notes:      rejectionReason,
    })

    const refreshed = await leaveRequestRepository.findById(updated.id, companyId)
    return enrichRequestForApproval(refreshed)
}

/**
 * Cancelar una solicitud propia (solo si está pendiente).
 */
const cancelRequest = async (companyId, requestId, employeeId) => {
    const cancelled = await leaveRequestRepository.cancel(requestId, companyId, employeeId)
    if (!cancelled) {
        const request = await leaveRequestRepository.findById(requestId, companyId)
        if (!request || request.employee_id !== employeeId) {
            throw new HttpError(404, 'Solicitud no encontrada.')
        }
        throw new HttpError(409, 'La solicitud ya fue resuelta.')
    }

    await approvalLogRepository.log({
        companyId,
        entityType: 'leave_request',
        entityId:   requestId,
        action:     'cancelled',
        actorId:    employeeId,
        actorRole:  'employee',
    })

    return cancelled
}

/**
 * CU-JEF-03 / CU-RRHH-XX — Listar solicitudes (admin/manager).
 */
const getRequests = async (companyId, filters = {}) => {
    const requests = await leaveRequestRepository.findAll(companyId, filters)
    return enrichRequestsForApproval(requests)
}

/**
 * CU-EMP-07 / CU-JEF-03 — Ausencias del equipo en un rango de fechas.
 */
const getTeamAbsences = async (companyId, managerId, fromDate, toDate) => {
    if (!fromDate || !toDate) {
        throw new HttpError(400, 'fromDate y toDate son requeridos.')
    }
    const manager = await employeeRepository.findById(managerId, companyId)
    if (!manager) throw new HttpError(404, 'Manager no encontrado en este tenant.')
    return leaveRequestRepository.findTeamAbsences(companyId, managerId, fromDate, toDate)
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    createRequest,
    getMyRequests,
    getRequestById,
    resolveRequest,
    cancelRequest,
    getRequests,
    getTeamAbsences,
}
