-- Liens supplémentaires d'une ressource : tableau JSON [{ "label": "...", "url": "https://..." }]
ALTER TABLE `Resource` ADD COLUMN `links` JSON NULL;
