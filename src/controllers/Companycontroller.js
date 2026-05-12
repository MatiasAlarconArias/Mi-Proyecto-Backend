// =============================================================================
// controllers/companyController.js
// Manejo de requests HTTP para la gestión de tenants
// Solo valida input y delega al service — sin lógica de negocio acá
// =============================================================================

import companyService from '../service/companyService.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Wrapper para manejar errores async sin try/catch repetido en cada handler.
 */
const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

// ---------------------------------------------------------------------------
// Handlers — Superadmin
// ---------------------------------------------------------------------------

/**
 * GET /companies
 * Lista todas las empresas. Solo superadmin.
 * Query param opcional: ?status=active|trial|suspended|cancelled
 */
const getAll = asyncHandler(async (req, res) => {
    const { status } = req.query;

    const companies = status
        ? await companyService.getCompaniesByStatus(status)
        : await companyService.getAllCompanies();

    res.json({ ok: true, data: companies });
});

/**
 * GET /companies/:id
 * Retorna una empresa por ID.
 */
const getById = asyncHandler(async (req, res) => {
    const company = await companyService.getCompanyById(req.params.id);
    res.json({ ok: true, data: company });
});

/**
 * POST /companies
 * Registra un nuevo tenant (CU-SA-01).
 *
 * Body esperado:
 * {
 *   rut, razonSocial, nombreFantasia?,
 *   emailAdmin, telefono?,
 *   plan: 'small' | 'medium' | 'large'
 * }
 */
const create = asyncHandler(async (req, res) => {
    const { rut, razonSocial, nombreFantasia, emailAdmin, telefono, plan } = req.body;

    // Validación de campos requeridos
    const missing = [];
    if (!rut)         missing.push('rut');
    if (!razonSocial) missing.push('razonSocial');
    if (!emailAdmin)  missing.push('emailAdmin');
    if (!plan)        missing.push('plan');

    if (missing.length > 0) {
        return res.status(400).json({
            ok: false,
            error: `Campos requeridos faltantes: ${missing.join(', ')}`,
        });
    }

    const company = await companyService.registerCompany({
        rut,
        razonSocial,
        nombreFantasia,
        emailAdmin,
        telefono,
        plan,
    });

    res.status(201).json({ ok: true, data: company });
});

/**
 * PATCH /companies/:id
 * Actualiza los datos administrativos de una empresa.
 *
 * Body esperado:
 * {
 *   rut, razonSocial, nombreFantasia?,
 *   emailAdmin, telefono?
 * }
 */
const update = asyncHandler(async (req, res) => {
    const { rut, razonSocial, nombreFantasia, emailAdmin, telefono } = req.body;

    const missing = [];
    if (!rut)         missing.push('rut');
    if (!razonSocial) missing.push('razonSocial');
    if (!emailAdmin)  missing.push('emailAdmin');

    if (missing.length > 0) {
        return res.status(400).json({
            ok: false,
            error: `Campos requeridos faltantes: ${missing.join(', ')}`,
        });
    }

    const updated = await companyService.updateCompany(req.params.id, {
        rut,
        razonSocial,
        nombreFantasia,
        emailAdmin,
        telefono,
    });

    res.json({ ok: true, data: updated });
});

/**
 * PATCH /companies/:id/plan
 * Cambia el plan de suscripción de una empresa (CU-SA-02).
 *
 * Body esperado:
 * { plan: 'small' | 'medium' | 'large', lemonsqueezyId? }
 */
const updatePlan = asyncHandler(async (req, res) => {
    const { plan, lemonsqueezyId } = req.body;

    if (!plan) {
        return res.status(400).json({ ok: false, error: 'El campo plan es requerido.' });
    }

    const updated = await companyService.updatePlan(req.params.id, { plan, lemonsqueezyId });
    res.json({ ok: true, data: updated });
});

/**
 * PATCH /companies/:id/suspend
 * Suspende el acceso de un tenant (CU-SA-04).
 *
 * Body esperado:
 * { reason: string }
 */
const suspend = asyncHandler(async (req, res) => {
    const { reason } = req.body;

    if (!reason) {
        return res.status(400).json({ ok: false, error: 'El campo reason es requerido.' });
    }

    const updated = await companyService.suspendCompany(req.params.id, reason);
    res.json({ ok: true, data: updated });
});

/**
 * PATCH /companies/:id/reactivate
 * Reactiva un tenant suspendido (CU-SA-04).
 */
const reactivate = asyncHandler(async (req, res) => {
    const updated = await companyService.reactivateCompany(req.params.id);
    res.json({ ok: true, data: updated });
});

/**
 * DELETE /companies/:id
 * Elimina una empresa permanentemente. Solo superadmin.
 */
const remove = asyncHandler(async (req, res) => {
    const deleted = await companyService.deleteCompany(req.params.id);
    res.json({ ok: true, data: deleted });
});

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    getAll,
    getById,
    create,
    update,
    updatePlan,
    suspend,
    reactivate,
    remove,
};
