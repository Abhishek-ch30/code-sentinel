-- Add Git Activity and Churn fields to Scans
ALTER TABLE public.scans
ADD COLUMN total_churn INT DEFAULT 0,
ADD COLUMN avg_churn_per_file FLOAT DEFAULT 0,
ADD COLUMN activity_data JSONB DEFAULT '[]'::jsonb; -- Array of {date, commits, churn}

-- Add Rationale to AST nodes
ALTER TABLE public.ast_nodes
ADD COLUMN rationale TEXT; -- Engineering rationale mined from git commits
