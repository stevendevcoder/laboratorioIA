import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { ComparisonResults } from "@/features/comparator/components/comparison-results";
import { getComparisonView } from "@/server/comparisons";
import { db } from "@/server/db";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Comparación" };

export default async function ComparisonPage({ params }: PageProps<"/agentes/[agentId]/comparador/[comparisonId]">) {
  const { agentId, comparisonId } = await params;
  const exists = await db.comparison.findFirst({ where: { id: comparisonId, agentId }, select: { id: true } });
  if (!exists) notFound();
  const [view, settings] = await Promise.all([getComparisonView(comparisonId), getSettings()]);

  return (
    <div className="space-y-4">
      <Link href={`/agentes/${agentId}/comparador`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Comparador
      </Link>
      <ComparisonResults agentId={agentId} initial={view} copPerUsd={settings.copPerUsd} />
    </div>
  );
}
