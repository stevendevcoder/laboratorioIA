"use client";

import { useMemo, useState } from "react";
import { ListTree, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type JumpSection = { key: string; title: string; level: number; matches: number };

type Props = {
  sections: JumpSection[];
  onJump: (key: string) => void;
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Section search for the full-document view: filters titles and jumps to the chosen heading. */
export function SectionJump({ sections, onJump }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = fold(query.trim());
    return q ? sections.filter((s) => fold(s.title).includes(q)) : sections;
  }, [sections, query]);

  function jump(key: string) {
    onJump(key);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm">
            <ListTree /> Ir a sección
          </Button>
        }
      />
      <PopoverContent align="start" className="w-96 p-2">
        <div className="relative">
          <Search className="absolute top-2 left-2 size-4 text-muted-foreground" />
          <Input
            autoFocus
            placeholder="Buscar sección por título…"
            className="pl-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filtered[0]) {
                e.preventDefault();
                jump(filtered[0].key);
              }
            }}
          />
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {filtered.length === 0 ? (
            <li className="p-2 text-sm text-muted-foreground">Ninguna sección coincide.</li>
          ) : (
            filtered.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => jump(s.key)}
                  className="flex w-full items-center gap-2 rounded-md py-1 pr-2 text-left text-sm hover:bg-muted"
                  style={{ paddingLeft: (s.level - 1) * 12 + 8 }}
                >
                  <span className={s.level === 1 ? "flex-1 truncate font-medium" : "flex-1 truncate"}>{s.title || "(sin título)"}</span>
                  {s.matches > 0 && (
                    <span className="rounded bg-amber-500/20 px-1.5 text-[10px] text-amber-800 tabular-nums" title="Coincidencias del texto buscado">
                      {s.matches}
                    </span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
