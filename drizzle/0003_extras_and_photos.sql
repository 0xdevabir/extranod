CREATE TABLE `extra_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`extra_id` text NOT NULL,
	`number` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`reason` text NOT NULL,
	`added_days` integer DEFAULT 0 NOT NULL,
	`currency` text NOT NULL,
	`tax_mode` text NOT NULL,
	`tax_name` text NOT NULL,
	`tax_rate_milli_pct` integer NOT NULL,
	`lines_json` text DEFAULT '[]' NOT NULL,
	`internal_json` text DEFAULT '[]' NOT NULL,
	`photo_ids_json` text DEFAULT '[]' NOT NULL,
	`net_minor` integer DEFAULT 0 NOT NULL,
	`tax_minor` integer DEFAULT 0 NOT NULL,
	`total_minor` integer DEFAULT 0 NOT NULL,
	`cancels` integer DEFAULT false NOT NULL,
	`content_json` text,
	`content_hash` text,
	`locked_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`extra_id`) REFERENCES `extras`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `versions_extra_number` ON `extra_versions` (`extra_id`,`number`);--> statement-breakpoint
CREATE TABLE `extras` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`job_id` text NOT NULL,
	`number` integer NOT NULL,
	`current_approved_version_id` text,
	`billed_minor` integer DEFAULT 0 NOT NULL,
	`billed_at` text,
	`risk_started_at` text,
	`risk_decided_by` text,
	`rev` integer DEFAULT 0 NOT NULL,
	`unseen_answer` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `extras_job_number` ON `extras` (`job_id`,`number`);--> statement-breakpoint
CREATE INDEX `extras_business` ON `extras` (`business_id`);--> statement-breakpoint
CREATE TABLE `photos` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`extra_id` text NOT NULL,
	`source_sha256` text NOT NULL,
	`stored_sha256` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`bytes` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`extra_id`) REFERENCES `extras`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `photos_extra` ON `photos` (`extra_id`);--> statement-breakpoint
CREATE INDEX `photos_business` ON `photos` (`business_id`);--> statement-breakpoint
CREATE TABLE `version_photos` (
	`version_id` text NOT NULL,
	`photo_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`version_id`, `position`),
	FOREIGN KEY (`version_id`) REFERENCES `extra_versions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`photo_id`) REFERENCES `photos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `version_photos_photo` ON `version_photos` (`photo_id`);