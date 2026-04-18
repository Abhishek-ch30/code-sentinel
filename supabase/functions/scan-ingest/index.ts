// Aegis Necromancer — Scan ingest
// Fetches GitHub repo via Contents API, runs secret sweep + AST analysis,
// encrypts secrets, persists everything to Supabase.

import { createClient } from "jsr:@supabase/supabase-js@2";
import * as parser from "https://esm.sh/@babel/parser@7.24.0";
// @ts-ignore deep import default
import _traverse from "https://esm.sh/@babel/traverse@7.24.0";
const traverse = (_traverse as any).default ?? _traverse;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_FILES = 150;
const MAX_FILE_BYTES = 200_000;
const ALLOWED_EXT = new Set([
  "js", "jsx", "ts", "tsx", "mjs", "cjs", "py",
]);
const ENTRY_HINTS = ["index", "main", "app", "server", "__init__", "__main__"];

// ---------- Crypto helpers ----------
async function getKey(): Promise<CryptoKey> {
  const secret = Deno.env.get("VAULT_ENC_KEY") ?? "aegis-default-key-change-me-please";
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(secret));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt"]);
}

async function encryptValue(plain: string): Promise<{ enc: string; iv: string }> {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain));
  return { enc: btoa(String.fromCharCode(...new Uint8Array(ct))), iv: btoa(String.fromCharCode(...iv)) };
}

// ---------- Secret detection ----------
const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: "AWS Access Key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "AWS Secret Key", re: /\b(?:aws_secret|aws_secret_access_key)\s*[:=]\s*['"]([A-Za-z0-9/+=]{40})['"]/gi },
  { name: "Stripe Live Key", re: /\bsk_live_[0-9a-zA-Z]{24,}\b/g },
  { name: "Stripe Test Key", re: /\bsk_test_[0-9a-zA-Z]{24,}\b/g },
  { name: "GitHub Token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { name: "Slack Token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: "Google API Key", re: /\bAIza[0-9A-Za-z\-_]{35}\b/g },
  { name: "OpenAI Key", re: /\bsk-[A-Za-z0-9]{32,}\b/g },
  { name: "Private Key Block", re: /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g },
  { name: "JWT", re: /\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/g },
  { name: "Generic Password Assignment", re: /\b(?:password|passwd|pwd|secret|api[_-]?key|token)\s*[:=]\s*['"]([^'"\s]{8,})['"]/gi },
];

