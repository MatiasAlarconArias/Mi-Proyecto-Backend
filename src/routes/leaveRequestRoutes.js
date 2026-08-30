import { Router } from 'express'
import leaveRequestController from '../controllers/leaveRequestController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth)
router.use(requireTenant)

router.get('/',                     leaveRequestController.getAll)
router.get('/team-absences',        requireRole('manager', 'admin_rrhh', 'superadmin'), leaveRequestController.teamAbsences)
router.get('/:id',                  leaveRequestController.getById)
router.post('/',                    leaveRequestController.create)
router.patch('/:id/approve',        requireRole('manager', 'admin_rrhh', 'superadmin'), leaveRequestController.approve)
router.patch('/:id/reject',         requireRole('manager', 'admin_rrhh', 'superadmin'), leaveRequestController.reject)
router.patch('/:id/cancel',         leaveRequestController.cancel)

export default router
