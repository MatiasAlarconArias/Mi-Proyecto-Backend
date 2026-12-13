import { withTransaction } from '../config/db.js'
import { validateEmail } from '../utils/email.js'
import { HttpError } from '../utils/httpError.js'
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
        throw new HttpError(400, `RUT inválido: ${rut}`)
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
        throw new HttpError(400, `RUT invalido: ${rut}`)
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
    vacationBalance, vacationBalanceCutoffDate, vacationLastAccrualDate,
    vacation_balance, vacation_balance_cutoff_date, vacation_last_accrual_date,
    imported = false, isImported = false, source,
    createUser = true, password, role = 'employee',
}, actorRole) => {
    const assignableRoles = actorRole === 'superadmin'
        ? ['employee', 'manager', 'admin_rrhh']
        : ['employee', 'manager']

    if (!assignableRoles.includes(role)) {
        throw new HttpError(403, `No tiene permiso para asignar el rol: ${role}`)
    }
    // 1. Validar RUT
    const rutNormalizado = normalizeRut(rut)

    email = validateEmail(email)
    for (const value of [nombre, apellido, cargo]) {
        if (typeof value !== 'string' || !value.trim() || [...value].length > 100) {
            throw new HttpError(400, 'Nombre, apellido o cargo invalido.')
        }
    }
    for (const [value, max] of [[telefono, 20], [departamento, 100]]) {
        if (value != null && (typeof value !== 'string' || [...value].length > max)) {
            throw new HttpError(400, 'Telefono o departamento invalido.')
        }
    }

    const informedVacationBalance = vacationBalance ?? vacation_balance
    const informedCutoffDate = vacationBalanceCutoffDate ?? vacation_balance_cutoff_date
    const informedLastAccrualDate = vacationLastAccrualDate ?? vacation_last_accrual_date
    const isExcelImport = imported || isImported || source === 'excel' || Boolean(informedCutoffDate)

    if (isExcelImport && (informedVacationBalance == null || String(informedVacationBalance).trim() === '')) {
        throw new HttpError(400, 'La importacion Excel debe incluir vacation_balance.')
    }

    if (isExcelImport && (informedCutoffDate == null || informedCutoffDate === '')) {
        throw new HttpError(400, 'La importacion Excel debe incluir vacation_balance_cutoff_date.')
    }

    const initialVacationBalance = isExcelImport ? (informedVacationBalance ?? 0) : 0
    const cutoffDate = isExcelImport ? informedCutoffDate : fechaContrato
    const lastAccrualDate = isExcelImport ? (informedLastAccrualDate ?? informedCutoffDate) : fechaContrato

    const dates = [fechaContrato, cutoffDate, lastAccrualDate]
    if (fechaNacimiento != null) dates.push(fechaNacimiento)
    if (dates.some(date => typeof date !== 'string' || !validateDate(date))) {
        throw new HttpError(400, 'Fecha invalida.')
    }
    if (!['number', 'string'].includes(typeof initialVacationBalance)
        || !/^[+-]?\d+(?:\.\d{1,2})?$/.test(String(initialVacationBalance).trim())
        || Math.abs(Number(initialVacationBalance)) >= 10000) {
        throw new HttpError(400, 'Saldo de vacaciones invalido.')
    }

    const { employee, user, token } = await withTransaction(async client => {
        // 2. RUT único dentro de la empresa
        const existe = await employeeRepository.findByRut(rutNormalizado, companyId, client)
        if (existe) {
            throw new HttpError(409, `Ya existe un empleado con el RUT ${rutNormalizado} en esta empresa.`)
        }

        // 3. Verificar capacidad del plan
        const capacity = await companyRepository.hasCapacity(companyId, client)
        if (!capacity || !capacity.tiene_capacidad) {
            throw new HttpError(409, 'La empresa alcanzó el límite de empleados según su plan.')
        }

        // 4. Validar que el manager exista y pertenezca a la empresa
        if (managerId) {
            const manager = await employeeRepository.findById(managerId, companyId, client)
            if (!manager) {
                throw new HttpError(404, 'Manager no encontrado.')
            }
        }

        const user = createUser ? (await authService.register({
            companyId,
            email,
            password: password || crypto.randomBytes(24).toString('hex'),
            role,
            mustChangePassword: !password,
            passwordSetAt: password ? new Date() : null,
        }, client)).user : null

        const employee = await employeeRepository.create({
            companyId, userId: user?.id ?? null, rut: rutNormalizado,
            nombre, apellido, email, telefono, fechaNacimiento, cargo, departamento,
            fechaContrato, managerId, vacationBalance: initialVacationBalance,
            vacationBalanceCutoffDate: cutoffDate, vacationLastAccrualDate: lastAccrualDate,
        }, client)

        const token = user && !password
            ? await passwordTokenService.createActivationLinkToken({
                userId: user.id, email: user.email, companyId, client,
            })
            : null
        return { employee, user, token }
    })

    if (token) {
        try {
            await emailService.sendActivationLinkEmail({
                to: user.email,
                name: `${nombre} ${apellido}`.trim(),
                token,
            })
        } catch {
            return { ...employee, activationEmailError: 'Empleado creado. Reenvia el enlace de activacion.' }
        }
    }

    return employee
}

/**
 * CU-EMP-05 — Obtener perfil propio del empleado autenticado.
 */
