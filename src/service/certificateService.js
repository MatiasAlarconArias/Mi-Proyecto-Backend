// =============================================================================
// services/certificateService.js
// Lógica de negocio para generación de certificados (CU-EMP-04, CU-SIS-03)
// =============================================================================

import puppeteer from 'puppeteer'
import certificateRepository from '../repositories/certificateRepo.js'
import employeeRepository from '../repositories/employeeRepo.js'
import companyRepository from '../repositories/companyRepo.js'
import approvalLogRepository from '../repositories/approvalLogRepo.js'

const VALID_TYPES = ['antiguedad', 'renta', 'vacaciones_disponibles']

const renderTemplate = (htmlContent, data) => {
    return htmlContent.replace(/\{\{(\w+)\}\}/g, (_, key) => data[key] ?? '')
}

const formatDate = (date) => {
    if (!date) return ''
    const parsedDate = new Date(date)
    return parsedDate.toLocaleDateString('es-CL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    })
}

/**
 * Genera un certificado PDF en memoria y devuelve sus bytes.
 * El documento no se guarda en PostgreSQL, R2 ni disco.
 */
const generateCertificate = async (
    companyId,
    { employeeId, type, templateId, actorUserId = null, actorRole }
) => {
    if (!VALID_TYPES.includes(type)) {
        throw new Error(`Tipo de certificado inválido: ${type}`)
    }

    const employee = await employeeRepository.findById(employeeId, companyId)
    if (!employee || employee.status !== 'active') {
        throw new Error('Empleado no encontrado o inactivo.')
    }

    const company = await companyRepository.findById(companyId)
    if (!company) throw new Error('Empresa no encontrada.')

    let template
    if (templateId) {
        template = await certificateRepository.findTemplateById(templateId, companyId)
        const belongsToCompany = template
            && (template.company_id === null || template.company_id === companyId)

        if (!belongsToCompany || !template.is_active || template.type !== type) {
            throw new Error(`Plantilla no encontrada o no disponible: ${templateId}`)
        }
    } else {
        const templates = await certificateRepository.findTemplates(companyId, type)
        template = templates.find(candidate => candidate.company_id === companyId) ?? templates[0]
        if (!template) throw new Error(`No hay plantilla activa para el tipo: ${type}`)
    }

    const templateData = {
        rut: employee.rut,
        nombre: employee.nombre,
        apellido: employee.apellido,
        cargo: employee.cargo,
        fecha_contrato: formatDate(employee.fecha_contrato),
        vacation_balance: employee.vacation_balance,
        razon_social: company.razon_social,
        fecha_emision: formatDate(new Date()),
    }

    let browser
    try {
        const renderedHtml = renderTemplate(template.html_content, templateData)
        browser = await puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
        })

        const page = await browser.newPage()
        await page.setContent(renderedHtml, { waitUntil: 'networkidle0' })
        const pdf = await page.pdf({
            format: 'A4',
            printBackground: true,
            preferCSSPageSize: true,
        })

        try {
            const actor = actorUserId
                ? await employeeRepository.findByUserId(actorUserId, companyId)
                : null

            await approvalLogRepository.log({
                companyId,
                entityType: 'certificate',
                entityId: employeeId,
                action: 'generated',
                actorId: actor?.id ?? null,
                actorRole,
                newData: { employeeId, templateId: template.id, type },
                notes: 'Certificado generado y entregado en memoria; PDF no persistido.',
            })
        } catch (auditError) {
            console.error('[approval_log] No se pudo registrar el certificado:', auditError.message)
        }

        return Buffer.from(pdf)
    } catch (err) {
        throw new Error(`Error generando el certificado: ${err.message}`)
    } finally {
        if (browser) {
            await browser.close().catch(closeError => {
                console.error('[puppeteer] Error cerrando el navegador:', closeError.message)
            })
        }
    }
}

// Lecturas históricas conservadas para compatibilidad con consumidores existentes.
const getCertificates = async (companyId, filters = {}) => {
    return certificateRepository.findAll(companyId, filters)
}

const getCertificateById = async (companyId, certificateId, {
    requesterRole,
    requesterEmployeeId,
} = {}) => {
    const certificate = await certificateRepository.findById(certificateId, companyId)
    if (!certificate) throw new Error(`Certificado no encontrado: ${certificateId}`)
    if (['employee', 'manager'].includes(requesterRole)
        && certificate.employee_id !== requesterEmployeeId) {
        const error = new Error('Certificado no encontrado.')
        error.statusCode = 404
        throw error
    }
    return certificate
}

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

export default {
    generateCertificate,
    getCertificates,
    getCertificateById,
    getTemplates,
    createTemplate,
    updateTemplate,
}
