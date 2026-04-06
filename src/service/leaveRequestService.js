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
        throw new Error(`Tipo de solicitud inválido: ${type}`)
    }

    if (new Date(endDate) < new Date(startDate)) {
        throw new Error('La fecha de fin no puede ser anterior a la fecha de inicio.')
    }

    // Verificar que el empleado exista y esté activo
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee || employee.status !== 'active') {
        throw new Error('Empleado no encontrado o inactivo.')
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
    return leaveRequestRepository.findAll(companyId, { ...filters, employeeId })
}

/**
 * CU-JEF-01 / CU-JEF-02 — Aprobar o rechazar una solicitud.
 * Solo el manager directo o admin_rrhh puede resolver.
 */
const resolveRequest = async (companyId, requestId, resolverEmployeeId, resolverRole, {
    decision, rejectionReason,
}) => {
    if (!['approved', 'rejected'].includes(decision)) {
        throw new Error('decision debe ser "approved" o "rejected".')
    }

    const request = await leaveRequestRepository.findById(requestId, companyId)
    if (!request) throw new Error(`Solicitud no encontrada: ${requestId}`)

    if (request.status !== 'pending') {
        throw new Error(`La solicitud ya fue resuelta (estado actual: ${request.status}).`)
    }

    // Verificar autorización: debe ser el manager directo del empleado o admin_rrhh
    if (resolverRole === 'manager') {
        if (request.manager_id !== resolverEmployeeId) {
            throw new Error('Solo el manager directo puede resolver esta solicitud.')
        }
    }

    if (decision === 'rejected' && !rejectionReason) {
        throw new Error('Debe indicar un motivo de rechazo.')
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

    return updated
}

/**
 * Cancelar una solicitud propia (solo si está pendiente).
 */
const cancelRequest = async (companyId, requestId, employeeId) => {
    const cancelled = await leaveRequestRepository.cancel(requestId, companyId, employeeId)
    if (!cancelled) {
        throw new Error('No se puede cancelar: solicitud no encontrada o ya fue resuelta.')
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
    return leaveRequestRepository.findAll(companyId, filters)
}

/**
 * CU-EMP-07 / CU-JEF-03 — Ausencias del equipo en un rango de fechas.
 */
const getTeamAbsences = async (companyId, managerId, fromDate, toDate) => {
    if (!fromDate || !toDate) {
        throw new Error('fromDate y toDate son requeridos.')
    }
    return leaveRequestRepository.findTeamAbsences(companyId, managerId, fromDate, toDate)
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    createRequest,
    getMyRequests,
    resolveRequest,
    cancelRequest,
    getRequests,
    getTeamAbsences,
}
