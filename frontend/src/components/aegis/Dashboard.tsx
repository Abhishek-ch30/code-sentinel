import { useEffect, useMemo, useState, useRef } from "react";
import { ArrowLeft, ShieldAlert, Skull, Activity, Network, KeyRound, FileCode2, History, FileText, Download, Loader2, Sparkles, Bot, Zap, Flame, Shield, Eye, Leaf, Ghost, Map, Lock } from "lucide-react";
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
import API_BASE_URL from "@/config";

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
  // New feature fields
  pii_findings?: { type: string; line: number; snippet: string; isLeaking: boolean }[];
  design_violations?: string[];
  performance_score?: number;
  eco_data?: { estimatedWatts: number; carbonGrams: number; ecoRating: number };
  is_zombie?: boolean;
  primary_contributor?: string;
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


// View mode type for all feature toggles
export type ViewMode = 'default' | 'hack' | 'privacy' | 'performance' | 'eco' | 'zombie' | 'expert' | 'design';

const Dashboard = ({ scanId, onReset }: Props) => {
  const [scan, setScan] = useState<Scan | null>(null);
  const [nodes, setNodes] = useState<AstNode[]>([]);
  const [vault, setVault] = useState<VaultEntry[]>([]);
  const [selectedNode, setSelectedNode] = useState<AstNode | null>(null);
  const [showVault, setShowVault] = useState(false);
  const [showOracle, setShowOracle] = useState(false);
  const [dossier, setDossier] = useState<string | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('default');

  const toggleMode = (mode: ViewMode) => setViewMode(prev => prev === mode ? 'default' : mode);
  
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
        const response = await fetch(`${API_BASE_URL}/api/scan-results/${scanId}`);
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

  // Derived stats
  const zombieCount = nodes.filter(n => n.is_zombie).length;
  const avgEcoRating = nodes.length > 0 ? Math.round(nodes.reduce((s, n) => s + (n.eco_data?.ecoRating ?? 100), 0) / nodes.length) : 100;
  const piiCount = nodes.reduce((s, n) => s + (n.pii_findings?.length ?? 0), 0);
  const designViolationCount = nodes.reduce((s, n) => s + (n.design_violations?.length ?? 0), 0);

  return (
    <div className={`min-h-screen flex flex-col bg-background/95 transition-all duration-700 ${viewMode === 'hack' ? 'bg-red-950/20' : viewMode === 'privacy' ? 'bg-cyan-950/10' : ''}`}>
      {/* Top bar */}
      <header className="border-b border-primary/20 bg-card/40 backdrop-blur-xl sticky top-0 z-30 font-display">
        <div className="container mx-auto py-3 flex items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="sm" onClick={onReset} className="font-mono text-primary hover:bg-primary/10 transition-all">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back
            </Button>
            <div className="h-4 w-px bg-primary/20 mx-1" />
            <div className="flex flex-col min-w-0">
               <span className="text-[10px] font-mono font-bold text-primary opacity-50 uppercase tracking-[0.2em] mb-1">Repository</span>
               <h2 className="text-xl font-black tracking-tighter truncate leading-none">{scan?.repo_name || "Loading..."}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {/* Feature toggles */}
            <div className="flex items-center gap-1 border border-primary/20 rounded-lg p-1 bg-background/40">
              <ModeButton icon={Flame} label="Attack View" mode="hack" active={viewMode === 'hack'} onClick={() => toggleMode('hack')} color="text-red-500" title="Hacker's Path — trace attack routes" />
              <ModeButton icon={Shield} label="Privacy" mode="privacy" active={viewMode === 'privacy'} onClick={() => toggleMode('privacy')} color="text-cyan-400" title="Privacy Detective — find personal data" />
              <ModeButton icon={Zap} label="Performance" mode="performance" active={viewMode === 'performance'} onClick={() => toggleMode('performance')} color="text-yellow-400" title="Efficiency Ghost — find slow code" />
              <ModeButton icon={Leaf} label="Eco" mode="eco" active={viewMode === 'eco'} onClick={() => toggleMode('eco')} color="text-green-400" title="Green Meter — show energy usage" />
              <ModeButton icon={Ghost} label="Dead Code" mode="zombie" active={viewMode === 'zombie'} onClick={() => toggleMode('zombie')} color="text-gray-400" title="Zombie Hunter — find unused files" />
              <ModeButton icon={Map} label="Owners" mode="expert" active={viewMode === 'expert'} onClick={() => toggleMode('expert')} color="text-purple-400" title="Expert Map — show who wrote what" />
              <ModeButton icon={Lock} label="Structure" mode="design" active={viewMode === 'design'} onClick={() => toggleMode('design')} color="text-violet-400" title="Design Police — find misplaced files" />
            </div>

            <Button 
                size="sm" 
                variant="outline" 
                onClick={() => setShowOracle(prev => !prev)}
                className={`h-9 font-mono text-[10px] border-primary/40 font-black px-4 transition-all active:scale-95 ${showOracle ? 'bg-primary text-background' : 'text-primary hover:bg-primary/10 shadow-[0_0_10px_rgba(34,211,238,0.1)]'}`}
              >
                <Sparkles className="w-3 h-3 mr-2 text-secondary" />
                {showOracle ? "Close AI Chat" : "Ask AI"}
            </Button>

            <Button 
                size="sm" 
                variant="outline" 
                onClick={() => exportAgentContext(scan, nodes, dossier)}
                className="h-9 font-mono text-[10px] border-secondary/40 text-secondary hover:bg-secondary/10 font-black px-4 transition-all active:scale-95 shadow-[0_0_10px_rgba(var(--secondary),0.1)]"
              >
                <Bot className="w-3 h-3 mr-2" />
                Export for AI
            </Button>

            <Button 
              size="sm" 
              variant="outline" 
              onClick={downloadReport} 
              disabled={dossierLoading}
              className="h-9 font-mono text-[10px] border-primary/40 text-primary hover:bg-primary/10 font-black px-4 shadow-[0_0_10px_rgba(34,211,238,0.1)] transition-all active:scale-95"
            >
              {dossierLoading ? <Loader2 className="w-3 h-3 animate-spin mr-2 text-secondary" /> : <Download className="w-3 h-3 mr-2 text-secondary" />}
              {dossierLoading ? "Generating Report…" : "Download Report"}
            </Button>
            
            <Button 
              size="sm" 
              onClick={() => setShowVault(true)} 
              className="h-9 font-mono text-[10px] bg-primary text-background hover:bg-primary/90 font-black px-5 shadow-[0_0_20px_rgba(34,211,238,0.4)] transition-all active:scale-95"
            >
              <KeyRound className="w-3 h-3 mr-2" /> View Secrets
            </Button>
          </div>
        </div>

        {/* Active mode banner */}
        {viewMode !== 'default' && (
          <div className={`border-t px-4 py-1.5 flex items-center gap-3 text-[10px] font-mono font-bold uppercase tracking-widest transition-all
            ${viewMode === 'hack' ? 'border-red-500/30 bg-red-950/30 text-red-400' : ''}
            ${viewMode === 'privacy' ? 'border-cyan-500/30 bg-cyan-950/20 text-cyan-400' : ''}
            ${viewMode === 'performance' ? 'border-yellow-500/30 bg-yellow-950/20 text-yellow-400' : ''}
            ${viewMode === 'eco' ? 'border-green-500/30 bg-green-950/20 text-green-400' : ''}
            ${viewMode === 'zombie' ? 'border-gray-500/30 bg-gray-950/20 text-gray-400' : ''}
            ${viewMode === 'expert' ? 'border-purple-500/30 bg-purple-950/20 text-purple-400' : ''}
            ${viewMode === 'design' ? 'border-violet-500/30 bg-violet-950/20 text-violet-400' : ''}
          `}>
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
            {viewMode === 'hack' && `🔴 Attack View — Red lines trace the path a hacker would take from entry points to vulnerabilities`}
            {viewMode === 'privacy' && `🔵 Privacy View — Blue/Cyan nodes contain personal user data. Bright glow = data is being leaked`}
            {viewMode === 'performance' && `🟡 Performance View — Yellow/Orange nodes have code issues that slow down your app (${nodes.filter(n => (n.performance_score ?? 0) > 3).length} detected)`}
            {viewMode === 'eco' && `🟢 Eco View — Shows how much energy each file uses. Darker green = less eco-friendly`}
            {viewMode === 'zombie' && `⬜ Dead Code View — Grey nodes are unused files (${zombieCount} found). Click any grey node to remove it`}
            {viewMode === 'expert' && `🟣 Owner View — Colors show who wrote which part of the codebase`}
            {viewMode === 'design' && `🟣 Structure View — Purple nodes are files placed in the wrong folder (${designViolationCount} found)`}
            <button onClick={() => setViewMode('default')} className="ml-auto opacity-60 hover:opacity-100">✕ Exit Mode</button>
          </div>
        )}
      </header>
      
      {/* Metrics row */}
      <section className="container mx-auto py-6 grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4 px-4">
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
        <MetricCard icon={ShieldAlert} label="Threats" value={scan?.total_threats ?? 0} accent="text-destructive" />
        <MetricCard icon={Ghost} label="Dead Code" value={zombieCount} accent="text-gray-400" onClick={() => toggleMode('zombie')} />
        <MetricCard icon={Leaf} label="Eco Rating" value={avgEcoRating} suffix="/100" accent="text-green-400" onClick={() => toggleMode('eco')} />
        <MetricCard icon={Eye} label="Privacy Risks" value={piiCount} accent="text-cyan-400" onClick={() => toggleMode('privacy')} />
      </section>

      {/* Primary Dashboard Grid */}
      <main className="container mx-auto pb-8 grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 flex-1 px-4">
        <div className="space-y-6">
          {/* Architectural Heatmap */}
          <div className={`panel p-0 overflow-hidden h-[600px] relative group bg-card/40 backdrop-blur-xl shadow-[0_0_30px_rgba(var(--primary),0.05)] transition-all duration-500
            ${viewMode === 'hack' ? 'border-red-500/50 shadow-[0_0_40px_rgba(255,0,0,0.15)]' : ''}
            ${viewMode === 'privacy' ? 'border-cyan-500/50' : ''}
            ${viewMode === 'performance' ? 'border-yellow-500/50' : ''}
            ${viewMode === 'eco' ? 'border-green-500/50' : ''}
            ${viewMode === 'zombie' ? 'border-gray-500/50' : ''}
            ${viewMode === 'expert' ? 'border-purple-500/50' : ''}
            ${viewMode === 'design' ? 'border-violet-500/50' : ''}
            ${viewMode === 'default' ? 'border-primary/30' : ''}
          `}>
            <div className="absolute top-4 left-5 z-10 flex items-center gap-2 bg-background/60 backdrop-blur-md px-3 py-1.5 rounded-lg border border-primary/20 ring-1 ring-primary/10">
              <Network className="w-3 h-3 text-primary" />
              <span className="font-display uppercase text-[10px] tracking-[0.2em] text-primary/80 font-bold">Code Map</span>
            </div>
            <GraphCanvas nodes={nodes} onSelect={setSelectedNode} viewMode={viewMode} />
          </div>

          {/* Git Activity Pulse */}
          <div className="panel p-5 space-y-4 border-primary/20 bg-card/40 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-glow-secondary">
                <History className="w-4 h-4 text-secondary" />
                <span className="font-display uppercase text-xs tracking-widest text-primary/90 font-bold">Commit Activity</span>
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
                  <span className="text-[10px] font-mono text-primary animate-pulse uppercase tracking-widest">Loading commit history…</span>
                  <span className="text-[8px] font-mono text-muted-foreground opacity-50 uppercase">Reading Git log data</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Side Panel: Intelligence & Hotspots */}
        <aside className="space-y-6">
          <div className="panel p-5 space-y-4 border-primary/20 bg-card/40 backdrop-blur-xl">
            <div className="font-display uppercase text-[10px] tracking-widest text-primary/80 border-b border-primary/10 pb-3 flex items-center justify-between font-bold">
              <span>Most Complex Files</span>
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
              Secrets Found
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
                  No secrets found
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
              <span className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">AI Engine: Online</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-secondary shadow-[0_0_8px_var(--secondary)]" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Database: Connected</span>
            </div>
          </div>
          <div className="text-[9px] font-mono text-primary/40 uppercase tracking-[0.2em]">
            Code Sentinel v2.0
          </div>
        </div>
    </footer>

      {/* Detail Slide-outs */}
      {selectedNode && (
        <NodeDetailPanel node={selectedNode} onClose={() => setSelectedNode(null)} scanId={scanId} />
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

// Mode toggle button component
const ModeButton = ({ icon: Icon, label, mode, active, onClick, color, title }: any) => (
  <button
    onClick={onClick}
    title={title}
    className={`h-7 px-2 rounded flex items-center gap-1 text-[9px] font-mono font-black uppercase tracking-wide transition-all duration-200 ${
      active 
        ? `bg-current/20 ${color} border border-current/40 shadow-[0_0_8px_currentColor]` 
        : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
    }`}
  >
    <Icon className={`w-2.5 h-2.5 ${active ? color : ''}`} />
    {label}
  </button>
);
;

const MetricCard = ({ icon: Icon, label, value, suffix = "", accent = "text-primary", big = false, onClick }: any) => (
  <div
    onClick={onClick}
    className={`panel p-4 relative overflow-hidden group hover:border-primary/50 transition-all duration-500 bg-card/40 backdrop-blur-xl shadow-lg border-primary/20 ${onClick ? 'cursor-pointer' : ''}`}
  >
    <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-bl-full translate-x-12 -translate-y-12 group-hover:bg-primary/10 transition-all duration-700 blur-2xl" />
    <div className="flex items-center justify-between mb-2 relative z-10">
      <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-muted-foreground font-black opacity-60 group-hover:opacity-100 transition-opacity">{label}</span>
      <div className={`p-1.5 rounded-lg bg-background/40 border border-primary/10 transition-colors`}>
        <Icon className={`w-3.5 h-3.5 ${accent} drop-shadow-[0_0_12px_currentColor]`} />
      </div>
    </div>
    <div className={`font-display font-black ${big ? "text-4xl" : "text-3xl"} ${accent} tracking-tighter relative z-10 group-hover:scale-[1.02] transition-transform origin-left`}>
      {value}<span className="text-xs text-muted-foreground ml-1 font-mono font-normal uppercase tracking-widest opacity-40">{suffix}</span>
    </div>
    <div className="absolute bottom-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-primary/20 to-transparent scale-x-0 group-hover:scale-x-100 transition-transform duration-1000" />
  </div>
);

export default Dashboard;
