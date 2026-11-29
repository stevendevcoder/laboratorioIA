import { redirect } from "next/navigation";

export default async function AgentIndexPage({ params }: PageProps<"/agentes/[agentId]">) {
  const { agentId } = await params;
  redirect(`/agentes/${agentId}/prompt`);
}
