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
    if (!importPath.startsWith(".")) return null;
    const baseDir = fromPath.split("/").slice(0, -1).join("/");
    const segments = importPath.split("/");
    const stack = baseDir ? baseDir.split("/") : [];
    for (const s of segments) {
      if (s === "..") stack.pop();
      else if (s === "." || s === "") continue;
      else stack.push(s);
    }
    const candidate = stack.join("/");
    const exts = ["", ".ts", ".tsx", ".js", ".jsx", ".py", "/index.ts", "/index.tsx", "/index.js", "/__init__.py"];
    for (const ext of exts) {
      const p = candidate + ext;
      if (pathLookup.has(p)) return pathLookup.get(p)!;
    }
    return null;
  };

  // Place files on a fibonacci-ish spiral
  const N = astNodes.length;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  astNodes.forEach((n, i) => {
    const r = 60 + Math.sqrt(i + 1) * 55;
    const theta = i * goldenAngle;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * r;

    const hasThreats = n.threats.length > 0;
    const isEntry = n.is_entry;

    fileNodes.push({
      id: `file::${n.id}`,
      position: { x, y },
      data: { label: n.file_path.split("/").pop(), astNode: n },
      style: {
        background: hasThreats
          ? "hsl(var(--destructive) / 0.15)"
          : isEntry
            ? "hsl(var(--node-entry) / 0.15)"
            : "hsl(var(--node-file) / 0.12)",
        border: `1.5px solid hsl(var(--${
          hasThreats ? "destructive" : isEntry ? "node-entry" : "primary"
        }))`,
        color: "hsl(var(--foreground))",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 10,
        padding: "6px 10px",
        borderRadius: 4,
        minWidth: 90,
        boxShadow: hasThreats
          ? "0 0 14px hsl(var(--destructive) / 0.6)"
          : isEntry
            ? "0 0 14px hsl(var(--node-entry) / 0.5)"
            : "0 0 8px hsl(var(--primary) / 0.25)",
      },
    });
  });

  // Edges between files (internal imports)
  for (const n of astNodes) {
    for (const dep of n.dependencies) {
      const target = findResolvedNode(n.file_path, dep);
      if (target) {
        edges.push({
          id: `e::${n.id}->${target.id}`,
          source: `file::${n.id}`,
          target: `file::${target.id}`,
          animated: false,
          style: { stroke: "hsl(var(--primary) / 0.45)", strokeWidth: 1 },
          markerEnd: { type: MarkerType.ArrowClosed, color: "hsl(var(--primary))" },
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
    .slice(0, 12);

  const depNodes: Node[] = topDeps.map(([name, meta], i) => {
    const angle = (i / Math.max(1, topDeps.length)) * Math.PI * 2;
    const r = 60 + Math.sqrt(N + 1) * 55 + 180;
    return {
      id: `dep::${name}`,
      position: { x: Math.cos(angle) * r, y: Math.sin(angle) * r },
      data: { label: `📦 ${name}` },
      style: {
        background: "hsl(var(--node-dependency) / 0.15)",
        border: "1.5px dashed hsl(var(--node-dependency))",
        color: "hsl(var(--foreground))",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 10,
        padding: "5px 9px",
        borderRadius: 999,
        boxShadow: "0 0 10px hsl(var(--node-dependency) / 0.3)",
      },
    };
  });

  // Connect files to dep nodes
  for (const n of astNodes) {
    for (const dep of n.dependencies) {
      const key = dep.split("/")[0];
      if (depMap.has(key) && topDeps.some(([k]) => k === key)) {
        edges.push({
          id: `de::${n.id}->${key}`,
          source: `file::${n.id}`,
          target: `dep::${key}`,
          style: { stroke: "hsl(var(--node-dependency) / 0.3)", strokeDasharray: "4 4", strokeWidth: 1 },
        });
      }
    }
  }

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
      minZoom={0.1}
      maxZoom={2}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="hsl(var(--primary) / 0.15)" gap={20} size={1} />
      <Controls className="!bg-card !border-border [&>button]:!bg-card [&>button]:!border-border [&>button]:!text-foreground" />
      <MiniMap
        className="!bg-card !border-border"
        nodeColor={(n) => (n.id.startsWith("dep::") ? "hsl(var(--node-dependency))" : "hsl(var(--primary))")}
        maskColor="hsl(var(--background) / 0.6)"
      />
    </ReactFlow>
  );
};

export default GraphCanvas;
