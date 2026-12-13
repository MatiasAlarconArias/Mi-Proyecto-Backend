// =============================================================================
// controllers/employeeImportController.js
// Importacion CSV de empleados para Superadmin
// =============================================================================

import employeeService from '../service/employeeService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

const importEmployees = asyncHandler(async (req, res) => {
    if (!req.file) {
        return res.status(400).json({
            success: false,
            message: 'Debe adjuntar un archivo CSV',
            errors: [{ row: 1, field: 'file', message: 'Archivo requerido' }],
        })
    }

    const { emailConflict, ...result } = await employeeService.importEmployeesFromCsv(req.params.companyId, req.file.buffer)
    const status = result.success ? 201 : emailConflict ? 409 : 400

    res.status(status).json(result)
})

export default {
    importEmployees,
}
