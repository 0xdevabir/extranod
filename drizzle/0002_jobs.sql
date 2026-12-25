CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`name` text NOT NULL,
	`client_name` text,
	`address` text,
	`currency` text NOT NULL,
	`original_minor` integer NOT NULL,
	`planned_finish` text,
	`archived_at` text,
	`last_used_at` text NOT NULL,
	`next_extra_no` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `jobs_business` ON `jobs` (`business_id`,`archived_at`);