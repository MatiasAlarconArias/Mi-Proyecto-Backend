// =============================================================================
// services/vacationAccrualService.js
// Acumulacion mensual de vacaciones V1 Chile
// =============================================================================

import employeeRepository from '../repositories/employeeRepo.js'

export const MONTHLY_ACCRUAL_DAYS = 1.25

const parseDateOnly = (value) => {
    if (!value) return null
    if (value instanceof Date) {
        return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()))
    }
    return new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`)
}

const formatDateOnly = (date) => date.toISOString().slice(0, 10)

const completedMonthsBetween = (fromDate, toDate) => {
    const from = parseDateOnly(fromDate)
    const to = parseDateOnly(toDate)
    if (!from || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return 0

    let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12
        + (to.getUTCMonth() - from.getUTCMonth())

    if (to.getUTCDate() < from.getUTCDate()) months -= 1
    return Math.max(months, 0)
}

const addMonthsClamped = (dateValue, monthsToAdd) => {
    const date = parseDateOnly(dateValue)
    const originalDay = date.getUTCDate()
    const target = new Date(Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth() + monthsToAdd,
        1
    ))
    const lastDayOfTargetMonth = new Date(Date.UTC(
        target.getUTCFullYear(),
        target.getUTCMonth() + 1,
        0
    )).getUTCDate()

    target.setUTCDate(Math.min(originalDay, lastDayOfTargetMonth))
    return target
}

/**
 * Suma 1.25 dias por cada mes completo no acumulado.
 * Puede ejecutarse para una empresa o globalmente.
 */
const accrueVacationDays = async ({ companyId = null, asOfDate = new Date() } = {}) => {
    const employees = await employeeRepository.findActiveForVacationAccrual(companyId)
    const summary = {
        asOfDate: formatDateOnly(parseDateOnly(asOfDate)),
        processed: employees.length,
        updated: 0,
        totalDaysAccrued: 0,
        employees: [],
    }

    for (const employee of employees) {
        const previousLastAccrualDate = formatDateOnly(parseDateOnly(employee.vacation_last_accrual_date))
        const monthsToAccrue = completedMonthsBetween(previousLastAccrualDate, asOfDate)
        if (monthsToAccrue <= 0) {
            summary.employees.push({
                employeeId: employee.id,
                companyId: employee.company_id,
                monthsAccrued: 0,
                daysAccrued: 0,
                vacationLastAccrualDate: previousLastAccrualDate,
            })
            continue
        }

        const daysToAdd = Number((monthsToAccrue * MONTHLY_ACCRUAL_DAYS).toFixed(2))
        const newLastAccrualDate = formatDateOnly(
            addMonthsClamped(previousLastAccrualDate, monthsToAccrue)
        )

        const updated = await employeeRepository.accrueVacationBalance(
            employee.id,
            employee.company_id,
            daysToAdd,
            newLastAccrualDate,
            previousLastAccrualDate
        )

        if (!updated) {
            summary.employees.push({
                employeeId: employee.id,
                companyId: employee.company_id,
                monthsAccrued: 0,
                daysAccrued: 0,
                skipped: true,
                reason: 'vacation_last_accrual_date changed before update',
            })
            continue
        }

        summary.updated += 1
        summary.totalDaysAccrued = Number((summary.totalDaysAccrued + daysToAdd).toFixed(2))
        summary.employees.push({
            employeeId: employee.id,
            companyId: employee.company_id,
            monthsAccrued: monthsToAccrue,
            daysAccrued: daysToAdd,
            vacationBalance: updated?.vacation_balance,
            vacationLastAccrualDate: updated?.vacation_last_accrual_date,
        })
    }

    return summary
}

export default {
    MONTHLY_ACCRUAL_DAYS,
    accrueVacationDays,
}
