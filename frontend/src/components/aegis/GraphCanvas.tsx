import { useMemo, useCallback, useState } from "react";
import ReactFlow, { Background, Controls, MiniMap, Node, Edge, MarkerType } from "reactflow";
import type { AstNode } from "./Dashboard";
import type { ViewMode } from "./Dashboard";

interface Props {
  nodes: AstNode[];
  onSelect: (n: AstNode) => void;
  viewMode?: ViewMode;
}

// --- CONTRIBUTOR COLOR PALETTE (Feature 6: Expert Map) ---
const CONTRIBUTOR_COLORS = [
  { border: '#8b5cf6', glow: 'rgba(139,92,246,0.6)', bg: 'rgba(139,92,246,0.1)' }, // purple
  { border: '#06b6d4', glow: 'rgba(6,182,212,0.6)',  bg: 'rgba(6,182,212,0.1)'  }, // cyan
  { border: '#f59e0b', glow: 'rgba(245,158,11,0.6)', bg: 'rgba(245,158,11,0.1)' }, // amber
  { border: '#ec4899', glow: 'rgba(236,72,153,0.6)', bg: 'rgba(236,72,153,0.1)' }, // pink
  { border: '#10b981', glow: 'rgba(16,185,129,0.6)', bg: 'rgba(16,185,129,0.1)' }, // emerald
  { border: '#f97316', glow: 'rgba(249,115,22,0.6)', bg: 'rgba(249,115,22,0.1)' }, // orange
  { border: '#3b82f6', glow: 'rgba(59,130,246,0.6)', bg: 'rgba(59,130,246,0.1)' }, // blue
  { border: '#a855f7', glow: 'rgba(168,85,247,0.6)', bg: 'rgba(168,85,247,0.1)' }, // violet
];

const contributorColorMap = new Map<string, typeof CONTRIBUTOR_COLORS[0]>();
let colorIdx = 0;
const getContributorColor = (name: string) => {
  if (!name || name === 'unknown') return { border: '#6b7280', glow: 'rgba(107,114,128,0.3)', bg: 'rgba(107,114,128,0.05)' };
  if (!contributorColorMap.has(name)) {
    contributorColorMap.set(name, CONTRIBUTOR_COLORS[colorIdx % CONTRIBUTOR_COLORS.length]);
    colorIdx++;
  }
  return contributorColorMap.get(name)!;
};

