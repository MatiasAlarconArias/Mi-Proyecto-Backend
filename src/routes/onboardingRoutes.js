import { Router } from 'express'
import onboardingController from '../controllers/onboardingController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth)
router.use(requireTenant)

// Checklists — solo RRHH los gestiona
router.get('/checklists',                               requireRole('admin_rrhh', 'superadmin'), onboardingController.getChecklists)
router.post('/checklists',                              requireRole('admin_rrhh', 'superadmin'), onboardingController.createChecklist)
router.patch('/checklists/:id',                         requireRole('admin_rrhh', 'superadmin'), onboardingController.updateChecklist)
router.get('/checklists/:id/tasks',                     requireRole('admin_rrhh', 'superadmin'), onboardingController.getChecklistTasks)
router.post('/checklists/:id/tasks',                    requireRole('admin_rrhh', 'superadmin'), onboardingController.addTask)
router.delete('/checklists/:checklistId/tasks/:taskId', requireRole('admin_rrhh', 'superadmin'), onboardingController.removeTask)

// Onboarding de empleados
router.post('/start',                                           requireRole('admin_rrhh', 'superadmin'),             onboardingController.startOnboarding)
router.get('/active',                                           requireRole('admin_rrhh', 'manager', 'superadmin'), onboardingController.getActiveOnboardings)
router.get('/employee/:employeeId',                             onboardingController.getEmployeeOnboarding)
router.patch('/:onboardingId/tasks/:taskId/complete',           onboardingController.completeTask)

export default router