function shannonEntropy(s: string): number {
  if (!s.length) return 0;
  const freq: Record<string, number> = {};
  for (const c of s) freq[c] = (freq[c] || 0) + 1;
  let h = 0;
  for (const k in freq) {
    const p = freq[k] / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

// Find high-entropy strings inside string literals
const STRING_LITERAL_RE = /['"`]([^'"`\n]{20,120})['"`]/g;

interface FoundSecret { type: string; value: string; line: number; }

function findSecrets(content: string): FoundSecret[] {
  const found: FoundSecret[] = [];
  const seen = new Set<string>();
  const getLine = (idx: number) => content.slice(0, idx).split("\n").length;

  for (const { name, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const val = m[1] ?? m[0];
      if (seen.has(val)) continue;
      seen.add(val);
      found.push({ type: name, value: val, line: getLine(m.index) });
    }
  }

  // Entropy-based catch-all
  STRING_LITERAL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = STRING_LITERAL_RE.exec(content)) !== null) {
    const val = m[1];
    if (seen.has(val)) continue;
    if (/^[a-z\s\-_/.,:;!?()]+$/i.test(val)) continue; // plain words
    if (!/[A-Z]/.test(val) || !/[0-9]/.test(val)) continue; // need mixed
    const entropy = shannonEntropy(val);
    if (entropy > 4.5) {
      seen.add(val);
      found.push({ type: "High-Entropy String", value: val, line: getLine(m.index) });
    }
  }

  return found;
}

// ---------- Threat detection ----------
const THREAT_PATTERNS: { name: string; severity: string; re: RegExp; fix: string }[] = [
  { name: "eval() usage", severity: "critical", re: /\beval\s*\(/g, fix: "Avoid eval(). Use JSON.parse or a safe sandbox." },
  { name: "Function() constructor", severity: "high", re: /\bnew\s+Function\s*\(/g, fix: "Refactor to a static function." },
  { name: "exec/system call", severity: "critical", re: /\b(?:child_process|os\.system|subprocess\.call|os\.popen|exec\()\b/g, fix: "Validate inputs and use parameterized APIs." },
  { name: "Insecure crypto (MD5)", severity: "medium", re: /\b(?:md5|MD5)\s*\(/g, fix: "Use SHA-256 or stronger." },
  { name: "Insecure crypto (SHA1)", severity: "medium", re: /\bsha1\s*\(/gi, fix: "Use SHA-256 or stronger." },
  { name: "Unsafe deserialization", severity: "high", re: /\b(?:pickle\.loads|yaml\.load\s*\([^,)]*\))\b/g, fix: "Use yaml.safe_load / signed deserialization." },
  { name: "innerHTML assignment", severity: "medium", re: /\.innerHTML\s*=/g, fix: "Use textContent or sanitize via DOMPurify." },
  { name: "Hardcoded localhost URL", severity: "low", re: /https?:\/\/(?:localhost|127\.0\.0\.1)/g, fix: "Move to environment variables." },
];

interface Threat { type: string; severity: string; line: number; snippet: string; fix: string; }

function findThreats(content: string): Threat[] {
  const out: Threat[] = [];
  const lines = content.split("\n");
  for (const t of THREAT_PATTERNS) {
    t.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = t.re.exec(content)) !== null) {
      const lineNo = content.slice(0, m.index).split("\n").length;
      out.push({
        type: t.name, severity: t.severity, line: lineNo,
        snippet: (lines[lineNo - 1] || "").trim().slice(0, 200), fix: t.fix,
      });
    }
  }
  return out;
}

// ---------- AST parsing ----------
interface FileAnalysis {
  path: string;
  language: string;
  loc: number;
  complexity: number;
  isEntry: boolean;
  sanitizedCode: string;
  dependencies: string[];
  functions: { name: string; line: number }[];
  threats: Threat[];
}

function analyzeJsTs(path: string, code: string): FileAnalysis {
  const language = /\.tsx?$/.test(path) ? "typescript" : "javascript";
  const loc = code.split("\n").length;
  const dependencies: string[] = [];
  const functions: { name: string; line: number }[] = [];
  let complexity = 1;

  try {
    const ast = parser.parse(code, {
      sourceType: "module",
      allowImportExportEverywhere: true,
      allowReturnOutsideFunction: true,
      errorRecovery: true,
      plugins: ["jsx", "typescript", "decorators-legacy", "classProperties", "topLevelAwait"],
    });

    traverse(ast, {
      ImportDeclaration(p: any) { dependencies.push(p.node.source.value); },
      CallExpression(p: any) {
        const c = p.node.callee;
        if (c?.name === "require" && p.node.arguments[0]?.type === "StringLiteral") {
          dependencies.push(p.node.arguments[0].value);
        }
      },
      FunctionDeclaration(p: any) {
        if (p.node.id?.name) functions.push({ name: p.node.id.name, line: p.node.loc?.start.line ?? 0 });
      },
      ArrowFunctionExpression(p: any) {
        const parent = p.parent;
        if (parent?.type === "VariableDeclarator" && parent.id?.name) {
          functions.push({ name: parent.id.name, line: p.node.loc?.start.line ?? 0 });
        }
      },
      ClassMethod(p: any) {
        if (p.node.key?.name) functions.push({ name: p.node.key.name, line: p.node.loc?.start.line ?? 0 });
      },
      IfStatement() { complexity++; },
      ConditionalExpression() { complexity++; },
      ForStatement() { complexity++; },
      WhileStatement() { complexity++; },
      DoWhileStatement() { complexity++; },
      SwitchCase() { complexity++; },
      LogicalExpression(p: any) { if (p.node.operator === "&&" || p.node.operator === "||") complexity++; },
      CatchClause() { complexity++; },
    });
  } catch (_e) {
    // Parse errors fallback to regex import scan
    const importRe = /(?:from\s+['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\))/g;
    let m: RegExpExecArray | null;
    while ((m = importRe.exec(code)) !== null) dependencies.push(m[1] ?? m[2]);
  }

  return {
    path, language, loc, complexity,
    isEntry: ENTRY_HINTS.some(h => path.toLowerCase().includes(h)),
    sanitizedCode: "", dependencies, functions, threats: [],
  };
}

function analyzePython(path: string, code: string): FileAnalysis {
  const loc = code.split("\n").length;
  const dependencies: string[] = [];
  const functions: { name: string; line: number }[] = [];
  let complexity = 1;

  const lines = code.split("\n");
  lines.forEach((line, i) => {
    let m: RegExpExecArray | null;
    if ((m = /^\s*from\s+([\w.]+)\s+import/.exec(line))) dependencies.push(m[1]);
    else if ((m = /^\s*import\s+([\w.]+)/.exec(line))) dependencies.push(m[1]);
    if ((m = /^\s*def\s+(\w+)\s*\(/.exec(line))) functions.push({ name: m[1], line: i + 1 });
    if ((m = /^\s*class\s+(\w+)/.exec(line))) functions.push({ name: m[1], line: i + 1 });
    if (/\b(if|elif|for|while|except|and|or)\b/.test(line)) complexity++;
  });

  return {
    path, language: "python", loc, complexity,
    isEntry: ENTRY_HINTS.some(h => path.toLowerCase().includes(h)),
    sanitizedCode: "", dependencies, functions, threats: [],
  };
}

// ---------- GitHub fetch ----------
function parseGithubUrl(url: string): { owner: string; repo: string } | null {
  const m = /github\.com[/:]([^/]+)\/([^/.\s]+)(?:\.git)?/.exec(url.trim());
  if (!m) return null;
  return { owner: m[1], repo: m[2].replace(/\.git$/, "") };
}

async function ghFetch(url: string): Promise<Response> {
  const headers: Record<string, string> = { "User-Agent": "AegisNecromancer", "Accept": "application/vnd.github+json" };
  const token = Deno.env.get("GITHUB_TOKEN");
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return fetch(url, { headers });
}

async function getDefaultBranch(owner: string, repo: string): Promise<string> {
  const r = await ghFetch(`https://api.github.com/repos/${owner}/${repo}`);
  if (!r.ok) throw new Error(`Repo not found or rate limited (${r.status})`);
  const j = await r.json();
  return j.default_branch ?? "main";
}

interface TreeEntry { path: string; type: string; sha: string; size?: number; }

async function getRepoTree(owner: string, repo: string, branch: string): Promise<TreeEntry[]> {
  const r = await ghFetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`);
  if (!r.ok) throw new Error(`Tree fetch failed (${r.status})`);
  const j = await r.json();
  return j.tree ?? [];
}

async function getFileContent(owner: string, repo: string, sha: string): Promise<string | null> {
  const r = await ghFetch(`https://api.github.com/repos/${owner}/${repo}/git/blobs/${sha}`);
  if (!r.ok) return null;
  const j = await r.json();
  if (j.encoding === "base64") {
    try { return atob(j.content.replace(/\n/g, "")); } catch { return null; }
  }
  return j.content ?? null;
}

function shouldScan(path: string): boolean {
  if (/(^|\/)(node_modules|dist|build|\.next|\.git|venv|__pycache__|coverage|\.cache)\//.test(path)) return false;
  if (/(^|\/)(package-lock\.json|yarn\.lock|bun\.lockb|poetry\.lock)$/.test(path)) return false;
  const ext = path.split(".").pop()?.toLowerCase();
  return !!ext && ALLOWED_EXT.has(ext);
}

// ---------- Main handler ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let scanId: string | null = null;
  try {
    const { repoUrl } = await req.json();
    const parsed = parseGithubUrl(repoUrl ?? "");
    if (!parsed) {
      return new Response(JSON.stringify({ error: "Invalid GitHub URL" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { owner, repo } = parsed;

    const { data: scan, error: insErr } = await supabase
      .from("scans")
      .insert({ repo_url: repoUrl, repo_name: `${owner}/${repo}`, status: "scanning" })
      .select().single();
    if (insErr) throw insErr;
    scanId = scan.id;

    const branch = await getDefaultBranch(owner, repo);
    const tree = await getRepoTree(owner, repo, branch);

    const candidates = tree
      .filter(e => e.type === "blob" && shouldScan(e.path) && (e.size ?? 0) < MAX_FILE_BYTES)
      .sort((a, b) => {
        // Prioritize src/ and entry-like files
        const score = (p: string) => (p.startsWith("src/") ? -10 : 0) + (ENTRY_HINTS.some(h => p.includes(h)) ? -5 : 0);
        return score(a.path) - score(b.path);
      })
      .slice(0, MAX_FILES);

    const analyses: FileAnalysis[] = [];
    const allSecrets: { filePath: string; line: number; type: string; placeholder: string; encrypted: string; iv: string }[] = [];

    let placeholderCounter = 0;

    // Fetch + analyze in batches of 8
    for (let i = 0; i < candidates.length; i += 8) {
      const batch = candidates.slice(i, i + 8);
      const results = await Promise.all(batch.map(async (entry) => {
        const content = await getFileContent(owner, repo, entry.sha);
        if (!content) return null;

        // Secret sweep
        const secrets = findSecrets(content);
        let sanitized = content;
        const fileSecrets: typeof allSecrets = [];
        for (const s of secrets) {
          const placeholder = `[REDACTED_${String(++placeholderCounter).padStart(3, "0")}]`;
          // Replace all occurrences
          sanitized = sanitized.split(s.value).join(placeholder);
          const { enc, iv } = await encryptValue(s.value);
          fileSecrets.push({ filePath: entry.path, line: s.line, type: s.type, placeholder, encrypted: enc, iv });
        }

        // AST analysis on sanitized code
        const ext = entry.path.split(".").pop()!.toLowerCase();
        const analysis = ext === "py"
          ? analyzePython(entry.path, sanitized)
          : analyzeJsTs(entry.path, sanitized);

        analysis.sanitizedCode = sanitized.slice(0, 50_000);
        analysis.threats = findThreats(sanitized);

        return { analysis, fileSecrets };
      }));

      for (const r of results) {
        if (!r) continue;
        analyses.push(r.analysis);
        allSecrets.push(...r.fileSecrets);
      }
    }

    // Persist AST nodes
    if (analyses.length) {
      const rows = analyses.map(a => ({
        scan_id: scanId,
        file_path: a.path,
        language: a.language,
        complexity: a.complexity,
        loc: a.loc,
        is_entry: a.isEntry,
        sanitized_code: a.sanitizedCode,
        dependencies: a.dependencies,
        functions: a.functions,
        threats: a.threats,
      }));
      // Insert in chunks of 50
      for (let i = 0; i < rows.length; i += 50) {
        const { error } = await supabase.from("ast_nodes").insert(rows.slice(i, i + 50));
        if (error) throw error;
      }
    }

    // Persist secrets
    if (allSecrets.length) {
      const secretRows = allSecrets.map(s => ({
        scan_id: scanId,
        file_path: s.filePath,
        line_number: s.line,
        secret_type: s.type,
        placeholder_id: s.placeholder,
        encrypted_value: s.encrypted,
        iv: s.iv,
        severity: s.type === "High-Entropy String" ? "medium" : "high",
      }));
      for (let i = 0; i < secretRows.length; i += 50) {
        const { error } = await supabase.from("secret_vault").insert(secretRows.slice(i, i + 50));
        if (error) throw error;
      }
    }

    // Compute totals + health score
    const totalComplexity = analyses.reduce((s, a) => s + a.complexity, 0);
    const totalThreats = analyses.reduce((s, a) => s + a.threats.length, 0);
    const totalSecrets = allSecrets.length;
    const totalFiles = analyses.length;

    const avgComplexity = totalFiles ? totalComplexity / totalFiles : 0;
    let health = 100;
    health -= Math.min(40, totalSecrets * 5);
    health -= Math.min(30, totalThreats * 3);
    health -= Math.min(20, Math.max(0, (avgComplexity - 5) * 2));
    health = Math.max(0, Math.round(health));

    await supabase.from("scans").update({
      status: "complete",
      health_score: health,
      total_files: totalFiles,
      total_complexity: totalComplexity,
      total_secrets: totalSecrets,
      total_threats: totalThreats,
    }).eq("id", scanId);

    return new Response(JSON.stringify({ scanId, totalFiles, totalSecrets, totalThreats, healthScore: health }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("scan-ingest error:", err);
    if (scanId) {
      await supabase.from("scans").update({ status: "failed", error: String((err as Error).message ?? err) }).eq("id", scanId);
    }
    return new Response(JSON.stringify({ error: String((err as Error).message ?? err), scanId }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
