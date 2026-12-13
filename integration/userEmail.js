// Ejecutar explícitamente con node --test integration/userEmail.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { pool } from '../src/config/db.js'
import auth from '../src/service/authService.js'
import tokens from '../src/service/passwordTokenService.js'
import employees from '../src/service/employeeService.js'
import mail from '../src/service/emailService.js'
import csv from '../src/controllers/employeeImportController.js'
import { errorHandler } from '../src/middlewares/errorHandler.js'

test('Unicidad global en PostgreSQL local', async t => {
    const db = new pg.Client(pool.options)
    assert.ok(['localhost', '127.0.0.1', '::1', '[::1]'].includes(db.host))
    assert.equal(db.database, 'rrhh_dev')
    await db.connect()
    let schemaCreated = false
    t.after(async () => {
        try {
            await pool.end()
            if (schemaCreated) await db.query(`DROP SCHEMA ${schema} CASCADE`)
        } finally {
            await db.end()
        }
    })
    const { rows: [target] } = await db.query(
        'SELECT current_database() AS db, host(inet_server_addr()) AS addr')
    assert.equal(target.db, 'rrhh_dev')
    assert.ok(['127.0.0.1', '::1'].includes(target.addr))

    await t.test('el índice real rechaza un duplicado sin pasar por la API', async () => {
        await db.query('BEGIN')
        try {
            const email = randomUUID() + '@example.invalid'
            const insert = value => db.query(
                "INSERT INTO public.users(email,password_hash,role) VALUES ($1,'test','superadmin')", [value])
            await insert(email)
            await assert.rejects(insert(email.toUpperCase()), {
                code: '23505', constraint: 'uq_users_email_lower',
            })
        } finally {
            await db.query('ROLLBACK')
        }
    })

    // Las transacciones internas y los escritores concurrentes necesitan conexiones independientes.
    const schema = 'email_' + randomUUID().replaceAll('-', '')
    await db.query(`CREATE SCHEMA ${schema}`)
    schemaCreated = true
    pool.options.options = `-c search_path=${schema}`
    for (const table of ['companies', 'users', 'employees', 'password_tokens']) {
        await db.query(`CREATE TABLE ${schema}.${table} (LIKE public.${table} INCLUDING ALL)`)
    }
    assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema)
    // Los casts del CSV usan los enum originales sin abrir el search_path a public.
    await pool.query('CREATE DOMAIN user_role AS public.user_role')
    await pool.query('CREATE DOMAIN employee_status AS public.employee_status')
    const { rows: [a,b] } = await pool.query(`
        INSERT INTO companies (rut, razon_social, email_admin) VALUES
        ('1-9','A','a@example.invalid'), ('2-7','B','b@example.invalid') RETURNING id`)
    const activation = t.mock.method(mail, 'sendActivationLinkEmail', async () => {})
    const reset = t.mock.method(mail, 'sendVerificationCodeEmail', async () => {})
    const insert = (company, email, client = pool) => client.query(
        "INSERT INTO users(company_id,email,password_hash,role) VALUES ($1,$2,'test',$3)",
        [company?.id, email, company ? 'employee' : 'superadmin'])
    const email = 'Persona@example.invalid'
    const password = 'Temporal123'
    const { user } = await auth.register({ companyId: a.id, email, password })
    const other = 'other@example.invalid'
    await insert(a, 'second@example.invalid')
    await insert(b, other)
    await insert(null, 'admin@example.invalid')

    // D-05: leer por una conexión independiente para comprobar el COMMIT.
    const account = { userId: user.id, companyId: a.id, email }
    const resetCode = { ...account, purpose: 'password_reset' }
    const changeCode = { ...account, purpose: 'password_change' }
    const pendingCode = async ({ purpose }) => {
        const { rows } = await db.query(`
            SELECT id, attempts FROM ${schema}.password_tokens
            WHERE user_id=$1 AND purpose=$2 AND code_hash IS NOT NULL AND used_at IS NULL`,
            [user.id, purpose])
        assert.equal(rows.length, 1)
        return rows[0]
    }
    const attempts = async options => (await pendingCode(options)).attempts
    const rejectCode = (options, code) => assert.rejects(
        tokens.verifyCodeAndCreateLinkToken({ ...options, code }),
        { statusCode: 400, message: 'Codigo invalido o expirado.' })
    const wrongCode = '000000' // El generador produce valores entre 100000 y 999999.

    await t.test('D-05 cada rechazo persiste y el quinto bloquea incluso el código correcto', async () => {
        const code = await tokens.createCodeToken(resetCode)
        for (let i = 1; i <= 5; i++) {
            await rejectCode(resetCode, wrongCode)
            assert.equal(await attempts(resetCode), i)
        }
        await rejectCode(resetCode, wrongCode)
        await rejectCode(resetCode, code)
        assert.equal(await attempts(resetCode), 5)
    })

    await t.test('D-05 intentos concurrentes sin pérdidas ni incrementos por encima de cinco', async () => {
        const code = await tokens.createCodeToken(changeCode)
        const batch = size => Promise.all(Array.from({ length: size }, () => rejectCode(changeCode, wrongCode)))
        await batch(3)
        assert.equal(await attempts(changeCode), 3)
        await batch(6)
        assert.equal(await attempts(changeCode), 5)
        await rejectCode(changeCode, code)
    })

    await t.test('D-05 un código nuevo permite acertar al quinto intento y solo se consume una vez', async () => {
        const code = await tokens.createCodeToken(resetCode)
        assert.equal(await attempts(resetCode), 0)
        for (let i = 0; i < 4; i++) await rejectCode(resetCode, wrongCode)
        const link = await tokens.verifyCodeAndCreateLinkToken({ ...resetCode, code })
        assert.ok(await tokens.findActiveTokenByRawToken(link))
        await rejectCode(resetCode, code)
    })

    await t.test('D-05 los códigos vencidos o invalidados no se aceptan ni acumulan intentos', async () => {
        const expired = await tokens.createCodeToken(resetCode)
        await db.query(`UPDATE ${schema}.password_tokens SET expires_at=NOW() - INTERVAL '1 minute'
            WHERE user_id=$1 AND purpose=$2 AND used_at IS NULL`, [user.id, resetCode.purpose])
        await rejectCode(resetCode, wrongCode)
        await rejectCode(resetCode, expired)
        assert.equal(await attempts(resetCode), 0)

        const invalid = await tokens.createCodeToken(changeCode)
        const { id } = await pendingCode(changeCode)
        await tokens.invalidatePreviousTokens(changeCode)
        await rejectCode(changeCode, invalid)
        const { rows } = await db.query(`SELECT attempts FROM ${schema}.password_tokens
            WHERE id=$1 AND used_at IS NOT NULL`, [id])
        assert.deepEqual(rows, [{ attempts: 0 }])
    })

    await t.test('misma empresa, otra empresa y superadmin en ambas direcciones', async () => {
        for (const company of [a, b, null]) {
            await assert.rejects(insert(company, email), { code: '23505' })
            await assert.rejects(insert(company, email.toUpperCase()), { code: '23505' })
        }
        await assert.rejects(insert(b, 'ADMIN@example.invalid'), { code: '23505' })
        await assert.rejects(auth.register({ companyId: b.id, email: email.toUpperCase(), password }),
            { statusCode: 409, message: 'Email no disponible.' })
    })

    await t.test('dos escrituras concurrentes producen un éxito y un 409 genérico', async t => {
        const first = await pool.connect()
        const second = await pool.connect()
        let results
        try {
            await first.query('BEGIN')
            await insert(a, 'race@example.invalid', first)
            results = await Promise.allSettled([
                insert(b, 'RACE@example.invalid', second), first.query('COMMIT'),
            ])
        } finally {
            first.release(true)
            second.release(true)
        }
        assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
        const { reason } = results.find(r => r.status === 'rejected')
        assert.equal(reason.code, '23505')
        t.mock.method(console, 'error', () => {})
        errorHandler(reason, {}, {
            status(code) { assert.equal(code, 409); return this },
            json(body) { assert.doesNotMatch(JSON.stringify(body), /race|example|constraint/i) },
        })
    })

    await t.test('alta individual e importación CSV ocultan la empresa del usuario', async () => {
        await assert.rejects(employees.createEmployee(b.id, { rut: '12345678-5', email, nombre: 'A', apellido: 'B', cargo: 'QA', fechaContrato: '2025-01-01' }),
            { statusCode: 409, message: 'Email no disponible.' })
        const buffer = Buffer.from('rut,nombre,apellido,email,cargo,fecha_ingreso\n' +
            '12345678-5,A,B,PERSONA@example.invalid,QA,2025-01-01')
        await csv.importEmployees({ params: { companyId: b.id }, file: { buffer } }, {
            status(code) { assert.equal(code, 409); return this },
            json(body) {
                assert.deepEqual(body.errors, [{ row: 2, field: 'email', message: 'Email no disponible.' }])
            },
        }, err => { throw err })
    })

    await t.test('login, recuperación y activación sin enviar correo', async () => {
        const login = async password => {
            const result = await auth.login({ email: email.toUpperCase(), password })
            assert.equal(result.user.id, user.id)
            assert.ok(result.token)
        }
        await login(password)
        await auth.forgotPassword({ email: email.toLowerCase() })
        const { code } = reset.mock.calls[0].arguments[0]
        const { resetToken } = await auth.verifyPasswordCode({
            email: email.toUpperCase(), purpose: 'password_reset', code,
        })
        await auth.setPassword({ token: resetToken, newPassword: 'Cambio123' })
        await login('Cambio123')
        await pool.query('UPDATE users SET must_change_password = TRUE WHERE id = $1', [user.id])
        await assert.rejects(login('Cambio123'), { statusCode: 403 })
        await auth.sendActivationLink({ userId: user.id })
        const { token } = activation.mock.calls[0].arguments[0]
        await auth.setPassword({ token, newPassword: 'Activada123' })
        await login('Activada123')
    })

    await t.test('actualización atómica y aislamiento por empresa', async () => {
        const { rows: [employee] } = await pool.query(`
            INSERT INTO employees(company_id,user_id,rut,nombre,apellido,email,cargo,fecha_contrato)
            VALUES ($1,$2,'12345678-5','A','B',$3,'QA',CURRENT_DATE) RETURNING id`, [a.id,user.id,email])
        const update = (company, email) => employees.updateEmployee(company.id, employee.id, { email })
        await assert.rejects(update(b, 'foreign@example.invalid'), { statusCode: 404 })
        await assert.rejects(update(a, other.toUpperCase()), { code: '23505' })
        const check = async expected => {
            const { rows } = await pool.query(`
                SELECT e.email, u.email AS account FROM employees e JOIN users u ON u.id=e.user_id
                WHERE e.id=$1`, [employee.id])
            assert.deepEqual(rows, [{ email: expected, account: expected.toLowerCase() }])
        }
        await check(email)
        await update(a, 'New@example.invalid')
        await check('New@example.invalid')
    })

    const base = {
        rut: '11111111-1', nombre: 'Ana', apellido: 'Test', cargo: 'QA',
        email: 'Alta@example.invalid', fechaContrato: '2025-01-01',
    }
    const create = fields => employees.createEmployee(b.id, { ...base, ...fields }, 'admin_rrhh')
    const counts = async () => (await pool.query(`
        SELECT (SELECT COUNT(*) FROM users) AS accounts,
               (SELECT COUNT(*) FROM employees) AS employees,
               (SELECT COUNT(*) FROM password_tokens) AS tokens`)).rows[0]

    await t.test('H-01 registro, alta y edición rechazan correos inválidos sin cambios parciales', async () => {
        const { rows: [before] } = await pool.query('SELECT * FROM employees WHERE user_id=$1', [user.id])
        const original = await counts()
        for (const email of ['', '   ', null, false, 42, {}, [], 'sin-dominio', 'a@b..cl',
            'a@-b.cl', 'a@b.cl,', 'a'.repeat(251) + '@b.cl']) {
            await assert.rejects(auth.register({ email, password }), { statusCode: 400 })
            await assert.rejects(create({ email }), { statusCode: 400 })
            await assert.rejects(employees.updateEmployee(a.id, before.id, { nombre: 'Cambio', email }),
                { statusCode: 400 })
        }
        assert.deepEqual(await counts(), original)
        assert.deepEqual((await pool.query('SELECT * FROM employees WHERE id=$1', [before.id])).rows[0], before)
        assert.equal((await pool.query('SELECT email FROM users WHERE id=$1', [user.id])).rows[0].email,
            before.email.toLowerCase())
        const updated = await employees.updateEmployee(a.id, before.id, { telefono: '123' })
        assert.equal(updated.telefono, '123')
        assert.equal(updated.email, before.email)
    })

    await t.test('H-03 error de PostgreSQL después del INSERT de usuario revierte el alta', async () => {
        const original = await counts()
        await pool.query("ALTER TABLE employees ADD CONSTRAINT test_failure CHECK (cargo <> 'Rollback')")
        await assert.rejects(create({ cargo: 'Rollback' }), { code: '23514' })
        assert.deepEqual(await counts(), original)
    })

    await t.test('H-03 saldo obligatorio, reintento y fallo de entrega posterior al COMMIT', async () => {
        const imported = { imported: true, vacationBalanceCutoffDate: '2025-01-02' }
        const original = await counts()
        for (const vacationBalance of [undefined, null, ' ', 'abc', 10000]) {
            await assert.rejects(create({ ...imported, vacationBalance }), { statusCode: 400 })
        }
        assert.deepEqual(await counts(), original)
        let visible
        activation.mock.mockImplementationOnce(async () => {
            visible = (await pool.query('SELECT id FROM employees WHERE company_id=$1 AND rut=$2',
                [b.id, base.rut])).rows[0]?.id
            throw new Error('Entrega simulada')
        })
        const employee = await create({ ...imported, vacationBalance: 0 })
        assert.equal(visible, employee.id)
        assert.ok(employee.user_id)
        assert.match(employee.activationEmailError, /Reenvia/)
        await auth.sendActivationLink({ userId: employee.user_id })
    })

    await t.test('H-02 solo un cambio efectivo invalida todos los secretos anteriores', async () => {
        const { rows: [employee] } = await pool.query('SELECT * FROM employees WHERE company_id=$1 AND rut=$2',
            [b.id, base.rut])
        const update = email => employees.updateEmployee(b.id, employee.id, { email })
        const account = { userId: employee.user_id, companyId: b.id, email: base.email }
        const activationToken = await tokens.createActivationLinkToken(account)
        const recovery = await tokens.createLinkToken({ ...account, purpose: 'password_reset' })
        const code = await tokens.createCodeToken({ ...account, purpose: 'password_change' })
        await update(base.email.toUpperCase())
        await assert.rejects(update(other), { code: '23505' })
        // Un error al invalidar debe revertir incluso los cambios de correo ya ejecutados.
        await pool.query('ALTER TABLE password_tokens ADD CONSTRAINT keep_active CHECK (used_at IS NULL) NOT VALID')
        try {
            await assert.rejects(update('rollback@example.invalid'), { code: '23514' })
        } finally {
            await pool.query('ALTER TABLE password_tokens DROP CONSTRAINT keep_active')
        }
        const { rows: [unchanged] } = await pool.query(`
            SELECT e.email, u.email AS account FROM employees e JOIN users u ON u.id=e.user_id
            WHERE e.id=$1`, [employee.id])
        assert.deepEqual(unchanged, { email: base.email.toUpperCase(), account: base.email.toLowerCase() })
        for (const token of [activationToken, recovery]) assert.ok(await tokens.findActiveTokenByRawToken(token))
        await update('  Changed@example.invalid  ')
        for (const token of [activationToken, recovery]) {
            await assert.rejects(auth.setPassword({ token, newPassword: password }), { statusCode: 401 })
        }
        await assert.rejects(tokens.verifyCodeAndCreateLinkToken({
            ...account, email: 'changed@example.invalid', purpose: 'password_change', code,
        }), { statusCode: 400 })
        await assert.rejects(tokens.createActivationLinkToken(account), { statusCode: 409 })
        await auth.sendActivationLink(account)
        const sent = activation.mock.calls.at(-1).arguments[0]
        assert.equal(sent.to, 'changed@example.invalid')
        const results = await Promise.allSettled([1, 2].map(() =>
            auth.setPassword({ token: sent.token, newPassword: password })))
        assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
        assert.equal(results.find(r => r.status === 'rejected').reason.statusCode, 401)
        await auth.login({ email: sent.to, password })
    })

    await t.test('H-03 empleado sin acceso conserva la posibilidad de editar su ficha', async () => {
        const before = await counts()
        const employee = await create({ rut: '22222222-2', createUser: false, email: 'contact@example.invalid' })
        assert.equal(employee.user_id, null)
        await employees.updateEmployee(b.id, employee.id, { email: 'contact2@example.invalid' })
        assert.equal((await counts()).accounts, before.accounts)
    })

    await t.test('H-01 importación CSV valida el formato, los duplicados y el alta con cuenta', async () => {
        const header = 'rut,nombre,apellido,email,cargo,fecha_ingreso\n'
        const row = (email, rut = '33333333-3') => `${rut},A,B,${email},QA,2025-01-01\n`
        const run = async (rows, expected) => {
            const buffer = Buffer.from(header + rows)
            let status
            await csv.importEmployees({ params: { companyId: b.id }, file: { buffer } }, {
                status(code) { status = code; return this },
                json(body) { assert.equal(body.success, expected === 201) },
            }, err => { throw err })
            assert.equal(status, expected)
        }
        const original = await counts()
        await run(row('a'.repeat(251) + '@b.cl'), 400)
        await run(row('csv@example.invalid') + row('CSV@example.invalid', '44444444-4'), 409)
        await run(row('NEW@example.invalid'), 409)
        assert.deepEqual(await counts(), original)
        await run(row('CSV@example.invalid'), 201)
        const { rowCount } = await pool.query(`
            SELECT e.id FROM employees e JOIN users u ON e.user_id=u.id
            WHERE e.company_id=u.company_id AND u.email='csv@example.invalid'`)
        assert.equal(rowCount, 1)
    })
})
