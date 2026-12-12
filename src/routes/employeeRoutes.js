import { requireJsonBody } from '../middlewares/requireJsonBody.js'
import { validateUUIDs } from '../middlewares/validateUUIDs.js'
import { Router } from 'express'
import employeeController from '../controllers/employeeController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

// Todos los endpoints requieren autenticación
const validateIds = validateUUIDs({ body: ['managerId', 'manager_id'] })
const access = [validateIds, requireAuth, requireTenant]

// /me y rutas estáticas antes de /:id para no ser interpretadas como parámetros
router.get('/me', access, employeeController.getMe)
router.patch('/me', access, requireJsonBody, employeeController.updateMe)

router.get('/', access, requireRole('admin_rrhh', 'superadmin'), employeeController.getAll)
router.get('/:id', access, requireRole('admin_rrhh', 'superadmin'), employeeController.getById)
router.post('/', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, employeeController.create)
router.patch('/:id', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, employeeController.update)
router.patch('/:id/deactivate', access, requireRole('admin_rrhh', 'superadmin'), employeeController.deactivate)
router.patch('/:id/manager', access, requireRole('admin_rrhh', 'superadmin'), requireJsonBody, employeeController.reassignManager)
router.get('/:id/subordinates', access, requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getSubordinates)
router.get('/:id/direct-reports', access, requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getDirectReports)

export default router
