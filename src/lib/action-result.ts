/** Result returned by every Server Function, so the UI can show errors without try/catch. */
export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };
