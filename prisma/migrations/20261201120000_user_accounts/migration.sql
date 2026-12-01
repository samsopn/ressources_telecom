-- Comptes utilisateurs : chaque donnée appartient à un utilisateur.
-- Les lignes existantes gardent userId = NULL et sont rattachées au compte admin lors de la première installation (/setup).
-- Les champs texte longs passent en TEXT (notes, descriptions, URL).

-- DropIndex
DROP INDEX `Category_slug_key` ON `Category`;

-- DropIndex
DROP INDEX `Tag_name_key` ON `Tag`;

-- DropIndex
DROP INDEX `Collection_slug_key` ON `Collection`;

-- AlterTable
ALTER TABLE `Category` ADD COLUMN `userId` VARCHAR(191) NULL,
    MODIFY `description` TEXT NULL;

-- AlterTable
ALTER TABLE `Tag` ADD COLUMN `userId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Collection` ADD COLUMN `userId` VARCHAR(191) NULL,
    MODIFY `description` TEXT NULL;

-- AlterTable
ALTER TABLE `Resource` ADD COLUMN `userId` VARCHAR(191) NULL,
    MODIFY `description` TEXT NULL,
    MODIFY `url` TEXT NULL,
    MODIFY `filePath` TEXT NULL,
    MODIFY `notes` TEXT NULL;

-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `role` ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Category_userId_parentId_idx` ON `Category`(`userId`, `parentId`);

-- CreateIndex
CREATE UNIQUE INDEX `Category_userId_slug_key` ON `Category`(`userId`, `slug`);

-- CreateIndex
CREATE UNIQUE INDEX `Tag_userId_name_key` ON `Tag`(`userId`, `name`);

-- CreateIndex
CREATE UNIQUE INDEX `Collection_userId_slug_key` ON `Collection`(`userId`, `slug`);

-- CreateIndex
CREATE INDEX `Resource_userId_categoryId_idx` ON `Resource`(`userId`, `categoryId`);

-- CreateIndex
CREATE INDEX `Resource_userId_lastViewedAt_idx` ON `Resource`(`userId`, `lastViewedAt`);

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Tag` ADD CONSTRAINT `Tag_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Collection` ADD CONSTRAINT `Collection_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Resource` ADD CONSTRAINT `Resource_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

