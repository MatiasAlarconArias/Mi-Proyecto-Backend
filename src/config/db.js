import pg from 'pg'
import dotenv from 'dotenv'

dotenv.config()

const { Pool } = pg

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: false,
})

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