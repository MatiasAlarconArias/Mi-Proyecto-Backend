import { Router } from 'express'
import employeeController from '../controllers/employeeController.js'
import { requireAuth, requireRole, requireTenant } from '../middlewares/auth.js'

const router = Router()

// Todos los endpoints requieren autenticación
router.use(requireAuth)
router.use(requireTenant)

// /me y rutas estáticas antes de /:id para no ser interpretadas como parámetros
router.get('/me',                         employeeController.getMe)
router.patch('/me',                       employeeController.updateMe)

router.get('/',                           requireRole('admin_rrhh', 'superadmin'), employeeController.getAll)
router.get('/:id',                        requireRole('admin_rrhh', 'superadmin'), employeeController.getById)
router.post('/',                          requireRole('admin_rrhh', 'superadmin'),             employeeController.create)
router.patch('/:id',                      requireRole('admin_rrhh', 'superadmin'),             employeeController.update)
router.patch('/:id/deactivate',           requireRole('admin_rrhh', 'superadmin'),             employeeController.deactivate)
router.patch('/:id/manager',              requireRole('admin_rrhh', 'superadmin'),             employeeController.reassignManager)
router.get('/:id/subordinates',           requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getSubordinates)
router.get('/:id/direct-reports',         requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getDirectReports)

export default router
