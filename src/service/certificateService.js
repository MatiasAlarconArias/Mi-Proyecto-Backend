// =============================================================================
// services/certificateService.js
// Lógica de negocio para generación de certificados (CU-EMP-04, CU-SIS-03)
// Puppeteer y Cloudflare R2 se integran aquí cuando estén disponibles.
// =============================================================================

import crypto                  from 'crypto'
import certificateRepository   from '../repositories/certificateRepo.js'
import employeeRepository      from '../repositories/employeeRepo.js'
import companyRepository       from '../repositories/companyRepo.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Reemplaza los placeholders {{campo}} en el HTML de la plantilla
 * con los datos reales del snapshot.
 */
const renderTemplate = (htmlContent, data) => {
    return htmlContent.replace(/\{\{(\w+)\}\}/g, (_, key) => data[key] ?? '')
}

/**
 * Calcula el SHA-256 de un string.
 */
const sha256 = (content) => {
    return crypto.createHash('sha256').update(content).digest('hex')
}

/**
 * Formatea una fecha como DD/MM/YYYY para los certificados.
 */
const formatDate = (date) => {
    if (!date) return ''
    const d = new Date(date)
    return d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

/**
 * CU-EMP-04 / CU-SIS-03 — Solicitar y generar un certificado.
 *
 * Flujo:
 * 1. Crear registro con status 'pending'
 * 2. Obtener snapshot de datos del empleado y empresa
 * 3. Renderizar la plantilla HTML
 * 4. Calcular hash SHA-256 del HTML (proxy del PDF hasta integrar Puppeteer)
 * 5. Actualizar registro a 'generated'
 *
 * TODO: integrar Puppeteer para generar el PDF real y subir a Cloudflare R2.
 */
const generateCertificate = async (companyId, { employeeId, type, templateId }) => {
    const VALID_TYPES = ['antiguedad', 'renta', 'vacaciones_disponibles']
    if (!VALID_TYPES.includes(type)) {
        throw new Error(`Tipo de certificado inválido: ${type}`)
    }

    // 1. Verificar empleado
    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee || employee.status !== 'active') {
        throw new Error('Empleado no encontrado o inactivo.')
    }

    // 2. Obtener empresa (para datos de la razón social en el certificado)
    const company = await companyRepository.findById(companyId)

    // 3. Resolver plantilla: priorizar la de la empresa, luego la del sistema
    let template
    if (templateId) {
        template = await certificateRepository.findTemplateById(templateId)
        if (!template) throw new Error(`Plantilla no encontrada: ${templateId}`)
    } else {
        const templates = await certificateRepository.findTemplates(companyId, type)
        // Preferir plantilla propia de la empresa sobre la default
        template = templates.find(t => t.company_id === companyId) ?? templates[0]
        if (!template) throw new Error(`No hay plantilla activa para el tipo: ${type}`)
    }

    // 4. Crear snapshot de datos para el certificado
    const snapshotData = {
        rut:              employee.rut,
        nombre:           employee.nombre,
        apellido:         employee.apellido,
        cargo:            employee.cargo,
        fecha_contrato:   formatDate(employee.fecha_contrato),
        vacation_balance: employee.vacation_balance,
        razon_social:     company.razon_social,
        fecha_emision:    formatDate(new Date()),
    }

    // 5. Crear registro pendiente
    const certificate = await certificateRepository.create({
        companyId,
        employeeId,
        templateId: template.id,
        type,
        snapshotData,
    })

    try {
        // 6. Renderizar HTML
        const renderedHtml = renderTemplate(template.html_content, snapshotData)

        // 7. Calcular hash del contenido (SHA-256 del HTML renderizado)
        // En producción: hash del PDF generado por Puppeteer
        const contentHash = sha256(renderedHtml)

        // TODO: aquí iría la llamada a Puppeteer y subida a Cloudflare R2
        // const pdfBuffer = await puppeteer.generatePdf(renderedHtml)
        // const { url, key } = await r2.upload(pdfBuffer, certificate.id)

        // 8. Actualizar a 'generated' con el hash
        const updated = await certificateRepository.updateAfterGeneration(certificate.id, {
            r2Key:       null,     // null hasta integrar R2
            r2Url:       null,     // null hasta integrar R2
            sha256Hash:  contentHash,
            status:      'generated',
            errorMessage: null,
        })

        return updated

    } catch (err) {
        // Marcar como error para que RRHH pueda revisar
        await certificateRepository.updateAfterGeneration(certificate.id, {
            r2Key: null, r2Url: null, sha256Hash: null,
            status: 'error',
            errorMessage: err.message,
        })
        throw new Error(`Error generando el certificado: ${err.message}`)
    }
}

/**
 * CU-EMP-04 — Listar certificados de un empleado o empresa.
 */
const getCertificates = async (companyId, filters = {}) => {
    return certificateRepository.findAll(companyId, filters)
}

/**
 * Obtener un certificado por ID.
 */
const getCertificateById = async (companyId, certificateId) => {
    const cert = await certificateRepository.findById(certificateId, companyId)
    if (!cert) throw new Error(`Certificado no encontrado: ${certificateId}`)
    return cert
}

// ---------------------------------------------------------------------------
// Plantillas (CU-RRHH-05)
// ---------------------------------------------------------------------------

const getTemplates = async (companyId, type) => {
    return certificateRepository.findTemplates(companyId, type)
}

const createTemplate = async (companyId, { type, name, htmlContent }) => {
    if (!type || !name || !htmlContent) {
        throw new Error('type, name y htmlContent son requeridos.')
    }
    return certificateRepository.createTemplate({ companyId, type, name, htmlContent })
}

const updateTemplate = async (companyId, templateId, fields) => {
    const updated = await certificateRepository.updateTemplate(templateId, companyId, fields)
    if (!updated) throw new Error(`Plantilla no encontrada: ${templateId}`)
    return updated
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    generateCertificate,
    getCertificates,
    getCertificateById,
    getTemplates,
    createTemplate,
    updateTemplate,
}
