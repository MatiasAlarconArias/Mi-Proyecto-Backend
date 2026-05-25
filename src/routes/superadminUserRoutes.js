import { Router } from 'express'
import authController from '../controllers/authController.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth)
router.use(requireRole('superadmin'))

router.post('/:id/send-activation-link', authController.sendActivationLink)

export default router
