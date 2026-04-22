// =============================================================================
// controllers/onboardingController.js
// Manejo de requests HTTP para onboarding digital
// =============================================================================

import onboardingService from '../service/onboardingService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

// ---------------------------------------------------------------------------
// Checklists (CU-RRHH-07)
// ---------------------------------------------------------------------------

/** GET /onboarding/checklists */
const getChecklists = asyncHandler(async (req, res) => {
    const checklists = await onboardingService.getChecklists(req.user.companyId)
    res.json({ ok: true, data: checklists })
})

/** POST /onboarding/checklists — Body: { cargo, name } */
const createChecklist = asyncHandler(async (req, res) => {
    const { cargo, name } = req.body
    if (!cargo || !name) {
        return res.status(400).json({ ok: false, error: 'cargo y name son requeridos.' })
    }
    const checklist = await onboardingService.createChecklist(req.user.companyId, { cargo, name })
    res.status(201).json({ ok: true, data: checklist })
})

/** PATCH /onboarding/checklists/:id — Body: { name?, isActive? } */
const updateChecklist = asyncHandler(async (req, res) => {
    const updated = await onboardingService.updateChecklist(req.user.companyId, req.params.id, req.body)
    res.json({ ok: true, data: updated })
})

// ---------------------------------------------------------------------------
// Tareas del checklist
// ---------------------------------------------------------------------------

/** GET /onboarding/checklists/:id/tasks */
const getChecklistTasks = asyncHandler(async (req, res) => {
    const tasks = await onboardingService.getChecklistTasks(req.user.companyId, req.params.id)
    res.json({ ok: true, data: tasks })
})

/** POST /onboarding/checklists/:id/tasks — Body: { title, orderIndex?, description?, requiresDocument?, dependsOnTaskId? } */
const addTask = asyncHandler(async (req, res) => {
    const { title, orderIndex, description, requiresDocument, dependsOnTaskId } = req.body
    if (!title) {
        return res.status(400).json({ ok: false, error: 'title es requerido.' })
    }
    const task = await onboardingService.addTask(req.user.companyId, req.params.id, {
        orderIndex, title, description, requiresDocument, dependsOnTaskId,
    })
    res.status(201).json({ ok: true, data: task })
})

/** DELETE /onboarding/checklists/:checklistId/tasks/:taskId */
const removeTask = asyncHandler(async (req, res) => {
    const deleted = await onboardingService.removeTask(req.user.companyId, req.params.taskId)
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
    const result = await onboardingService.startOnboarding(req.user.companyId, employeeId, checklistId ?? null)
    res.status(201).json({ ok: true, data: result })
})

/** GET /onboarding/employee/:employeeId */
const getEmployeeOnboarding = asyncHandler(async (req, res) => {
    const onboarding = await onboardingService.getEmployeeOnboarding(
        req.user.companyId, req.params.employeeId
    )
    res.json({ ok: true, data: onboarding })
})

/** PATCH /onboarding/:onboardingId/tasks/:taskId/complete — Body: { employeeId, documentUrl? } */
const completeTask = asyncHandler(async (req, res) => {
    const { employeeId, documentUrl } = req.body
    if (!employeeId) {
        return res.status(400).json({ ok: false, error: 'employeeId es requerido.' })
    }
    const updated = await onboardingService.completeTask(
        req.user.companyId,
        req.params.onboardingId,
        req.params.taskId,
        { employeeId, documentUrl }
    )
    res.json({ ok: true, data: updated })
})

/** GET /onboarding/active?managerId= — Dashboard de RRHH/Manager (CU-JEF-04) */
const getActiveOnboardings = asyncHandler(async (req, res) => {
    const { managerId } = req.query
    const list = await onboardingService.getActiveOnboardings(req.user.companyId, managerId)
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
