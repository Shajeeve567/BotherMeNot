CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"signal_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"channel_id" uuid,
	"channel_type" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deliveries_signal_channel_unique" UNIQUE("signal_id","channel_id")
);
--> statement-breakpoint
ALTER TABLE "notification_channels" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "notification_channels" ADD COLUMN "secret_encrypted" text NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_channels" ADD COLUMN "secret_hint" text NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_channels" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_signal_id_signals_id_fk" FOREIGN KEY ("signal_id") REFERENCES "public"."signals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_channel_id_notification_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."notification_channels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deliveries_project_created_idx" ON "deliveries" USING btree ("project_id","created_at");--> statement-breakpoint
ALTER TABLE "notification_channels" DROP COLUMN "config";--> statement-breakpoint
ALTER TABLE "notification_channels" ADD CONSTRAINT "notification_channels_project_type_unique" UNIQUE("project_id","channel_type");