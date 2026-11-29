import type { Metadata } from "next";
import { z } from "zod";
import { AgentSettingsForm } from "@/features/agents/components/agent-settings-form";
import { agentRuleSchema } from "@/lib/evals/deterministic";
import { readOutputFormat } from "@/lib/output/parse";
import { getAgentOr404 } from "@/server/agents";

export const metadata: Metadata = { title: "Configuración del agente" };

export default async function AgentSettingsPage({ params }: PageProps<"/agentes/[agentId]/configuracion">) {
  const { agentId } = await params;
  const agent = await getAgentOr404(agentId);
  const rules = z.array(agentRuleSchema).safeParse(agent.rules);

  return (
    <AgentSettingsForm
      agent={{
        id: agent.id,
        name: agent.name,
        description: agent.description,
        timeZone: agent.timeZone,
        outputFormat: readOutputFormat(agent.outputFormat),
        rules: rules.success ? rules.data : [],
      }}
    />
  );
}
