import { Router } from 'express'
import employeeController from '../controllers/employeeController.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

// Todos los endpoints requieren autenticación
router.use(requireAuth)

// /me y rutas estáticas antes de /:id para no ser interpretadas como parámetros
router.get('/me',                         employeeController.getMe)
router.patch('/me',                       employeeController.updateMe)
router.post('/me/data-change-request',    employeeController.requestDataChange)

router.get('/pending-data-changes',       requireRole('admin_rrhh', 'superadmin'),             employeeController.getPendingDataChanges)

router.get('/',                           requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getAll)
router.get('/:id',                        requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getById)
router.post('/',                          requireRole('admin_rrhh', 'superadmin'),             employeeController.create)
router.patch('/:id',                      requireRole('admin_rrhh', 'superadmin'),             employeeController.update)
router.delete('/:id',                     requireRole('admin_rrhh', 'superadmin'),             employeeController.remove)
router.patch('/:id/deactivate',           requireRole('admin_rrhh', 'superadmin'),             employeeController.deactivate)
router.patch('/:id/manager',              requireRole('admin_rrhh', 'superadmin'),             employeeController.reassignManager)
router.patch('/:id/approve-data-change',  requireRole('admin_rrhh', 'superadmin'),             employeeController.approveDataChange)
router.patch('/:id/reject-data-change',   requireRole('admin_rrhh', 'superadmin'),             employeeController.rejectDataChange)
router.get('/:id/subordinates',           requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getSubordinates)
router.get('/:id/direct-reports',         requireRole('admin_rrhh', 'manager', 'superadmin'), employeeController.getDirectReports)

export default router
