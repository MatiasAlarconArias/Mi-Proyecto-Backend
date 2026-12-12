import { requireJsonBody } from '../middlewares/requireJsonBody.js'
import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import onboardingController from '../controllers/onboardingController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

const validateIds = validateUUIDs({ query: ['managerId'], body: ['employeeId', 'checklistId', 'dependsOnTaskId'] })
const access = [validateIds, requireAuth, requireTenant]

// Checklists — solo RRHH los gestiona
router.get('/checklists', access, requireRole('admin_rrhh', 'superadmin'), onboardingController.getChecklists)
router.post('/checklists', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, onboardingController.createChecklist)
router.patch('/checklists/:id', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, onboardingController.updateChecklist)
router.get('/checklists/:id/tasks', access, requireRole('admin_rrhh', 'superadmin'), onboardingController.getChecklistTasks)
router.post('/checklists/:id/tasks', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, onboardingController.addTask)
router.delete('/checklists/:checklistId/tasks/:taskId', access, requireRole('admin_rrhh', 'superadmin'), onboardingController.removeTask)

// Onboarding de empleados
router.post('/start', validateUUIDs({ required: ['employeeId'], body: ['checklistId'] }),
    requireAuth, requireTenant, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, onboardingController.startOnboarding)
router.get('/active', access, requireRole('admin_rrhh', 'manager', 'superadmin'), onboardingController.getActiveOnboardings)
router.get('/employee/:employeeId', access, onboardingController.getEmployeeOnboarding)
router.patch('/:onboardingId/tasks/:taskId/complete', access, requireJsonBody, onboardingController.completeTask)

export default router
