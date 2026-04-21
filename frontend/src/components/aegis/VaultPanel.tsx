import { X, KeyRound, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { VaultEntry } from "./Dashboard";

interface Props {
  entries: VaultEntry[];
  onClose: () => void;
}

const VaultPanel = ({ entries, onClose }: Props) => {
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "code-sentinel-secrets-report.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-background/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-card border-l border-destructive/40 shadow-panel animate-slide-in-right flex flex-col">
        <header className="flex items-center justify-between p-4 border-b border-border bg-destructive/5">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-destructive" />
            <div>
              <div className="font-display uppercase tracking-widest text-destructive">Secrets Found</div>
              <div className="font-mono text-xs text-muted-foreground">{entries.length} secrets detected · Encrypted for safety</div>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="w-4 h-4" /></Button>
        </header>

        <div className="p-3 border-b border-border flex justify-end">
          <Button variant="outline" size="sm" onClick={exportJson} disabled={!entries.length} className="font-mono text-xs">
            Export JSON Report
          </Button>
        </div>

        <ScrollArea className="flex-1">
          <div className="p-4 space-y-2">
            {entries.length === 0 && (
              <div className="text-center py-12 text-muted-foreground font-mono text-sm">
                <Lock className="w-8 h-8 mx-auto mb-2 text-secondary" />
                No secrets found. This repository looks clean.
              </div>
            )}
            {entries.map(e => (
              <div key={e.id} className="border border-destructive/30 bg-destructive/5 rounded p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-xs font-bold text-destructive">{e.secret_type}</span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    {e.severity}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-muted-foreground truncate">{e.file_path}:{e.line_number}</div>
                <div className="mt-2 flex items-center gap-2">
                  <Lock className="w-3 h-3 text-secondary" />
                  <code className="font-mono text-[11px] text-secondary">{e.placeholder_id}</code>
                  <span className="text-[10px] text-muted-foreground">→ safely encrypted</span>
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
};

export default VaultPanel;
