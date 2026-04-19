import { useEffect, useMemo, useState, useRef } from "react";
import { ArrowLeft, ShieldAlert, Skull, Activity, Network, KeyRound, FileCode2, History, FileText, Download, Loader2, Sparkles, Bot, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Cell, LineChart, Line, Tooltip } from "recharts";
import { pdf } from "@react-pdf/renderer";
import GraphCanvas from "./GraphCanvas";
import NodeDetailPanel from "./NodeDetailPanel";
import VaultPanel from "./VaultPanel";
import DossierPDF from "./DossierPDF";
import "reactflow/dist/style.css";

import OracleChat from "./OracleChat";
import { exportAgentContext } from "@/utils/AgentHandoff";

interface Scan {
  id: string;
  repo_name: string;
  health_score: number;
  total_files: number;
  total_complexity: number;
  total_secrets: number;
  total_threats: number;
  activity_data: { date: string; commits: number; churn: number }[];
}

export interface AstNode {
  id: string;
  file_path: string;
  language: string;
  complexity: number;
  loc: number;
  is_entry: boolean;
  sanitized_code: string;
  dependencies: string[];
  functions: { name: string; line: number }[];
  threats: { type: string; severity: string; line: number; snippet: string; fix: string }[];
  rationale?: string;
}

export interface VaultEntry {
  id: string;
  file_path: string;
  line_number: number;
  secret_type: string;
  placeholder_id: string;
  severity: string;
}

interface Props {
  scanId: string;
  onReset: () => void;
}


