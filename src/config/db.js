import pg from 'pg'
import dotenv from 'dotenv'

dotenv.config()

const { Pool } = pg

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: false,
})

export async function withTransaction(work) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export const connectDB = async () => {
  try {
    const client = await pool.connect()
    console.log('✅ PostgreSQL conectado')
    client.release()
  } catch (err) {
    console.error('❌ Error conectando a PostgreSQL:', err.message)
    process.exit(1)
  }
}
