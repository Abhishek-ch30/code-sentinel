import { useState } from "react";
import { X, Sparkles, Loader2, ShieldAlert, Code2, GitBranch, FileCode2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { AstNode } from "./Dashboard";

interface Props {
  node: AstNode;
  onClose: () => void;
}

const severityColor: Record<string, string> = {
  critical: "text-destructive border-destructive/50 bg-destructive/10",
  high: "text-destructive border-destructive/40 bg-destructive/5",
  medium: "text-[hsl(var(--warning))] border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/5",
  low: "text-muted-foreground border-border bg-muted/20",
};

const NodeDetailPanel = ({ node, onClose }: Props) => {
  const [explanation, setExplanation] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const askAI = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ai-explain", {
        body: { node_id: node.id },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      setExplanation((data as any).explanation);
    } catch (err: any) {
      toast.error(err.message ?? "AI explain failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-background/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-xl bg-card border-l border-border shadow-panel animate-slide-in-right flex flex-col">
        <header className="flex items-center justify-between p-4 border-b border-border">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1">
              <FileCode2 className="w-4 h-4 text-primary shrink-0" />
              <span className="font-mono text-xs text-muted-foreground uppercase">{node.language}</span>
              {node.is_entry && (
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[hsl(var(--node-entry))]/20 text-[hsl(var(--node-entry))] border border-[hsl(var(--node-entry))]/40">
                  Entry
                </span>
              )}
            </div>
            <div className="font-mono text-sm truncate text-foreground">{node.file_path}</div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </header>

        <div className="px-4 py-3 grid grid-cols-3 gap-2 border-b border-border">
          <Stat label="Complexity" value={node.complexity} accent={node.complexity > 10 ? "text-destructive" : "text-primary"} />
          <Stat label="LOC" value={node.loc} accent="text-secondary" />
          <Stat label="Threats" value={node.threats.length} accent={node.threats.length > 0 ? "text-destructive" : "text-muted-foreground"} />
        </div>

        <ScrollArea className="flex-1">
          <div className="p-4 space-y-5">
            {/* Threats */}
            {node.threats.length > 0 && (
              <section>
                <h3 className="font-display uppercase text-xs tracking-widest text-destructive mb-2 flex items-center gap-2">
                  <ShieldAlert className="w-3 h-3" /> Threats
                </h3>
                <div className="space-y-2">
                  {node.threats.map((t, i) => (
                    <div key={i} className={`border rounded p-3 ${severityColor[t.severity] ?? severityColor.low}`}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-mono text-xs font-bold">{t.type}</span>
                        <span className="text-[10px] uppercase tracking-wider">{t.severity} · L{t.line}</span>
                      </div>
                      <pre className="font-mono text-[11px] bg-background/50 p-2 rounded mt-2 overflow-x-auto">{t.snippet}</pre>
                      <div className="text-[11px] mt-2 opacity-80">💡 {t.fix}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Functions */}
            {node.functions.length > 0 && (
              <section>
                <h3 className="font-display uppercase text-xs tracking-widest text-secondary mb-2 flex items-center gap-2">
                  <Code2 className="w-3 h-3" /> Functions ({node.functions.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {node.functions.slice(0, 30).map((f, i) => (
                    <span key={i} className="font-mono text-[11px] px-2 py-0.5 rounded border border-secondary/30 bg-secondary/5 text-secondary">
                      {f.name}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {/* Dependencies */}
            {node.dependencies.length > 0 && (
              <section>
                <h3 className="font-display uppercase text-xs tracking-widest text-primary mb-2 flex items-center gap-2">
                  <GitBranch className="w-3 h-3" /> Imports ({node.dependencies.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {node.dependencies.slice(0, 30).map((d, i) => (
                    <span key={i} className="font-mono text-[11px] px-2 py-0.5 rounded border border-primary/30 bg-primary/5 text-primary">
                      {d}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {/* AI explanation */}
            <section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-display uppercase text-xs tracking-widest text-accent flex items-center gap-2">
                  <Sparkles className="w-3 h-3" /> AI Explanation
                </h3>
                <Button size="sm" variant="outline" onClick={askAI} disabled={loading} className="h-7 text-xs font-mono">
                  {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : "Generate"}
                </Button>
              </div>
              {explanation ? (
                <div className="prose prose-invert prose-sm max-w-none text-sm whitespace-pre-wrap font-sans">
                  {explanation}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground font-mono">
                  Click Generate to send sanitized code to the LLM proxy. Secrets are already redacted.
                </p>
              )}
            </section>

            {/* Sanitized code */}
            <section>
              <h3 className="font-display uppercase text-xs tracking-widest text-muted-foreground mb-2">
                Sanitized Source
              </h3>
              <pre className="font-mono text-[11px] bg-background/60 border border-border rounded p-3 overflow-x-auto max-h-72">
                {node.sanitized_code || "(empty)"}
              </pre>
            </section>
          </div>
        </ScrollArea>
      </div>
    </div>
  );
};

const Stat = ({ label, value, accent }: { label: string; value: number; accent: string }) => (
  <div className="text-center">
    <div className={`font-display font-bold text-2xl ${accent}`}>{value}</div>
    <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
  </div>
);

export default NodeDetailPanel;
