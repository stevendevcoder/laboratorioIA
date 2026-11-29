"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { FlaskConical } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { mainNav, settingsNav, type NavItem } from "@/lib/navigation";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function ActiveNavGroup(props: { label?: string; items: NavItem[] }) {
  return <NavGroupView {...props} pathname={usePathname()} />;
}

// The current URL is runtime data: the static shell renders the menu without highlight.
function NavGroup(props: { label?: string; items: NavItem[] }) {
  return (
    <Suspense fallback={<NavGroupView {...props} pathname={null} />}>
      <ActiveNavGroup {...props} />
    </Suspense>
  );
}

function NavGroupView({ label, items, pathname }: { label?: string; items: NavItem[]; pathname: string | null }) {
  return (
    <SidebarGroup>
      {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton render={<Link href={item.href} />} isActive={pathname !== null && isActive(pathname, item.href)} tooltip={item.title}>
                <item.icon />
                <span>{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AppSidebar({ agents }: { agents: ReactNode }) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/" />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <FlaskConical className="size-4" />
              </div>
              <div className="grid flex-1 text-left leading-tight">
                <span className="truncate font-semibold">Nicho Zero Lab</span>
                <span className="truncate text-xs text-muted-foreground">Laboratorio de agentes</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavGroup items={mainNav} />
        {agents}
        <NavGroup label="Configuración" items={settingsNav} />
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
