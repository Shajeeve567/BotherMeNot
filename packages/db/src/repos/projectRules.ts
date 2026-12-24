import { and, asc, eq, notInArray } from "drizzle-orm";
import { db } from "../client.js";
import {
  projectRules,
  type ProjectRuleAction,
  type ProjectRuleRow,
  type ProjectRuleUrgency,
} from "../schema.js";

export interface SaveProjectRuleInput {
  id?: string;
  name: string;
  enabled: boolean;
  conditions: unknown;
  action: ProjectRuleAction;
  urgency: ProjectRuleUrgency | null;
}

const orderRules = [asc(projectRules.position), asc(projectRules.createdAt), asc(projectRules.id)];

export const projectRulesRepo = {
  async findByProjectId(projectId: string): Promise<ProjectRuleRow[]> {
    return db
      .select()
      .from(projectRules)
      .where(eq(projectRules.projectId, projectId))
      .orderBy(...orderRules);
  },

  async replaceForProject(projectId: string, rules: SaveProjectRuleInput[]): Promise<ProjectRuleRow[]> {
    return db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: projectRules.id })
        .from(projectRules)
        .where(eq(projectRules.projectId, projectId));
      const existingIds = new Set(existing.map((row) => row.id));
      const keptIds = rules.flatMap((rule) => (rule.id && existingIds.has(rule.id) ? [rule.id] : []));

      if (existingIds.size > 0) {
        if (keptIds.length === 0) {
          await tx.delete(projectRules).where(eq(projectRules.projectId, projectId));
        } else {
          await tx
            .delete(projectRules)
            .where(and(eq(projectRules.projectId, projectId), notInArray(projectRules.id, keptIds)));
        }
      }

      for (const [position, rule] of rules.entries()) {
        const values = {
          name: rule.name,
          enabled: rule.enabled,
          position,
          conditions: rule.conditions,
          action: rule.action,
          urgency: rule.urgency,
          updatedAt: new Date(),
        } satisfies Omit<typeof projectRules.$inferInsert, "projectId">;

        if (rule.id && existingIds.has(rule.id)) {
          await tx
            .update(projectRules)
            .set(values)
            .where(and(eq(projectRules.id, rule.id), eq(projectRules.projectId, projectId)));
        } else {
          await tx.insert(projectRules).values({ ...values, projectId });
        }
      }

      return tx.select().from(projectRules).where(eq(projectRules.projectId, projectId)).orderBy(...orderRules);
    });
  },
};
