import type { LucideIcon } from "lucide-react";
import { House, Settings, Users } from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
};

export const mainNav: NavItem[] = [
  { title: "Inicio", href: "/", icon: House },
  { title: "Clientes y agentes", href: "/clientes", icon: Users },
];

export const settingsNav: NavItem[] = [{ title: "Ajustes", href: "/ajustes", icon: Settings }];

export type AgentTab = {
  segment: string;
  label: string;
  /** Roadmap module that delivers the tab. */
  module: number;
  available: boolean;
};

export const AGENT_TABS: AgentTab[] = [
  { segment: "prompt", label: "Prompt", module: 2, available: true },
  { segment: "versiones", label: "Versiones", module: 2, available: true },
  { segment: "conocimiento", label: "Conocimiento", module: 3, available: true },
  { segment: "playground", label: "Playground", module: 5, available: true },
  { segment: "comparador", label: "Comparador", module: 6, available: true },
  { segment: "simulador", label: "Simulador", module: 7, available: false },
  { segment: "evaluaciones", label: "Evaluaciones", module: 8, available: false },
  { segment: "importaciones", label: "Importaciones", module: 9, available: false },
  { segment: "configuracion", label: "Configuración", module: 1, available: true },
];

export const ROADMAP = [
  { module: 0, title: "Base del proyecto" },
  { module: 1, title: "Clientes y agentes" },
  { module: 2, title: "Editor modular de prompts y versiones" },
  { module: 3, title: "Base de conocimiento y variables" },
  { module: 4, title: "Proveedores, modelos, precios y API keys" },
  { module: 5, title: "Playground" },
  { module: 6, title: "Comparador" },
  { module: 7, title: "Simulador de clientes" },
  { module: 8, title: "Evaluaciones y pruebas de regresión" },
  { module: 9, title: "Importación de conversaciones y replay" },
];

/** Highest module whose screens are available. */
export const COMPLETED_MODULE = 6;
