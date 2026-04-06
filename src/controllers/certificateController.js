// =============================================================================
// controllers/certificateController.js
// Manejo de requests HTTP para certificados
// =============================================================================

import certificateService from '../service/certificateService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

// ---------------------------------------------------------------------------
// Certificados
// ---------------------------------------------------------------------------

/**
 * GET /certificates?employeeId=&type=&status=
 */
const getAll = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { employeeId, type, status } = req.query
    const certs = await certificateService.getCertificates(companyId, { employeeId, type, status })
    res.json({ ok: true, data: certs })
})

/**
 * GET /certificates/:id
 */
const getById = asyncHandler(async (req, res) => {
    const cert = await certificateService.getCertificateById(req.user.companyId, req.params.id)
    res.json({ ok: true, data: cert })
})

/**
 * POST /certificates
 * CU-EMP-04 — Solicitar generación de certificado.
 * Body: { employeeId, type, templateId? }
 */
const generate = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { employeeId, type, templateId } = req.body

    if (!employeeId || !type) {
        return res.status(400).json({ ok: false, error: 'employeeId y type son requeridos.' })
    }

    const cert = await certificateService.generateCertificate(companyId, { employeeId, type, templateId })
    res.status(201).json({ ok: true, data: cert })
})

// ---------------------------------------------------------------------------
// Plantillas (CU-RRHH-05)
// ---------------------------------------------------------------------------

/**
 * GET /certificates/templates?type=
 */
const getTemplates = asyncHandler(async (req, res) => {
    const templates = await certificateService.getTemplates(req.user.companyId, req.query.type)
    res.json({ ok: true, data: templates })
})

/**
 * POST /certificates/templates
 * Body: { type, name, htmlContent }
 */
const createTemplate = asyncHandler(async (req, res) => {
    const { type, name, htmlContent } = req.body

    if (!type || !name || !htmlContent) {
        return res.status(400).json({ ok: false, error: 'type, name y htmlContent son requeridos.' })
    }

    const template = await certificateService.createTemplate(req.user.companyId, { type, name, htmlContent })
    res.status(201).json({ ok: true, data: template })
})

/**
 * PATCH /certificates/templates/:id
 * Body: { name?, htmlContent?, isActive? }
 */
const updateTemplate = asyncHandler(async (req, res) => {
    const updated = await certificateService.updateTemplate(
        req.user.companyId, req.params.id, req.body
    )
    res.json({ ok: true, data: updated })
})

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default { getAll, getById, generate, getTemplates, createTemplate, updateTemplate }
