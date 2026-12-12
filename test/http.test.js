import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import jwt from 'jsonwebtoken'

process.env.JWT_SECRET = randomUUID()
const { default: app } = await import('../src/app.js')
const { pool } = await import('../src/config/db.js')
const server = app.listen(0, '127.0.0.1')
const company = randomUUID()
const own = randomUUID()
const other = randomUUID()
const admin = randomUUID()
const employee = randomUUID()
const sign = sub => jwt.sign({ sub }, process.env.JWT_SECRET, { expiresIn: 60 })

before(async () => {
    if (!server.listening) await once(server, 'listening')
})
after(async () => {
    server.close()
    await pool.end()
})

async function request(path, status, token, method = 'GET', body) {
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
        headers, method, body: typeof body === 'string' ? body : JSON.stringify(body),
    })
    assert.equal(response.status, status, path)
    const result = await response.json()
    assert.equal(result.ok, status < 400)
    if (!result.ok) assert.equal(typeof result.error, 'string')
    return result
}

function query(sql, [id, tenant]) {
    if (sql.includes('FROM users')) return { rows: [{
        id, company_id: company, role: id === admin ? 'admin_rrhh' : 'employee', is_active: true,
    }] }
    if (sql.includes('FROM companies')) return { rows: [{ id: company, status: 'active' }] }
    assert.match(sql, /FROM employees WHERE id = \$1 AND company_id = \$2/)
    const rows = [{ id: own, company_id: company }, { id: other, company_id: randomUUID() }]
    return { rows: rows.filter(row => row.id === id && row.company_id === tenant) }
}

async function checkIsolation(user, localId, foreignId) {
    const token = sign(user)
    const result = await request('employees/' + localId, 200, token)
    assert.equal(result.data.id, localId)
    const foreign = await request('employees/' + foreignId, 404, token)
    const missing = await request('employees/' + randomUUID(), 404, token)
    assert.deepEqual(foreign, missing)
}

test('200 propio y 404 idéntico para ajeno e inexistente', async t => {
    t.mock.method(pool, 'query', query)
    await checkIsolation(admin, own, other)
})

test('401 sin token o inválido, 403 con rol employee', async t => {
    t.mock.method(pool, 'query', query)
    await request('employees/' + own, 401)
    await request('employees/' + own, 401, 'invalid')
    await request('employees/' + own, 403, sign(employee))
})

test('400 antes de consultar PostgreSQL', async t => {
    const db = t.mock.method(pool, 'query', query)
    const token = sign(admin)
    for (const [path, method, body] of [
        ['companies/bad'], ['employees/bad'], ['holidays/bad', 'DELETE'],
        ['employees?companyId='], ['employees?companyId=' + company + '&companyId=' + company],
        ['leave-requests/team-absences?managerId=bad'], ['leave-requests?employeeId=bad'],
        ['certificates/templates/bad', 'PATCH'], ['certificates', 'POST', { templateId: 123 }],
        ['onboarding/checklists/bad/tasks/' + own, 'DELETE'],
        ['onboarding/' + own + '/tasks/bad/complete', 'PATCH'],
        ['onboarding/start', 'POST', { employeeId: null }],
        ['onboarding/start', 'POST', { employeeId: [], checklistId: null }],
        ['onboarding/checklists/' + own + '/tasks', 'POST', { dependsOnTaskId: 'x' }],
        ['audit-log/employee/bad'], ['audit-log?actorId=bad'], ['audit-log?entityId=bad'],
        ['auth/register', 'POST', { companyId: false }],
        ['superadmin/companies/bad/employees/import', 'POST'],
        ['superadmin/users/bad/send-activation-link', 'POST'],
        ['employees/' + own, 'PATCH', { manager_id: 'x' }],
        ['employees/' + own + '/manager', 'PATCH', { managerId: '' }],
    ]) {
        const result = await request(path, 400, token, method, body)
        assert.match(result.error, /UUID/)
    }
    await request('employees', 400, token, 'POST', '{"secret":')
    assert.equal(db.mock.callCount(), 0)
})

test('managerId nulo permitido y ruta estática protegida', async t => {
    t.mock.method(pool, 'query', query)
    await request('employees/' + own + '/manager', 400, sign(admin), 'PATCH')
    t.mock.method(pool, 'query', (sql, args) => {
        if (!sql.includes('UPDATE employees')) return query(sql, args)
        assert.deepEqual(args, [own, company, null])
        return { rows: [{ id: own, manager_id: null }] }
    })
    await request('employees/' + own + '/manager', 200, sign(admin), 'PATCH', { managerId: null })
    await request('employees/me', 401)
})

test('409 por duplicado y 500 inesperado sin filtrar información', async t => {
    const log = t.mock.method(console, 'error', () => {})
    const err = Object.assign(new Error('SELECT secret FROM users'), { code: '23505', statusCode: 400 })
    t.mock.method(pool, 'query', () => { throw err })
    const duplicate = await request('employees/' + own, 409, sign(admin))
    assert.doesNotMatch(duplicate.error, /secret/)
    err.code = 'XX000'
    const result = await request('employees/' + own, 500, sign(admin))
    assert.deepEqual(result, { ok: false, error: 'Error interno del servidor.' })
    assert.match(log.mock.calls.at(-1).arguments.join(' '), /SELECT secret/)
})

test('aislamiento con PostgreSQL local en solo lectura', { skip: process.env.TEST_LOCAL_DB !== '1' }, async t => {
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(process.env.DATABASE_URL).hostname))
    const client = await pool.connect()
    try {
        await client.query('BEGIN READ ONLY')
        const { rows: [fixture] } = await client.query(`
            SELECT u.id, a.id AS local_id, b.id AS foreign_id
            FROM users u JOIN companies c ON c.id = u.company_id
            JOIN employees a ON a.company_id = u.company_id
            JOIN employees b ON b.company_id <> u.company_id
            WHERE u.is_active AND u.role = 'admin_rrhh' AND c.status NOT IN ('suspended', 'cancelled')
            LIMIT 1`)
        assert.ok(fixture, 'Se requieren dos empresas con empleados y un administrador activo')
        t.mock.method(pool, 'query', client.query.bind(client))
        await checkIsolation(fixture.id, fixture.local_id, fixture.foreign_id)
    } finally {
        await client.query('ROLLBACK')
        client.release()
    }
})

test('cancelar distingue una solicitud propia resuelta de una no visible', async t => {
    const { default: repo } = await import('../src/repositories/leaveRequestRepo.js')
    const { default: service } = await import('../src/service/leaveRequestService.js')
    t.mock.method(repo, 'cancel', async () => null)
    let row = null
    t.mock.method(repo, 'findById', async () => row)
    const cancel = () => service.cancelRequest(company, randomUUID(), own)
    await assert.rejects(cancel, { statusCode: 404 })
    row = { employee_id: other, status: 'approved' }
    await assert.rejects(cancel, { statusCode: 404 })
    row = { employee_id: own, status: 'approved' }
    await assert.rejects(cancel, { statusCode: 409 })
})
