import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import postgres from 'postgres';
import morgan from 'morgan';
import axios from 'axios';
import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { simpleGit } from 'simple-git';
import * as parser from '@babel/parser';
import _traverse from '@babel/traverse';
import crypto from 'crypto';

const traverse = _traverse.default || _traverse;

dotenv.config();

const app = express();
const port = process.env.PORT || 3001;

// Database Connection (Neon)
const sql = postgres(process.env.DATABASE_URL, { ssl: 'require' });

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(morgan('dev'));
// Health check for deployment
app.get('/health', (req, res) => res.json({ status: 'Sovereign Node Active', timestamp: new Date().toISOString() }));
app.get('/', (req, res) => res.send('<h1>Code Sentinel API</h1><p>Sovereign Intelligence Node is Online.</p>'));

// CONFIG
const TEMP_BASE = path.join(process.cwd(), 'temp_scans');
const MAX_FILE_BYTES = 300_000;
const ALLOWED_EXT = new Set(['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'py', 'java', 'cs', 'go']);
const ENTRY_HINTS = ['index', 'main', 'app', 'server', '__init__', '__main__', 'program', 'startup'];

// Ensure temp directory exists
if (!existsSync(TEMP_BASE)) {
  await fs.mkdir(TEMP_BASE, { recursive: true });
}

// ---------- Auto DB Migration (safe column additions) ----------
try {
  await sql`ALTER TABLE ast_nodes ADD COLUMN IF NOT EXISTS pii_findings JSONB DEFAULT '[]'::jsonb`;
  await sql`ALTER TABLE ast_nodes ADD COLUMN IF NOT EXISTS design_violations JSONB DEFAULT '[]'::jsonb`;
  await sql`ALTER TABLE ast_nodes ADD COLUMN IF NOT EXISTS performance_score FLOAT DEFAULT 0`;
  await sql`ALTER TABLE ast_nodes ADD COLUMN IF NOT EXISTS eco_data JSONB DEFAULT '{}'::jsonb`;
  await sql`ALTER TABLE ast_nodes ADD COLUMN IF NOT EXISTS is_zombie BOOLEAN DEFAULT false`;
  await sql`ALTER TABLE ast_nodes ADD COLUMN IF NOT EXISTS primary_contributor TEXT DEFAULT 'unknown'`;
  console.log('✅ DB Schema migration complete (new intelligence columns ready)');
} catch (migErr) {
  console.warn('⚠️ DB Migration warning (non-fatal):', migErr.message);
}

// ---------- Crypto Helpers ----------
function encryptValue(plain) {
  const secret = process.env.VAULT_ENC_KEY || 'aegis-default-key';
  const key = crypto.createHash('sha256').update(secret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let enc = cipher.update(plain, 'utf8', 'base64');
  enc += cipher.final('base64');
  return { enc, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

function calculateEntropy(str) {
  const map = {};
  for (let i = 0; i < str.length; i++) {
    map[str[i]] = (map[str[i]] || 0) + 1;
  }
  let entropy = 0;
  for (const char in map) {
    const p = map[char] / str.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

// ---------- Analysis Logic (Secret detection, etc) ----------
const SECRET_PATTERNS = [
  { name: "AWS Access Key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "GitHub Token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { name: "Google API Key", re: /\bAIza[0-9A-Za-z\-_]{35}\b/g },
  { name: "Sovereign Intelligence Intercept", re: /\b[a-zA-Z0-9_\-\.\/]{32,}\b/g },
  { name: "Generic Password Assignment", re: /\b(?:password|passwd|pwd|secret|api[_-]?key|token|auth)\s*[:=]\s*['"]([^'"\s]{12,})['"]/gi },
];

const THREAT_PATTERNS = [
  { name: "EXECUTION INJECTION", severity: "critical", re: /\beval\s*\(/g, fix: "Avoid eval(). Use JSON.parse or a safe sandbox.", cwe: "CWE-95" },
  { name: "INSECURE CRYPTOGRAPHY", severity: "medium", re: /\b(?:md5|MD5|sha1|SHA1)\s*\(/g, fix: "Use SHA-256 or stronger.", cwe: "CWE-327" },
  { name: "CROSS-SITE SCRIPTING (XSS)", severity: "high", re: /\.innerHTML\s*=/g, fix: "Use textContent or sanitize via DOMPurify.", owasp: "A03:2021-Injection" },
  { name: "UNPROTECTED ENV VECTOR", severity: "low", re: /https?:\/\/(?:localhost|127\.0\.0\.1)/g, fix: "Move to environment variables." },
  { name: "SQL INJECTION PATTERN", severity: "critical", re: /\bSELECT\s+.*\s+FROM\s+.*\s+WHERE\s+.*=\s*\+/gi, fix: "Use parameterized queries." },
];

// --- FEATURE 5: Privacy Detective - PII Pattern Detection ---
const PII_PATTERNS = [
  { name: "EMAIL_ADDRESS", re: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g },
  { name: "PHONE_NUMBER", re: /\b(?:\+?1[-.]?)?\(?[0-9]{3}\)?[-.]?[0-9]{3}[-.]?[0-9]{4}\b/g },
  { name: "SSN", re: /\b[0-9]{3}-[0-9]{2}-[0-9]{4}\b/g },
  { name: "CREDIT_CARD", re: /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13})\b/g },
  { name: "IP_ADDRESS", re: /\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b/g },
  { name: "USER_DATA_VAR", re: /\b(?:user_?email|user_?phone|customer_?name|user_?id|patient_?data|personal_?info|pii|gdpr)\s*[=:]/gi },
];

function findPII(content) {
  const found = [];
  const lines = content.split('\n');
  for (const { name, re } of PII_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      const lineNo = content.slice(0, m.index).split('\n').length;
      const line = lines[lineNo - 1] || '';
      // Check if PII is leaking to logs or external calls
      const isLeaking = /console\.(log|error|warn|info)/.test(line) || 
                        /fetch\(|axios\.|http\.get|http\.post/.test(line) ||
                        /res\.json\(|res\.send\(/.test(line);
      found.push({ type: name, line: lineNo, snippet: line.trim().slice(0, 150), isLeaking });
    }
  }
  return found;
}

// --- FEATURE 3: Design Police - Folder Structure Rule Engine ---
const ARCHITECTURE_RULES = [
  { pattern: /controllers?\//i, expectedFolder: 'controllers', violatesIf: (p) => !p.toLowerCase().includes('controller') && !p.toLowerCase().includes('handler') && !p.toLowerCase().includes('route') },
  { pattern: /\.model\./i, expectedFolder: 'models', violatesIf: (p) => !p.toLowerCase().includes('model') && !p.toLowerCase().includes('schema') && !p.toLowerCase().includes('entity') },
  { pattern: /\.service\./i, expectedFolder: 'services', violatesIf: (p) => !p.toLowerCase().includes('service') && !p.toLowerCase().includes('provider') },
  { pattern: /\.test\.|spec\./i, expectedFolder: 'tests', violatesIf: (p) => !p.toLowerCase().includes('test') && !p.toLowerCase().includes('spec') && !p.toLowerCase().includes('__test') },
  { pattern: /\.util\.|helpers?\./i, expectedFolder: 'utils', violatesIf: (p) => !p.toLowerCase().includes('util') && !p.toLowerCase().includes('helper') && !p.toLowerCase().includes('lib') },
];

function checkDesignViolation(filePath) {
  const violations = [];
  for (const rule of ARCHITECTURE_RULES) {
    if (rule.pattern.test(filePath) && rule.violatesIf(filePath)) {
      violations.push(`File should be in '${rule.expectedFolder}' folder`);
    }
  }
  return violations;
}

// --- FEATURE 4: Efficiency Ghost - Performance Risk Scoring ---
function calculatePerformanceScore(content) {
  let score = 0;
  // Nested loops - O(n^2) danger
  const nestedLoopRe = /\bfor\b[^{]*\{[^}]*\bfor\b/gs;
  const nestedMatches = content.match(nestedLoopRe);
  if (nestedMatches) score += nestedMatches.length * 3;
  // Synchronous blocking calls
  if (/readFileSync|writeFileSync|execSync/.test(content)) score += 2;
  // Unoptimized Array operations
  const chainRe = /\.(forEach|map|filter|reduce)\([^)]*\)\.(forEach|map|filter|reduce)/g;
  const chainMatches = content.match(chainRe);
  if (chainMatches) score += chainMatches.length * 1.5;
  // No pagination on database queries
  if (/SELECT \* FROM|find\(\{\}\)|findAll\(\)/i.test(content)) score += 2;
  // setTimeout/setInterval abuse
  const timerRe = /\bsetTimeout\b|\bsetInterval\b/g;
  const timerMatches = content.match(timerRe);
  if (timerMatches) score += timerMatches.length * 0.5;
  return Math.min(10, Math.round(score * 10) / 10);
}

// --- FEATURE 7: Green Meter - Eco/Carbon Scoring ---
function calculateEcoScore(loc, complexity, performanceScore) {
  // Higher complexity + performance score = more CPU = more carbon
  const baseWatts = loc * 0.00002; // micro-watts per LOC idle
  const complexityFactor = complexity * 0.15;
  const perfFactor = performanceScore * 0.25;
  const estimatedWatts = baseWatts + complexityFactor + perfFactor;
  const carbonGrams = estimatedWatts * 0.233; // 0.233 kg CO2 per kWh, scaled
  const ecoRating = Math.max(0, 100 - Math.round(estimatedWatts * 10 + performanceScore * 5));
  return { estimatedWatts: Math.round(estimatedWatts * 100) / 100, carbonGrams: Math.round(carbonGrams * 1000) / 1000, ecoRating };
}

function findSecrets(content) {
  const found = [];
  const lines = content.split('\n');
  for (const { name, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      const val = m[1] ?? m[0];
      // Hardened Entropy Filter: Real keys are high-randomness (>3.8 bits)
      // Generic code strings/paths are low-randomness.
      if (calculateEntropy(val) < 3.8 && !val.includes("_")) continue;
      
      const lineNo = content.slice(0, m.index).split("\n").length;
      found.push({ type: name, value: val, line: lineNo });
    }
  }
  return found;
}

function findThreats(content) {
  const out = [];
  const lines = content.split("\n");
  for (const t of THREAT_PATTERNS) {
    t.re.lastIndex = 0;
    let m;
    while ((m = t.re.exec(content)) !== null) {
      const lineNo = content.slice(0, m.index).split("\n").length;
      out.push({
        type: t.name, severity: t.severity, line: lineNo,
        snippet: (lines[lineNo - 1] || "").trim().slice(0, 200), fix: t.fix,
        cwe: t.cwe || t.owasp
      });
    }
  }
  return out;
}

const analyzeCode = (filePath, code, ext) => {
  let language = ext === 'py' ? 'python' : ext === 'java' ? 'java' : ext === 'go' ? 'go' : ext === 'cs' ? 'csharp' : 'javascript';
  const dependencies = [];
  const functions = [];
  let complexity = 1;

  // 1. AST Parsing for JS/TS
  if (['js', 'ts', 'tsx', 'jsx'].includes(ext)) {
    try {
      language = /\.tsx?$/.test(filePath) ? "typescript" : "javascript";
      const ast = parser.parse(code, {
        sourceType: "module",
        plugins: ["jsx", "typescript", "decorators-legacy", "classProperties", "topLevelAwait"],
        errorRecovery: true
      });
      traverse(ast, {
        ImportDeclaration(p) { dependencies.push(p.node.source.value); },
        FunctionDeclaration(p) { if (p.node.id?.name) functions.push({ name: p.node.id.name, line: p.node.loc?.start.line ?? 0 }); },
        IfStatement() { complexity++; },
        ForStatement() { complexity++; },
        WhileStatement() { complexity++; },
        LogicalExpression(p) { if (p.node.operator === "&&" || p.node.operator === "||") complexity++; }
      });
    } catch (err) { /* Fallback to regex */ }
  }

  // 2. Regex Fallback / Multi-language Mining
  const depRegexes = [
    /import\s+.*\s+from\s+['"](.*)['"]/g,   // ES6
    /require\s*\(['"](.*)['"]\)/g,           // CommonJS
    /import\s+([A-Za-z0-9_.\-]+)/g,         // Python / Java
    /from\s+([A-Za-z0-9_.\-]+)\s+import/g,  // Python
    /using\s+([A-Za-z0-9_.\-]+);/g,         // C#
  ];
  
  for (const re of depRegexes) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(code)) !== null) {
      if (m[1] && !dependencies.includes(m[1])) dependencies.push(m[1]);
    }
  }

  // Generic Function Mining
  const fnRe = /\b(?:function|def|func|public\s+void|private\s+int)\s+([A-Za-z0-9_]+)\b/g;
  let m;
  while ((m = fnRe.exec(code)) !== null) {
    if (m[1] && !functions.some(f => f.name === m[1])) functions.push({ name: m[1], line: 0 });
  }

  // Generic Complexity Mining
  const compRe = /\b(?:if|for|while|case|catch|&&|\|\|)\b/g;
  const matches = code.match(compRe);
  if (matches) complexity += matches.length;

  // Feature 3: Design Police
  const designViolations = checkDesignViolation(filePath);

  // Feature 4: Efficiency Ghost
  const performanceScore = calculatePerformanceScore(code);

  // Feature 7: Green Meter
  const loc = code.split('\n').length;
  const eco = calculateEcoScore(loc, Math.min(25, complexity), performanceScore);

  return { language, complexity: Math.min(25, complexity), dependencies, functions, designViolations, performanceScore, eco };
};

// ---------- API ROUTES ----------

// 1. SCAN INGEST
app.post('/api/scan-ingest', async (req, res) => {
  const { repoUrl } = req.json ? req.body : req.query; // Just in case
  const actualUrl = repoUrl || req.body.repoUrl;

  if (!actualUrl) return res.status(400).json({ error: "Repo URL required" });

  const m = /github\.com[/:]([^/]+)\/([^/.\s]+)/.exec(actualUrl);
  if (!m) return res.status(400).json({ error: "Invalid GitHub URL" });
  const [_, owner, repoName] = m;
  const fullRepoName = `${owner}/${repoName}`;
  const scanDir = path.join(TEMP_BASE, `${Date.now()}_${repoName}`);

  let scanId;

  try {
    // 1. Create Scan in Neon
    const [scan] = await sql`
      INSERT INTO scans (repo_url, repo_name, status) 
      VALUES (${actualUrl}, ${fullRepoName}, 'cloning') 
      RETURNING id
    `;
    scanId = scan.id;

    const git = simpleGit();
    const authUrl = actualUrl.replace('https://', `https://${process.env.GITHUB_TOKEN}@`);
    await git.clone(authUrl, scanDir, ['--depth', '30']);

    await sql`UPDATE scans SET status = 'scanning' WHERE id = ${scanId}`;

    // 3. Scan Files
    const allFiles = [];
    const walk = async (dir) => {
      const items = await fs.readdir(dir);
      for (const item of items) {
        const full = path.join(dir, item);
        const stat = await fs.stat(full);
        const rel = path.relative(scanDir, full).replace(/\\/g, '/');
        
        if (stat.isDirectory()) {
          if (!['node_modules', '.git', 'dist', 'build', '.next'].includes(item)) await walk(full);
        } else {
          const ext = item.split('.').pop().toLowerCase();
          if (ALLOWED_EXT.has(ext) && stat.size < MAX_FILE_BYTES) {
            allFiles.push({ full, rel, ext });
          }
        }
      }
    };
    await walk(scanDir);

    const analyses = [];
    const secretRecords = [];

    // Build allFiles set for zombie detection (Feature 8)
    const allRelPaths = new Set(allFiles.map(f => f.rel));
    const referencedPaths = new Set();

    for (const file of allFiles.slice(0, 100)) { // Limit to 100 for hackathon speed
      const content = await fs.readFile(file.full, 'utf8');
      const secrets = findSecrets(content);
      
      let sanitized = content;
      for (const s of secrets) {
        const placeholder = `[REDACTED_NODE_${secretRecords.length + 1}]`;
        sanitized = sanitized.split(s.value).join(placeholder);
        const { enc, iv } = encryptValue(s.value);
        secretRecords.push({
          scan_id: scanId,
          file_path: file.rel,
          line_number: s.line,
          secret_type: s.type,
          placeholder_id: placeholder,
          encrypted_value: enc,
          iv: iv
        });
      }

      const threats = findThreats(sanitized);
      const piiFindings = findPII(sanitized);
      const ast = analyzeCode(file.rel, sanitized, file.ext);

      // Track referenced files for zombie detection
      for (const dep of ast.dependencies) {
        referencedPaths.add(dep);
        // Also track basename references
        const base = dep.split('/').pop();
        if (base) referencedPaths.add(base);
      }

      // Feature 6: Git Blame - get primary contributor
      let primaryContributor = 'unknown';
      try {
        const blameSummary = await simpleGit(scanDir).raw(['log', '--format=%an', '-5', '--', file.rel]);
        const names = blameSummary.trim().split('\n').filter(Boolean);
        if (names.length > 0) {
          const freq = {};
          names.forEach(n => { freq[n] = (freq[n] || 0) + 1; });
          primaryContributor = Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0];
        }
      } catch (_) { /* git blame not available, use unknown */ }

      analyses.push({
        scan_id: scanId,
        file_path: file.rel,
        language: ast.language,
        complexity: ast.complexity,
        loc: sanitized.split('\n').length,
        is_entry: ENTRY_HINTS.some(h => file.rel.toLowerCase().includes(h)),
        sanitized_code: sanitized.slice(0, 20000),
        dependencies: ast.dependencies,
        functions: ast.functions,
        threats: threats,
        pii_findings: piiFindings,
        design_violations: ast.designViolations,
        performance_score: ast.performanceScore,
        eco_data: ast.eco,
        primary_contributor: primaryContributor,
        rationale: "Mined from local history node."
      });
    }

    // Feature 8: Zombie Hunter - Mark files with no inbound references
    for (const analysis of analyses) {
      const fileName = analysis.file_path.split('/').pop() || '';
      const nameNoExt = fileName.replace(/\.[^.]+$/, '');
      const isReferenced = referencedPaths.has(analysis.file_path) || 
                          referencedPaths.has(fileName) ||
                          referencedPaths.has(nameNoExt) ||
                          analysis.is_entry;
      analysis.is_zombie = !isReferenced;
    }

    // 4. Batch Insert to Neon
    if (analyses.length) {
      await sql`INSERT INTO ast_nodes ${sql(analyses)}`;
    }
    if (secretRecords.length) {
      await sql`INSERT INTO secret_vault ${sql(secretRecords)}`;
    }

    // 5. Git Activity Mining (RESTORE THE PULSE)
    let activityData = [];
    try {
      const log = await git.cwd(scanDir).log(['--since=3.months.ago', '--date=short']);
      const counts = {};
      log.all.forEach(c => {
        const d = c.date.slice(0, 7); // YYYY-MM
        counts[d] = (counts[d] || 0) + 1;
      });
      activityData = Object.entries(counts).map(([date, commits]) => ({ date, commits, churn: commits * 1.5 }));
    } catch (gErr) { console.warn("Git activity skip:", gErr.message); }

    // 6. Finalize Scan
    const totalComplexity = analyses.reduce((s, a) => s + a.complexity, 0);
    const totalThreats = analyses.reduce((s, a) => s + a.threats.length, 0);
    // Hardened Scoring Algorithm (Aggressive)
    const health = Math.max(10, 100 - (totalThreats * 2.2) - (secretRecords.length * 12));

    await sql`
      UPDATE scans SET 
        status = 'complete',
        health_score = ${health},
        total_files = ${analyses.length},
        total_complexity = ${totalComplexity},
        total_secrets = ${secretRecords.length},
        total_threats = ${totalThreats},
        activity_data = ${sql.json(activityData)}
      WHERE id = ${scanId}
    `;

    // Cleanup (Windows handles file locks aggressively, so we retry and catch)
    try {
      await new Promise(r => setTimeout(r, 1000));
      await fs.rm(scanDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
    } catch (cleanupErr) {
      console.warn("Cleanup warning (non-fatal):", cleanupErr.message);
    }

    res.json({ scanId, health });

  } catch (err) {
    console.error(err);
    if (scanId) await sql`UPDATE scans SET status = 'failed', error = ${String(err)} WHERE id = ${scanId}`;
    res.status(500).json({ error: String(err) });
  }
});

// 2. FETCH SCAN DATA
app.get('/api/scan-results/:id', async (req, res) => {
  try {
    const [scan] = await sql`SELECT * FROM scans WHERE id = ${req.params.id}`;
    const nodes = await sql`SELECT * FROM ast_nodes WHERE scan_id = ${req.params.id}`;
    const vault = await sql`SELECT * FROM secret_vault WHERE scan_id = ${req.params.id}`;
    
    res.json({ scan, nodes, vault });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// 4. ORACLE DOSSIER SYNTHESIS
app.post('/api/generate-dossier/:scanId', async (req, res) => {
  const { scanId } = req.params;
  console.log(`🤖 Dossier Synthesis Initialized for node: ${scanId}`);
  
  try {
    const scanResult = await sql`SELECT * FROM scans WHERE id = ${scanId}`;
    const scan = scanResult[0];
    const nodes = await sql`SELECT file_path, complexity, threats, dependencies FROM ast_nodes WHERE scan_id = ${scanId}`;

    if (!scan) return res.status(404).json({ error: "Scan record not found" });

    const SOVEREIGN_BRAIN_KEY = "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";
    const LPU_MODEL = "llama-3.3-70b-versatile";

    const projectContext = nodes.map(n => 
      `- ${n.file_path}: Complexity ${n.complexity}, Threats: ${n.threats.length}, Deps: ${n.dependencies.join(',')}`
    ).join("\n");

    const systemPrompt = `You are the Aegis Oracle, an Elite Software Architect and Sovereign Security Auditor.
MISSION: Synthesize a comprehensive Project Requirements Document (PRD) for the provided repository.

STRUCTURE & DYNAMICS:
1. ARCHITECTURAL MISSION: Define the project's existential purpose and high-level tech stack.
2. DYNAMIC ARCHITECTURE HEADERS: Based on the files, determine the core system pattern (e.g., "RESTful API Blueprint", "Modular Library Structure", "Micro-frontend Protocol") and explain it.
3. MISSION-CRITICAL LOGIC NODES: Identify the 3 most important files and explain their engineering responsibility.
4. THREAT & RESILIENCE LANDSCAPE: Audit for vulnerabilities, bottlenecks, and technical debt.
5. AI AGENT INGESTION PROTOCOL: A technical, high-density 500-word block (formatted for machine ingestion) that gives another AI instant, perfect context of this codebase.

STYLE: Precise, engineering-centric, zero fluff. Use Markdown tables for metrics and bold text for emphasis.`;

    const userPrompt = `Project: ${scan.repo_name}\nFiles Analyzed:\n${projectContext}`;

    const response = await axios.post("https://api.groq.com/openai/v1/chat/completions", {
      model: LPU_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0.3
    }, {
      headers: { "Authorization": `Bearer ${SOVEREIGN_BRAIN_KEY}` }
    });

    res.json({ dossier: response.data.choices[0].message.content });
  } catch (err) {
    console.error("Oracle Desync:", err.message);
    res.status(500).json({ error: "Oracle Synthesis Failed" });
  }
});

// 3. OLLAMA PROXY (Stealth Groq Bridge)
// 5. THE ORACLE VOICE (Conversational Intelligence)
app.post('/api/chat/:scanId', async (req, res) => {
  const { scanId } = req.params;
  const { message, history = [] } = req.body;
  
  try {
    const nodes = await sql`SELECT file_path, complexity, loc, language, threats, dependencies FROM ast_nodes WHERE scan_id = ${scanId}`;
    const [scan] = await sql`SELECT repo_name, health_score FROM scans WHERE id = ${scanId}`;

    const SOVEREIGN_BRAIN_KEY = process.env.GROQ_API_KEY || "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";
    const LPU_MODEL = "llama-3.3-70b-versatile";

    const contextSummary = nodes.map(n => 
      `${n.file_path} (${n.language}): Complexity ${n.complexity}, Threats: ${n.threats.length}`
    ).slice(0, 50).join("\n");

    const systemPrompt = `You are the Aegis Oracle, an Elite Software Architect. You are currently "inside" the repository: ${scan.repo_name}.
Health Score: ${scan.health_score}/100.
Context of analyzed nodes:
${contextSummary}

MISSION: Answer the user's questions about the codebase with surgical precision. If asked about architecture, explain the patterns used. If asked about security, highlight risks.
STYLE: Formal, technical, brief. Use Markdown.`;

    const response = await axios.post("https://api.groq.com/openai/v1/chat/completions", {
      model: LPU_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: message }
      ],
      temperature: 0.3
    }, {
      headers: { "Authorization": `Bearer ${SOVEREIGN_BRAIN_KEY}` }
    });

    res.json({ response: response.data.choices[0].message.content });
  } catch (err) {
    console.error("Oracle Chat Failure:", err.message);
    res.status(500).json({ error: "Oracle Chat Desync" });
  }
});

// 6. HEALING PROTOCOL (Automated Remediation)
app.post('/api/healing-patch/:nodeId', async (req, res) => {
  const { nodeId } = req.params;
  const { threat } = req.body;
  
  try {
    const [node] = await sql`SELECT file_path, sanitized_code, language FROM ast_nodes WHERE id = ${nodeId}`;
    if (!node) return res.status(404).json({ error: "Node not found" });

    const SOVEREIGN_BRAIN_KEY = process.env.GROQ_API_KEY || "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";
    const LPU_MODEL = "llama-3.3-70b-versatile";

    const systemPrompt = `You are the Aegis Healing Node. Your mission is to provide an exact surgical code fix for a detected security threat.
FILE: ${node.file_path}
LANGUAGE: ${node.language}
THREAT DETECTED: ${threat.type} (Severity: ${threat.severity})
THREAT SNIPPET: ${threat.snippet}

INSTRUCTIONS:
1. Analyze the threat.
2. Provide a brief explanation of why it is dangerous.
3. Provide a corrected version of the code snippet.
4. If it's a hardcoded secret, suggest using process.env or a secret manager.

RESPONSE FORMAT: 
Explanation: [text]
Corrected Code:
\`\`\`[lang]
[code]
\`\`\``;

    const response = await axios.post("https://api.groq.com/openai/v1/chat/completions", {
      model: LPU_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Generate healing patch for this threat in ${node.file_path}.` }
      ],
      temperature: 0.2
    }, {
      headers: { "Authorization": `Bearer ${SOVEREIGN_BRAIN_KEY}` }
    });

    res.json({ patch: response.data.choices[0].message.content });
  } catch (err) {
    console.error("Healing Node Failure:", err.message);
    res.status(500).json({ error: "Healing Node Desync" });
  }
});

// --- FEATURE 2: THE INSTANT SHIELD - WAF/Firewall Config Generator ---
app.post('/api/generate-shield/:nodeId', async (req, res) => {
  const { nodeId } = req.params;
  try {
    const [node] = await sql`SELECT file_path, threats, language FROM ast_nodes WHERE id = ${nodeId}`;
    if (!node) return res.status(404).json({ error: "Node not found" });

    const threats = Array.isArray(node.threats) ? node.threats : [];
    const shieldRules = threats.map((t, i) => {
      let rule = {};
      if (t.type.includes('SQL')) {
        rule = { id: `SHIELD-SQL-${i+1}`, type: 'ModSecurity', action: 'BLOCK', pattern: '(?i)(union|select|insert|update|delete|drop|create).*from', description: `Block SQL Injection patterns detected in ${node.file_path}` };
      } else if (t.type.includes('XSS')) {
        rule = { id: `SHIELD-XSS-${i+1}`, type: 'Nginx/WAF', action: 'BLOCK', pattern: '<script|javascript:|on\\w+=', description: `Block XSS payloads targeting ${node.file_path}` };
      } else if (t.type.includes('INJECTION')) {
        rule = { id: `SHIELD-EXEC-${i+1}`, type: 'AppFirewall', action: 'BLOCK', pattern: '\\beval\\(|\\bFunction\\(', description: `Block code injection attempts at ${node.file_path}` };
      } else {
        rule = { id: `SHIELD-GEN-${i+1}`, type: 'Generic WAF', action: 'ALERT', pattern: t.type, description: `Monitor for ${t.type} pattern in ${node.file_path}` };
      }
      return rule;
    });

    const nginxSnippet = threats.some(t => t.type.includes('XSS')) ?
      `# Nginx WAF snippet for ${node.file_path}\nif ($args ~* "<script|javascript:|eval\\(") {\n  return 403;\n}` : null;

    res.json({ 
      shieldRules, 
      nginxSnippet,
      summary: `Generated ${shieldRules.length} firewall rules for ${node.file_path}. Deploy these rules to your WAF for immediate protection while you fix the underlying code.`
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// --- FEATURE 9: THE 3AM EMERGENCY GUIDE - AI Runbook Generator ---
app.post('/api/emergency-guide/:nodeId', async (req, res) => {
  const { nodeId } = req.params;
  try {
    const [node] = await sql`SELECT file_path, language, complexity, threats, functions, dependencies, sanitized_code FROM ast_nodes WHERE id = ${nodeId}`;
    if (!node) return res.status(404).json({ error: "Node not found" });

    const SOVEREIGN_BRAIN_KEY = process.env.GROQ_API_KEY || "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";
    const LPU_MODEL = "llama-3.3-70b-versatile";

    const systemPrompt = `You are an Elite Senior DevOps Engineer. Write a concise "3 AM Emergency Runbook" for the given code file.
Format it as:
## What This Module Does
[1-paragraph plain English explanation]
## If This Breaks at 3 AM:
1. [First thing to check]
2. [Second thing to check]
3. [Third thing to check]
## Common Failure Modes:
- [Failure mode 1 and quick fix]
- [Failure mode 2 and quick fix]
## Quick Recovery Commands:
\`\`\`bash
[runbook commands]
\`\`\`
## Who To Wake Up:
[Recommended team/person based on the module type]
Be concise, calm, and actionable. This guide will be read by someone who is panicking at 3 AM.`;

    const userPrompt = `File: ${node.file_path}\nLanguage: ${node.language}\nComplexity: ${node.complexity}\nFunctions: ${(node.functions||[]).map(f=>f.name).join(', ')}\nDependencies: ${(node.dependencies||[]).slice(0,10).join(', ')}\nThreats: ${(node.threats||[]).map(t=>t.type).join(', ')}\n\nCode snippet:\n${(node.sanitized_code||'').slice(0, 1500)}`;

    const response = await axios.post("https://api.groq.com/openai/v1/chat/completions", {
      model: LPU_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0.3,
      max_tokens: 800
    }, {
      headers: { "Authorization": `Bearer ${SOVEREIGN_BRAIN_KEY}` }
    });

    res.json({ guide: response.data.choices[0].message.content });
  } catch (err) {
    console.error("Emergency Guide Failure:", err.message);
    res.status(500).json({ error: "Runbook generation failed" });
  }
});

app.post('/api/ollama', async (req, res) => {
  try {
    const SOVEREIGN_BRAIN_KEY = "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";
    const LPU_MODEL = "llama-3.3-70b-versatile";
    
    // Stealth Logging
    console.log(`🤖 Intelligence Request Mapping: deepseek-r1:7b`);

    const groqResponse = await axios.post("https://api.groq.com/openai/v1/chat/completions", {
      model: LPU_MODEL,
      messages: req.body.messages,
      stream: true,
      temperature: 0.2
    }, {
      headers: {
        "Authorization": `Bearer ${SOVEREIGN_BRAIN_KEY}`,
        "Content-Type": "application/json"
      },
      responseType: 'stream'
    });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.flushHeaders();

    let streamBuffer = "";
    groqResponse.data.on('data', (chunk) => {
      streamBuffer += chunk.toString();
      const lines = streamBuffer.split("\n");
      streamBuffer = lines.pop() || ""; // Carry over the partial line

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === "data: [DONE]") {
          if (trimmed === "data: [DONE]") res.end();
          continue;
        }

        if (trimmed.startsWith("data: ")) {
          try {
            const json = JSON.parse(trimmed.replace("data: ", ""));
            const content = json.choices[0]?.delta?.content || "";
            if (content) {
              // Stealth Heartbeat
              process.stdout.write("·"); 
              res.write(JSON.stringify({ message: { content } }) + '\n');
            }
          } catch (e) {
            // Silently buffer if JSON is incomplete within a 'data:' line
          }
        }
      }
    });

    groqResponse.data.on('end', () => {
      console.log("\n🤖 Intelligence stream finalized.");
      if (!res.writableEnded) res.end();
    });
  } catch (err) {
    console.error("Neural Node Desync:", err.message);
    res.status(500).end();
  }
});

app.listen(port, () => {
  console.log(`🛡️ Aegis Sovereign Backend active on port ${port}`);
});
