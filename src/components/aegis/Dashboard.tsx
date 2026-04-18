import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ShieldAlert, Skull, Activity, Network, KeyRound, FileCode2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Cell } from "recharts";
import GraphCanvas from "./GraphCanvas";
import NodeDetailPanel from "./NodeDetailPanel";
import VaultPanel from "./VaultPanel";
import "reactflow/dist/style.css";

interface Scan {
  id: string;
  repo_name: string;
  health_score: number;
  total_files: number;
  total_complexity: number;
  total_secrets: number;
  total_threats: number;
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

  useEffect(() => {
    (async () => {
      const [s, n, v] = await Promise.all([
        supabase.from("scans").select("*").eq("id", scanId).single(),
        supabase.from("ast_nodes").select("*").eq("scan_id", scanId),
        supabase.from("secret_vault").select("id,file_path,line_number,secret_type,placeholder_id,severity").eq("scan_id", scanId),
      ]);
      if (s.data) setScan(s.data as Scan);
      if (n.data) setNodes(n.data as unknown as AstNode[]);
      if (v.data) setVault(v.data as VaultEntry[]);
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
    <div className="min-h-screen flex flex-col">
      {/* Top bar */}
      <header className="border-b border-border bg-card/40 backdrop-blur-xl sticky top-0 z-30">
        <div className="container mx-auto py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="sm" onClick={onReset} className="font-mono">
              <ArrowLeft className="w-4 h-4 mr-1" /> NEW SCAN
            </Button>
            <div className="hidden md:flex items-center gap-2 font-mono text-xs text-muted-foreground truncate">
              <Skull className="w-3 h-3 text-primary" />
              <span className="truncate">{scan?.repo_name ?? "loading…"}</span>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowVault(true)}
            className="border-destructive/40 text-destructive hover:bg-destructive/10 font-mono"
          >
            <KeyRound className="w-4 h-4 mr-1" /> VAULT ({vault.length})
          </Button>
        </div>
      </header>

      {/* Metrics row */}
      <section className="container mx-auto py-4 grid grid-cols-2 md:grid-cols-4 gap-3">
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

      {/* Main grid */}
      <section className="container mx-auto pb-8 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 flex-1">
        {/* Graph */}
        <div className="panel p-0 overflow-hidden h-[640px] relative">
          <div className="absolute top-3 left-4 z-10 font-display uppercase text-xs tracking-widest text-primary/80">
            Architectural Map
          </div>
          <GraphCanvas nodes={nodes} onSelect={setSelectedNode} />
        </div>

        {/* Side: chart */}
        <aside className="panel p-4 space-y-3">
          <div className="font-display uppercase text-xs tracking-widest text-primary/80">
            Complexity Hotspots
          </div>
          <div className="h-[280px]">
            {complexityChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={complexityChartData} layout="vertical" margin={{ left: 0, right: 12 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={120} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10, fontFamily: "JetBrains Mono" }} />
                  <Bar dataKey="complexity" radius={[0, 2, 2, 0]}>
                    {complexityChartData.map((d, i) => (
                      <Cell key={i} fill={d.threats > 0 ? "hsl(var(--destructive))" : "hsl(var(--primary))"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-xs text-muted-foreground font-mono p-4">No data</div>
            )}
          </div>

          <div className="border-t border-border pt-3 space-y-2">
            <div className="font-display uppercase text-xs tracking-widest text-primary/80 mb-2">
              Vault Preview
            </div>
            {vault.slice(0, 4).map(v => (
              <div key={v.id} className="text-[11px] font-mono p-2 rounded border border-destructive/30 bg-destructive/5">
                <div className="text-destructive truncate">{v.secret_type}</div>
                <div className="text-muted-foreground truncate">{v.file_path}:{v.line_number}</div>
              </div>
            ))}
            {vault.length === 0 && (
              <div className="text-[11px] font-mono text-muted-foreground p-2">No secrets intercepted ✓</div>
            )}
          </div>
        </aside>
      </section>

      {/* Detail slide-out */}
      {selectedNode && (
        <NodeDetailPanel node={selectedNode} onClose={() => setSelectedNode(null)} />
      )}
      {showVault && (
        <VaultPanel entries={vault} onClose={() => setShowVault(false)} />
      )}
    </div>
  );
};

const MetricCard = ({ icon: Icon, label, value, suffix = "", accent = "text-primary", big = false }: any) => (
  <div className="panel p-4 relative overflow-hidden group">
    <div className="flex items-center justify-between mb-1">
      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</span>
      <Icon className={`w-4 h-4 ${accent}`} />
    </div>
    <div className={`font-display font-black ${big ? "text-4xl" : "text-3xl"} ${accent}`}>
      {value}<span className="text-base text-muted-foreground">{suffix}</span>
    </div>
  </div>
);

export default Dashboard;
