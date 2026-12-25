CREATE TABLE `decisions` (
	`version_id` text PRIMARY KEY NOT NULL,
	`decision` text NOT NULL,
	`decline_reason` text,
	`signer_name` text NOT NULL,
	`signature_json` text,
	`signature_hash` text,
	`method` text NOT NULL,
	`statement` text NOT NULL,
	`shown_job_total_minor` integer NOT NULL,
	`device_at` text NOT NULL,
	`received_at` text NOT NULL,
	`record_hash` text NOT NULL,
	FOREIGN KEY (`version_id`) REFERENCES `extra_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `extra_events` (
	`extra_id` text NOT NULL,
	`seq` integer NOT NULL,
	`type` text NOT NULL,
	`payload_json` text NOT NULL,
	`at` text NOT NULL,
	`prev_hash` text NOT NULL,
	`hash` text NOT NULL,
	PRIMARY KEY(`extra_id`, `seq`),
	FOREIGN KEY (`extra_id`) REFERENCES `extras`(`id`) ON UPDATE no action ON DELETE no action
);
