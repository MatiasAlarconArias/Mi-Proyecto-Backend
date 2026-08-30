// =============================================================================
// services/onboardingService.js
// Lógica de negocio para onboarding digital
// =============================================================================

import onboardingRepository from '../repositories/onboardingRepo.js'
import employeeRepository   from '../repositories/employeeRepo.js'
import approvalLogRepository from '../repositories/approvalLogRepo.js'

// ---------------------------------------------------------------------------
// Checklists (CU-RRHH-07)
// ---------------------------------------------------------------------------

const getChecklists = async (companyId) => {
    return onboardingRepository.findChecklists(companyId)
}

const createChecklist = async (companyId, { cargo, name }) => {
    if (!cargo || !name) throw new Error('cargo y name son requeridos.')

    const existing = await onboardingRepository.findChecklistByCargo(companyId, cargo)
    if (existing) throw new Error(`Ya existe un checklist para el cargo: ${cargo}`)

    return onboardingRepository.createChecklist({ companyId, cargo, name })
}

const updateChecklist = async (companyId, checklistId, fields) => {
    const updated = await onboardingRepository.updateChecklist(checklistId, companyId, fields)
    if (!updated) throw new Error(`Checklist no encontrado: ${checklistId}`)
    return updated
}

// ---------------------------------------------------------------------------
// Tareas del checklist
// ---------------------------------------------------------------------------

const getChecklistTasks = async (companyId, checklistId) => {
    const checklist = await onboardingRepository.findChecklistById(checklistId, companyId)
    if (!checklist) throw new Error(`Checklist no encontrado: ${checklistId}`)
    return onboardingRepository.findTasks(checklistId, companyId)
}

const addTask = async (companyId, checklistId, {
    orderIndex, title, description, requiresDocument, dependsOnTaskId,
}) => {
    const checklist = await onboardingRepository.findChecklistById(checklistId, companyId)
    if (!checklist) throw new Error(`Checklist no encontrado: ${checklistId}`)

    if (dependsOnTaskId) {
        const dependency = await onboardingRepository.findTaskById(dependsOnTaskId, companyId)
        if (!dependency || dependency.checklist_id !== checklistId) {
            throw new Error('La tarea dependiente no pertenece a este checklist.')
        }
    }

    return onboardingRepository.createTask({
        checklistId, companyId, orderIndex, title, description, requiresDocument, dependsOnTaskId,
    })
}

const removeTask = async (companyId, taskId) => {
    const deleted = await onboardingRepository.deleteTask(taskId, companyId)
    if (!deleted) throw new Error(`Tarea no encontrada: ${taskId}`)
    return deleted
}

// ---------------------------------------------------------------------------
// Onboarding de empleados (CU-EMP-06, CU-RRHH-01)
// ---------------------------------------------------------------------------

/**
 * Inicia el proceso de onboarding de un empleado según su cargo.
 * Si no hay checklist para el cargo, lo indica pero no falla.
 */
const startOnboarding = async (companyId, employeeId, checklistId = null) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)

    let checklist
    if (checklistId) {
        checklist = await onboardingRepository.findChecklistById(checklistId, companyId)
        if (!checklist) throw new Error(`Checklist no encontrado: ${checklistId}`)
    } else {
        checklist = await onboardingRepository.findChecklistByCargo(companyId, employee.cargo)
        if (!checklist) {
            return { message: `No hay checklist configurado para el cargo: ${employee.cargo}` }
        }
    }

    const onboarding = await onboardingRepository.createEmployeeOnboarding({
        companyId, employeeId, checklistId: checklist.id,
    })

    await approvalLogRepository.log({
        companyId,
        entityType: 'onboarding',
        entityId:   onboarding.id,
        action:     'created',
        actorId:    null,
        actorRole:  'admin_rrhh',
        newData:    { employeeId, checklistId: checklist.id },
    })

    return onboarding
}

/**
 * CU-EMP-06 — Obtener el estado del onboarding de un empleado.
 */
const getEmployeeOnboarding = async (companyId, employeeId) => {
    const onboardings = await onboardingRepository.findEmployeeOnboarding(employeeId, companyId)
    if (!onboardings.length) return null

    // Retornar el más reciente con sus tareas
    const latest = onboardings[0]
    const tasks  = await onboardingRepository.findOnboardingTasks(latest.id, companyId)
    return { ...latest, tasks }
}

/**
 * CU-EMP-06 — Marcar una tarea como completada.
 */
const completeTask = async (companyId, onboardingId, taskId, { employeeId, documentUrl }) => {
    const onboarding = await onboardingRepository.findOnboardingById(onboardingId, companyId)
    if (!onboarding || onboarding.employee_id !== employeeId) {
        const error = new Error('Onboarding no encontrado.')
        error.statusCode = 404
        throw error
    }

    // Verificar que la tarea no esté bloqueada por una dependencia
    const tasks    = await onboardingRepository.findOnboardingTasks(onboardingId, companyId)
    const taskRow  = tasks.find(t => t.task_id === taskId)

    if (!taskRow) throw new Error(`Tarea no encontrada en este onboarding.`)
    if (taskRow.status === 'completed') throw new Error('La tarea ya fue completada.')

    // Verificar dependencia
    if (taskRow.depends_on_task_id) {
        const dep = tasks.find(t => t.task_id === taskRow.depends_on_task_id)
        if (dep && dep.status !== 'completed') {
            throw new Error('Debe completar la tarea anterior antes de continuar.')
        }
    }

    if (taskRow.requires_document && !documentUrl) {
        throw new Error('Esta tarea requiere adjuntar un documento.')
    }

    const updated = await onboardingRepository.completeTask(onboardingId, taskId, companyId, documentUrl)
    if (!updated) throw new Error('No se pudo completar la tarea.')

    await approvalLogRepository.log({
        companyId,
        entityType: 'onboarding',
        entityId:   onboardingId,
        action:     'task_completed',
        actorId:    employeeId,
        actorRole:  'employee',
        newData:    { taskId },
    })

    return updated
}

/**
 * CU-JEF-04 / CU-RRHH-XX — Onboardings activos del equipo o empresa.
 */
const getActiveOnboardings = async (companyId, managerId) => {
    return onboardingRepository.findActiveOnboardings(companyId, managerId)
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    getChecklists,
    createChecklist,
    updateChecklist,
    getChecklistTasks,
    addTask,
    removeTask,
    startOnboarding,
    getEmployeeOnboarding,
    completeTask,
    getActiveOnboardings,
}
