import { HttpError } from '../utils/httpError.js'

function publicError(err) {
    if (err instanceof HttpError && err.statusCode >= 400 && err.statusCode < 500) return err

    if (err instanceof URIError && err.status === 400) {
        return new HttpError(400, 'Parámetro de ruta inválido.')
    }
    if (['entity.parse.failed', 'entity.too.large', 'encoding.unsupported',
        'charset.unsupported', 'request.size.invalid', 'request.aborted'].includes(err.type)) {
        return new HttpError(400, 'Cuerpo de solicitud inválido.')
    }

    // SQLSTATE. Nunca enviar detail, constraint ni el mensaje del driver.
    switch (err.code) {
        case '23505':
        case '23P01':
            return new HttpError(409, 'El registro ya existe o entra en conflicto con otro.')
        case '23503':
            return new HttpError(409, 'Conflicto con un recurso relacionado.')
        case '22P02':
        case '22001':
        case '22003':
        case '22007':
        case '22008':
        case '23502':
        case '23514':
            return new HttpError(400, 'Datos de entrada inválidos.')
        default:
            return new HttpError(500, 'Error interno del servidor.')
    }
}

export function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err)
    const { statusCode, message } = publicError(err)
    if (statusCode === 500 || err.severity) {
        console.error('[HTTP]', req.method, req.route?.path, err.code, err.stack ?? err.message)
    }
    res.status(statusCode).json({ ok: false, error: message })
}
