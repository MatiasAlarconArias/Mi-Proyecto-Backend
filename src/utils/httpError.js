// Solo los errores de aplicación pueden aportar mensajes públicos.
export class HttpError extends Error {
    constructor(statusCode, message) {
        super(message)
        this.name = 'HttpError'
        this.statusCode = statusCode
    }
}
