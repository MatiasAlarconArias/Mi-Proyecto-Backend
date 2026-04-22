import { Router } from 'express'
import holidayController from '../controllers/holidayController.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth)

router.get('/',       holidayController.getAll)
router.post('/',      requireRole('admin_rrhh', 'superadmin'), holidayController.create)
router.put('/:id',    requireRole('admin_rrhh', 'superadmin'), holidayController.update)
router.delete('/:id', requireRole('admin_rrhh', 'superadmin'), holidayController.remove)

export default router
