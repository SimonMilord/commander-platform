-- Comprehensive Rules (Epic 3), split into chunks under D1's statement and row limits.
CREATE TABLE rules_chunks (
  chunk INTEGER PRIMARY KEY,
  data TEXT NOT NULL                -- JSON: { "rules": RuleEntry[] } or { "glossary": GlossaryEntry[] }
);
