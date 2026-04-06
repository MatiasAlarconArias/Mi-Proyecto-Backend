import { Router } from 'express'
import authController from '../controllers/authController.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

router.post('/login',    authController.login)
router.post('/register', requireAuth, requireRole('superadmin'), authController.register)
router.get('/me',        requireAuth, authController.me)

export default router
