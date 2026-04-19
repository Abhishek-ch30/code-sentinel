-- Scans table
CREATE TABLE public.scans (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  repo_url TEXT NOT NULL,
  repo_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  health_score INT DEFAULT 0,
  total_files INT DEFAULT 0,
  total_complexity INT DEFAULT 0,
  total_secrets INT DEFAULT 0,
  total_threats INT DEFAULT 0,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.scans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view scans"
  ON public.scans FOR SELECT
  USING (true);

-- AST nodes
CREATE TABLE public.ast_nodes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  scan_id UUID NOT NULL REFERENCES public.scans(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  language TEXT,
  complexity INT DEFAULT 0,
  loc INT DEFAULT 0,
  is_entry BOOLEAN DEFAULT false,
  sanitized_code TEXT,
  dependencies JSONB DEFAULT '[]'::jsonb,
  functions JSONB DEFAULT '[]'::jsonb,
  threats JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ast_nodes_scan ON public.ast_nodes(scan_id);
ALTER TABLE public.ast_nodes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view ast_nodes"
  ON public.ast_nodes FOR SELECT
  USING (true);

-- Secret vault
CREATE TABLE public.secret_vault (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  scan_id UUID NOT NULL REFERENCES public.scans(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  line_number INT,
  secret_type TEXT NOT NULL,
  placeholder_id TEXT NOT NULL,
  encrypted_value TEXT NOT NULL,
  iv TEXT NOT NULL,
  severity TEXT DEFAULT 'high',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_secret_vault_scan ON public.secret_vault(scan_id);
ALTER TABLE public.secret_vault ENABLE ROW LEVEL SECURITY;

-- Vault: only show metadata publicly via view-style policy; full row select OK since encrypted_value is ciphertext
CREATE POLICY "Anyone can view vault entries"
  ON public.secret_vault FOR SELECT
  USING (true);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_scans_updated_at
  BEFORE UPDATE ON public.scans
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();