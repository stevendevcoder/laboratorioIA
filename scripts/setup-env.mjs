// Creates .env from .env.example if missing and adds a random LAB_ENCRYPTION_KEY.
// Safe to run more than once: existing values are never overwritten.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  console.log("Creado .env a partir de .env.example.");
}

const env = readFileSync(".env", "utf8");
const current = env.match(/^LAB_ENCRYPTION_KEY="?([^"\r\n]*)"?/m)?.[1] ?? "";

if (current.trim() === "") {
  const key = randomBytes(32).toString("base64");
  const line = `LAB_ENCRYPTION_KEY="${key}"`;
  const next = /^LAB_ENCRYPTION_KEY=.*$/m.test(env)
    ? env.replace(/^LAB_ENCRYPTION_KEY=.*$/m, line)
    : `${env.trimEnd()}\n\n# Clave para cifrar las API keys guardadas en la base de datos. No la compartas ni la cambies:\n# si se pierde, habrá que volver a ingresar las API keys.\n${line}\n`;
  writeFileSync(".env", next);
  console.log("Generada LAB_ENCRYPTION_KEY en .env.");
} else {
  console.log("LAB_ENCRYPTION_KEY ya existe; no se modificó.");
}
