// =============================================================================
// controllers/holidayController.js
// Manejo de requests HTTP para feriados y calendario laboral
// =============================================================================

import holidayService from '../service/holidayService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

/**
 * GET /holidays?year=2026
 * Lista feriados nacionales + propios de la empresa.
 */
const getAll = asyncHandler(async (req, res) => {
    const { year } = req.query
    const holidays = await holidayService.getHolidays(req.user.companyId, year)
    res.json({ ok: true, data: holidays })
})

/**
 * POST /holidays
 * CU-RRHH-03 — Agregar feriado propio de la empresa.
 * Body: { date, name }
 */
const create = asyncHandler(async (req, res) => {
    const { date, name } = req.body

    if (!date || !name) {
        return res.status(400).json({ ok: false, error: 'date y name son requeridos.' })
    }

    const holiday = await holidayService.addHoliday(req.user.companyId, { date, name })
    res.status(201).json({ ok: true, data: holiday })
})

/**
 * PUT /holidays/:id
 * CU-RRHH-03 — Editar feriado propio de la empresa.
 * Body: { date, name }
 */
const update = asyncHandler(async (req, res) => {
    const { date, name } = req.body

    if (!date || !name) {
        return res.status(400).json({ ok: false, error: 'date y name son requeridos.' })
    }

    const holiday = await holidayService.updateHoliday(req.user.companyId, req.params.id, { date, name })
    res.json({ ok: true, data: holiday })
})

/**
 * DELETE /holidays/:id
 * CU-RRHH-03 — Eliminar feriado propio de la empresa.
 */
const remove = asyncHandler(async (req, res) => {
    const deleted = await holidayService.removeHoliday(req.user.companyId, req.params.id)
    res.json({ ok: true, data: deleted })
})

export default { getAll, create, update, remove }
