-- Une scène ne se montre aux invités, donc à tout visiteur du site, que si on l'ouvre : celles qui
-- existent déjà partent fermées, comme toute scène créée ou revenue d'une sauvegarde.
ALTER TABLE dialogues_index ADD COLUMN guest_visible INTEGER NOT NULL DEFAULT 0;
