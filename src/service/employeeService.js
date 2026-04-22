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
    vacationBalance, banco, tipoCuenta, numeroCuenta, afp, isapre,
    createUser = true, password, role = 'employee',
}) => {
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
        vacationBalance,
        banco,
        tipoCuenta,
        numeroCuenta,
        afp,
        isapre,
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
        await userRepository.deactivate(employee.user_id)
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
        const isCycle = await employeeRepository.isSubordinate(newManagerId, employeeId)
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
    return employeeRepository.findSubordinates(managerId)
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
    if (fields.managerId         !== undefined) mapped.manager_id        = fields.managerId || null
    if (fields.manager_id        !== undefined) mapped.manager_id        = fields.manager_id
    if (fields.vacationBalance   !== undefined) mapped.vacation_balance  = fields.vacationBalance
    if (fields.vacation_balance  !== undefined) mapped.vacation_balance  = fields.vacation_balance
    if (fields.status            !== undefined) mapped.status            = fields.status

    let updated = null
    if (Object.keys(mapped).length > 0) {
        updated = await employeeRepository.update(employeeId, companyId, mapped)
    }

    // Campos sensibles (banco, AFP, etc.) — el admin RRHH los actualiza directamente
    const { banco, tipoCuenta, tipo_cuenta, numeroCuenta, numero_cuenta, afp, isapre } = fields
    const sensitivePatch = {
        banco,
        tipoCuenta:   tipoCuenta   ?? tipo_cuenta,
        numeroCuenta: numeroCuenta ?? numero_cuenta,
        afp,
        isapre,
    }
    const hasSensitive = Object.values(sensitivePatch).some(v => v !== undefined)
    if (hasSensitive) {
        updated = await employeeRepository.updateSensitiveData(employeeId, companyId, sensitivePatch)
    }

    return updated ?? employee
}

/**
 * Eliminar empleado de forma permanente.
 * También elimina el usuario de acceso si existe.
 */
const deleteEmployee = async (companyId, employeeId, { hardDeleteUser = false } = {}) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)

    const linkedUser = employee.user_id
        ? await userRepository.findById(employee.user_id)
        : await userRepository.findByEmail(employee.email)

    const shouldDeleteLinkedUser =
        linkedUser &&
        linkedUser.company_id === companyId &&
        linkedUser.email === employee.email

    if (shouldDeleteLinkedUser) {
        if (hardDeleteUser) {
            await userRepository.remove(linkedUser.id)
        } else {
            await userRepository.deactivate(linkedUser.id)
        }
    }

    return employeeRepository.remove(employeeId, companyId)
}

/**
 * Aplicar cambios de datos sensibles tras aprobación de RRHH (CU-RRHH-04).
 */
const applySensitiveDataChange = async (companyId, employeeId, sensitiveData) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)
    return employeeRepository.updateSensitiveData(employeeId, companyId, sensitiveData)
}

/**
 * CU-EMP-05 — El empleado solicita un cambio de datos sensibles (banco, AFP, etc).
 * Los cambios quedan en pending_changes hasta que RRHH los apruebe.
 */
const requestDataChange = async (userId, companyId, changes) => {
    const employee = await employeeRepository.findByUserId(userId, companyId)
    if (!employee) throw new Error('Perfil de empleado no encontrado.')
    if (employee.status !== 'active') throw new Error('Solo empleados activos pueden solicitar cambios.')
    return employeeRepository.storePendingChanges(employee.id, companyId, changes)
}

/**
 * CU-RRHH-04 — RRHH aprueba los cambios de datos pendientes de un empleado.
 */
const approveDataChange = async (companyId, employeeId) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)
    if (!employee.pending_changes) throw new Error('Este empleado no tiene cambios pendientes.')
    return employeeRepository.applyPendingChanges(employeeId, companyId)
}

/**
 * CU-RRHH-04 — RRHH rechaza los cambios de datos pendientes de un empleado.
 */
const rejectDataChange = async (companyId, employeeId) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)
    if (!employee.pending_changes) throw new Error('Este empleado no tiene cambios pendientes.')
    return employeeRepository.clearPendingChanges(employeeId, companyId)
}

/**
 * Lista empleados con solicitudes de cambio de datos pendientes.
 */
const getEmployeesWithPendingChanges = async (companyId) => {
    return employeeRepository.findAllWithPending(companyId)
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    createEmployee,
    getMyProfile,
    getEmployees,
    getEmployeeById,
    deactivateEmployee,
    deleteEmployee,
    reassignManager,
    getSubordinates,
    getDirectReports,
    updateEmployee,
    applySensitiveDataChange,
    requestDataChange,
    approveDataChange,
    rejectDataChange,
    getEmployeesWithPendingChanges,
}
