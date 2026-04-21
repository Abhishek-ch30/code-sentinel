import { useState } from "react";
import { Loader2, ShieldAlert, Skull, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import Dashboard from "@/components/aegis/Dashboard";
import API_BASE_URL from "@/config";

const PHRASES = [
  "Downloading repository…",
  "Scanning for hardcoded secrets…",
  "Checking password strength…",
  "Reading code structure…",
  "Mapping function dependencies…",
  "Encrypting found secrets…",
  "Calculating complexity score…",
];

const Index = () => {
  const [url, setUrl] = useState("");
  const [scanning, setScanning] = useState(false);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [scanId, setScanId] = useState<string | null>(null);

  const startScan = async () => {
    if (!/github\.com\//.test(url)) {
      toast.error("Paste a public GitHub repo URL");
      return;
    }
    setScanning(true);
    setScanId(null);

    const interval = setInterval(() => {
      setPhraseIdx((i) => (i + 1) % PHRASES.length);
    }, 1800);

    try {
      const response = await fetch(`${API_BASE_URL}/api/scan-ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: url }),
      });
      
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || "Backend failed");
      }
      
      const data = await response.json();
      const id = data.scanId;
      setScanId(id);
      toast.success(`Scan complete — ${data.totalFiles ?? "many"} files analyzed`);
    } catch (err: any) {
      toast.error(err.message ?? "Scan failed");
    } finally {
      clearInterval(interval);
      setScanning(false);
    }
  };

  if (scanId) {
    return <Dashboard scanId={scanId} onReset={() => { setScanId(null); setUrl(""); }} />;
  }

  return (
    <main className="relative min-h-screen flex flex-col items-center justify-center px-6 py-16 overflow-hidden">
      {/* Decorative grid glow */}
      <div className="absolute inset-0 bg-gradient-radial pointer-events-none" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-primary/10 blur-[120px] rounded-full pointer-events-none" />

      <div className="relative w-full max-w-3xl space-y-10 animate-fade-in">
        {/* Brand */}
        <header className="text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-primary/40 bg-primary/5 backdrop-blur">
            <Skull className="w-4 h-4 text-primary" />
            <span className="font-mono text-xs uppercase tracking-[0.3em] text-primary/80">
              Zero-Trust Code Intelligence
            </span>
          </div>
          <h1 className="font-display text-5xl md:text-7xl font-black uppercase leading-none">
            <span className="block text-glow-primary">Aegis</span>
            <span className="block text-glow-secondary text-secondary">Necromancer</span>
          </h1>
          <p className="max-w-xl mx-auto text-muted-foreground text-base md:text-lg">
            Resurrect the architecture of any GitHub repository. Hunt secrets, map dependencies,
            and expose threats — locally, before AI ever sees your code.
          </p>
        </header>

        {/* Input */}
        <div className="panel p-2 flex flex-col sm:flex-row gap-2 relative overflow-hidden">
          {scanning && <div className="scan-line absolute inset-0" />}
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://github.com/owner/repository"
            disabled={scanning}
            className="flex-1 bg-transparent border-0 font-mono text-base focus-visible:ring-0 placeholder:text-muted-foreground/50"
            onKeyDown={(e) => e.key === "Enter" && !scanning && startScan()}
          />
          <Button
            onClick={startScan}
            disabled={scanning}
            size="lg"
            className="font-display uppercase tracking-wider bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow-primary"
          >
            {scanning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Analyzing…
              </>
            ) : (
              <>
                <Zap className="w-4 h-4 mr-2" />
                Analyze Repo
              </>
            )}
          </Button>
        </div>

        {scanning && (
          <div className="text-center font-mono text-sm text-primary/80 animate-flicker">
            <span className="inline-block w-2 h-2 rounded-full bg-primary mr-2 animate-pulse" />
            {PHRASES[phraseIdx]}
          </div>
        )}

        {/* Feature trio */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-6">
          {[
            { icon: ShieldAlert, color: "text-destructive", label: "Secret Finder", desc: "Finds and securely stores any exposed API keys, tokens or passwords." },
            { icon: Skull, color: "text-primary", label: "Code Map", desc: "Reads your code structure and maps how every file connects to every other." },
            { icon: Zap, color: "text-secondary", label: "Health Score", desc: "Rates your codebase health from 0 (critical issues) to 100 (healthy)." },
          ].map(({ icon: Icon, color, label, desc }) => (
            <div key={label} className="panel p-5 hover:border-primary/40 transition-cyber">
              <Icon className={`w-6 h-6 ${color} mb-3`} />
              <div className="font-display uppercase text-sm tracking-wider mb-1">{label}</div>
              <p className="text-xs text-muted-foreground leading-relaxed">{desc}</p>
            </div>
          ))}
        </section>

        <p className="text-center text-xs text-muted-foreground/60 font-mono">
          Try: <button onClick={() => setUrl("https://github.com/expressjs/express")} className="text-primary hover:underline">expressjs/express</button>
          {" · "}
          <button onClick={() => setUrl("https://github.com/sindresorhus/got")} className="text-primary hover:underline">sindresorhus/got</button>
        </p>
      </div>
    </main>
  );
};

export default Index;
