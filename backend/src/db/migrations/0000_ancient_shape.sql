CREATE TABLE `ad_campaign_budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_name` text NOT NULL,
	`total_budget_cents` integer NOT NULL,
	`days` integer NOT NULL,
	`start_date` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`last_generated_date` text,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ad_campaign_budgets_created_at_idx` ON `ad_campaign_budgets` (`created_at`);--> statement-breakpoint
CREATE TABLE `ad_spend_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`daily_amount_cents` integer DEFAULT 0 NOT NULL,
	`start_date` text NOT NULL,
	`is_active` integer DEFAULT false NOT NULL,
	`last_generated_date` text,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ad_spend_rules_key_idx` ON `ad_spend_rules` (`key`);--> statement-breakpoint
CREATE TABLE `export_batch_orders` (
	`batch_id` text NOT NULL,
	`order_id` text NOT NULL,
	PRIMARY KEY(`batch_id`, `order_id`),
	FOREIGN KEY (`batch_id`) REFERENCES `export_batches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE TABLE `export_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`exported_at` text NOT NULL,
	`file_name` text NOT NULL,
	`order_count` integer NOT NULL,
	`processing_status` text DEFAULT 'GENERATED' NOT NULL,
	`confirmed_at` text
);
--> statement-breakpoint
CREATE INDEX `export_batches_exported_at_idx` ON `export_batches` (`exported_at`);--> statement-breakpoint
CREATE TABLE `finance_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`is_system` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `finance_categories_type_name_nocase_idx` ON `finance_categories` (`type`,"name" COLLATE NOCASE);--> statement-breakpoint
CREATE TABLE `finance_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`date` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`category` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'MANUAL' NOT NULL,
	`order_id` text,
	`campaign_id` text,
	`campaign_name` text DEFAULT '' NOT NULL,
	`is_reversal` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`campaign_id`) REFERENCES `ad_campaign_budgets`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `finance_entries_type_date_created_idx` ON `finance_entries` (`type`,`date`,`created_at`);--> statement-breakpoint
CREATE INDEX `finance_entries_type_category_date_idx` ON `finance_entries` (`type`,`category`,`date`);--> statement-breakpoint
CREATE UNIQUE INDEX `finance_entries_ad_auto_daily_idx` ON `finance_entries` (`date`) WHERE source = 'AD_AUTO' AND campaign_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `finance_entries_ad_auto_campaign_idx` ON `finance_entries` (`date`,`campaign_id`) WHERE source = 'AD_AUTO' AND campaign_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `finance_entries_order_dispatch_idx` ON `finance_entries` (`order_id`,`category`) WHERE source = 'ORDER_DISPATCH';--> statement-breakpoint
CREATE UNIQUE INDEX `finance_entries_order_return_idx` ON `finance_entries` (`order_id`,`category`,`is_reversal`) WHERE source = 'ORDER_RETURN';--> statement-breakpoint
CREATE TABLE `finance_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`packaging_cost_cents` integer DEFAULT 0 NOT NULL,
	`shipping_fee_cents` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `finance_settings_key_idx` ON `finance_settings` (`key`);--> statement-breakpoint
CREATE TABLE `import_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`imported_at` text NOT NULL,
	`source_filename` text NOT NULL,
	`sheet_name` text NOT NULL,
	`column_mapping_used` text DEFAULT '{}' NOT NULL,
	`total_rows` integer NOT NULL,
	`imported_count` integer NOT NULL,
	`failed_count` integer NOT NULL,
	`duplicate_count` integer NOT NULL,
	`skipped_count` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`error_samples` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `import_batches_imported_at_idx` ON `import_batches` (`imported_at`);--> statement-breakpoint
CREATE TABLE `locations` (
	`id` text PRIMARY KEY NOT NULL,
	`province` text NOT NULL,
	`district` text NOT NULL,
	`city` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `locations_district_city_nocase_idx` ON `locations` ("district" COLLATE NOCASE,"city" COLLATE NOCASE);--> statement-breakpoint
CREATE TABLE `mapping_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sheet_name` text,
	`mapping` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mapping_presets_name_idx` ON `mapping_presets` (`name`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`customer_name` text NOT NULL,
	`phone_number` text NOT NULL,
	`secondary_phone_number` text DEFAULT '' NOT NULL,
	`address` text NOT NULL,
	`province` text NOT NULL,
	`district` text NOT NULL,
	`city` text NOT NULL,
	`product` text NOT NULL,
	`quantity` integer NOT NULL,
	`order_amount_cents` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`priority` text DEFAULT 'MEDIUM' NOT NULL,
	`call_outcome` text DEFAULT 'NONE' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`cancellation_reason` text,
	`cancelled_at` text,
	`import_batch_id` text,
	`imported_date` text NOT NULL,
	`last_export_batch_id` text,
	`exported_at` text,
	`finance_recorded` integer DEFAULT false NOT NULL,
	`dispatched_at` text,
	`returned_at` text,
	`return_condition` text,
	`return_courier_fee_cents` integer,
	`return_note` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_date` text NOT NULL,
	FOREIGN KEY (`import_batch_id`) REFERENCES `import_batches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`last_export_batch_id`) REFERENCES `export_batches`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `orders_filter_idx` ON `orders` (`status`,`priority`,`district`,`city`,`imported_date`);--> statement-breakpoint
CREATE INDEX `orders_updated_date_idx` ON `orders` (`updated_date`);--> statement-breakpoint
CREATE INDEX `orders_phone_number_idx` ON `orders` (`phone_number`);--> statement-breakpoint
CREATE INDEX `orders_order_id_idx` ON `orders` (`order_id`);--> statement-breakpoint
CREATE INDEX `orders_dedupe_key_idx` ON `orders` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `orders_dispatched_at_idx` ON `orders` (`dispatched_at`);--> statement-breakpoint
CREATE INDEX `orders_returned_at_idx` ON `orders` (`returned_at`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`cost_price_cents` integer DEFAULT 0 NOT NULL,
	`selling_price_cents` integer DEFAULT 0 NOT NULL,
	`stock_quantity` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_name_nocase_idx` ON `products` ("name" COLLATE NOCASE);--> statement-breakpoint
CREATE TABLE `stock_purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`product_name` text NOT NULL,
	`supplier_id` text NOT NULL,
	`supplier_name` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_cents` integer NOT NULL,
	`transport_cost_cents` integer DEFAULT 0 NOT NULL,
	`total_cost_cents` integer NOT NULL,
	`purchase_date` text NOT NULL,
	`payment_status` text DEFAULT 'PAID' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `stock_purchases_date_created_idx` ON `stock_purchases` (`purchase_date`,`created_at`);--> statement-breakpoint
CREATE INDEX `stock_purchases_product_date_idx` ON `stock_purchases` (`product_id`,`purchase_date`);--> statement-breakpoint
CREATE INDEX `stock_purchases_supplier_date_idx` ON `stock_purchases` (`supplier_id`,`purchase_date`);--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `suppliers_name_nocase_idx` ON `suppliers` ("name" COLLATE NOCASE);--> statement-breakpoint
CREATE INDEX `suppliers_active_name_idx` ON `suppliers` (`is_active`,`name`);