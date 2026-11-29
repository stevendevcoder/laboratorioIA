import { connection } from "next/server";
import { listAgentsForNav } from "@/server/agents";
import { SidebarAgentList } from "./sidebar-agent-list";

/** Server part of the sidebar: lists agents. Rendered inside a Suspense boundary. */
export async function SidebarAgents() {
  await connection();
  let agents: Awaited<ReturnType<typeof listAgentsForNav>> = [];
  try {
    agents = await listAgentsForNav();
  } catch {
    // Database not ready yet: the home page explains how to fix it.
  }
  return (
    <SidebarAgentList
      agents={agents.map((a) => ({ id: a.id, name: a.name, workspace: a.workspace.name }))}
    />
  );
}
