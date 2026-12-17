import { eq } from "drizzle-orm";
import { db } from "../client.js";
import { projectContext, type ProjectContextRow } from "../schema.js";

export const projectContextRepo = {
  async findByProjectId(projectId: string): Promise<ProjectContextRow | undefined> {
    const [row] = await db
      .select()
      .from(projectContext)
      .where(eq(projectContext.projectId, projectId))
      .limit(1);
    return row;
  },

  async upsert(projectId: string, context: string): Promise<ProjectContextRow> {
    const [row] = await db
      .insert(projectContext)
      .values({ projectId, context })
      .onConflictDoUpdate({
        target: projectContext.projectId,
        set: { context, updatedAt: new Date() },
      })
      .returning();
    if (!row) throw new Error("Failed to save project context");
    return row;
  },

  async deleteByProjectId(projectId: string): Promise<boolean> {
    const rows = await db
      .delete(projectContext)
      .where(eq(projectContext.projectId, projectId))
      .returning({ id: projectContext.id });
    return rows.length > 0;
  },
};
