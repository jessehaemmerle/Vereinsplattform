import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

/**
 * Since Prisma 7 the client reaches PostgreSQL through the node driver "pg". The pool waits five seconds for
 * a connection and keeps idle ones for five minutes, as it did before (the driver's own defaults are "wait
 * forever" and ten seconds). Used by the app, the seed and the browser tests.
 */
export function createPrismaClient(connectionString = process.env.DATABASE_URL) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 5_000, idleTimeoutMillis: 300_000 }) });
}
