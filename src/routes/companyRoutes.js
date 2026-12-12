import { requireJsonBody } from '../middlewares/requireJsonBody.js'
import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import companyController from '../controllers/Companycontroller.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

const access = [validateUUIDs(), requireAuth, requireRole('superadmin')]

router.get('/', access, companyController.getAll)
router.get('/:id', access, companyController.getById)
router.post('/', access, requireJsonBody, companyController.create)
router.patch('/:id', access, requireJsonBody, companyController.update)
router.patch('/:id/plan', access, requireJsonBody, companyController.updatePlan)
router.patch('/:id/suspend', access, requireJsonBody, companyController.suspend)
router.patch('/:id/reactivate', access, companyController.reactivate)
router.delete('/:id', access, companyController.remove)

export default router
