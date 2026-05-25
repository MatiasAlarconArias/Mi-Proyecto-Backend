// =============================================================================
// services/employeeService.js
// Lógica de negocio para gestión de empleados y organigrama
// =============================================================================

import employeeRepository from '../repositories/employeeRepo.js'
import companyRepository  from '../repositories/companyRepo.js'
import authService        from './authService.js'
import emailService       from './emailService.js'
import passwordTokenService from './passwordTokenService.js'
import userRepository     from '../repositories/userRepo.js'
import crypto             from 'crypto'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Normaliza y valida el formato de RUT chileno.
 */
const normalizeRutFormat = (rut) => {
    const clean = rut.replace(/\./g, '').replace(/\s/g, '').toUpperCase()
    if (!/^\d{7,8}-?[\dK]$/.test(clean)) {
        throw new Error(`RUT inválido: ${rut}`)
    }
    return clean.includes('-') ? clean : `${clean.slice(0, -1)}-${clean.slice(-1)}`
}

const normalizeRut = (rut) => {
    const normalized = normalizeRutFormat(String(rut ?? ''))
    const [body, verifier] = normalized.split('-')
    let multiplier = 2
    let sum = 0

    for (let index = body.length - 1; index >= 0; index--) {
        sum += Number(body[index]) * multiplier
        multiplier = multiplier === 7 ? 2 : multiplier + 1
    }

    const remainder = 11 - (sum % 11)
    const expected = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder)
    if (expected !== verifier) {
        throw new Error(`RUT invalido: ${rut}`)
    }

    return normalized
}

const CSV_ALLOWED_COLUMNS = [
    'rut',
    'nombre',
    'apellido',
    'email',
    'cargo',
    'departamento',
    'fecha_ingreso',
    'manager_rut',
    'estado',
]

const CSV_REQUIRED_COLUMNS = [
    'rut',
    'nombre',
    'apellido',
    'email',
    'cargo',
    'fecha_ingreso',
]

const STATUS_MAP = {
    activo:   'active',
    inactivo: 'inactive',
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DATE_CL_RE = /^\d{2}-\d{2}-\d{4}$/

const addImportError = (errors, row, field, message) => {
    errors.push({ row, field, message })
}

const getFirstLine = (text) => {
    const end = text.search(/\r?\n/)
    return end === -1 ? text : text.slice(0, end)
}

const detectCsvDelimiter = (text) => {
    const firstLine = getFirstLine(text)
    const semicolonCount = (firstLine.match(/;/g) ?? []).length
    const commaCount = (firstLine.match(/,/g) ?? []).length

    if (semicolonCount > commaCount) return ';'
    return ','
}

const parseCsv = (text, delimiter = ',') => {
    const rows = []
    let row = []
    let value = ''
    let inQuotes = false

    for (let index = 0; index < text.length; index++) {
        const char = text[index]
        const next = text[index + 1]

        if (char === '"') {
            if (inQuotes && next === '"') {
                value += '"'
                index++
            } else {
                inQuotes = !inQuotes
            }
            continue
        }

        if (char === delimiter && !inQuotes) {
            row.push(value.trim())
            value = ''
            continue
        }

        if ((char === '\n' || char === '\r') && !inQuotes) {
            if (char === '\r' && next === '\n') index++
            row.push(value.trim())
            rows.push(row)
            row = []
            value = ''
            continue
        }

        value += char
    }

    if (value.length || row.length) {
        row.push(value.trim())
        rows.push(row)
    }

    return rows.filter(columns => columns.some(column => column.trim() !== ''))
}

const parseEmployeesCsv = (buffer) => {
    const errors = []
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '')
    const delimiter = detectCsvDelimiter(text)
    const rows = parseCsv(text, delimiter)

    if (rows.length === 0) {
        addImportError(errors, 1, 'csv', 'CSV vacio')
        return { records: [], errors }
    }

    const headers = rows[0].map(header => header.trim().toLowerCase())
    const headerSet = new Set(headers)

    for (const header of headers) {
        if (header === 'rol') {
            addImportError(errors, 1, 'rol', 'Columna no permitida: rol. Todos los usuarios importados se crean como empleado.')
            continue
        }

        if (!CSV_ALLOWED_COLUMNS.includes(header)) {
            addImportError(errors, 1, header || 'columna', `Columna no permitida: ${header}`)
        }
    }

    for (const required of CSV_REQUIRED_COLUMNS) {
        if (!headerSet.has(required)) {
            addImportError(errors, 1, required, `Columna obligatoria faltante: ${required}`)
        }
    }

    headers.forEach((header, index) => {
        if (headers.indexOf(header) !== index) {
            addImportError(errors, 1, header, `Columna duplicada: ${header}`)
        }
    })

    if (errors.length) return { records: [], errors }

    const dataRows = rows.slice(1)
    if (dataRows.length === 0) {
        addImportError(errors, 1, 'csv', 'CSV sin filas de empleados')
        return { records: [], errors }
    }

    const records = dataRows.map((columns, index) => {
        const rowNumber = index + 2
        const record = { row: rowNumber }

        headers.forEach((header, columnIndex) => {
            record[header] = columns[columnIndex]?.trim() ?? ''
        })

        if (columns.length > headers.length && columns.slice(headers.length).some(column => column.trim())) {
            addImportError(errors, rowNumber, 'csv', 'La fila tiene mas columnas que el encabezado')
        }

        return record
    })

    return { records, errors }
}

