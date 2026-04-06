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
    cargo, departamento, fechaContrato, managerId,
    createUser = true, password,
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
            role: 'employee',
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
        cargo,
        departamento,
        fechaContrato,
        managerId,
    })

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
 * CU-EMP-05 — Actualizar datos personales no sensibles.
 */
const updateEmployee = async (companyId, employeeId, fields) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)

    // Excluir campos sensibles de este flujo
    const { banco, tipoCuenta, numeroCuenta, afp, isapre, ...safeFields } = fields
    return employeeRepository.update(employeeId, companyId, safeFields)
}

/**
 * Aplicar cambios de datos sensibles tras aprobación de RRHH (CU-RRHH-04).
 */
const applySensitiveDataChange = async (companyId, employeeId, sensitiveData) => {
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new Error(`Empleado no encontrado: ${employeeId}`)
    return employeeRepository.updateSensitiveData(employeeId, companyId, sensitiveData)
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    createEmployee,
    getEmployees,
    getEmployeeById,
    deactivateEmployee,
    reassignManager,
    getSubordinates,
    getDirectReports,
    updateEmployee,
    applySensitiveDataChange,
}
