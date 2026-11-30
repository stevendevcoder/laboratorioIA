import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bot, FileText } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateAgentButton, CreateWorkspaceButton, EditWorkspaceButton } from "@/features/agents/components/workspace-actions";
import { listWorkspacesWithAgents } from "@/server/agents";

export const metadata: Metadata = { title: "Clientes y agentes" };

async function WorkspaceList() {
  await connection();
  const workspaces = await listWorkspacesWithAgents();

  if (workspaces.length === 0) {
    return <EmptyState title="Todavía no hay clientes" description="Crea el primero con el botón «Nuevo cliente»." />;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {workspaces.map((workspace) => (
        <Card key={workspace.id}>
          <CardHeader>
            <CardTitle>{workspace.name}</CardTitle>
            {workspace.description && <CardDescription>{workspace.description}</CardDescription>}
            <CardAction className="flex gap-1">
              <EditWorkspaceButton workspace={workspace} />
              <CreateAgentButton workspaceId={workspace.id} />
            </CardAction>
          </CardHeader>
          <CardContent>
            {workspace.agents.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin agentes todavía.</p>
            ) : (
              <ul className="divide-y rounded-lg ring-1 ring-foreground/10">
                {workspace.agents.map((agent) => (
                  <li key={agent.id}>
                    <Link
                      href={`/agentes/${agent.id}/prompt`}
                      className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted"
                    >
                      <Bot className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{agent.name}</span>
                        {agent.description && (
                          <span className="block truncate text-xs text-muted-foreground">{agent.description}</span>
                        )}
                      </span>
                      {agent.variants.some((v) => v.promptFile) ? (
                        agent.variants.map((v) => (
                          <Badge
                            key={v.id}
                            variant={v.promptFile ? "secondary" : "outline"}
                            className="max-w-48 truncate"
                            title={v.promptFile ? `prompts/${v.promptFile}` : "Sin archivo"}
                          >
                            <FileText /> {v.name}
                          </Badge>
                        ))
                      ) : (
                        <Badge variant="outline">Sin prompt</Badge>
                      )}
                      <Badge variant="outline">
                        {agent._count.versions} {agent._count.versions === 1 ? "versión" : "versiones"}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default function ClientsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Clientes y agentes"
        description="Cada cliente tiene su espacio de trabajo con agentes, prompts, base de conocimiento y pruebas."
        actions={<CreateWorkspaceButton />}
      />
      <Suspense fallback={<Skeleton className="h-48 rounded-xl" />}>
        <WorkspaceList />
      </Suspense>
    </div>
  );
}
