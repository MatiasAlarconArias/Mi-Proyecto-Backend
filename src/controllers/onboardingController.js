// =============================================================================
// controllers/onboardingController.js
// Manejo de requests HTTP para onboarding digital
// =============================================================================

import onboardingService from '../service/onboardingService.js'
import employeeRepository from '../repositories/employeeRepo.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

const resolveActorEmployee = async (req) => {
    return employeeRepository.findByUserId(req.user.id, req.tenantId)
}

// ---------------------------------------------------------------------------
// Checklists (CU-RRHH-07)
// ---------------------------------------------------------------------------

/** GET /onboarding/checklists */
const getChecklists = asyncHandler(async (req, res) => {
    const checklists = await onboardingService.getChecklists(req.tenantId)
    res.json({ ok: true, data: checklists })
})

/** POST /onboarding/checklists — Body: { cargo, name } */
const createChecklist = asyncHandler(async (req, res) => {
    const { cargo, name } = req.body
    if (!cargo || !name) {
        return res.status(400).json({ ok: false, error: 'cargo y name son requeridos.' })
    }
    const checklist = await onboardingService.createChecklist(req.tenantId, { cargo, name })
    res.status(201).json({ ok: true, data: checklist })
})

/** PATCH /onboarding/checklists/:id — Body: { name?, isActive? } */
const updateChecklist = asyncHandler(async (req, res) => {
    const updated = await onboardingService.updateChecklist(req.tenantId, req.params.id, req.body)
    res.json({ ok: true, data: updated })
})

// ---------------------------------------------------------------------------
// Tareas del checklist
// ---------------------------------------------------------------------------

/** GET /onboarding/checklists/:id/tasks */
const getChecklistTasks = asyncHandler(async (req, res) => {
    const tasks = await onboardingService.getChecklistTasks(req.tenantId, req.params.id)
    res.json({ ok: true, data: tasks })
})

/** POST /onboarding/checklists/:id/tasks — Body: { title, orderIndex?, description?, requiresDocument?, dependsOnTaskId? } */
const addTask = asyncHandler(async (req, res) => {
    const { title, orderIndex, description, requiresDocument, dependsOnTaskId } = req.body
    if (!title) {
        return res.status(400).json({ ok: false, error: 'title es requerido.' })
    }
    const task = await onboardingService.addTask(req.tenantId, req.params.id, {
        orderIndex, title, description, requiresDocument, dependsOnTaskId,
    })
    res.status(201).json({ ok: true, data: task })
})

/** DELETE /onboarding/checklists/:checklistId/tasks/:taskId */
const removeTask = asyncHandler(async (req, res) => {
    const deleted = await onboardingService.removeTask(req.tenantId, req.params.taskId)
    res.json({ ok: true, data: deleted })
})

// ---------------------------------------------------------------------------
// Onboarding de empleados (CU-EMP-06)
// ---------------------------------------------------------------------------

/** POST /onboarding/start — Body: { employeeId, checklistId? } */
const startOnboarding = asyncHandler(async (req, res) => {
    const { employeeId, checklistId } = req.body
    if (!employeeId) {
        return res.status(400).json({ ok: false, error: 'employeeId es requerido.' })
    }
    const result = await onboardingService.startOnboarding(req.tenantId, employeeId, checklistId ?? null)
    res.status(201).json({ ok: true, data: result })
})

/** GET /onboarding/employee/:employeeId */
const getEmployeeOnboarding = asyncHandler(async (req, res) => {
    const target = await employeeRepository.findById(req.params.employeeId, req.tenantId)
    if (!target) return res.status(404).json({ ok: false, error: 'Onboarding no encontrado.' })

    if (['employee', 'manager'].includes(req.user.role)) {
        const actor = await resolveActorEmployee(req)
        const canRead = actor && (target.id === actor.id
            || (req.user.role === 'manager' && target.manager_id === actor.id))
        if (!canRead) return res.status(404).json({ ok: false, error: 'Onboarding no encontrado.' })
    }

    const onboarding = await onboardingService.getEmployeeOnboarding(
        req.tenantId, req.params.employeeId
    )
    res.json({ ok: true, data: onboarding })
})

/** PATCH /onboarding/:onboardingId/tasks/:taskId/complete — Body: { documentUrl? } */
const completeTask = asyncHandler(async (req, res) => {
    const { employeeId, documentUrl } = req.body
    if (!['employee', 'manager'].includes(req.user.role)) {
        return res.status(403).json({ ok: false, error: 'Solo el propietario puede completar sus tareas.' })
    }
    const actor = await resolveActorEmployee(req)
    if (!actor) return res.status(403).json({ ok: false, error: 'Perfil de empleado no encontrado.' })
    if (employeeId && employeeId !== actor.id) {
        return res.status(403).json({ ok: false, error: 'No puede completar tareas de otro empleado.' })
    }
    const updated = await onboardingService.completeTask(
        req.tenantId,
        req.params.onboardingId,
        req.params.taskId,
        { employeeId: actor.id, documentUrl }
    )
    res.json({ ok: true, data: updated })
})

/** GET /onboarding/active?managerId= — Dashboard de RRHH/Manager (CU-JEF-04) */
const getActiveOnboardings = asyncHandler(async (req, res) => {
    const { managerId } = req.query
    let authorizedManagerId = managerId
    if (req.user.role === 'manager') {
        const actor = await resolveActorEmployee(req)
        if (!actor) return res.status(403).json({ ok: false, error: 'Perfil de manager no encontrado.' })
        authorizedManagerId = actor.id
    } else if (managerId) {
        const manager = await employeeRepository.findById(managerId, req.tenantId)
        if (!manager) return res.status(404).json({ ok: false, error: 'Manager no encontrado.' })
    }
    const list = await onboardingService.getActiveOnboardings(req.tenantId, authorizedManagerId)
    res.json({ ok: true, data: list })
})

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