function buildGraph(astNodes: AstNode[], viewMode: ViewMode = 'default') {
  // Reset contributor color map for each rebuild
  contributorColorMap.clear();
  colorIdx = 0;

  const fileNodes: Node[] = [];
  const edges: Edge[] = [];
  const depMap = new Map<string, { count: number; isExternal: boolean }>();

  const pathLookup = new Map<string, AstNode>();
  for (const n of astNodes) pathLookup.set(n.file_path, n);

  const findResolvedNode = (fromPath: string, importPath: string): AstNode | null => {
    const clean = (p: string) => p.toLowerCase().replace(/^[./]+/, "").replace(/\\/g, "/");
    const targetClean = clean(importPath);
    for (const [path, node] of pathLookup.entries()) {
      if (clean(path) === targetClean || clean(path).endsWith(targetClean)) return node;
    }
    const targetBase = targetClean.split("/").pop();
    if (targetBase) {
      for (const [path, node] of pathLookup.entries()) {
        const pathBase = clean(path).split("/").pop();
        if (pathBase === targetBase || pathBase?.startsWith(targetBase + ".")) return node;
      }
    }
    const exts = [".ts", ".tsx", ".js", ".jsx", ".py", ".java", ".cs", ".go"];
    for (const ext of exts) {
      for (const [path, node] of pathLookup.entries()) {
        if (clean(path) === targetClean + ext || clean(path).endsWith(targetClean + ext)) return node;
      }
    }
    return null;
  };

  const N = astNodes.length;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  astNodes.forEach((n, i) => {
    const r = 60 + Math.sqrt(i + 1) * 65;
    const theta = i * goldenAngle;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * r;

    const heat = Math.min(10, (n.complexity / 5) + (n.threats.length * 2.5));
    const hasPii = (n.pii_findings?.length ?? 0) > 0;
    const hasLeakingPii = n.pii_findings?.some(p => p.isLeaking) ?? false;
    const perfScore = n.performance_score ?? 0;
    const ecoRating = n.eco_data?.ecoRating ?? 100;
    const isZombie = n.is_zombie ?? false;
    const hasDesignViolation = (n.design_violations?.length ?? 0) > 0;
    const contributor = n.primary_contributor ?? 'unknown';

    let borderColor: string;
    let glowColor: string;
    let bgColor: string;
    let opacity = 1;
    let animated = false;

    switch (viewMode) {
      // ----- FEATURE 5: Privacy Detective -----
      case 'privacy':
        if (hasLeakingPii) {
          borderColor = '#22d3ee'; glowColor = 'rgba(34,211,238,0.9)'; bgColor = 'rgba(34,211,238,0.2)';
        } else if (hasPii) {
          borderColor = '#06b6d4'; glowColor = 'rgba(6,182,212,0.4)'; bgColor = 'rgba(6,182,212,0.08)';
        } else {
          borderColor = 'rgba(255,255,255,0.1)'; glowColor = 'transparent'; bgColor = 'rgba(0,0,0,0.2)'; opacity = 0.35;
        }
        break;

      // ----- FEATURE 4: Efficiency Ghost -----
      case 'performance':
        if (perfScore > 6) {
          borderColor = '#f97316'; glowColor = 'rgba(249,115,22,0.8)'; bgColor = 'rgba(249,115,22,0.15)'; animated = true;
        } else if (perfScore > 3) {
          borderColor = '#eab308'; glowColor = 'rgba(234,179,8,0.6)'; bgColor = 'rgba(234,179,8,0.1)'; animated = true;
        } else {
          borderColor = 'rgba(255,255,255,0.08)'; glowColor = 'transparent'; bgColor = 'rgba(0,0,0,0.3)'; opacity = 0.3;
        }
        break;

      // ----- FEATURE 7: Green Meter -----
      case 'eco': {
        const greenVal = Math.round(ecoRating * 1.28); // 0-100 -> 0-128
        borderColor = `rgb(0,${greenVal + 60},0)`;
        glowColor = `rgba(0,${greenVal + 60},0,0.6)`;
        bgColor = `rgba(0,${greenVal + 30},0,0.1)`;
        opacity = 0.5 + (ecoRating / 200);
        break;
      }

      // ----- FEATURE 8: Zombie Hunter -----
      case 'zombie':
        if (isZombie) {
          borderColor = '#6b7280'; glowColor = 'rgba(107,114,128,0.5)'; bgColor = 'rgba(107,114,128,0.1)'; animated = true;
        } else {
          borderColor = 'rgba(255,255,255,0.06)'; glowColor = 'transparent'; bgColor = 'rgba(0,0,0,0.4)'; opacity = 0.2;
        }
        break;

      // ----- FEATURE 6: Expert Map -----
      case 'expert': {
        const cc = getContributorColor(contributor);
        borderColor = cc.border; glowColor = cc.glow; bgColor = cc.bg;
        break;
      }

      // ----- FEATURE 3: Design Police -----
      case 'design':
        if (hasDesignViolation) {
          borderColor = '#a855f7'; glowColor = 'rgba(168,85,247,0.7)'; bgColor = 'rgba(168,85,247,0.12)'; animated = true;
        } else {
          borderColor = 'rgba(255,255,255,0.08)'; glowColor = 'transparent'; bgColor = 'rgba(0,0,0,0.3)'; opacity = 0.3;
        }
        break;

      // ----- DEFAULT: Threat Heatmap -----
      default:
        if (heat > 7) {
          borderColor = 'hsl(var(--destructive))'; glowColor = 'hsl(var(--destructive) / 0.7)'; bgColor = 'hsl(var(--destructive) / 0.15)';
        } else if (heat > 4) {
          borderColor = 'hsl(35, 90%, 55%)'; glowColor = 'rgba(255, 140, 0, 0.5)'; bgColor = 'rgba(255, 140, 0, 0.1)';
        } else if (n.is_entry) {
          borderColor = 'hsl(var(--secondary))'; glowColor = 'hsl(var(--secondary) / 0.6)'; bgColor = 'hsl(var(--secondary) / 0.1)';
        } else {
          borderColor = 'hsl(var(--primary))'; glowColor = 'hsl(var(--primary) / 0.3)'; bgColor = 'hsl(var(--primary) / 0.08)';
        }
        break;
    }

    // Build label with mode-specific suffix
    let label = n.file_path.split("/").pop() ?? '';
    if (viewMode === 'performance' && perfScore > 0) label += ` ⚡${perfScore.toFixed(1)}`;
    if (viewMode === 'eco') label += ` 🌿${ecoRating}`;
    if (viewMode === 'expert' && contributor !== 'unknown') label += `\n@${contributor.split(' ')[0]}`;
    if (viewMode === 'zombie' && isZombie) label = `🧟 ${label}`;
    if (viewMode === 'design' && hasDesignViolation) label = `⚖️ ${label}`;
    if (viewMode === 'privacy' && hasPii) label = `${hasLeakingPii ? '🚨' : '🔒'} ${label}`;

    fileNodes.push({
      id: `file::${n.id}`,
      position: { x, y },
      data: { label, astNode: n },
      style: {
        background: bgColor,
        border: `1.5px solid ${borderColor}`,
        color: "hsl(var(--foreground))",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 10,
        padding: "6px 12px",
        borderRadius: 4,
        minWidth: 100,
        boxShadow: `0 0 ${4 + heat * 2}px ${glowColor}`,
        transition: "all 0.4s ease",
        zIndex: Math.round(heat * 10),
        opacity,
        whiteSpace: 'pre',
      },
    });
  });

  // --- Edges between files (internal imports) ---
  const addedEdges = new Set<string>();
  for (const n of astNodes) {
    for (const dep of n.dependencies) {
      const target = findResolvedNode(n.file_path, dep);
      if (target) {
        const edgeId = `e::${n.id}->${target.id}`;
        if (addedEdges.has(edgeId)) continue;
        addedEdges.add(edgeId);
        edges.push({
          id: edgeId,
          source: `file::${n.id}`,
          target: `file::${target.id}`,
          animated: n.threats.length > 0,
          style: { stroke: "#06b6d4", strokeWidth: 1.5, opacity: 0.8 },
          markerEnd: { type: MarkerType.ArrowClosed, color: "#06b6d4" },
        });
      } else if (!dep.startsWith(".")) {
        const key = dep.split("/")[0];
        const isExternal = !key.startsWith("@") || key.includes("/");
        depMap.set(key, { count: (depMap.get(key)?.count ?? 0) + 1, isExternal });
      }
    }
  }

  // --- Top external deps ---
  const topDeps = [...depMap.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 15);
  const depNodes: Node[] = topDeps.map(([name], i) => {
    const angle = (i / Math.max(1, topDeps.length)) * Math.PI * 2;
    const r = 100 + Math.sqrt(N + 1) * 70 + 200;
    return {
      id: `dep::${name}`,
      position: { x: Math.cos(angle) * r, y: Math.sin(angle) * r },
      data: { label: `📦 ${name}` },
      style: {
        background: "hsl(var(--secondary) / 0.1)",
        border: "1px dashed hsl(var(--secondary) / 0.5)",
        color: "hsl(var(--foreground))",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 10,
        padding: "5px 12px",
        borderRadius: 999,
        boxShadow: "0 0 10px hsl(var(--secondary) / 0.2)",
        opacity: viewMode === 'default' ? 1 : 0.4,
      },
    };
  });

  for (const n of astNodes) {
    for (const dep of n.dependencies) {
      const key = dep.split("/")[0];
      if (depMap.has(key) && topDeps.some(([k]) => k === key)) {
        edges.push({
          id: `de::${n.id}->${key}`,
          source: `file::${n.id}`,
          target: `dep::${key}`,
          style: { stroke: "hsl(var(--secondary) / 0.2)", strokeDasharray: "4 4", strokeWidth: 1 },
        });
      }
    }
  }

  // --- FEATURE 1: Hacker's Path Attack Vector Tracing ---
  const entryNodes = astNodes.filter(n => n.is_entry);
  const attackEdgeIds = new Set<string>();

  const traceAttack = (current: AstNode, path: string[] = [], visited = new Set<string>()) => {
    if (visited.has(current.id)) return;
    visited.add(current.id);
    for (const dep of current.dependencies) {
      const target = findResolvedNode(current.file_path, dep);
      if (target) {
        const edgeId = `e::${current.id}->${target.id}`;
        if (target.threats.length > 0 || attackEdgeIds.has(edgeId)) {
          path.forEach(id => attackEdgeIds.add(id));
          attackEdgeIds.add(edgeId);
        }
        traceAttack(target, [...path, edgeId], new Set(visited));
      }
    }
  };
  entryNodes.forEach(entry => traceAttack(entry));

  // Apply mode-specific edge styling
  edges.forEach(edge => {
    if (viewMode === 'hack' && attackEdgeIds.has(edge.id)) {
      edge.animated = true;
      edge.style = {
        stroke: "hsl(var(--destructive))",
        strokeWidth: 3,
        filter: "drop-shadow(0 0 10px hsl(var(--destructive)))",
        opacity: 1,
      };
      edge.markerEnd = { type: MarkerType.ArrowClosed, color: "hsl(var(--destructive))" };
    } else if (viewMode === 'hack') {
      // Dim non-attack edges in hack mode
      edge.style = { ...edge.style, opacity: 0.1 };
    } else if (viewMode !== 'default' && !attackEdgeIds.has(edge.id)) {
      edge.style = { ...edge.style, opacity: 0.15 };
    }
  });

  return { nodes: [...fileNodes, ...depNodes], edges };
}

