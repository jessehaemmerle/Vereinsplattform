// Only the type is imported: in the Docker image the Prisma CLI is installed globally, and the module
// "prisma/config" (defineConfig) cannot be resolved from the app folder there.
import type { PrismaConfig } from "prisma";

// The Prisma CLI does not read .env by itself any more. Variables already set (Docker, CI) win over the file.
try {
  process.loadEnvFile();
} catch {
  // no .env file: everything comes from the environment
}

export default {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  datasource: {
    // empty while only generating the client (Docker build): no database is needed for that
    url: process.env.DATABASE_URL ?? "",
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
} satisfies PrismaConfig;
