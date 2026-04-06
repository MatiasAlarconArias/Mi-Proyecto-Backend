import { Router } from 'express'
import approvalLogController from '../controllers/approvalLogController.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth)
router.use(requireRole('admin_rrhh', 'superadmin'))

router.get('/',                         approvalLogController.getAll)
router.get('/:entityType/:entityId',    approvalLogController.getByEntity)

export default router
