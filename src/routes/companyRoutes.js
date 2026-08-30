import { Router } from 'express'
import companyController from '../controllers/Companycontroller.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth)
router.use(requireRole('superadmin'))

router.get('/',                     companyController.getAll)
router.get('/:id',                  companyController.getById)
router.post('/',                    companyController.create)
router.patch('/:id',                companyController.update)
router.patch('/:id/plan',           companyController.updatePlan)
router.patch('/:id/suspend',        companyController.suspend)
router.patch('/:id/reactivate',     companyController.reactivate)
router.delete('/:id',               companyController.remove)

export default router
