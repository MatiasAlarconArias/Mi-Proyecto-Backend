import { HttpError } from '../utils/httpError.js'

export function requireJsonBody(req, res, next) {
    if (req.headers['content-length'] === '0' || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new HttpError(400, 'Se requiere un objeto JSON.')
    }
    next()
}
