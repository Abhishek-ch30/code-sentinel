import { useMemo, useCallback } from "react";
import ReactFlow, { Background, Controls, MiniMap, Node, Edge, MarkerType } from "reactflow";
import type { AstNode } from "./Dashboard";

interface Props {
  nodes: AstNode[];
  onSelect: (n: AstNode) => void;
}

// Layout: place file nodes in a circle, dependency nodes on outer ring
function buildGraph(astNodes: AstNode[]) {
  const fileNodes: Node[] = [];
  const edges: Edge[] = [];
  const depMap = new Map<string, { count: number; isExternal: boolean }>();

  // Build path -> id lookup (resolve relative imports)
  const pathLookup = new Map<string, AstNode>();
  for (const n of astNodes) pathLookup.set(n.file_path, n);

  const findResolvedNode = (fromPath: string, importPath: string): AstNode | null => {
    // Normalize clean paths for matching
    const clean = (p: string) => p.toLowerCase().replace(/^[./]+/, "").replace(/\\/g, "/");
    const targetClean = clean(importPath);

    // 1. Try exact or normalized match
    for (const [path, node] of pathLookup.entries()) {
      if (clean(path) === targetClean || clean(path).endsWith(targetClean)) {
        return node;
      }
    }

    // 2. Aggressive Basename Fallback (Restore the connections)
    const targetBase = targetClean.split("/").pop();
    if (targetBase) {
      for (const [path, node] of pathLookup.entries()) {
        const pathBase = clean(path).split("/").pop();
        if (pathBase === targetBase || pathBase?.startsWith(targetBase + ".")) {
          return node;
        }
      }
    }

    // 3. Try with extensions
    const exts = [".ts", ".tsx", ".js", ".jsx", ".py", ".java", ".cs", ".go"];
    for (const ext of exts) {
      for (const [path, node] of pathLookup.entries()) {
        if (clean(path) === targetClean + ext || clean(path).endsWith(targetClean + ext)) {
          return node;
        }
      }
    }
    
    return null;
  };

  // Place files on a fibonacci-ish spiral
  const N = astNodes.length;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  astNodes.forEach((n, i) => {
    const r = 60 + Math.sqrt(i + 1) * 65;
    const theta = i * goldenAngle;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * r;

    // HEATMAP LOGIC: Based on complexity and threats (Inspired by 'emerge')
    // Heat = (Complexity / 10) + (Threats * 2)
    const heat = Math.min(10, (n.complexity / 5) + (n.threats.length * 2.5));
    const hasThreats = n.threats.length > 0;
    const isEntry = n.is_entry;

    // Pick a chromatic color based on heat
    let borderColor = "hsl(var(--primary))";
    let glowColor = "hsl(var(--primary) / 0.3)";
    let bgColor = "hsl(var(--primary) / 0.08)";
    
    if (heat > 7) {
      borderColor = "hsl(var(--destructive))";
      glowColor = "hsl(var(--destructive) / 0.7)";
      bgColor = "hsl(var(--destructive) / 0.15)";
    } else if (heat > 4) {
      borderColor = "hsl(var(--warning-glow))"; // Custom class or warning
      borderColor = "hsl(35, 90%, 55%)"; // Orange-ish
      glowColor = "rgba(255, 140, 0, 0.5)";
      bgColor = "rgba(255, 140, 0, 0.1)";
    } else if (isEntry) {
      borderColor = "hsl(var(--secondary))";
      glowColor = "hsl(var(--secondary) / 0.6)";
      bgColor = "hsl(var(--secondary) / 0.1)";
    }

    fileNodes.push({
      id: `file::${n.id}`,
      position: { x, y },
      data: { label: n.file_path.split("/").pop(), astNode: n },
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
        transition: "all 0.3s ease",
        zIndex: Math.round(heat * 10),
      },
    });
  });

  // Edges between files (internal imports)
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
          style: { 
            stroke: "#06b6d4", 
            strokeWidth: 1.5,
            opacity: 0.8
          },
          markerEnd: { type: MarkerType.ArrowClosed, color: "#06b6d4" },
        });
      } else if (!dep.startsWith(".")) {
        const key = dep.split("/")[0];
        const isExternal = !key.startsWith("@") || key.includes("/");
        depMap.set(key, { count: (depMap.get(key)?.count ?? 0) + 1, isExternal });
      }
    }
  }

  // Top external deps
  const topDeps = [...depMap.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 15);

  const depNodes: Node[] = topDeps.map(([name, meta], i) => {
    const angle = (i / Math.max(1, topDeps.length)) * Math.PI * 2;
    const r = 100 + Math.sqrt(N + 1) * 70 + 200;
    return {
      id: `dep::${name}`,
      position: { x: Math.cos(angle) * r, y: Math.sin(angle) * r },
      data: { label: `📦 ${name}` },
      style: {
        background: "hsl(var(--secondary) / 0.1)",
        border: "1.px dashed hsl(var(--secondary) / 0.5)",
        color: "hsl(var(--foreground))",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 10,
        padding: "5px 12px",
        borderRadius: 999,
        boxShadow: "0 0 10px hsl(var(--secondary) / 0.2)",
      },
    };
  });

  // connect files to dep nodes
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

  // --- ATTACK VECTOR TRACING (NEW) ---
  // Trace paths from Entry Points to Threats
  const entryNodes = astNodes.filter(n => n.is_entry);
  const threatNodes = astNodes.filter(n => n.threats.length > 0);
  const attackEdges = new Set<string>();

  const traceAttack = (current: AstNode, path: string[] = [], visited = new Set<string>()) => {
    if (visited.has(current.id)) return;
    visited.add(current.id);

    for (const dep of current.dependencies) {
      const target = findResolvedNode(current.file_path, dep);
      if (target) {
        const edgeId = `e::${current.id}->${target.id}`;
        if (target.threats.length > 0 || attackEdges.has(edgeId)) {
          // This edge is part of an attack path!
          path.forEach(id => attackEdges.add(id));
          attackEdges.add(edgeId);
        }
        traceAttack(target, [...path, edgeId], new Set(visited));
      }
    }
  };

  entryNodes.forEach(entry => traceAttack(entry));

  // Final Edge Pass to Apply Attack Styling
  edges.forEach(edge => {
    if (attackEdges.has(edge.id)) {
      edge.animated = true;
      edge.style = { 
        stroke: "hsl(var(--destructive))", 
        strokeWidth: 3, 
        filter: "drop-shadow(0 0 8px hsl(var(--destructive)))",
        opacity: 1 
      };
      edge.markerEnd = { type: MarkerType.ArrowClosed, color: "hsl(var(--destructive))" };
    }
  });

  return { nodes: [...fileNodes, ...depNodes], edges };
}

const GraphCanvas = ({ nodes: astNodes, onSelect }: Props) => {
  const { nodes, edges } = useMemo(() => buildGraph(astNodes), [astNodes]);

  const onNodeClick = useCallback((_e: any, node: Node) => {
    if (node.data?.astNode) onSelect(node.data.astNode as AstNode);
  }, [onSelect]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodeClick={onNodeClick}
      fitView
      minZoom={0.05}
      maxZoom={1.5}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="hsl(var(--primary) / 0.2)" gap={24} size={1} />
      <Controls className="!bg-card/80 !border-primary/20 backdrop-blur-md [&>button]:!bg-transparent [&>button]:!border-primary/10 [&>button]:!text-primary" />
      <MiniMap
        className="!bg-card/40 !border-primary/10 backdrop-blur-md"
        nodeColor={(n) => {
          if (n.id.startsWith("dep::")) return "hsl(var(--secondary))";
          const ast = n.data?.astNode as AstNode;
          if (ast?.threats.length > 0) return "hsl(var(--destructive))";
          return "hsl(var(--primary))";
        }}
        maskColor="rgba(0, 0, 0, 0.4)"
      />
    </ReactFlow>
  );
};

export default GraphCanvas;

