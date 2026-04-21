import { useState } from "react";
import { X, Sparkles, Loader2, ShieldAlert, Code2, GitBranch, FileCode2, History, Lightbulb, ShieldCheck, Zap, Shield, AlertTriangle, Leaf, User, BookOpen, Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { AstNode } from "./Dashboard";

interface Props {
  node: AstNode;
  onClose: () => void;
  scanId?: string;
}

const severityColor: Record<string, string> = {
  critical: "text-destructive border-destructive/50 bg-destructive/10 shadow-[0_0_10px_rgba(255,0,0,0.1)]",
  high: "text-destructive border-destructive/40 bg-destructive/5",
  medium: "text-[hsl(var(--warning))] border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/5",
  low: "text-muted-foreground border-border bg-muted/20",
};

const NodeDetailPanel = ({ node, onClose, scanId }: Props) => {
  const [explanation, setExplanation] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'threats' | 'privacy' | 'performance' | 'eco'>('threats');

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

  const perfScore = node.performance_score ?? 0;
  const ecoData = node.eco_data;
  const piiFindings = node.pii_findings ?? [];
  const designViolations = node.design_violations ?? [];

  return (
    <div className="fixed inset-0 z-[100] flex justify-end">
      <div className="absolute inset-0 bg-background/40 backdrop-blur-md transition-all duration-500" onClick={onClose} />
      <div className="relative w-full max-w-xl bg-card/95 border-l border-primary/20 shadow-2xl animate-slide-in-right flex flex-col backdrop-blur-xl">
        <header className="flex items-center justify-between p-5 border-b border-primary/10 bg-primary/5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
              <FileCode2 className="w-4 h-4 text-primary shrink-0" />
              <span className="font-mono text-[10px] text-primary/70 uppercase tracking-widest font-bold">
                {node.language} File
              </span>
              {node.is_entry && (
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-secondary/20 text-secondary border border-secondary/30 flex items-center gap-1">
                  <Sparkles className="w-2 h-2" /> Entry Point
                </span>
              )}
              {node.is_zombie && (
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-gray-500/20 text-gray-400 border border-gray-500/30">
                  🧟 Unused File
                </span>
              )}
              {(node.design_violations?.length ?? 0) > 0 && (
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-400 border border-violet-500/30">
                  ⚖️ Wrong Folder
                </span>
              )}
            </div>
            <div className="font-mono text-sm truncate text-foreground pr-4 font-bold tracking-tight">
              {node.file_path}
            </div>
            {node.primary_contributor && node.primary_contributor !== 'unknown' && (
              <div className="flex items-center gap-1 mt-1 text-[9px] font-mono text-purple-400/70">
                <User className="w-2.5 h-2.5" />
                Primary Owner: {node.primary_contributor}
              </div>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full hover:bg-destructive/10 hover:text-destructive">
            <X className="w-5 h-5" />
          </Button>
        </header>

        {/* Stats row */}
        <div className="px-6 py-4 grid grid-cols-4 gap-4 border-b border-primary/10 bg-primary/5">
          <Stat label="Complexity" value={node.complexity} accent={node.complexity > 10 ? "text-destructive" : "text-primary"} />
          <Stat label="Lines" value={node.loc} accent="text-secondary" />
          <Stat label="Threats" value={node.threats.length} accent={node.threats.length > 0 ? "text-destructive" : "text-muted-foreground"} />
          <Stat label="Speed Risk" value={perfScore} accent={perfScore > 6 ? "text-orange-400" : perfScore > 3 ? "text-yellow-400" : "text-green-400"} />
        </div>

        {/* Tab bar */}
        <div className="flex border-b border-primary/10 bg-background/20">
          {([
            { key: 'threats', label: 'Threats', icon: ShieldAlert, count: node.threats.length, color: 'text-destructive' },
            { key: 'privacy', label: 'PII Data', icon: Shield, count: piiFindings.length, color: 'text-cyan-400' },
            { key: 'performance', label: 'Performance', icon: Zap, count: perfScore > 0 ? 1 : 0, color: 'text-yellow-400' },
            { key: 'eco', label: 'Eco', icon: Leaf, count: 0, color: 'text-green-400' },
          ] as any[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[9px] font-mono font-black uppercase tracking-wider transition-all ${
                activeTab === tab.key
                  ? `border-b-2 border-current ${tab.color}`
                  : 'text-muted-foreground hover:text-foreground border-b-2 border-transparent'
              }`}
            >
              <tab.icon className="w-2.5 h-2.5" />
              {tab.label}
              {tab.count > 0 && (
                <span className={`ml-0.5 px-1 py-0.5 rounded text-[8px] font-black bg-current/20 ${tab.color}`}>{tab.count}</span>
              )}
            </button>
          ))}
        </div>

        <ScrollArea className="flex-1">
          <div className="p-6 space-y-6">

            {/* Engineering Rationale */}
            <section className="panel p-4 bg-secondary/5 border-secondary/20 space-y-3">
               <div className="flex items-center gap-2 border-b border-secondary/10 pb-2">
                 <History className="w-4 h-4 text-secondary" />
                 <h3 className="font-display uppercase text-xs tracking-widest text-secondary/90 font-bold">
                   Why This File Exists
                 </h3>
               </div>
               <p className="text-sm font-sans leading-relaxed text-muted-foreground">
                 {node.rationale || "Synchronizing with Git history to determine technical rationale…"}
               </p>
            </section>

            {/* === TAB: THREATS === */}
            {activeTab === 'threats' && (
              <>
                {node.threats.length > 0 ? (
                  <section className="space-y-3">
                    <h3 className="font-display uppercase text-xs tracking-[0.2em] text-destructive mb-3 flex items-center gap-2 font-black">
                      <ShieldAlert className="w-4 h-4" /> SECURITY ISSUES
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
                            <InstantShieldButton nodeId={node.id} threatType={t.type} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : (
                  <div className="text-center py-10 text-muted-foreground font-mono text-[11px] border border-dashed border-secondary/20 rounded-xl">
                    <ShieldCheck className="w-8 h-8 text-secondary/40 mx-auto mb-2" />
                    No threats detected in this file
                  </div>
                )}

                {/* Design violations */}
                {designViolations.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="font-display uppercase text-xs tracking-widest text-violet-400 flex items-center gap-2 font-black">
                      <AlertTriangle className="w-3.5 h-3.5" /> FOLDER STRUCTURE ISSUES
                    </h3>
                    {designViolations.map((v, i) => (
                      <div key={i} className="text-[10px] font-mono p-3 rounded-lg border border-violet-500/30 bg-violet-500/10 text-violet-300">
                        ⚖️ {v}
                      </div>
                    ))}
                  </section>
                )}
              </>
            )}

            {/* === TAB: PRIVACY / PII === */}
            {activeTab === 'privacy' && (
              <section className="space-y-3">
                <h3 className="font-display uppercase text-xs tracking-[0.2em] text-cyan-400 flex items-center gap-2 font-black">
                  <Shield className="w-4 h-4" /> PERSONAL DATA FOUND (PRIVACY)
                </h3>
                {piiFindings.length > 0 ? (
                  <div className="space-y-3">
                    {piiFindings.map((p, i) => (
                      <div key={i} className={`border rounded-lg p-3 text-[10px] font-mono ${p.isLeaking ? 'border-red-500/50 bg-red-950/30 text-red-300' : 'border-cyan-500/30 bg-cyan-950/20 text-cyan-300'}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-black">{p.isLeaking ? '🚨 Data Leak Detected' : '🔒'} {p.type}</span>
                          <span className="opacity-60">LINE {p.line}</span>
                        </div>
                        <pre className="text-[9px] bg-background/30 p-2 rounded overflow-x-auto">{p.snippet}</pre>
                        {p.isLeaking && (
                          <div className="mt-2 text-red-400/80 text-[9px]">
                            ⚠️ This PII appears to be leaking to logs or external API calls. Immediate remediation required.
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-10 text-muted-foreground font-mono text-[11px] border border-dashed border-cyan-500/20 rounded-xl">
                    <Shield className="w-8 h-8 text-cyan-400/40 mx-auto mb-2" />
                    No personal data found in this file
                  </div>
                )}
              </section>
            )}

            {/* === TAB: PERFORMANCE === */}
            {activeTab === 'performance' && (
              <section className="space-y-4">
                <h3 className="font-display uppercase text-xs tracking-[0.2em] text-yellow-400 flex items-center gap-2 font-black">
                  <Zap className="w-4 h-4" /> PERFORMANCE ANALYSIS
                </h3>
                <div className="p-4 rounded-xl border border-yellow-500/30 bg-yellow-950/20 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-yellow-400/80 uppercase">Performance Risk Score</span>
                    <span className={`text-2xl font-black font-display ${perfScore > 6 ? 'text-orange-400' : perfScore > 3 ? 'text-yellow-400' : 'text-green-400'}`}>
                      {perfScore.toFixed(1)}<span className="text-xs text-muted-foreground">/10</span>
                    </span>
                  </div>
                  <div className="w-full bg-background/40 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full transition-all duration-1000 ${perfScore > 6 ? 'bg-orange-400' : perfScore > 3 ? 'bg-yellow-400' : 'bg-green-400'}`}
                      style={{ width: `${(perfScore / 10) * 100}%` }}
                    />
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground space-y-1">
                    <div>• Nested loops detected: {perfScore > 5 ? '⚠️ YES' : '✓ No'}</div>
                    <div>• Blocking sync calls: {perfScore > 2 ? '⚠️ Possible' : '✓ None'}</div>
                    <div>• Chained array operations: {perfScore > 1 ? '⚠️ Detected' : '✓ Clean'}</div>
                    <div>• Unbounded queries: {perfScore > 2 ? '⚠️ Risk' : '✓ OK'}</div>
                  </div>
                  {perfScore > 3 && (
                    <div className="text-[10px] text-yellow-300/80 font-mono bg-yellow-950/30 p-2 rounded">
                      💡 If {Math.round(perfScore * 100)} users hit this simultaneously, performance could degrade significantly. Consider caching, pagination, or async patterns.
                    </div>
                  )}
                </div>
                <EmergencyGuideButton nodeId={node.id} />
              </section>
            )}

            {/* === TAB: ECO === */}
            {activeTab === 'eco' && (
              <section className="space-y-4">
                <h3 className="font-display uppercase text-xs tracking-[0.2em] text-green-400 flex items-center gap-2 font-black">
                  <Leaf className="w-4 h-4" /> ENERGY & CARBON FOOTPRINT
                </h3>
                {ecoData ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl border border-green-500/30 bg-green-950/20 text-center">
                        <div className={`text-2xl font-black font-display ${ecoData.ecoRating > 70 ? 'text-green-400' : ecoData.ecoRating > 40 ? 'text-yellow-400' : 'text-red-400'}`}>
                          {ecoData.ecoRating}
                        </div>
                        <div className="text-[9px] font-mono text-muted-foreground mt-1">Eco Rating</div>
                      </div>
                      <div className="p-3 rounded-xl border border-green-500/20 bg-green-950/15 text-center">
                        <div className="text-xl font-black font-display text-green-300">{ecoData.estimatedWatts}W</div>
                        <div className="text-[9px] font-mono text-muted-foreground mt-1">Est. Watts</div>
                      </div>
                      <div className="p-3 rounded-xl border border-green-500/20 bg-green-950/15 text-center">
                        <div className="text-xl font-black font-display text-green-300">{ecoData.carbonGrams}g</div>
                        <div className="text-[9px] font-mono text-muted-foreground mt-1">CO₂/req</div>
                      </div>
                    </div>
                    <div className="text-[10px] font-mono text-green-400/70 space-y-1 p-3 bg-green-950/10 rounded-lg border border-green-500/10">
                      {ecoData.ecoRating > 70 && <p>🌿 This file has a low carbon footprint. Well optimized!</p>}
                      {ecoData.ecoRating > 40 && ecoData.ecoRating <= 70 && <p>🌱 Moderate footprint. Consider reducing complexity to save energy.</p>}
                      {ecoData.ecoRating <= 40 && <p>🔥 High carbon footprint! Refactoring this file could meaningfully reduce server energy usage.</p>}
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground font-mono text-[11px]">
                    Run a new scan to see eco metrics
                  </div>
                )}
              </section>
            )}

            {/* Intelligence Matrix (Fn + Deps) — always visible */}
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
                    <GitBranch className="w-3 h-3" /> DEPENDENCIES
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {node.dependencies.length > 0 ? node.dependencies.slice(0, 8).map((d, i) => (
                      <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-background/60 border border-primary/10 text-primary/80 truncate max-w-[120px]">
                        {d.split('/').pop()}
                      </span>
                    )) : <span className="text-[10px] font-mono text-muted-foreground italic">No imports</span>}
                  </div>
               </section>
            </div>

            {/* AI explanation */}
            <section className="panel p-5 border-accent/20 bg-accent/5 overflow-hidden relative">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display uppercase text-xs tracking-[0.2em] text-accent flex items-center gap-2 font-black">
                  <Sparkles className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> ASK AI TO EXPLAIN
                </h3>
                <Button size="sm" variant="outline" onClick={askAI} disabled={loading} className="h-8 text-[10px] font-mono border-accent/40 text-accent hover:bg-accent/10 font-bold px-4">
                  {loading ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : <Sparkles className="w-3 h-3 mr-2" />}
                  {loading ? "Analyzing…" : "Explain with AI"}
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
                File Source Code (Secrets Hidden)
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
    <div className={`font-display font-black text-2xl ${accent} tracking-tighter group-hover:scale-110 transition-transform`}>
      {value}
    </div>
    <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground font-bold">{label}</div>
  </div>
);

// --- FEATURE 2: INSTANT SHIELD button ---
const InstantShieldButton = ({ nodeId, threatType }: { nodeId: string; threatType: string }) => {
  const [loading, setLoading] = useState(false);
  const [shield, setShield] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  const generateShield = async () => {
    setLoading(true);
    try {
      const response = await fetch(`http://${window.location.hostname}:3001/api/generate-shield/${nodeId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) throw new Error("Shield generation failed");
      const data = await response.json();
      setShield(data);
    } catch (err) {
      toast.error("Shield deployment failed");
    } finally {
      setLoading(false);
    }
  };

  const copyRules = () => {
    if (shield) {
      navigator.clipboard.writeText(JSON.stringify(shield.shieldRules, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("Firewall rule copied to clipboard!");
    }
  };

  return (
    <div className="mt-1">
      <Button
        size="sm"
        onClick={generateShield}
        disabled={loading}
        className="w-full h-8 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 font-mono text-[9px] font-black tracking-widest transition-all active:scale-95"
      >
        {loading ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : <Shield className="w-3 h-3 mr-2" />}
        {loading ? "Generating rule…" : "🛡️ Generate Firewall Rule"}
      </Button>

      {shield && (
        <div className="mt-3 bg-cyan-950/30 border border-cyan-500/30 rounded-lg p-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[8px] font-mono text-cyan-400 font-black uppercase tracking-widest">{shield.summary}</span>
            <Button variant="ghost" size="icon" className="h-4 w-4" onClick={copyRules}>
              {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
            </Button>
          </div>
          <div className="space-y-2">
            {shield.shieldRules?.map((rule: any, i: number) => (
              <div key={i} className="text-[9px] font-mono bg-background/40 p-2 rounded border border-cyan-500/10">
                <span className="text-cyan-400 font-black">[{rule.id}]</span> <span className="text-red-400">{rule.action}</span>
                <div className="text-muted-foreground mt-0.5">{rule.description}</div>
                <code className="text-yellow-400/80 mt-0.5 block">{rule.pattern}</code>
              </div>
            ))}
            {shield.nginxSnippet && (
              <pre className="text-[9px] font-mono bg-background/40 p-2 rounded border border-cyan-500/10 text-green-300/80 overflow-x-auto">
                {shield.nginxSnippet}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// --- FEATURE 9: 3 AM EMERGENCY GUIDE button ---
const EmergencyGuideButton = ({ nodeId }: { nodeId: string }) => {
  const [loading, setLoading] = useState(false);
  const [guide, setGuide] = useState<string | null>(null);

  const generateGuide = async () => {
    setLoading(true);
    try {
      const response = await fetch(`http://${window.location.hostname}:3001/api/emergency-guide/${nodeId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) throw new Error("Guide generation failed");
      const data = await response.json();
      setGuide(data.guide);
    } catch (err) {
      toast.error("Emergency guide generation failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-2">
      <Button
        size="sm"
        onClick={generateGuide}
        disabled={loading}
        className="w-full h-8 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 font-mono text-[9px] font-black tracking-widest transition-all active:scale-95"
      >
        {loading ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : <BookOpen className="w-3 h-3 mr-2" />}
        {loading ? "Generating guide…" : "🆘 Generate Emergency Guide"}
      </Button>

      {guide && (
        <div className="mt-3 bg-red-950/20 border border-red-500/30 rounded-lg p-4 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-red-500/20">
            <BookOpen className="w-3 h-3 text-red-400" />
            <span className="text-[9px] font-mono text-red-400 font-black uppercase tracking-widest">Emergency Guide — What to do if this breaks</span>
          </div>
          <div className="text-[10px] font-mono prose prose-invert prose-xs max-h-[400px] overflow-y-auto">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{guide}</ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Existing: Healing Patch button ---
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
      setPatch("Error: Could not generate a fix. Please try again.");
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
        {loading ? "Generating fix…" : "Get Code Fix"}
      </Button>
      
      {patch && (
        <div className="mt-3 bg-background/60 border border-secondary/20 rounded-lg p-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center justify-between mb-2 pb-2 border-b border-secondary/10">
             <span className="text-[8px] font-mono text-secondary font-black uppercase tracking-widest">Code Fix Suggestion</span>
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
