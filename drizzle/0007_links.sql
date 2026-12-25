CREATE TABLE `approval_links` (
	`id` text PRIMARY KEY NOT NULL,
	`version_id` text NOT NULL,
	`nonce` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`first_seen_at` text,
	`view_until` text,
	FOREIGN KEY (`version_id`) REFERENCES `extra_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `links_token` ON `approval_links` (`token_hash`);--> statement-breakpoint
CREATE INDEX `links_version` ON `approval_links` (`version_id`);--> statement-breakpoint
CREATE TABLE `questions` (
	`id` text PRIMARY KEY NOT NULL,
	`link_id` text NOT NULL,
	`version_id` text NOT NULL,
	`body` text NOT NULL,
	`asked_at` text NOT NULL,
	`answer` text,
	`answered_at` text,
	FOREIGN KEY (`link_id`) REFERENCES `approval_links`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`version_id`) REFERENCES `extra_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `questions_version` ON `questions` (`version_id`);