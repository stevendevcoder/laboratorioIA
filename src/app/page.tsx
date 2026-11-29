import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { SystemStatus, SystemStatusSkeleton } from "@/components/system-status";
import { COMPLETED_MODULE, ROADMAP } from "@/lib/navigation";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Nicho Zero Lab</h1>
        <p className="text-muted-foreground">
          Diseña, prueba y compara agentes conversacionales antes de llevarlos a producción.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Estado del sistema</h2>
        <Suspense fallback={<SystemStatusSkeleton />}>
          <SystemStatus />
        </Suspense>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Hoja de ruta</h2>
        <ol className="divide-y rounded-xl ring-1 ring-foreground/10">
          {ROADMAP.map((step) => {
            const done = step.module <= COMPLETED_MODULE;
            return (
              <li key={step.module} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                <span>
                  <span className="mr-2 font-mono text-muted-foreground">M{step.module}</span>
                  {step.title}
                </span>
                <Badge variant={done ? "default" : "outline"}>{done ? "Listo" : "Pendiente"}</Badge>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
