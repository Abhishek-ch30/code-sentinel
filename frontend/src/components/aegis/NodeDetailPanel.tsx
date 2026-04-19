import { useState } from "react";
import { X, Sparkles, Loader2, ShieldAlert, Code2, GitBranch, FileCode2, History, Lightbulb, ShieldCheck, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { AstNode } from "./Dashboard";

interface Props {
  node: AstNode;
  onClose: () => void;
}

const severityColor: Record<string, string> = {
  critical: "text-destructive border-destructive/50 bg-destructive/10 shadow-[0_0_10px_rgba(255,0,0,0.1)]",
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
      const response = await fetch(`http://${window.location.hostname}:3001/api/ollama`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "deepseek-r1:7b",
          messages: [
            { role: "system", content: `You are the Aegis Sovereign Intelligence. Conduct a Zero-Trust Neural Audit of this codebase. Output in Markdown.` },
            { role: "user", content: `Explain this ${node.language} file: ${node.file_path}\n\nCode:\n${node.sanitized_code.slice(0, 2000)}` }
          ]
        })
      });

      if (!response.ok) throw new Error("Local intelligence node unreachable");
      
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let streamedContent = "";

      if (reader) {
        setExplanation(""); 
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split("\n");
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const data = JSON.parse(line);
              if (data.message?.content) {
                streamedContent += data.message.content;
                setExplanation(streamedContent);
              }
            } catch (e) {}
          }
        }
      }
    } catch (err: any) {
      toast.error(err.message ?? "Local AI failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex justify-end">
      <div className="absolute inset-0 bg-background/40 backdrop-blur-md transition-all duration-500" onClick={onClose} />
      <div className="relative w-full max-w-xl bg-card/95 border-l border-primary/20 shadow-2xl animate-slide-in-right flex flex-col backdrop-blur-xl">
        <header className="flex items-center justify-between p-5 border-b border-primary/10 bg-primary/5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1.5">
              <FileCode2 className="w-4 h-4 text-primary shrink-0" />
              <span className="font-mono text-[10px] text-primary/70 uppercase tracking-widest font-bold">
                {node.language} UNIT
              </span>
              {node.is_entry && (
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-secondary/20 text-secondary border border-secondary/30 flex items-center gap-1">
                  <Sparkles className="w-2 h-2" /> Entry Point
                </span>
              )}
            </div>
            <div className="font-mono text-sm truncate text-foreground pr-4 font-bold tracking-tight">
              {node.file_path}
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full hover:bg-destructive/10 hover:text-destructive">
            <X className="w-5 h-5" />
          </Button>
        </header>

        <div className="px-6 py-4 grid grid-cols-3 gap-4 border-b border-primary/10 bg-primary/5">
          <Stat label="Complexity" value={node.complexity} accent={node.complexity > 10 ? "text-destructive" : "text-primary"} />
          <Stat label="LOC" value={node.loc} accent="text-secondary" />
          <Stat label="Threats" value={node.threats.length} accent={node.threats.length > 0 ? "text-destructive" : "text-muted-foreground"} />
        </div>

        <ScrollArea className="flex-1">
          <div className="p-6 space-y-8">
            {/* Engineering Intelligence / Rationale */}
            <section className="bg-secondary/5 border border-secondary/20 rounded-xl p-4 space-y-3">
               <div className="flex items-center gap-2 border-b border-secondary/10 pb-2">
                 <History className="w-4 h-4 text-secondary" />
                 <h3 className="font-display uppercase text-xs tracking-widest text-secondary/90 font-bold">
                   Engineering Rationale
                 </h3>
               </div>
               <p className="text-sm font-sans leading-relaxed text-muted-foreground">
                 {node.rationale || "Synchronizing with Git history to determine technical rationale…"}
               </p>
               {node.rationale && (
                 <div className="flex items-center gap-1.5 text-[10px] font-mono text-secondary/70">
                   <Lightbulb className="w-3 h-3" />
                   PRO-TIP: MINED FROM COMMIT HISTORY LOGS
                 </div>
               )}
            </section>

            {/* Threats */}
            {node.threats.length > 0 && (
              <section className="space-y-3">
                <h3 className="font-display uppercase text-xs tracking-[0.2em] text-destructive mb-3 flex items-center gap-2 font-black">
                  <ShieldAlert className="w-4 h-4" /> VULNERABILITY VECTORS
                </h3>
                <div className="space-y-3">
                  {node.threats.map((t, i) => (
                    <div key={i} className={`border rounded-lg p-4 transition-all hover:scale-[1.01] ${severityColor[t.severity] ?? severityColor.low}`}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-xs font-black uppercase tracking-wide">{t.type}</span>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-background/40">
                          {t.severity} · LINE {t.line}
                        </span>
                      </div>
                      <pre className="font-mono text-[10px] bg-background/40 p-3 rounded-md mt-2 overflow-x-auto border border-current/10">
                        {t.snippet}
                      </pre>
                      <div className="text-[11px] mt-3 font-medium flex flex-col gap-3">
                        <div className="flex items-start gap-2">
                          <span className="opacity-60 shrink-0">FIX:</span> 
                          <span className="flex-1">{t.fix}</span>
                        </div>
                        <HealingPatchButton threat={t} nodeId={node.id} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Intelligence Matrix (Fn + Deps) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
               <section className="panel p-4 bg-primary/5 border-primary/10">
                  <h3 className="font-display uppercase text-[10px] tracking-widest text-secondary mb-3 flex items-center gap-2 font-bold">
                    <Code2 className="w-3 h-3" /> FUNCTIONS
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {node.functions.length > 0 ? node.functions.slice(0, 15).map((f, i) => (
                      <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-background/60 border border-primary/10">
                        {f.name}
                      </span>
                    )) : <span className="text-[10px] font-mono text-muted-foreground italic">None detected</span>}
                  </div>
               </section>
               <section className="panel p-4 bg-primary/5 border-primary/10">
                  <h3 className="font-display uppercase text-[10px] tracking-widest text-primary mb-3 flex items-center gap-2 font-bold">
                    <GitBranch className="w-3 h-3" /> IMPORTS
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {node.dependencies.length > 0 ? node.dependencies.slice(0, 8).map((d, i) => (
                      <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-background/60 border border-primary/10 text-primary/80 truncate max-w-[120px]">
                        {d.split('/').pop()}
                      </span>
                    )) : <span className="text-[10px] font-mono text-muted-foreground italic">Isolated unit</span>}
                  </div>
               </section>
            </div>

            {/* AI explanation */}
            <section className="panel p-5 border-accent/20 bg-accent/5 overflow-hidden relative">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display uppercase text-xs tracking-[0.2em] text-accent flex items-center gap-2 font-black">
                  <Sparkles className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> AEGIS COGNITION
                </h3>
                <Button size="sm" variant="outline" onClick={askAI} disabled={loading} className="h-8 text-[10px] font-mono border-accent/40 text-accent hover:bg-accent/10 font-bold px-4">
                  {loading ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : <Sparkles className="w-3 h-3 mr-2" />}
                  {loading ? "ANALYZING..." : "INTELLIGATE"}
                </Button>
              </div>
              
              {explanation && (
                <div className="text-sm leading-relaxed text-foreground p-6 border border-accent/20 bg-background/60 rounded-xl max-h-[500px] overflow-y-auto">
                  <div className="prose prose-invert prose-xs">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{explanation}</ReactMarkdown>
                  </div>
                </div>
              )}
            </section>

            {/* Sanitized code */}
            <section>
              <h3 className="font-display uppercase text-[10px] tracking-widest text-muted-foreground mb-3 font-bold">
                SOURCE INSPECTION (SANITIZED)
              </h3>
              <pre className="font-mono text-[10px] bg-background border border-primary/10 rounded-xl p-4 overflow-x-auto max-h-[400px] leading-relaxed">
                {node.sanitized_code || "(unit empty)"}
              </pre>
            </section>
          </div>
        </ScrollArea>
      </div>
    </div>
  );
};

const Stat = ({ label, value, accent }: { label: string; value: number; accent: string }) => (
  <div className="text-center group">
    <div className={`font-display font-black text-3xl ${accent} tracking-tighter group-hover:scale-110 transition-transform`}>
      {value}
    </div>
    <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground font-bold">{label}</div>
  </div>
);

const HealingPatchButton = ({ threat, nodeId }: { threat: any; nodeId: string }) => {
  const [loading, setLoading] = useState(false);
  const [patch, setPatch] = useState<string | null>(null);

  const generatePatch = async () => {
    setLoading(true);
    try {
      const response = await fetch(`http://${window.location.hostname}:3001/api/healing-patch/${nodeId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threat })
      });
      if (!response.ok) throw new Error("Healing Desync");
      const data = await response.json();
      setPatch(data.patch);
    } catch (err) {
      setPatch("Error: Could not engage Healing Node.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-2 text-left">
      <Button 
        size="sm" 
        onClick={generatePatch}
        disabled={loading}
        className="w-full h-8 bg-secondary/10 hover:bg-secondary/20 text-secondary border border-secondary/30 font-mono text-[9px] font-black tracking-widest transition-all active:scale-95"
      >
        {loading ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : <ShieldCheck className="w-3 h-3 mr-2" />}
        {loading ? "ENGAGING HEALING NODE..." : "ACTIVATE_SOVEREIGN_HEALING"}
      </Button>
      
      {patch && (
        <div className="mt-3 bg-background/60 border border-secondary/20 rounded-lg p-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center justify-between mb-2 pb-2 border-b border-secondary/10">
             <span className="text-[8px] font-mono text-secondary font-black uppercase tracking-widest">Surgical Patch</span>
             <Button variant="ghost" size="icon" className="h-4 w-4" onClick={() => setPatch(null)}><X className="w-3 h-3" /></Button>
          </div>
          <div className="text-[10px] font-mono">
            <div className="prose prose-invert prose-xs">
              <ReactMarkdown>{patch}</ReactMarkdown>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default NodeDetailPanel;
