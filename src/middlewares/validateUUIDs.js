import { HttpError } from '../utils/httpError.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function validate(field, value) {
    if (typeof value !== 'string' || !uuid.test(value)) {
        throw new HttpError(400, `El parámetro ${field} debe ser un UUID válido.`)
    }
}

// Se ejecuta con la ruta ya resuelta y antes de que requireAuth consulte al usuario.
export function validateUUIDs({ query = [], body = [], required = [] } = {}) {
    const queryIds = ['companyId', ...query]
    const bodyIds = ['companyId', ...body]

    return (req, res, next) => {
        for (const [field, value] of Object.entries(req.params)) {
            if (field === 'id' || field.endsWith('Id')) validate(field, value)
        }
        const filters = req.query
        for (const field of queryIds) {
            if (filters[field] !== undefined) validate(field, filters[field])
        }
        for (const field of bodyIds) {
            if (req.body?.[field] != null) validate(field, req.body[field])
        }
        for (const field of required) validate(field, req.body?.[field])
        next()
    }
}
