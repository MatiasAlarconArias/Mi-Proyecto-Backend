// =============================================================================
// services/employeeService.js
// Lógica de negocio para gestión de empleados y organigrama
// =============================================================================

import employeeRepository from '../repositories/employeeRepo.js'
import companyRepository  from '../repositories/companyRepo.js'
import authService        from './authService.js'
import userRepository     from '../repositories/userRepo.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Normaliza y valida el formato de RUT chileno.
 */
const normalizeRut = (rut) => {
    const clean = rut.replace(/\./g, '').replace(/\s/g, '').toUpperCase()
    if (!/^\d{7,8}-?[\dK]$/.test(clean)) {
        throw new Error(`RUT inválido: ${rut}`)
    }
    return clean.includes('-') ? clean : `${clean.slice(0, -1)}-${clean.slice(-1)}`
}

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

/**
 * CU-RRHH-01 — Crear empleado.
 * Valida RUT único, verifica capacidad del plan, crea el empleado
 * y opcionalmente crea el usuario de acceso al portal.
 */
const createEmployee = async (companyId, {
    rut, nombre, apellido, email, telefono,
    fechaNacimiento, cargo, departamento, fechaContrato, managerId,
    vacationBalance, vacationBalanceCutoffDate, vacationLastAccrualDate,
    vacation_balance, vacation_balance_cutoff_date, vacation_last_accrual_date,
    imported = false, isImported = false, source,
    createUser = true, password, role = 'employee',
}, actorRole) => {
    const assignableRoles = actorRole === 'superadmin'
        ? ['employee', 'manager', 'admin_rrhh']
        : ['employee', 'manager']

    if (!assignableRoles.includes(role)) {
        const error = new Error(`No tiene permiso para asignar el rol: ${role}`)
        error.statusCode = 403
        throw error
    }
    // 1. Validar RUT
    const rutNormalizado = normalizeRut(rut)

    // 2. RUT único dentro de la empresa
    const existe = await employeeRepository.findByRut(rutNormalizado, companyId)
    if (existe) {
        throw new Error(`Ya existe un empleado con el RUT ${rutNormalizado} en esta empresa.`)
    }

    // 3. Verificar capacidad del plan
    const capacity = await companyRepository.hasCapacity(companyId)
    if (!capacity || !capacity.tiene_capacidad) {
        throw new Error('La empresa alcanzó el límite de empleados según su plan.')
    }

    // 4. Validar que el manager exista y pertenezca a la empresa
    if (managerId) {
        const manager = await employeeRepository.findById(managerId, companyId)
        if (!manager) {
            throw new Error(`Manager no encontrado: ${managerId}`)
        }
    }

    // 5. Crear usuario de acceso si se indica
    let userId = null
    if (createUser && email && password) {
        const { user } = await authService.register({
            companyId,
            email,
            password,
            role: ['employee', 'manager', 'admin_rrhh'].includes(role) ? role : 'employee',
        })
        userId = user.id
    }

    const informedVacationBalance = vacationBalance ?? vacation_balance
    const informedCutoffDate = vacationBalanceCutoffDate ?? vacation_balance_cutoff_date
    const informedLastAccrualDate = vacationLastAccrualDate ?? vacation_last_accrual_date
    const isExcelImport = imported || isImported || source === 'excel' || Boolean(informedCutoffDate)

    if (isExcelImport && (informedVacationBalance === undefined || informedVacationBalance === '')) {
        throw new Error('La importacion Excel debe incluir vacation_balance.')
    }

    if (isExcelImport && (informedCutoffDate === undefined || informedCutoffDate === '')) {
        throw new Error('La importacion Excel debe incluir vacation_balance_cutoff_date.')
    }

    const initialVacationBalance = isExcelImport ? (informedVacationBalance ?? 0) : 0
    const cutoffDate = isExcelImport ? informedCutoffDate : fechaContrato
    const lastAccrualDate = isExcelImport ? (informedLastAccrualDate ?? informedCutoffDate) : fechaContrato

    // 6. Crear el empleado
    const employee = await employeeRepository.create({
        companyId,
        userId,
        rut: rutNormalizado,
        nombre,
        apellido,
        email,
        telefono,
        fechaNacimiento,
        cargo,
        departamento,
        fechaContrato,
        managerId,
        vacationBalance: initialVacationBalance,
        vacationBalanceCutoffDate: cutoffDate,
        vacationLastAccrualDate: lastAccrualDate,
    })

    return employee
}

/**
 * CU-EMP-05 — Obtener perfil propio del empleado autenticado.
 */
const getMyProfile = async (userId, companyId) => {
    const employee = await employeeRepository.findByUserId(userId, companyId)
    if (!employee) throw new Error('Perfil de empleado no encontrado para este usuario.')
    return employee
}

/**
 * CU-EMP-05 — Actualizar el perfil propio del empleado autenticado.
 * En V1 el autoservicio permite modificar únicamente el teléfono.
 */
const updateMyProfile = async (userId, companyId, fields = {}) => {
    const fieldNames = fields && typeof fields === 'object' && !Array.isArray(fields)
        ? Object.keys(fields)
        : []
    const hasForbiddenFields = fieldNames.some(field => field !== 'telefono')

    if (hasForbiddenFields || !fields || typeof fields !== 'object' || Array.isArray(fields)) {
        const error = new Error('El empleado solo puede modificar su teléfono.')
        error.statusCode = 400
        throw error
    }

    const employee = await employeeRepository.findByUserId(userId, companyId)
    if (!employee) throw new Error('Perfil de empleado no encontrado para este usuario.')

    if (fields.telefono === undefined) return employee

    return employeeRepository.update(employee.id, companyId, {
        telefono: fields.telefono,
    })
}

