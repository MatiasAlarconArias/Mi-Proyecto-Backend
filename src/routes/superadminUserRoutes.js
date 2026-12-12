import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import authController from '../controllers/authController.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

const access = [validateUUIDs(), requireAuth, requireRole('superadmin')]

router.post('/:id/send-activation-link', access, authController.sendActivationLink)

export default router
