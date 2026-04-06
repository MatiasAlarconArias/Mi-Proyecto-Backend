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
        throw new Error(`Ya existe un feriado registrado para la fecha ${date}.`)
    }

    return holidayRepository.create({ companyId, date, name })
}

/**
 * CU-RRHH-03 — Eliminar feriado propio de la empresa.
 * Solo permite eliminar feriados de empresa, no los nacionales.
 */
const removeHoliday = async (companyId, holidayId) => {
    const deleted = await holidayRepository.remove(holidayId, companyId)
    if (!deleted) {
        throw new Error('Feriado no encontrado o no se puede eliminar (es feriado nacional).')
    }
    return deleted
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    getHolidays,
    addHoliday,
    removeHoliday,
}
