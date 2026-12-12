import { requireJsonBody } from '../middlewares/requireJsonBody.js'
import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import certificateController from '../controllers/certificateController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

const validateIds = validateUUIDs({ query: ['employeeId'], body: ['employeeId', 'templateId'] })
const access = [validateIds, requireAuth, requireTenant]

// Plantillas — solo admin_rrhh puede gestionarlas
router.get('/templates', access, certificateController.getTemplates)
router.post('/templates', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, certificateController.createTemplate)
router.patch('/templates/:id', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, certificateController.updateTemplate)

// Certificados
router.get('/', access, certificateController.getAll)
router.get('/:id', access, certificateController.getById)
router.post('/', access, requireJsonBody, certificateController.generate)

export default router
