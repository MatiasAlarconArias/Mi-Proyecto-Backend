import { Router } from 'express'
import multer from 'multer'
import employeeImportController from '../controllers/employeeImportController.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
    },
    fileFilter: (_req, file, cb) => {
        const isCsv = file.originalname.toLowerCase().endsWith('.csv') ||
            ['text/csv', 'application/vnd.ms-excel'].includes(file.mimetype)

        if (!isCsv) {
            return cb(new Error('Solo se permiten archivos CSV.'))
        }

        cb(null, true)
    },
})

const uploadCsv = (req, res, next) => {
    upload.single('file')(req, res, (error) => {
        if (error) {
            return res.status(400).json({
                success: false,
                message: error.message,
                errors: [{ row: 1, field: 'file', message: error.message }],
            })
        }

        next()
    })
}

router.use(requireAuth)
router.use(requireRole('superadmin'))

router.post(
    '/:companyId/employees/import',
    uploadCsv,
    employeeImportController.importEmployees
)

export default router
