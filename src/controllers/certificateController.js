// =============================================================================
// controllers/certificateController.js
// Manejo de requests HTTP para certificados
// =============================================================================

import certificateService from '../service/certificateService.js'
import employeeRepository from '../repositories/employeeRepo.js'

const asyncHandler = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next)

const resolveActorEmployee = async (req) => {
    return employeeRepository.findByUserId(req.user.id, req.tenantId)
}

const getAll = asyncHandler(async (req, res) => {
    const companyId = req.tenantId
    const { employeeId, type, status } = req.query
    let authorizedEmployeeId = employeeId

    if (['employee', 'manager'].includes(req.user.role)) {
        const actor = await resolveActorEmployee(req)
        if (!actor) return res.status(403).json({ ok: false, error: 'Perfil de empleado no encontrado.' })
        authorizedEmployeeId = actor.id
    }

    if (!companyId) return res.status(400).json({ ok: false, error: 'Debe seleccionar un tenant.' })
    const certificates = await certificateService.getCertificates(companyId, {
        employeeId: authorizedEmployeeId,
        type,
        status,
    })
    res.json({ ok: true, data: certificates })
})

const getById = asyncHandler(async (req, res) => {
    const actor = ['employee', 'manager'].includes(req.user.role)
        ? await resolveActorEmployee(req)
        : null
    const certificate = await certificateService.getCertificateById(
        req.tenantId,
        req.params.id,
        { requesterRole: req.user.role, requesterEmployeeId: actor?.id ?? null }
    )
    res.json({ ok: true, data: certificate })
})

/**
 * POST /certificates
 * Genera el PDF en memoria y lo entrega como archivo descargable.
 * Body self-service: { type, templateId? }. RRHH puede indicar employeeId.
 */
const generate = asyncHandler(async (req, res) => {
    const { id: actorUserId, role: actorRole } = req.user
    const companyId = req.tenantId
    const { employeeId, type, templateId } = req.body
    let authorizedEmployeeId = employeeId

    if (['employee', 'manager'].includes(actorRole)) {
        const actor = await resolveActorEmployee(req)
        if (!actor) return res.status(403).json({ ok: false, error: 'Perfil de empleado no encontrado.' })
        if (employeeId && employeeId !== actor.id) {
            return res.status(403).json({ ok: false, error: 'No puede generar certificados para otro empleado.' })
        }
        authorizedEmployeeId = actor.id
    }

    if (!authorizedEmployeeId || !type) {
        return res.status(400).json({
            ok: false,
            error: 'Empleado y type son requeridos.',
        })
    }

    const pdfBuffer = await certificateService.generateCertificate(companyId, {
        employeeId: authorizedEmployeeId,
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
        req.tenantId,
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
        req.tenantId,
        { type, name, htmlContent }
    )
    res.status(201).json({ ok: true, data: template })
})

const updateTemplate = asyncHandler(async (req, res) => {
    const updated = await certificateService.updateTemplate(
        req.tenantId,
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
