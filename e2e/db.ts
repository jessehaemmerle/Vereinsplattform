import { createPrismaClient } from "../src/lib/prisma-client";

// Prisma does not read .env by itself any more; variables already set (CI) win over the file.
try {
  process.loadEnvFile();
} catch {
  // no .env file: everything comes from the environment
}

/** Database access for the tests: same driver and settings as the app. */
export const testDb = () => createPrismaClient();
