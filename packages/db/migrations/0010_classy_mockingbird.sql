CREATE TABLE "project_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"position" integer NOT NULL,
	"conditions" jsonb NOT NULL,
	"action" text NOT NULL,
	"urgency" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_rules_action_check" CHECK (("project_rules"."action" = 'skip' AND "project_rules"."urgency" IS NULL) OR ("project_rules"."action" = 'deliver' AND "project_rules"."urgency" IN ('low', 'medium', 'high')))
);
--> statement-breakpoint
ALTER TABLE "project_rules" ADD CONSTRAINT "project_rules_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_rules_project_position_idx" ON "project_rules" USING btree ("project_id","position");