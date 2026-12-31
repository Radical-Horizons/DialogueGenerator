-- Le quota de l'équipe se règle et se range en euros, au taux du 2026-12-17 (1 USD = 0,934 EUR).
INSERT INTO team_settings (key, value, updated_at)
SELECT 'monthly_llm_quota_eur', CAST(ROUND(CAST(value AS REAL) * 0.934, 6) AS TEXT), updated_at
FROM team_settings
WHERE key = 'monthly_llm_quota_usd';

DELETE FROM team_settings WHERE key = 'monthly_llm_quota_usd';
