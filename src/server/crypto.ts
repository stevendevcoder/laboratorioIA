import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = "v1";

function getKey(): Buffer {
  const raw = process.env.LAB_ENCRYPTION_KEY;
  if (!raw) throw new Error("Falta LAB_ENCRYPTION_KEY en .env. Ejecuta: npm run setup");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("LAB_ENCRYPTION_KEY debe ser de 32 bytes en base64. Ejecuta: npm run setup");
  return key;
}

/** AES-256-GCM. Output: v1:iv:tag:ciphertext (base64 parts). */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decryptSecret(payload: string): string {
  const [version, iv, tag, data] = payload.split(":");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Formato de secreto no reconocido.");
  const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** Last characters of a key, safe to show in the UI. */
export function secretHint(plain: string): string {
  const trimmed = plain.trim();
  return trimmed.length <= 8 ? "••••" : `••••${trimmed.slice(-4)}`;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
