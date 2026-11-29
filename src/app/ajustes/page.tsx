import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { GeneralSettings } from "@/features/settings/components/general-settings";
import { ProviderCard } from "@/features/settings/components/provider-card";
import { listSelectableModels } from "@/server/models";
import { listProvidersForSettings } from "@/server/providers-admin";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Ajustes" };

async function SettingsContent() {
  await connection();
  const [providers, settings, models] = await Promise.all([listProvidersForSettings(), getSettings(), listSelectableModels()]);
  return (
    <div className="space-y-4">
      <GeneralSettings
        copPerUsd={settings.copPerUsd}
        defaultModelRefId={settings.defaultModelRefId}
        defaultJudgeModelRefId={settings.defaultJudgeModelRefId}
        models={models.map((m) => ({ id: m.id, label: m.label }))}
      />
      {providers.map((provider) => (
        <ProviderCard key={provider.kind} provider={provider} />
      ))}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Ajustes"
        description="API keys, proveedores, modelos y precios. Las keys se guardan cifradas y nunca salen del servidor."
      />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}