// --- Legend Component ---
const Legend = ({ viewMode }: { viewMode: ViewMode }) => {
  const legends: Record<ViewMode, { color: string; label: string; desc: string }[]> = {
    default: [
      { color: 'hsl(var(--destructive))', label: 'High Risk File', desc: 'High heat + active vulnerabilities' },
      { color: 'hsl(35,90%,55%)', label: 'Medium Risk File', desc: 'Medium complexity or warnings' },
      { color: 'hsl(var(--secondary))', label: 'App Entry File', desc: 'Application entry node' },
      { color: 'hsl(var(--primary))', label: 'Clean File', desc: 'No detected threats' },
      { color: '#06b6d4', label: 'File Connection', desc: 'Internal dependency link' },
      { color: 'hsl(var(--destructive))', label: "Hacker's Path", desc: 'Entry → vulnerability chain' },
    ],
    hack: [
      { color: 'hsl(var(--destructive))', label: 'Attack Route', desc: "Animated red = hacker's path" },
      { color: 'hsl(var(--secondary))', label: 'App Entry File', desc: 'Where the attacker enters' },
      { color: '#6b7280', label: 'Safe File', desc: 'Not on attack path' },
    ],
    privacy: [
      { color: '#22d3ee', label: 'Data Leak 🚨', desc: 'Personal data going to logs/external' },
      { color: '#06b6d4', label: 'Personal Data Found', desc: 'Sensitive data handled here' },
      { color: '#374151', label: 'No Personal Data', desc: 'This file is safe' },
    ],
    performance: [
      { color: '#f97316', label: 'Very Slow Code', desc: 'Score > 6 — nested loops or blocking calls' },
      { color: '#eab308', label: 'Could Be Faster', desc: 'Score 3–6 — worth optimising' },
      { color: '#6b7280', label: 'Fast Code', desc: 'Score < 3 — good performance' },
    ],
    eco: [
      { color: '#16a34a', label: 'Eco-Friendly', desc: 'Low energy consumption' },
      { color: '#4d7c0f', label: 'Moderate', desc: 'Average carbon footprint' },
      { color: '#14532d', label: 'Energy Intensive', desc: 'High carbon — needs refactor' },
    ],
    zombie: [
      { color: '#6b7280', label: 'Unused File 🧟', desc: 'Nothing imports this — safe to delete' },
      { color: '#374151', label: 'In Use', desc: 'Actively used by other files' },
    ],
    expert: [
      { color: '#8b5cf6', label: 'Contributor 1', desc: 'Primary section owner' },
      { color: '#06b6d4', label: 'Contributor 2', desc: 'Section owner' },
      { color: '#f59e0b', label: 'Contributor 3', desc: 'Section owner' },
      { color: '#ec4899', label: 'Contributor 4+', desc: 'Other owners' },
      { color: '#6b7280', label: 'Unknown', desc: 'No git history' },
    ],
    design: [
      { color: '#a855f7', label: 'Wrong Folder ⚖️', desc: 'File placed in wrong directory' },
      { color: '#374151', label: 'Correct Location', desc: 'Follows folder structure rules' },
    ],
  };

  const items = legends[viewMode] ?? legends.default;
  return (
    <div className="absolute bottom-4 left-5 z-10 bg-background/70 backdrop-blur-md border border-primary/20 rounded-xl p-3 text-[9px] font-mono max-w-[220px]">
      <div className="font-black uppercase tracking-widest text-primary/80 mb-2 border-b border-primary/10 pb-1.5">
        Legend · {viewMode === 'default' ? 'Security Overview' : viewMode === 'hack' ? 'Attack Path' : viewMode === 'privacy' ? 'Privacy / Data' : viewMode === 'performance' ? 'Speed Issues' : viewMode === 'eco' ? 'Energy Use' : viewMode === 'zombie' ? 'Dead Code' : viewMode === 'expert' ? 'Code Owners' : 'Folder Structure'}
      </div>
      <div className="space-y-1.5">
        {items.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/10" style={{ background: item.color, boxShadow: `0 0 4px ${item.color}` }} />
            <div>
              <span className="font-bold text-foreground/90">{item.label}</span>
              <span className="text-muted-foreground block opacity-60">{item.desc}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const GraphCanvas = ({ nodes: astNodes, onSelect, viewMode = 'default' }: Props) => {
  const { nodes, edges } = useMemo(() => buildGraph(astNodes, viewMode), [astNodes, viewMode]);
  const [buriedZombies, setBuriedZombies] = useState<Set<string>>(new Set());

  const onNodeClick = useCallback((_e: any, node: Node) => {
    const astNode = node.data?.astNode as AstNode;
    if (!astNode) return;
    // Feature 8: Zombie Hunter - bury on click in zombie mode
    if (viewMode === 'zombie' && astNode.is_zombie) {
      setBuriedZombies(prev => new Set([...prev, `file::${astNode.id}`]));
      return;
    }
    onSelect(astNode);
  }, [onSelect, viewMode]);

  // Filter out buried zombies
  const visibleNodes = useMemo(() =>
    nodes.filter(n => !buriedZombies.has(n.id)),
    [nodes, buriedZombies]
  );

  return (
    <div className="w-full h-full relative">
      <ReactFlow
        nodes={visibleNodes}
        edges={edges}
        onNodeClick={onNodeClick}
        fitView
        minZoom={0.05}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
      >
        <Background color={
          viewMode === 'hack' ? "rgba(255,0,0,0.08)" :
          viewMode === 'privacy' ? "rgba(6,182,212,0.06)" :
          viewMode === 'eco' ? "rgba(0,160,0,0.06)" :
          "hsl(var(--primary) / 0.2)"
        } gap={24} size={1} />
        <Controls className="!bg-card/80 !border-primary/20 backdrop-blur-md [&>button]:!bg-transparent [&>button]:!border-primary/10 [&>button]:!text-primary" />
        <MiniMap
          className="!bg-card/40 !border-primary/10 backdrop-blur-md"
          nodeColor={(n) => {
            if (n.id.startsWith("dep::")) return "hsl(var(--secondary))";
            const ast = n.data?.astNode as AstNode;
            if (viewMode === 'zombie' && ast?.is_zombie) return '#6b7280';
            if (viewMode === 'privacy' && (ast?.pii_findings?.length ?? 0) > 0) return '#06b6d4';
            if (viewMode === 'performance') return (ast?.performance_score ?? 0) > 3 ? '#f97316' : '#374151';
            if (viewMode === 'eco') return `rgb(0,${Math.round((ast?.eco_data?.ecoRating ?? 50) * 1.28)},0)`;
            if (viewMode === 'design' && (ast?.design_violations?.length ?? 0) > 0) return '#a855f7';
            if (ast?.threats.length > 0) return "hsl(var(--destructive))";
            return "hsl(var(--primary))";
          }}
          maskColor="rgba(0, 0, 0, 0.4)"
        />
      </ReactFlow>
      <Legend viewMode={viewMode} />
      {viewMode === 'zombie' && buriedZombies.size > 0 && (
        <div className="absolute top-4 right-5 z-10 bg-gray-900/80 border border-gray-500/40 rounded-lg px-3 py-2 text-[10px] font-mono text-gray-400">
          🪦 {buriedZombies.size} unused file{buriedZombies.size > 1 ? 's' : ''} removed
          <button className="ml-2 opacity-60 hover:opacity-100" onClick={() => setBuriedZombies(new Set())}>↩ Undo</button>
        </div>
      )}
    </div>
  );
};

export default GraphCanvas;
