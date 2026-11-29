"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot } from "lucide-react";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export function SidebarAgentList({ agents }: { agents: { id: string; name: string; workspace: string }[] }) {
  const pathname = usePathname();
  if (agents.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Agentes</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {agents.map((agent) => (
            <SidebarMenuItem key={agent.id}>
              <SidebarMenuButton
                render={<Link href={`/agentes/${agent.id}/prompt`} />}
                isActive={pathname.startsWith(`/agentes/${agent.id}`)}
                tooltip={`${agent.name} · ${agent.workspace}`}
              >
                <Bot />
                <span className="truncate">{agent.name}</span>
                <span className="ml-auto truncate text-xs text-muted-foreground">{agent.workspace}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
