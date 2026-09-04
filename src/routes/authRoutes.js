import { Router } from 'express'
import authController from '../controllers/authController.js'
import { optionalAuth, requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

router.post('/login',    authController.login)
router.post('/register', requireAuth, requireRole('superadmin'), authController.register)
router.get('/me',        requireAuth, authController.me)
router.post('/forgot-password', authController.forgotPassword)
router.post('/request-password-change-code', requireAuth, authController.requestPasswordChangeCode)
router.post('/verify-password-code', optionalAuth, authController.verifyPasswordCode)
router.post('/set-password', authController.setPassword)

export default router
