// =============================================================================
// repositories/onboardingRepo.js
// Acceso a datos de checklists, tareas y progreso de onboarding
// =============================================================================

import { pool } from '../config/db.js'

// ---------------------------------------------------------------------------
// Checklists (CU-RRHH-07)
// ---------------------------------------------------------------------------

/**
 * Lista checklists activos de la empresa.
 */
const findChecklists = async (companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM onboarding_checklists
         WHERE company_id = $1
         ORDER BY cargo ASC`,
        [companyId]
    )
    return rows
}

/**
 * Busca un checklist por cargo.
 */
const findChecklistByCargo = async (companyId, cargo) => {
    const { rows } = await pool.query(
        `SELECT * FROM onboarding_checklists
         WHERE company_id = $1 AND cargo = $2 AND is_active = TRUE`,
        [companyId, cargo]
    )
    return rows[0] ?? null
}

/**
 * Busca un checklist por ID.
 */
const findChecklistById = async (id, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM onboarding_checklists WHERE id = $1 AND company_id = $2`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Crea un checklist nuevo.
 */
const createChecklist = async ({ companyId, cargo, name }) => {
    const { rows } = await pool.query(
        `INSERT INTO onboarding_checklists (company_id, cargo, name)
         VALUES ($1,$2,$3)
         RETURNING *`,
        [companyId, cargo, name]
    )
    return rows[0]
}

/**
 * Actualiza un checklist.
 */
const updateChecklist = async (id, companyId, { name, isActive }) => {
    const { rows } = await pool.query(
        `UPDATE onboarding_checklists
         SET name      = COALESCE($3, name),
             is_active = COALESCE($4, is_active)
         WHERE id = $1 AND company_id = $2
         RETURNING *`,
        [id, companyId, name, isActive]
    )
    return rows[0] ?? null
}

// ---------------------------------------------------------------------------
// Tareas del checklist
// ---------------------------------------------------------------------------

/**
 * Lista tareas de un checklist ordenadas por order_index.
 */
const findTasks = async (checklistId, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM onboarding_tasks
         WHERE checklist_id = $1 AND company_id = $2
         ORDER BY order_index ASC`,
        [checklistId, companyId]
    )
    return rows
}

const findTaskById = async (id, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM onboarding_tasks WHERE id = $1 AND company_id = $2`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Crea una tarea.
 */
const createTask = async ({ checklistId, companyId, orderIndex, title, description, requiresDocument, dependsOnTaskId }) => {
    const { rows } = await pool.query(
        `INSERT INTO onboarding_tasks
            (checklist_id, company_id, order_index, title, description, requires_document, depends_on_task_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING *`,
        [checklistId, companyId, orderIndex, title, description, requiresDocument ?? false, dependsOnTaskId]
    )
    return rows[0]
}

/**
 * Elimina una tarea.
 */
const deleteTask = async (id, companyId) => {
    const { rows } = await pool.query(
        `DELETE FROM onboarding_tasks WHERE id = $1 AND company_id = $2 RETURNING *`,
        [id, companyId]
    )
    return rows[0] ?? null
}

// ---------------------------------------------------------------------------
// Onboarding de un empleado (CU-EMP-06, CU-RRHH-07)
// ---------------------------------------------------------------------------

/**
 * Crea un proceso de onboarding para un empleado con todas sus tareas.
 */
const createEmployeeOnboarding = async ({ companyId, employeeId, checklistId }) => {
    const client = await pool.connect()
    try {
        await client.query('BEGIN')

        // Crear el registro de onboarding
        const { rows: [onboarding] } = await client.query(
            `INSERT INTO employee_onboarding (company_id, employee_id, checklist_id)
             VALUES ($1,$2,$3) RETURNING *`,
            [companyId, employeeId, checklistId]
        )

        // Crear una fila de progreso por cada tarea del checklist
        await client.query(
            `INSERT INTO employee_onboarding_tasks (onboarding_id, task_id, company_id)
             SELECT $1, id, company_id
             FROM onboarding_tasks
             WHERE checklist_id = $2 AND company_id = $3`,
            [onboarding.id, checklistId, companyId]
        )

        await client.query('COMMIT')
        return onboarding
    } catch (err) {
        await client.query('ROLLBACK')
        throw err
    } finally {
        client.release()
    }
}

/**
 * Retorna el onboarding de un empleado con el progreso de cada tarea.
 */
const findEmployeeOnboarding = async (employeeId, companyId) => {
    const { rows } = await pool.query(
        `SELECT eo.*,
                oc.name AS checklist_name,
                oc.cargo
         FROM employee_onboarding eo
         JOIN onboarding_checklists oc ON oc.id = eo.checklist_id AND oc.company_id = eo.company_id
         WHERE eo.employee_id = $1 AND eo.company_id = $2
         ORDER BY eo.created_at DESC`,
        [employeeId, companyId]
    )
    return rows
}

const findOnboardingById = async (id, companyId) => {
    const { rows } = await pool.query(
        `SELECT * FROM employee_onboarding WHERE id = $1 AND company_id = $2`,
        [id, companyId]
    )
    return rows[0] ?? null
}

/**
 * Retorna el detalle de tareas de un onboarding.
 */
const findOnboardingTasks = async (onboardingId, companyId) => {
    const { rows } = await pool.query(
        `SELECT eot.*, ot.title, ot.description, ot.order_index,
                ot.requires_document, ot.depends_on_task_id
         FROM employee_onboarding_tasks eot
         JOIN onboarding_tasks ot ON ot.id = eot.task_id AND ot.company_id = eot.company_id
         WHERE eot.onboarding_id = $1 AND eot.company_id = $2
         ORDER BY ot.order_index ASC`,
        [onboardingId, companyId]
    )
    return rows
}

/**
 * Completa una tarea del onboarding de un empleado.
 */
const completeTask = async (onboardingId, taskId, companyId, documentUrl) => {
    const { rows } = await pool.query(
        `UPDATE employee_onboarding_tasks
         SET status       = 'completed',
             completed_at = NOW(),
             document_url = $4
         WHERE onboarding_id = $1 AND task_id = $2 AND company_id = $3
         RETURNING *`,
        [onboardingId, taskId, companyId, documentUrl]
    )
    return rows[0] ?? null
}

/**
 * Retorna el resumen de onboardings activos para el dashboard de RRHH/Manager.
 */
const findActiveOnboardings = async (companyId, managerId) => {
    const params = [companyId]
    let managerFilter = ''

    if (managerId) {
        params.push(managerId)
        managerFilter = `AND e.manager_id = $${params.length}`
    }

    const { rows } = await pool.query(
        `SELECT eo.id, eo.status, eo.started_at, eo.created_at,
                e.nombre || ' ' || e.apellido AS employee_name,
                e.cargo                        AS employee_cargo,
                oc.name                        AS checklist_name,
                COUNT(eot.id)                  AS total_tasks,
                COUNT(CASE WHEN eot.status = 'completed' THEN 1 END) AS completed_tasks
         FROM employee_onboarding eo
         JOIN employees e           ON e.id = eo.employee_id AND e.company_id = eo.company_id
         JOIN onboarding_checklists oc ON oc.id = eo.checklist_id AND oc.company_id = eo.company_id
         LEFT JOIN employee_onboarding_tasks eot ON eot.onboarding_id = eo.id AND eot.company_id = eo.company_id
         WHERE eo.company_id = $1 ${managerFilter}
           AND eo.status != 'completed'
         GROUP BY eo.id, e.nombre, e.apellido, e.cargo, oc.name
         ORDER BY eo.created_at DESC`,
        params
    )
    return rows
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    findChecklists,
    findChecklistByCargo,
    findChecklistById,
    createChecklist,
    updateChecklist,
    findTasks,
    findTaskById,
    createTask,
    deleteTask,
    createEmployeeOnboarding,
    findEmployeeOnboarding,
    findOnboardingById,
    findOnboardingTasks,
    completeTask,
    findActiveOnboardings,
}