/**
 * CU-RRHH-01 — Obtener todos los empleados de una empresa.
 */
const getEmployees = async (companyId, filters = {}) => {
    return employeeRepository.findAll(companyId, filters)
}

/**
 * Obtener un empleado por ID.
 */
const getEmployeeById = async (companyId, employeeId) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) {
        throw new Error(`Empleado no encontrado: ${employeeId}`)
    }
    return employee
}

/**
 * CU-RRHH-01 — Baja de empleado.
 * Pasa a estado inactivo conservando el historial.
 */
const deactivateEmployee = async (companyId, employeeId) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) {
        throw new Error(`Empleado no encontrado: ${employeeId}`)
    }
    if (employee.status === 'inactive') {
        throw new Error('El empleado ya está inactivo.')
    }

    // Desactivar también el usuario del portal
    if (employee.user_id) {
        await userRepository.deactivate(employee.user_id, companyId)
    }

    return employeeRepository.updateStatus(employeeId, companyId, 'inactive')
}

/**
 * CU-RRHH-02 — Reasignar manager (reorganizar organigrama).
 * Detecta referencias circulares antes de aplicar el cambio.
 */
const reassignManager = async (companyId, employeeId, newManagerId) => {
    if (employeeId === newManagerId) {
        throw new Error('Un empleado no puede ser su propio manager.')
    }

    const employee  = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)

    if (newManagerId) {
        const manager = await employeeRepository.findById(newManagerId, companyId)
        if (!manager) throw new Error(`Manager no encontrado: ${newManagerId}`)

        // Detectar ciclo: si el nuevo manager es subordinado del empleado
        const isCycle = await employeeRepository.isSubordinate(newManagerId, employeeId, companyId)
        if (isCycle) {
            throw new Error('Asignación inválida: generaría un ciclo en el organigrama.')
        }
    }

    return employeeRepository.updateManager(employeeId, companyId, newManagerId)
}

/**
 * CU-RRHH-02 — Obtener el organigrama completo de un manager.
 */
const getSubordinates = async (companyId, managerId) => {
    const manager = await employeeRepository.findById(managerId, companyId)
    if (!manager) throw new Error(`Manager no encontrado: ${managerId}`)
    return employeeRepository.findSubordinates(managerId, companyId)
}

/**
 * CU-JEF-03 / CU-JEF-04 — Subordinados directos de un manager.
 */
const getDirectReports = async (companyId, managerId) => {
    return employeeRepository.findDirectReports(managerId, companyId)
}

/**
 * CU-EMP-05 / CU-RRHH-01 — Actualizar datos del empleado.
 * Mapea camelCase del frontend a snake_case de la BD y guarda todos los campos.
 */
const updateEmployee = async (companyId, employeeId, fields) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)

    const requestedManagerId = fields.managerId !== undefined
        ? (fields.managerId || null)
        : fields.manager_id

    let updated = null
    if (fields.managerId !== undefined || fields.manager_id !== undefined) {
        updated = await reassignManager(companyId, employeeId, requestedManagerId ?? null)
    }

    // Mapear camelCase → snake_case para los campos generales
    const mapped = {}
    if (fields.nombre            !== undefined) mapped.nombre            = fields.nombre
    if (fields.apellido          !== undefined) mapped.apellido          = fields.apellido
    if (fields.email             !== undefined) mapped.email             = fields.email
    if (fields.telefono          !== undefined) mapped.telefono          = fields.telefono
    if (fields.cargo             !== undefined) mapped.cargo             = fields.cargo
    if (fields.departamento      !== undefined) mapped.departamento      = fields.departamento
    if (fields.fechaContrato     !== undefined) mapped.fecha_contrato    = fields.fechaContrato
    if (fields.fecha_contrato    !== undefined) mapped.fecha_contrato    = fields.fecha_contrato
    if (fields.vacationBalance   !== undefined) mapped.vacation_balance  = fields.vacationBalance
    if (fields.vacation_balance  !== undefined) mapped.vacation_balance  = fields.vacation_balance
    if (fields.vacationBalanceCutoffDate  !== undefined) mapped.vacation_balance_cutoff_date = fields.vacationBalanceCutoffDate
    if (fields.vacation_balance_cutoff_date !== undefined) mapped.vacation_balance_cutoff_date = fields.vacation_balance_cutoff_date
    if (fields.vacationLastAccrualDate  !== undefined) mapped.vacation_last_accrual_date = fields.vacationLastAccrualDate
    if (fields.vacation_last_accrual_date !== undefined) mapped.vacation_last_accrual_date = fields.vacation_last_accrual_date

    if (Object.keys(mapped).length > 0) {
        updated = await employeeRepository.update(employeeId, companyId, mapped)
    }

    return updated ?? employee
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    createEmployee,
    getMyProfile,
    updateMyProfile,
    getEmployees,
    getEmployeeById,
    deactivateEmployee,
    reassignManager,
    getSubordinates,
    getDirectReports,
    updateEmployee,
}
