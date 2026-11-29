import { connection } from "next/server";
import type { LucideIcon } from "lucide-react";
import { CircleCheck, CircleX, Cpu, Database, FolderOpen } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  checkDatabase,
  checkOllama,
  checkPromptsFolder,
  type CheckResult,
} from "@/server/system-status";

function StatusCard({ title, icon: Icon, result }: { title: string; icon: LucideIcon; result: CheckResult }) {
  const StateIcon = result.ok ? CircleCheck : CircleX;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" />
          {title}
        </CardTitle>
        <CardDescription className="flex items-start gap-1.5">
          <StateIcon
            className={`mt-0.5 size-4 shrink-0 ${result.ok ? "text-emerald-600" : "text-destructive"}`}
          />
          <span>{result.summary}</span>
        </CardDescription>
      </CardHeader>
      {result.details && result.details.length > 0 && (
        <CardContent>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {result.details.map((detail) => (
              <li key={detail} className="truncate font-mono">
                {detail}
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

export async function SystemStatus() {
  // Always check at request time; these results must never be prerendered.
  await connection();
  const [database, ollama, prompts] = await Promise.all([
    checkDatabase(),
    checkOllama(),
    checkPromptsFolder(),
  ]);

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <StatusCard title="Base de datos" icon={Database} result={database} />
      <StatusCard title="Ollama" icon={Cpu} result={ollama} />
      <StatusCard title="Carpeta de prompts" icon={FolderOpen} result={prompts} />
    </div>
  );
}

export function SystemStatusSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-28 rounded-xl" />
      ))}
    </div>
  );
}
