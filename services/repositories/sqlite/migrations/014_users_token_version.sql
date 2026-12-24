-- Version des jetons d'un compte : portée par ses JWT, incrémentée pour tous les révoquer.
-- Un jeton émis avant cette migration ne porte pas de version et vaut 0.

ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
