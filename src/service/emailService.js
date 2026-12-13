import { Resend } from 'resend'

const EMAIL_FROM = process.env.EMAIL_FROM || 'Portal RRHH <onboarding@resend.dev>'
const PORTAL_FRONTEND_URL = process.env.PORTAL_FRONTEND_URL || process.env.FRONTEND_URL || 'http://localhost:5173'

const getResendClient = () => {
    if (!process.env.RESEND_API_KEY) {
        throw new Error('RESEND_API_KEY no esta configurado.')
    }

    return new Resend(process.env.RESEND_API_KEY)
}

export const sendVerificationCodeEmail = async ({ to, name, code }) => {
    const resend = getResendClient()

    await resend.emails.send({
        from: EMAIL_FROM,
        to,
        subject: 'Codigo de verificacion - Portal RRHH',
        html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.5;">
                <h2>Codigo de verificacion</h2>
                <p>Hola ${name || ''},</p>
                <p>Usa el siguiente codigo para continuar:</p>
                <div style="font-size: 28px; font-weight: bold; letter-spacing: 4px;">
                    ${code}
                </div>
                <p>Este codigo expira en 10 minutos.</p>
                <p>Si no solicitaste este cambio, puedes ignorar este correo.</p>
            </div>
        `,
    })
}

export const sendActivationLinkEmail = async ({ to, name, token }) => {
    const resend = getResendClient()
    const activationUrl = `${PORTAL_FRONTEND_URL}/cambiar-contrasenha?token=${encodeURIComponent(token)}`

    const { error } = await resend.emails.send({
        from: EMAIL_FROM,
        to,
        subject: 'Activa tu cuenta - Portal RRHH',
        html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.5;">
                <h2>Activa tu cuenta</h2>
                <p>Hola ${name || ''},</p>
                <p>Tu cuenta fue creada en el Portal RRHH.</p>
                <p>Para ingresar, primero debes definir tu contrasena:</p>
                <p>
                    <a href="${activationUrl}"
                       style="background:#111827;color:white;padding:12px 18px;text-decoration:none;border-radius:6px;display:inline-block;">
                        Definir contrasena
                    </a>
                </p>
                <p>Este enlace expira en 48 horas.</p>
                <p>Si el boton no funciona, copia este enlace:</p>
                <p>${activationUrl}</p>
            </div>
        `,
    })
    if (error) throw new Error("No se pudo enviar el correo de activacion.")
}

export default {
    sendVerificationCodeEmail,
    sendActivationLinkEmail,
}
