import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AgentTabs } from "@/features/agents/components/agent-tabs";
import { getAgentOr404 } from "@/server/agents";

async function AgentHeading({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  const agent = await getAgentOr404(agentId);
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">
        <Link href="/clientes" className="hover:underline">
          {agent.workspace.name}
        </Link>
      </p>
      <h1 className="text-xl font-semibold tracking-tight">{agent.name}</h1>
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
