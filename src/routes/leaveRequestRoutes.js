import { requireJsonBody } from '../middlewares/requireJsonBody.js'
import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import leaveRequestController from '../controllers/leaveRequestController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

const validateIds = validateUUIDs({ query: ['employeeId', 'managerId'], body: ['employeeId'] })
const access = [validateIds, requireAuth, requireTenant]

router.get('/', access, leaveRequestController.getAll)
router.get('/team-absences', access, requireRole('manager', 'admin_rrhh', 'superadmin'), leaveRequestController.teamAbsences)
router.get('/:id', access, leaveRequestController.getById)
router.post('/', access, requireJsonBody, leaveRequestController.create)
router.patch('/:id/approve', access, requireRole('manager', 'admin_rrhh', 'superadmin'), leaveRequestController.approve)
router.patch('/:id/reject', access, requireRole('manager', 'admin_rrhh', 'superadmin'), requireJsonBody, leaveRequestController.reject)
router.patch('/:id/cancel', access, requireJsonBody, leaveRequestController.cancel)

export default router
