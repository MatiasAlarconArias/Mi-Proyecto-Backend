import crypto from 'crypto'

const getTokenSecret = () => {
    const secret = process.env.AUTH_TOKEN_SECRET || process.env.JWT_SECRET
    if (!secret) {
        throw new Error('AUTH_TOKEN_SECRET ni JWT_SECRET estan configurados.')
    }
    return secret
}

export const generateVerificationCode = () => {
    return String(crypto.randomInt(100000, 1000000))
}

export const generateRawToken = () => {
    return crypto.randomBytes(32).toString('hex')
}

export const hashSecret = (value) => {
    return crypto
        .createHmac('sha256', getTokenSecret())
        .update(value)
        .digest('hex')
}

export default {
    generateVerificationCode,
    generateRawToken,
    hashSecret,
}
