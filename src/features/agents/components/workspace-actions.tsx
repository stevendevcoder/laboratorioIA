"use client";

import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createAgentAction, createWorkspaceAction, updateWorkspaceAction } from "../actions";
import { EntityFormDialog } from "./entity-form-dialog";

export function CreateWorkspaceButton() {
  return (
    <EntityFormDialog
      trigger={
        <Button>
          <Plus /> Nuevo cliente
        </Button>
      }
      title="Nuevo cliente"
      description="Cada cliente es un espacio de trabajo independiente con sus propios agentes."
      submitLabel="Crear cliente"
      successMessage="Cliente creado."
      onSubmit={(values) => createWorkspaceAction(values)}
    />
  );
}

export function EditWorkspaceButton({ workspace }: { workspace: { id: string; name: string; description: string } }) {
  return (
    <EntityFormDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Editar cliente">
          <Pencil />
        </Button>
      }
      title="Editar cliente"
      submitLabel="Guardar"
      successMessage="Cliente actualizado."
      initial={{ name: workspace.name, description: workspace.description }}
      onSubmit={(values) => updateWorkspaceAction({ workspaceId: workspace.id, ...values })}
    />
  );
}

export function CreateAgentButton({ workspaceId }: { workspaceId: string }) {
  return (
    <EntityFormDialog
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Nuevo agente
        </Button>
      }
      title="Nuevo agente"
      description="Luego podrás vincular su archivo de prompt en la pestaña Prompt."
      submitLabel="Crear agente"
      successMessage="Agente creado."
      onSubmit={(values) => createAgentAction({ workspaceId, ...values })}
    />
  );
}
