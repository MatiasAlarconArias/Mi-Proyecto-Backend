import { HttpError } from '../utils/httpError.js'
// =============================================================================
// services/holidayService.js
// Lógica de negocio para feriados y calendario laboral
// =============================================================================

import holidayRepository from '../repositories/holidayRepo.js'

/**
 * CU-RRHH-03 — Listar feriados de una empresa para un año.
 */
const getHolidays = async (companyId, year) => {
    return holidayRepository.findByCompany(companyId, year)
}

/**
 * CU-RRHH-03 — Agregar feriado propio de la empresa.
 */
const addHoliday = async (companyId, { date, name }) => {
    // Verificar que no exista ya ese feriado
    const existing = await holidayRepository.findByDate(date, companyId)
    if (existing) {
        throw new HttpError(409, `Ya existe un feriado registrado para la fecha ${date}.`)
    }

    return holidayRepository.create({ companyId, date, name })
}

/**
 * CU-RRHH-03 — Editar feriado propio de la empresa.
 * Solo permite editar feriados de empresa, no los nacionales.
 */
const updateHoliday = async (companyId, holidayId, { date, name }) => {
    // Verificar que no exista otro feriado en la misma fecha
    const existing = await holidayRepository.findByDate(date, companyId)
    if (existing && existing.id !== holidayId) {
        throw new HttpError(409, `Ya existe un feriado registrado para la fecha ${date}.`)
    }

    const updated = await holidayRepository.update(holidayId, companyId, { date, name })
    if (!updated) {
        throw new HttpError(404, 'Feriado no encontrado o no se puede editar (es feriado nacional).')
    }
    return updated
}

/**
 * CU-RRHH-03 — Eliminar feriado propio de la empresa.
 * Solo permite eliminar feriados de empresa, no los nacionales.
 */
const removeHoliday = async (companyId, holidayId) => {
    const deleted = await holidayRepository.remove(holidayId, companyId)
    if (!deleted) {
        throw new HttpError(404, 'Feriado no encontrado o no se puede eliminar (es feriado nacional).')
    }
    return deleted
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    getHolidays,
    addHoliday,
    updateHoliday,
    removeHoliday,
}
