// =============================================================================
// controllers/certificateController.js
// Manejo de requests HTTP para certificados
// =============================================================================

import certificateService from '../service/certificateService.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

const getAll = asyncHandler(async (req, res) => {
    const { companyId } = req.user
    const { employeeId, type, status } = req.query
    const certificates = await certificateService.getCertificates(companyId, {
        employeeId,
        type,
        status,
    })
    res.json({ ok: true, data: certificates })
})

const getById = asyncHandler(async (req, res) => {
    const certificate = await certificateService.getCertificateById(
        req.user.companyId,
        req.params.id
    )
    res.json({ ok: true, data: certificate })
})

/**
 * POST /certificates
 * Genera el PDF en memoria y lo entrega como archivo descargable.
 * Body: { employeeId, type, templateId? }
 */
const generate = asyncHandler(async (req, res) => {
    const { companyId, id: actorUserId, role: actorRole } = req.user
    const { employeeId, type, templateId } = req.body

    if (!employeeId || !type) {
        return res.status(400).json({
            ok: false,
            error: 'employeeId y type son requeridos.',
        })
    }

    const pdfBuffer = await certificateService.generateCertificate(companyId, {
        employeeId,
        type,
        templateId,
        actorUserId,
        actorRole,
    })
    const filename = `certificado-${type}.pdf`

    res.status(200)
        .set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Content-Length': pdfBuffer.length,
        })
        .send(pdfBuffer)
})

const getTemplates = asyncHandler(async (req, res) => {
    const templates = await certificateService.getTemplates(
        req.user.companyId,
        req.query.type
    )
    res.json({ ok: true, data: templates })
})

const createTemplate = asyncHandler(async (req, res) => {
    const { type, name, htmlContent } = req.body

    if (!type || !name || !htmlContent) {
        return res.status(400).json({
            ok: false,
            error: 'type, name y htmlContent son requeridos.',
        })
    }

    const template = await certificateService.createTemplate(
        req.user.companyId,
        { type, name, htmlContent }
    )
    res.status(201).json({ ok: true, data: template })
})

const updateTemplate = asyncHandler(async (req, res) => {
    const updated = await certificateService.updateTemplate(
        req.user.companyId,
        req.params.id,
        req.body
    )
    res.json({ ok: true, data: updated })
})

export default {
    getAll,
    getById,
    generate,
    getTemplates,
    createTemplate,
    updateTemplate,
}
