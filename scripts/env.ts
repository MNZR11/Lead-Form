import { existsSync } from "node:fs";

/** Load .env.local, then .env, without overwriting variables already set in the shell. */
export function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
}
