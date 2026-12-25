import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

export function createDatabaseClient(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('Set DATABASE_URL before connecting to PostgreSQL.')
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 5 }) })
}
