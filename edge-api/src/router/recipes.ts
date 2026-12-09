/**
 * Recipes Router - Workflow recipe management (Gate 4)
 */

import { Hono } from "hono";
import type { Context } from "hono";
import type { Database } from "../gates/index";
import { CacheGate } from "../gates/tursoCache";
import { WorkflowsGate } from "../gates/workflows";

export const recipesRouter = new Hono();

recipesRouter.get("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId") || "1";

  const cache = new CacheGate(db);
  const workflows = new WorkflowsGate(db, cache);

  const recipes = await workflows.getRecipes(Number(userId));
  return c.json({ recipes });
});

recipesRouter.get("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");

  const cache = new CacheGate(db);
  const workflows = new WorkflowsGate(db, cache);

  const recipe = await workflows.getRecipe(Number(id));

  if (!recipe) {
    return c.json({ error: "Recipe not found" }, 404);
  }

  return c.json({ recipe });
});

recipesRouter.post("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const body = await c.req.json();

  const cache = new CacheGate(db);
  const workflows = new WorkflowsGate(db, cache);

  const recipe = await workflows.createRecipe(
    body.userId || 1,
    body.name,
    body.triggerType || "manual",
    body.recipeJson,
    body.schedule
  );

  return c.json({ recipe }, 201);
});

recipesRouter.post("/:id/execute", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = Number(c.req.param("id"));
  const payload = await c.req.json();

  const cache = new CacheGate(db);
  const workflows = new WorkflowsGate(db, cache);

  try {
    const result = await workflows.executeRecipe(id, payload);
    return c.json(result);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Unknown error" }, 500);
  }
});

recipesRouter.delete("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");

  await db.query("DELETE FROM workflow_recipes WHERE id = ?", [id]);
  return c.json({ deleted: true });
});