const Dashboard = ({ scanId, onReset }: Props) => {
  const [scan, setScan] = useState<Scan | null>(null);
  const [nodes, setNodes] = useState<AstNode[]>([]);
  const [vault, setVault] = useState<VaultEntry[]>([]);
  const [selectedNode, setSelectedNode] = useState<AstNode | null>(null);
  const [showVault, setShowVault] = useState(false);
  const [showOracle, setShowOracle] = useState(false);
  const [dossier, setDossier] = useState<string | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  
  const downloadReport = async () => {
    setDossierLoading(true);
    // @ts-ignore
    import("sonner").then(({ toast }) => {
      toast.info("Generating Sovereign PDF...", {
        description: "Direct data-to-blob synthesis initiated.",
      });
    });

    try {
      // 1. Fetch Dossier if not already loaded
      let currentDossier = dossier;
      if (!currentDossier) {
        const response = await fetch(`http://${window.location.hostname}:3001/api/generate-dossier/${scanId}`, {
          method: "POST"
        });
        if (!response.ok) throw new Error("Oracle Desync");
        const data = await response.json();
        currentDossier = data.dossier;
        setDossier(currentDossier);
      }

      // 2. Direct Blob Generation (Senior Developer Method)
      const blob = await pdf(<DossierPDF dossier={currentDossier!} scan={scan} nodes={nodes} />).toBlob();
      
      // 3. Trigger Local Download (Standard Blob Pattern)
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Aegis_Dossier_${scan?.repo_name || "Project"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);

      // @ts-ignore
      import("sonner").then(({ toast }) => {
        toast.success("Download Successful", {
          description: "PRD Dossier saved to local system.",
        });
      });
    } catch (err) {
      console.error("PDF Export Failure:", err);
      // @ts-ignore
      import("sonner").then(({ toast }) => {
        toast.error("Export Node Failed", {
          description: "Check backend synchronization.",
        });
      });
    } finally {
      setDossierLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch(`http://${window.location.hostname}:3001/api/scan-results/${scanId}`);
        if (!response.ok) throw new Error("Failed to fetch scan results");
        const data = await response.json();
        
        if (data.scan) {
          const scanData = data.scan as Scan;
          if (typeof scanData.activity_data === 'string') {
            try { scanData.activity_data = JSON.parse(scanData.activity_data); } catch { scanData.activity_data = []; }
          }
          setScan(scanData);
        }
        if (data.nodes) setNodes(data.nodes as unknown as AstNode[]);
        if (data.vault) setVault(data.vault as VaultEntry[]);
      } catch (err) {
        console.error("Dashboard fetch error:", err);
      }
    })();
  }, [scanId]);

  const complexityChartData = useMemo(
    () => [...nodes]
      .sort((a, b) => b.complexity - a.complexity)
      .slice(0, 8)
      .map(n => ({
        name: n.file_path.split("/").pop()?.slice(0, 18) ?? "",
        complexity: n.complexity,
        threats: n.threats.length,
      })),
    [nodes]
  );

  const healthColor = scan && scan.health_score >= 75
    ? "text-secondary"
    : scan && scan.health_score >= 40 ? "text-[hsl(var(--warning))]" : "text-destructive";

  return (
    <div className="min-h-screen flex flex-col bg-background/95">
      {/* Top bar */}
      <header className="border-b border-primary/20 bg-card/40 backdrop-blur-xl sticky top-0 z-30 font-display">
        <div className="container mx-auto py-3 flex items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="sm" onClick={onReset} className="font-mono text-primary hover:bg-primary/10 transition-all">
              <ArrowLeft className="w-4 h-4 mr-2" /> EXIT_NODE
            </Button>
            <div className="h-4 w-px bg-primary/20 mx-1" />
            <div className="flex flex-col min-w-0">
               <span className="text-[10px] font-mono font-bold text-primary opacity-50 uppercase tracking-[0.2em] mb-1">Target_Subject</span>
               <h2 className="text-xl font-black tracking-tighter truncate leading-none">{scan?.repo_name || "Synthesizing..."}</h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button 
                size="sm" 
                variant="outline" 
                onClick={() => setShowOracle(prev => !prev)}
                className={`h-9 font-mono text-[10px] border-primary/40 font-black px-4 transition-all active:scale-95 ${showOracle ? 'bg-primary text-background' : 'text-primary hover:bg-primary/10 shadow-[0_0_10px_rgba(34,211,238,0.1)]'}`}
              >
                <Sparkles className="w-3 h-3 mr-2 text-secondary" />
                {showOracle ? "EXIT_ORACLE" : "INTERROGATE_ORACLE"}
            </Button>

            <Button 
                size="sm" 
                variant="outline" 
                onClick={() => exportAgentContext(scan, nodes, dossier)}
                className="h-9 font-mono text-[10px] border-secondary/40 text-secondary hover:bg-secondary/10 font-black px-4 transition-all active:scale-95 shadow-[0_0_10px_rgba(var(--secondary),0.1)]"
              >
                <Bot className="w-3 h-3 mr-2" />
                AGENT_HANDOFF
            </Button>

            <Button 
              size="sm" 
              variant="outline" 
              onClick={downloadReport} 
              disabled={dossierLoading}
              className="h-9 font-mono text-[10px] border-primary/40 text-primary hover:bg-primary/10 font-black px-4 shadow-[0_0_10px_rgba(34,211,238,0.1)] transition-all active:scale-95"
            >
              {dossierLoading ? <Loader2 className="w-3 h-3 animate-spin mr-2 text-secondary" /> : <Download className="w-3 h-3 mr-2 text-secondary" />}
              {dossierLoading ? "GENERATING DETAILED REPORT..." : "DOWNLOAD REPORT"}
            </Button>
            
            <Button 
              size="sm" 
              onClick={() => setShowVault(true)} 
              className="h-9 font-mono text-[10px] bg-primary text-background hover:bg-primary/90 font-black px-5 shadow-[0_0_20px_rgba(34,211,238,0.4)] transition-all active:scale-95"
            >
              <KeyRound className="w-3 h-3 mr-2" /> OPEN_VAULT
            </Button>
          </div>
        </div>
      </header>
      
      {/* Metrics row */}
      <section className="container mx-auto py-6 grid grid-cols-2 lg:grid-cols-4 gap-4 px-4">
        <MetricCard
          icon={Activity}
          label="Health Score"
          value={scan?.health_score ?? 0}
          suffix="/100"
          accent={healthColor}
          big
        />
        <MetricCard icon={FileCode2} label="Files Mapped" value={scan?.total_files ?? 0} accent="text-primary" />
        <MetricCard icon={Network} label="Total Complexity" value={scan?.total_complexity ?? 0} accent="text-accent" />
        <MetricCard icon={ShieldAlert} label="Threats Detected" value={scan?.total_threats ?? 0} accent="text-destructive" />
      </section>

      {/* Primary Dashboard Grid */}
      <main className="container mx-auto pb-8 grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 flex-1 px-4">
        <div className="space-y-6">
          {/* Architectural Heatmap */}
          <div className="panel p-0 overflow-hidden h-[600px] relative border-primary/30 group bg-card/40 backdrop-blur-xl shadow-[0_0_30px_rgba(var(--primary),0.05)]">
            <div className="absolute top-4 left-5 z-10 flex items-center gap-2 bg-background/60 backdrop-blur-md px-3 py-1.5 rounded-lg border border-primary/20 ring-1 ring-primary/10">
              <Network className="w-3 h-3 text-primary" />
              <span className="font-display uppercase text-[10px] tracking-[0.2em] text-primary/80 font-bold">Architectural Heatmap</span>
            </div>
            <GraphCanvas nodes={nodes} onSelect={setSelectedNode} />
            <div className="absolute bottom-4 right-5 z-10 text-[9px] font-mono text-muted-foreground bg-background/40 p-2 rounded border border-primary/10">
              NODE COLOR: RADIATED BY THREAT INTENSITY (Heatmap Mode: ON)
            </div>
          </div>

          {/* Git Activity Pulse */}
          <div className="panel p-5 space-y-4 border-primary/20 bg-card/40 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-glow-secondary">
                <History className="w-4 h-4 text-secondary" />
                <span className="font-display uppercase text-xs tracking-widest text-primary/90 font-bold">Git Activity Pulse</span>
              </div>
              <span className="text-[10px] font-mono text-muted-foreground uppercase bg-secondary/10 px-2 py-0.5 rounded border border-secondary/20">Last {scan?.activity_data?.length || 0} Months</span>
            </div>
            <div className="h-[120px] w-full">
              {scan?.activity_data && Array.isArray(scan.activity_data) && scan.activity_data.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={scan.activity_data}>
                    <Tooltip 
                      contentStyle={{ backgroundColor: 'rgba(0,0,0,0.9)', border: '1px solid var(--primary)', borderRadius: '8px', fontSize: '10px', fontFamily: 'JetBrains Mono' }}
                      itemStyle={{ color: 'var(--secondary)' }}
                    />
                    <Line type="monotone" dataKey="commits" stroke="hsl(var(--secondary))" strokeWidth={3} dot={{ fill: 'hsl(var(--secondary))', r: 4, stroke: 'white', strokeWidth: 1 }} activeDot={{ r: 6, stroke: 'white' }} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex flex-col items-center justify-center border border-dashed border-primary/20 rounded-xl bg-primary/5 space-y-2">
                  <span className="text-[10px] font-mono text-primary animate-pulse uppercase tracking-widest">Generating Sovereign Log Profile…</span>
                  <span className="text-[8px] font-mono text-muted-foreground opacity-50 uppercase">Syncing Local Node with Git History</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Side Panel: Intelligence & Hotspots */}
        <aside className="space-y-6">
          <div className="panel p-5 space-y-4 border-primary/20 bg-card/40 backdrop-blur-xl">
            <div className="font-display uppercase text-[10px] tracking-widest text-primary/80 border-b border-primary/10 pb-3 flex items-center justify-between font-bold">
              <span>Complexity Hotspots</span>
              <div className="w-1.5 h-1.5 bg-primary rounded-full animate-ping" />
            </div>
            <div className="h-[240px]">
              {complexityChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={complexityChartData} layout="vertical">
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" width={100} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 9, fontFamily: "JetBrains Mono" }} />
                    <Bar dataKey="complexity" radius={[0, 4, 4, 0]} barSize={20}>
                      {complexityChartData.map((d, i) => (
                        <Cell key={i} fill={d.threats > 0 ? "hsl(var(--destructive))" : "hsl(var(--primary))"} fillOpacity={0.8} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="text-xs text-muted-foreground font-mono italic">No critical hotspots indexed</div>
              )}
            </div>
          </div>

          <div className="panel p-5 space-y-4 border-destructive/20 bg-destructive/5 backdrop-blur-xl shadow-[0_0_20px_rgba(255,0,0,0.05)]">
            <div className="font-display uppercase text-[10px] tracking-widest text-destructive/80 border-b border-destructive/20 pb-3 flex items-center gap-2 font-bold">
              <ShieldAlert className="w-3 h-3" />
              Vault Preview
            </div>
            <div className="space-y-2">
              {Array.isArray(vault) && vault.slice(0, 5).map(v => (
                <div key={v.id} className="text-[10px] font-mono p-3 rounded-lg border border-destructive/20 bg-destructive/10 hover:bg-destructive/20 transition-all group overflow-hidden relative">
                  <div className="absolute top-0 right-0 w-8 h-8 bg-destructive/10 rounded-full blur-xl group-hover:bg-destructive/30 transition-colors" />
                  <div className="text-destructive font-black uppercase mb-0.5 tracking-tight relative z-10">{v.secret_type}</div>
                  <div className="text-[9px] text-muted-foreground truncate opacity-70 font-mono relative z-10">{v.file_path}:{v.line_number}</div>
                </div>
              ))}
              {(!Array.isArray(vault) || vault.length === 0) && (
                <div className="text-[10px] font-mono text-muted-foreground p-8 text-center border border-dashed border-muted uppercase tracking-widest opacity-40">
                  No vulnerabilities intercepted
                </div>
              )}
            </div>
          </div>
        </aside>
      </main>

    <footer className="container mx-auto py-4 border-t border-primary/10 mt-auto px-4">
        <div className="flex flex-wrap items-center justify-between gap-6 opacity-60 hover:opacity-100 transition-opacity">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse shadow-[0_0_8px_var(--secondary)]" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Neural Intelligence: ACTIVE (GROQ LPU)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-secondary shadow-[0_0_8px_var(--secondary)]" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Database: NEON SOVEREIGN VPC</span>
            </div>
          </div>
          <div className="text-[9px] font-mono text-primary/40 uppercase tracking-[0.2em]">
            Aegis Necromancer Engine v2.0.1-Oracle
          </div>
        </div>
    </footer>

      {/* Detail Slide-outs */}
      {selectedNode && (
        <NodeDetailPanel node={selectedNode} onClose={() => setSelectedNode(null)} />
      )}
      {showVault && (
        <VaultPanel entries={vault} onClose={() => setShowVault(false)} />
      )}
      {showOracle && (
        <OracleChat scanId={scanId} onClose={() => setShowOracle(false)} />
      )}
    </div>
  );
};
;

const MetricCard = ({ icon: Icon, label, value, suffix = "", accent = "text-primary", big = false }: any) => (
  <div className="panel p-6 relative overflow-hidden group hover:border-primary/50 transition-all duration-500 bg-card/40 backdrop-blur-xl shadow-lg border-primary/20">
    <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-bl-full translate-x-12 -translate-y-12 group-hover:bg-primary/10 transition-all duration-700 blur-2xl" />
    <div className="flex items-center justify-between mb-3 relative z-10">
      <span className="font-mono text-[10px] uppercase tracking-[0.4em] text-muted-foreground font-black opacity-60 group-hover:opacity-100 transition-opacity">{label}</span>
      <div className={`p-2 rounded-lg bg-background/40 border border-primary/10 group-hover:border-${accent.replace('text-', '')}/40 transition-colors`}>
        <Icon className={`w-4 h-4 ${accent} drop-shadow-[0_0_12px_currentColor]`} />
      </div>
    </div>
    <div className={`font-display font-black ${big ? "text-5xl" : "text-4xl"} ${accent} tracking-tighter relative z-10 group-hover:scale-[1.02] transition-transform origin-left`}>
      {value}<span className="text-sm text-muted-foreground ml-2 font-mono font-normal uppercase tracking-widest opacity-40">{suffix}</span>
    </div>
    <div className="absolute bottom-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-primary/20 to-transparent scale-x-0 group-hover:scale-x-100 transition-transform duration-1000" />
  </div>
);

export default Dashboard;
