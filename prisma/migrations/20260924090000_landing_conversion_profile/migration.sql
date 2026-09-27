ALTER TABLE `LandingPage`
  ADD COLUMN `brandName` VARCHAR(160) NULL,
  ADD COLUMN `offerSummary` TEXT NULL,
  ADD COLUMN `targetAudience` TEXT NULL,
  ADD COLUMN `priceSummary` VARCHAR(300) NULL,
  ADD COLUMN `mainBenefit` TEXT NULL,
  ADD COLUMN `differentiator` TEXT NULL,
  ADD COLUMN `trafficSource` VARCHAR(120) NULL,
  ADD COLUMN `conversionGoal` VARCHAR(120) NULL;