const getMyProfile = async (userId, companyId) => {
    const employee = await employeeRepository.findByUserId(userId, companyId)
    if (!employee) throw new HttpError(404, 'Perfil de empleado no encontrado para este usuario.')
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
        throw new HttpError(400, 'El empleado solo puede modificar su teléfono.')
    }

    const employee = await employeeRepository.findByUserId(userId, companyId)
    if (!employee) throw new HttpError(404, 'Perfil de empleado no encontrado para este usuario.')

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
        throw new HttpError(404, 'Empleado no encontrado.')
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
        throw new HttpError(404, 'Empleado no encontrado.')
    }
    if (employee.status === 'inactive') {
        throw new HttpError(409, 'El empleado ya está inactivo.')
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
const validateManagerChange = async (companyId, employeeId, newManagerId) => {
    if (employeeId === newManagerId) {
        throw new HttpError(400, 'Un empleado no puede ser su propio manager.')
    }

    const employee  = await employeeRepository.findById(employeeId, companyId)
    if (!employee) throw new HttpError(404, 'Empleado no encontrado.')

    if (newManagerId) {
        const manager = await employeeRepository.findById(newManagerId, companyId)
        if (!manager) throw new HttpError(404, 'Manager no encontrado.')

        // Detectar ciclo: si el nuevo manager es subordinado del empleado
        const isCycle = await employeeRepository.isSubordinate(newManagerId, employeeId, companyId)
        if (isCycle) {
            throw new HttpError(400, 'Asignación inválida: generaría un ciclo en el organigrama.')
        }
    }
}

const reassignManager = async (companyId, employeeId, newManagerId) => {
    await validateManagerChange(companyId, employeeId, newManagerId)
    return employeeRepository.updateManager(employeeId, companyId, newManagerId)
}

/**
 * CU-RRHH-02 — Obtener el organigrama completo de un manager.
 */
const getSubordinates = async (companyId, managerId) => {
    const manager = await employeeRepository.findById(managerId, companyId)
    if (!manager) throw new HttpError(404, 'Manager no encontrado.')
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
    if (!employee) throw new HttpError(404, 'Empleado no encontrado.')

    const requestedManagerId = fields.managerId !== undefined
        ? (fields.managerId || null)
        : fields.manager_id

    const mapped = {}
    if (fields.managerId !== undefined || fields.manager_id !== undefined) {
        await validateManagerChange(companyId, employeeId, requestedManagerId ?? null)
        mapped.manager_id = requestedManagerId ?? null
    }

    // Mapear camelCase → snake_case para los campos generales
    if (fields.nombre            !== undefined) mapped.nombre            = fields.nombre
    if (fields.apellido          !== undefined) mapped.apellido          = fields.apellido
    if (fields.email             !== undefined) mapped.email             = validateEmail(fields.email)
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

    if (mapped.email !== undefined) {
        return withTransaction(async client => {
            const updated = await employeeRepository.update(employeeId, companyId, mapped, client)
            if (!updated) throw new HttpError(404, 'Empleado no encontrado.')
            if (updated.user_id && await userRepository.updateEmail(updated.user_id, companyId, updated.email, client)) {
                await passwordTokenService.invalidatePreviousTokens({ userId: updated.user_id, client })
            }
            return updated
        })
    }
    if (Object.keys(mapped).length > 0) {
        return await employeeRepository.update(employeeId, companyId, mapped) ?? employee
    }

    return employee
}


const importEmployeesFromCsv = async (companyId, fileBuffer) => {
    const { records, errors } = parseEmployeesCsv(fileBuffer)
    if (errors.length) return toImportValidationResponse(errors)

    const normalizedRows = []
    const seenRuts = new Map()
    const seenEmails = new Map()
    let emailConflict = false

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

        let email
        if (record.email) {
            try {
                email = validateEmail(record.email).toLowerCase()
            } catch {
                addImportError(errors, record.row, 'email', 'Email invalido')
            }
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
                emailConflict = true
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

    if (errors.length) return { ...toImportValidationResponse(errors), emailConflict }

    const company = await companyRepository.findById(companyId)
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.')
    }

    const ruts = normalizedRows.map(row => row.rut)
    const emails = normalizedRows.map(row => row.email)
    const managerRuts = [...new Set(normalizedRows.map(row => row.managerRut).filter(Boolean))]

    const [existingByRut, existingByEmail, existingUsersByEmail] = await Promise.all([
        employeeRepository.findByRuts(ruts, companyId),
        employeeRepository.findByEmails(emails, companyId),
        userRepository.findByEmails(emails),
    ])

    const existingRutSet = new Set(existingByRut.map(employee => employee.rut))
    const existingEmployeeEmailSet = new Set(existingByEmail.map(employee => employee.email))
    const existingUserEmailSet = new Set(existingUsersByEmail.map(user => user.email))

    for (const row of normalizedRows) {
        if (existingRutSet.has(row.rut)) {
            addImportError(errors, row.row, 'rut', 'RUT ya existe en la empresa')
        }
        if (existingEmployeeEmailSet.has(row.email) || existingUserEmailSet.has(row.email)) {
            emailConflict = true
            addImportError(errors, row.row, 'email', 'Email no disponible.')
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

    if (errors.length) return { ...toImportValidationResponse(errors), emailConflict }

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
                email: user.email,
                companyId: user.company_id,
            })

            await emailService.sendActivationLinkEmail({
                to: user.email,
                name: sourceRow ? `${sourceRow.nombre} ${sourceRow.apellido}`.trim() : '',
                token,
            })
        } catch (error) {
            console.error('[IMPORT] Error de activacion', error)
            activationEmailErrors.push({
                email: user.email,
                message: 'No se pudo enviar el correo de activacion.',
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
    importEmployeesFromCsv,
}
