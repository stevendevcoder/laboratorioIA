"use client";

import Link from "next/link";
import { useParams, useSelectedLayoutSegment } from "next/navigation";
import { cn } from "@/lib/utils";
import { AGENT_TABS } from "@/lib/navigation";

export function AgentTabs() {
  const params = useParams<{ agentId: string }>();
  const segment = useSelectedLayoutSegment();

  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto border-b pb-px">
      {AGENT_TABS.map((tab) =>
        tab.available ? (
          <Link
            key={tab.segment}
            href={`/agentes/${params.agentId}/${tab.segment}`}
            className={cn(
              "shrink-0 rounded-t-md border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
              segment === tab.segment
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        ) : (
          <span
            key={tab.segment}
            title={`Disponible en el módulo ${tab.module}`}
            className="shrink-0 cursor-not-allowed border-b-2 border-transparent px-3 py-2 text-sm whitespace-nowrap text-muted-foreground/50"
          >
            {tab.label} <span className="font-mono text-[10px]">M{tab.module}</span>
          </span>
        ),
      )}
    </nav>
  );
}
