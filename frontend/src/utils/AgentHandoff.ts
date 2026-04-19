export const exportAgentContext = (scan: any, nodes: any[], dossier: string | null) => {
  const context = {
    agent_protocol: "AEGIS_SOVEREIGN_CONTEXT_V1",
    metadata: {
      repo: scan.repo_name,
      health: scan.health_score,
      timestamp: new Date().toISOString(),
    },
    intelligence: {
      synthesis_prd: dossier || "Pending Oracle Synthesis",
      vulnerability_manifest: nodes.filter(n => n.threats.length > 0).map(n => ({
        file: n.file_path,
        threats: n.threats
      }))
    },
    graph_topology: nodes.map(n => ({
      id: n.file_path,
      deps: n.dependencies,
      complexity: n.complexity
    })),
    usage: "PROVIDE THIS JSON AS CONTEXT TO ANY LLM FOR INSTANT REPOSITORY MASTERY."
  };

  const blob = new Blob([JSON.stringify(context, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `AEGIS_AGENT_CONTEXT_${scan.repo_name.replace(/\//g, '_')}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
