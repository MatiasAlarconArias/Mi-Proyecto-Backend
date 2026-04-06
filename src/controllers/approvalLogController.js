// =============================================================================
// controllers/approvalLogController.js
// Consulta del audit trail — solo lectura (CU-RRHH-06)
// =============================================================================

import approvalLogRepository from '../repositories/approvalLogRepo.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

/**
 * GET /audit-log
 * Filtros: ?entityType= &entityId= &actorId= &fromDate= &toDate= &limit= &offset=
 */
const getAll = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { entityType, entityId, actorId, fromDate, toDate, limit, offset } = req.query

    const entries = await approvalLogRepository.findAll(companyId, {
        entityType, entityId, actorId, fromDate, toDate,
        limit:  limit  ? parseInt(limit)  : 100,
        offset: offset ? parseInt(offset) : 0,
    })

    res.json({ ok: true, data: entries })
})

/**
 * GET /audit-log/:entityType/:entityId
 * Historial de una entidad específica.
 */
const getByEntity = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { entityType, entityId } = req.params

    const entries = await approvalLogRepository.findByEntity(companyId, entityType, entityId)
    res.json({ ok: true, data: entries })
})

export default { getAll, getByEntity }
