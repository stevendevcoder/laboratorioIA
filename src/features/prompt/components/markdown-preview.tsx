"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Badge } from "@/components/ui/badge";

function JsonExample({ code }: { code: string }) {
  let pretty: string | null = null;
  try {
    pretty = JSON.stringify(JSON.parse(code), null, 2);
  } catch {
    pretty = null;
  }
  return (
    <div className="my-3 overflow-hidden rounded-lg ring-1 ring-foreground/10">
      <div className="flex items-center justify-between bg-muted px-3 py-1.5 text-xs">
        <span className="font-medium">Ejemplo JSON</span>
        {pretty ? <Badge variant="secondary">Válido</Badge> : <Badge variant="destructive">JSON no válido</Badge>}
      </div>
      <pre className="max-h-96 overflow-auto p-3 text-xs leading-relaxed">{pretty ?? code}</pre>
    </div>
  );
}

export function MarkdownPreview({ content }: { content: string }) {
  return (
    <div className="prose-lab max-w-none text-sm leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => <h1 className="mt-4 mb-2 text-xl font-semibold" {...p} />,
          h2: (p) => <h2 className="mt-4 mb-2 text-lg font-semibold" {...p} />,
          h3: (p) => <h3 className="mt-3 mb-1.5 text-base font-semibold" {...p} />,
          h4: (p) => <h4 className="mt-3 mb-1 font-semibold" {...p} />,
          p: (p) => <p className="my-2" {...p} />,
          ul: (p) => <ul className="my-2 list-disc space-y-1 pl-5" {...p} />,
          ol: (p) => <ol className="my-2 list-decimal space-y-1 pl-5" {...p} />,
          blockquote: (p) => <blockquote className="my-2 border-l-2 pl-3 text-muted-foreground" {...p} />,
          table: (p) => <table className="my-3 w-full border-collapse text-xs [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5" {...p} />,
          hr: () => <hr className="my-4" />,
          code: ({ className, children, ...rest }) => {
            const language = /language-(\w+)/.exec(className ?? "")?.[1];
            const text = String(children ?? "").replace(/\n$/, "");
            if (language === "json") return <JsonExample code={text} />;
            if (language || text.includes("\n")) {
              return <pre className="my-3 overflow-auto rounded-lg bg-muted p-3 text-xs">{text}</pre>;
            }
            return (
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]" {...rest}>
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
