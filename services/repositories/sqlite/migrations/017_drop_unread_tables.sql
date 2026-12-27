-- Trois tables que plus rien ne lit ni n'écrit depuis le 2026-12-25 : un interrupteur
-- d'administration jamais lu, et des compteurs d'usage de templates que rien n'incrémentait plus.

DROP TABLE app_settings;
DROP TABLE template_suggestion_usage;
DROP TABLE template_suggestion_context_usage;
