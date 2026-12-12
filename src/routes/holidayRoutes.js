import { requireJsonBody } from '../middlewares/requireJsonBody.js'
import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import holidayController from '../controllers/holidayController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

const access = [validateUUIDs(), requireAuth, requireTenant]

router.get('/', access, holidayController.getAll)
router.post('/', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, holidayController.create)
router.put('/:id', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, holidayController.update)
router.delete('/:id', access, requireRole('admin_rrhh', 'superadmin'), holidayController.remove)

export default router
