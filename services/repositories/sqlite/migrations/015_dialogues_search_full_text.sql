-- L'index de recherche ne gardait que les 2 000 premiers caractères de chaque scène.
-- Effacer la date de reconstruction le fait refaire en entier au prochain démarrage.

UPDATE dialogues_search_meta SET last_rebuild_at = NULL WHERE id = 1;
