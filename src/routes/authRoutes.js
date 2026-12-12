import { requireJsonBody } from '../middlewares/requireJsonBody.js'
import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import authController from '../controllers/authController.js'
import { optionalAuth, requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()
router.use(validateUUIDs())

router.post('/login', requireJsonBody, authController.login)
router.post('/register', requireAuth, requireRole('superadmin'), requireJsonBody, authController.register)
router.get('/me',        requireAuth, authController.me)
router.post('/forgot-password', requireJsonBody, authController.forgotPassword)
router.post('/request-password-change-code', requireAuth, authController.requestPasswordChangeCode)
router.post('/verify-password-code', optionalAuth, requireJsonBody, authController.verifyPasswordCode)
router.post('/set-password', requireJsonBody, authController.setPassword)

export default router
