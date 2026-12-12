import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import approvalLogController from '../controllers/approvalLogController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

const validateIds = validateUUIDs({ query: ['entityId', 'actorId'] })
const access = [validateIds, requireAuth, requireTenant, requireRole('admin_rrhh', 'superadmin')]

router.get('/', access, approvalLogController.getAll)
router.get('/:entityType/:entityId', access, approvalLogController.getByEntity)

export default router