const validateDate = (value) => {
    if (!DATE_RE.test(value)) return false
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const normalizeImportDate = (value) => {
    if (DATE_RE.test(value)) {
        if (!validateDate(value)) return null
        return value
    }

    if (DATE_CL_RE.test(value)) {
        const [day, month, year] = value.split('-')
        const normalized = `${year}-${month}-${day}`
        if (!validateDate(normalized)) return null
        return normalized
    }

    return null
}

const toImportValidationResponse = (errors) => ({
    success: false,
    message: 'El archivo contiene errores de validación',
    errors,
})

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
    let activationUser = null
    if (createUser && email) {
        const rawPassword = password || crypto.randomBytes(24).toString('hex')
        const { user } = await authService.register({
            companyId,
            email,
            password: rawPassword,
            role: ['employee', 'manager', 'admin_rrhh'].includes(role) ? role : 'employee',
            mustChangePassword: !password,
            passwordSetAt: password ? new Date() : null,
        })
        userId = user.id

        if (!password) {
            activationUser = user
        }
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

    if (activationUser) {
        const token = await passwordTokenService.createActivationLinkToken({
            userId: activationUser.id,
            companyId,
        })

        await emailService.sendActivationLinkEmail({
            to: activationUser.email,
            name: `${nombre} ${apellido}`.trim(),
            token,
        })
    }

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

const importEmployeesFromCsv = async (companyId, fileBuffer) => {
    const { records, errors } = parseEmployeesCsv(fileBuffer)
    if (errors.length) return toImportValidationResponse(errors)

    const normalizedRows = []
    const seenRuts = new Map()
    const seenEmails = new Map()

    for (const record of records) {
        const rowErrorsBefore = errors.length

        for (const field of ['rut', 'nombre', 'apellido', 'email', 'cargo', 'fecha_ingreso']) {
            if (!record[field]) {
                addImportError(errors, record.row, field, 'Campo obligatorio')
            }
        }

        let rut = ''
        if (record.rut) {
            try {
                rut = normalizeRut(record.rut)
            } catch {
                addImportError(errors, record.row, 'rut', 'RUT invalido')
            }
        }

        let managerRut = ''
        if (record.manager_rut) {
            try {
                managerRut = normalizeRut(record.manager_rut)
            } catch {
                addImportError(errors, record.row, 'manager_rut', 'RUT de manager invalido')
            }
        }

        const email = record.email?.toLowerCase()
        if (record.email && !EMAIL_RE.test(email)) {
            addImportError(errors, record.row, 'email', 'Email invalido')
        }

        const status = record.estado ? STATUS_MAP[record.estado] : 'active'
        if (record.estado && !status) {
            addImportError(errors, record.row, 'estado', 'Estado no permitido')
        }

        const fechaIngreso = record.fecha_ingreso ? normalizeImportDate(record.fecha_ingreso) : null
        if (record.fecha_ingreso && !fechaIngreso) {
            addImportError(errors, record.row, 'fecha_ingreso', 'Fecha de ingreso invalida')
        }

        if (rut && managerRut && rut === managerRut) {
            addImportError(errors, record.row, 'manager_rut', 'Un empleado no puede ser su propio manager')
        }

        if (rut) {
            if (seenRuts.has(rut)) {
                addImportError(errors, record.row, 'rut', 'RUT duplicado dentro del archivo')
            } else {
                seenRuts.set(rut, record.row)
            }
        }

        if (email) {
            if (seenEmails.has(email)) {
                addImportError(errors, record.row, 'email', 'Email duplicado dentro del archivo')
            } else {
                seenEmails.set(email, record.row)
            }
        }

        if (errors.length === rowErrorsBefore) {
            normalizedRows.push({
                row: record.row,
                rut,
                nombre: record.nombre.trim(),
                apellido: record.apellido.trim(),
                email,
                cargo: record.cargo.trim(),
                departamento: record.departamento?.trim() ?? '',
                fechaIngreso,
                userRole: 'employee',
                managerRut,
                status,
            })
        }
    }

    if (errors.length) return toImportValidationResponse(errors)

    const company = await companyRepository.findById(companyId)
    if (!company) {
        throw new Error(`Empresa no encontrada: ${companyId}`)
    }

    const ruts = normalizedRows.map(row => row.rut)
    const emails = normalizedRows.map(row => row.email)
    const managerRuts = [...new Set(normalizedRows.map(row => row.managerRut).filter(Boolean))]

    const [existingByRut, existingByEmail, existingUsersByEmail, existingUsersGlobalByEmail] = await Promise.all([
        employeeRepository.findByRuts(ruts, companyId),
        employeeRepository.findByEmails(emails, companyId),
        userRepository.findByEmails(emails, companyId),
        userRepository.findByEmails(emails),
    ])

    const existingRutSet = new Set(existingByRut.map(employee => employee.rut))
    const existingEmployeeEmailSet = new Set(existingByEmail.map(employee => employee.email))
    const existingUserEmailSet = new Set(existingUsersByEmail.map(user => user.email))
    const existingGlobalUserEmailSet = new Set(existingUsersGlobalByEmail.map(user => user.email))

    for (const row of normalizedRows) {
        if (existingRutSet.has(row.rut)) {
            addImportError(errors, row.row, 'rut', 'RUT ya existe en la empresa')
        }
        if (existingEmployeeEmailSet.has(row.email) || existingUserEmailSet.has(row.email)) {
            addImportError(errors, row.row, 'email', 'Email ya existe en la empresa')
        } else if (existingGlobalUserEmailSet.has(row.email)) {
            addImportError(errors, row.row, 'email', 'Email ya existe como usuario')
        }
    }

    const csvRutSet = new Set(ruts)
    const externalManagerRuts = managerRuts.filter(rut => !csvRutSet.has(rut))
    const existingManagers = await employeeRepository.findByRuts(externalManagerRuts, companyId)
    const existingManagerByRut = new Map(existingManagers.map(manager => [manager.rut, manager.id]))

    for (const row of normalizedRows) {
        if (row.managerRut && !csvRutSet.has(row.managerRut) && !existingManagerByRut.has(row.managerRut)) {
            addImportError(errors, row.row, 'manager_rut', 'manager_rut no existe en la empresa ni en el archivo')
        }
        row.managerId = existingManagerByRut.get(row.managerRut) ?? null
    }

    const activeRows = normalizedRows.filter(row => row.status === 'active').length
    const capacity = await companyRepository.hasCapacity(companyId)
    if (!capacity || Number(capacity.empleados_activos) + activeRows > Number(capacity.max_empleados)) {
        addImportError(errors, 1, 'csv', 'La importacion supera el limite de empleados del plan')
    }

    if (errors.length) return toImportValidationResponse(errors)

    const rowsToCreate = await Promise.all(normalizedRows.map(async row => ({
        ...row,
        passwordHash: await authService.hashPassword(crypto.randomBytes(24).toString('hex')),
    })))

    const result = await employeeRepository.bulkCreateWithUsers(companyId, rowsToCreate)
    const rowByEmail = new Map(normalizedRows.map(row => [row.email, row]))
    const activationEmailErrors = []

    for (const user of result.users) {
        const sourceRow = rowByEmail.get(user.email)

        try {
            const token = await passwordTokenService.createActivationLinkToken({
                userId: user.id,
                companyId: user.company_id,
            })

            await emailService.sendActivationLinkEmail({
                to: user.email,
                name: sourceRow ? `${sourceRow.nombre} ${sourceRow.apellido}`.trim() : '',
                token,
            })
        } catch (error) {
            activationEmailErrors.push({
                email: user.email,
                message: error.message,
            })
        }
    }

    console.log(`[IMPORT] company=${companyId} employees=${result.createdEmployees} users=${result.createdUsers}`)

    return {
        success: true,
        message: activationEmailErrors.length === 0
            ? 'Empleados importados correctamente'
            : 'Empleados importados, pero algunos correos de activacion no se pudieron enviar',
        summary: {
            totalRows: normalizedRows.length,
            createdEmployees: result.createdEmployees,
            createdUsers: result.createdUsers,
            skippedRows: 0,
            activationEmailErrors,
        },
    }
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
    reassignManager,
    getSubordinates,
    getDirectReports,
    updateEmployee,
    applySensitiveDataChange,
    requestDataChange,
    approveDataChange,
    rejectDataChange,
    importEmployeesFromCsv,
    getEmployeesWithPendingChanges,
}
