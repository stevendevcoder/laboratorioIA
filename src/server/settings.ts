import "server-only";
import { db } from "./db";

export type LabSettings = {
  /** Manual USD→COP rate; null until configured. */
  copPerUsd: number | null;
  defaultModelRefId: string | null;
  defaultJudgeModelRefId: string | null;
};

const DEFAULTS: LabSettings = { copPerUsd: null, defaultModelRefId: null, defaultJudgeModelRefId: null };

export async function getSettings(): Promise<LabSettings> {
  const rows = await db.setting.findMany({ where: { key: { in: Object.keys(DEFAULTS) } } });
  const values = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...DEFAULTS, ...values } as LabSettings;
}

export async function updateSettings(patch: Partial<LabSettings>): Promise<void> {
  await db.$transaction(
    Object.entries(patch).map(([key, value]) =>
      db.setting.upsert({
        where: { key },
        create: { key, value: value as never },
        update: { value: value as never },
      }),
    ),
  );
}
