import express from 'express'
import cors    from 'cors'
import { errorHandler } from './middlewares/errorHandler.js'
import { HttpError } from './utils/httpError.js'

import companyRoutes      from './routes/companyRoutes.js'
import authRoutes         from './routes/authRoutes.js'
import employeeRoutes     from './routes/employeeRoutes.js'
import superadminCompanyRoutes from './routes/superadminCompanyRoutes.js'
import superadminUserRoutes from './routes/superadminUserRoutes.js'
import holidayRoutes      from './routes/holidayRoutes.js'
import leaveRequestRoutes from './routes/leaveRequestRoutes.js'
import approvalLogRoutes  from './routes/approvalLogRoutes.js'
import certificateRoutes  from './routes/certificateRoutes.js'
import onboardingRoutes   from './routes/onboardingRoutes.js'

const app = express()

app.use(cors())
app.use(express.json())
// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------
app.use('/api/auth',          authRoutes)
app.use('/api/companies',     companyRoutes)
app.use('/api/superadmin/companies', superadminCompanyRoutes)
app.use('/api/superadmin/users', superadminUserRoutes)
app.use('/api/employees',     employeeRoutes)
app.use('/api/holidays',      holidayRoutes)
app.use('/api/leave-requests', leaveRequestRoutes)
app.use('/api/audit-log',     approvalLogRoutes)
app.use('/api/certificates',  certificateRoutes)
app.use('/api/onboarding',    onboardingRoutes)

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// ---------------------------------------------------------------------------
// Error handler global
// ---------------------------------------------------------------------------
app.use((req, res, next) => next(new HttpError(404, 'Ruta no encontrada.')))
app.use(errorHandler)

export default app
