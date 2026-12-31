-- Réglages communs à toute l'équipe, changés par l'administrateur : d'abord le quota mensuel des
-- comptes sans quota propre. La valeur est en JSON.
CREATE TABLE team_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
