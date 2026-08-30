import { Router } from 'express'
import certificateController from '../controllers/certificateController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth)
router.use(requireTenant)

// Plantillas — solo admin_rrhh puede gestionarlas
router.get('/templates',        certificateController.getTemplates)
router.post('/templates',       requireRole('admin_rrhh', 'superadmin'), certificateController.createTemplate)
router.patch('/templates/:id',  requireRole('admin_rrhh', 'superadmin'), certificateController.updateTemplate)

// Certificados
router.get('/',     certificateController.getAll)
router.get('/:id',  certificateController.getById)
router.post('/',    certificateController.generate)

export default router
