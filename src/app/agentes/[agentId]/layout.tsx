import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AgentTabs } from "@/features/agents/components/agent-tabs";
import { VariantSwitcher } from "@/features/prompt/components/variant-switcher";
import { getAgentOr404 } from "@/server/agents";
import { getActiveVariant, listVariants } from "@/server/variants";

async function AgentHeading({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  const agent = await getAgentOr404(agentId);
  const active = await getActiveVariant(agentId);
  const variants = await listVariants(agentId);
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-0.5">
        <p className="text-xs text-muted-foreground">
          <Link href="/clientes" className="hover:underline">
            {agent.workspace.name}
          </Link>
        </p>
        <h1 className="text-xl font-semibold tracking-tight">{agent.name}</h1>
      </div>
      <VariantSwitcher
        agentId={agentId}
        activeId={active.id}
        variants={variants.map((v) => ({ id: v.id, name: v.name, promptFile: v.promptFile, versions: v._count.versions }))}
      />
    </div>
  );
}

export default function AgentLayout({ children, params }: LayoutProps<"/agentes/[agentId]">) {
  return (
    <div className="mx-auto max-w-[1600px] space-y-4">
      <Suspense fallback={<Skeleton className="h-11 w-48" />}>
        <AgentHeading params={params} />
      </Suspense>
      <Suspense fallback={<div className="h-10 border-b" />}>
        <AgentTabs />
      </Suspense>
      {children}
    </div>
  );
}
