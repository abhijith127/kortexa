/**
 * Gate 4: Workflows Gate - Compile-Once, Run-Many workflow engine
 * 0 tokens on repeat runs
 */

export interface WorkflowRecipe {
  id: number;
  user_id: number;
  name: string;
  trigger_type: "manual" | "scheduled" | "webhook";
  recipe_json: string;
  run_count: number;
  last_run_at?: string;
  next_run_at?: string;
  created_at: string;
}

export interface WorkflowTrigger {
  type: "manual" | "scheduled" | "webhook";
  payload?: Record<string, any>;
  schedule?: string; // cron expression
}

export interface WorkflowResult {
  success: boolean;
  output?: any;
  error?: string;
  run_count: number;
  tokens_used: number; // Always 0 for repeat runs
}

export interface CompiledWorkflow {
  id: number;
  recipeId: number;
  compiled: boolean;
  hash: string; // Hash of compiled workflow
  template: string;
  variables: Record<string, string>;
}

export interface WorkflowContext {
  userId: number;
  variables: Record<string, any>;
  timestamp: string;
}

export class WorkflowsGate {
  private db: any;
  private cache: any;
  private compiledCache: Map<string, CompiledWorkflow>;

  constructor(db: any, cache: any) {
    this.db = db;
    this.cache = cache;
    this.compiledCache = new Map();
  }

  /**
   * Create a new workflow recipe
   */
  async createRecipe(
    userId: number,
    name: string,
    triggerType: WorkflowTrigger["type"],
    recipeJson: string,
    schedule?: string
  ): Promise<WorkflowRecipe> {
    const result = await this.db.query(
      `INSERT INTO workflow_recipes (user_id, name, trigger_type, recipe_json, run_count, next_run_at, created_at)
       VALUES (?, ?, ?, ?, 0, ?, datetime('now'))`,
      [userId, name, triggerType, recipeJson, schedule ? this.scheduleToNextRun(schedule) : null]
    );

    const row = result.rows[result.rows.length - 1];
    return {
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      trigger_type: row.trigger_type,
      recipe_json: row.recipe_json,
      run_count: row.run_count ?? 0,
      last_run_at: row.last_run_at,
      next_run_at: row.next_run_at,
      created_at: row.created_at,
    };
  }

  /**
   * Get all recipes for a user
   */
  async getRecipes(userId: number): Promise<WorkflowRecipe[]> {
    const result = await this.db.query(
      `SELECT * FROM workflow_recipes
       WHERE user_id = ?
       ORDER BY created_at DESC`,
      [userId]
    );
    return result.rows;
  }

  /**
   * Get recipe by ID
   */
  async getRecipe(recipeId: number): Promise<WorkflowRecipe | null> {
    const result = await this.db.query(
      "SELECT * FROM workflow_recipes WHERE id = ?",
      [recipeId]
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Execute a workflow recipe
   * Gate 4 - 0 tokens for repeat runs
   */
  async executeRecipe(
    recipeId: number,
    context?: WorkflowContext
  ): Promise<WorkflowResult> {
    const recipe = await this.getRecipe(recipeId);
    if (!recipe) {
      return { success: false, error: "Recipe not found", run_count: 0, tokens_used: 0 };
    }

    // Check if this is a repeat run (run_count > 0)
    if (recipe.run_count > 0) {
      // Gate 4: 0 tokens for repeat runs
      const result = await this.executeCompiled(recipe, context);

      // Update run count
      await this.db.query(
        "UPDATE workflow_recipes SET run_count = run_count + 1, last_run_at = datetime('now') WHERE id = ?",
        [recipeId]
      );

      return {
        success: true,
        output: result,
        run_count: recipe.run_count + 1,
        tokens_used: 0, // Gate 4: 0 tokens
      };
    }

    // First run - compile workflow
    const compiled = await this.compileWorkflow(recipe, context);

    // Store compiled version
    this.compiledCache.set(recipeId.toString(), compiled);

    // Execute
    const result = await this.executeCompiled(recipe, context, compiled);

    // Update run count
    await this.db.query(
      "UPDATE workflow_recipes SET run_count = run_count + 1, last_run_at = datetime('now') WHERE id = ?",
      [recipeId]
    );

    return {
      success: true,
      output: result,
      run_count: 1,
      tokens_used: 0, // Compiled workflows run at 0 tokens
    };
  }

  /**
   * Compile a workflow recipe
   */
  private async compileWorkflow(
    recipe: WorkflowRecipe,
    context?: WorkflowContext
  ): Promise<CompiledWorkflow> {
    // Generate hash of recipe for cache key
    const hash = this.generateHash(recipe.recipe_json);

    // Parse JSON recipe
    const recipeData = JSON.parse(recipe.recipe_json);

    // Extract template and variables
    const template = recipeData.template || "";
    const variables = recipeData.variables || {};

    return {
      id: recipe.id,
      recipeId: recipe.id,
      compiled: true,
      hash,
      template,
      variables,
    };
  }

  /**
   * Execute compiled workflow
   */
  private async executeCompiled(
    recipe: WorkflowRecipe,
    context?: WorkflowContext,
    compiled?: CompiledWorkflow
  ): Promise<any> {
    const recipeData = JSON.parse(recipe.recipe_json);

    // Handle different recipe types
    switch (recipe.trigger_type) {
      case "manual":
        return this.executeManual(recipeData, context);
      case "scheduled":
        return this.executeScheduled(recipeData, context || { userId: recipe.user_id, variables: {}, timestamp: new Date().toISOString() });
      case "webhook":
        return this.executeWebhook(recipeData, context);
      default:
        throw new Error(`Unknown trigger type: ${recipe.trigger_type}`);
    }
  }

  /**
   * Manual workflow execution - pattern matching with templates
   */
  private async executeManual(
    recipeData: any,
    context?: WorkflowContext
  ): Promise<any> {
    const output: any = {
      matched: false,
      results: [],
    };

    if (context?.variables.pattern) {
      // Pattern matching
      const regex = new RegExp(context.variables.pattern, "gi");
      const text = context.variables.text || "";
      let match;
      while ((match = regex.exec(text)) !== null) {
        output.results.push({
          matched: match[0],
          index: match.index,
          groups: match.slice(1),
        });
      }
      output.matched = output.results.length > 0;
    }

    if (recipeData.template) {
      // Template substitution
      output.template = this.substituteTemplate(recipeData.template, context?.variables || {});
    }

    return output;
  }

  /**
   * Scheduled workflow execution
   */
  private async executeScheduled(
    recipeData: any,
    context: WorkflowContext
  ): Promise<any> {
    const output: any = {
      timestamp: context.timestamp,
      results: [],
    };

    if (recipeData.actions) {
      for (const action of recipeData.actions) {
        switch (action.type) {
          case "extract_expenses":
            output.results.push({
              type: "expense",
              data: this.extractExpensesFromCSV(action.csv),
            });
            break;
          case "parse_contacts":
            output.results.push({
              type: "contacts",
              data: this.parseContactCSV(action.csv),
            });
            break;
          case "generate_ics":
            output.results.push({
              type: "calendar",
              data: this.generateICSFromTemplate(action.template, context.variables),
            });
            break;
        }
      }
    }

    return output;
  }

  /**
   * Webhook workflow execution
   */
  private async executeWebhook(
    recipeData: any,
    context?: WorkflowContext
  ): Promise<any> {
    const output: any = {
      received: true,
      processed: false,
      webhookId: recipeData.webhookId,
    };

    if (recipeData.transform) {
      output.processed = true;
      output.data = this.transformPayload(context?.variables || {}, recipeData.transform);
    }

    return output;
  }

  // ==========================================================================
  // Helper methods
  // ==========================================================================

  private generateHash(input: string): string {
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
      const char = input.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return `0x${Math.abs(hash).toString(16).padStart(64, "0")}`;
  }

  private scheduleToNextRun(cron: string): string {
    // Simplified - in production use a cron library
    const now = new Date();
    const nextRun = new Date(now.getTime() + 3600000); // +1 hour
    return nextRun.toISOString();
  }

  private substituteTemplate(template: string, variables: Record<string, any>): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => variables[key] || "");
  }

  private extractExpensesFromCSV(csv: string): any[] {
    const lines = csv.split("\n");
    if (lines.length < 2) return [];

    const headers = lines[0].split(",").map(h => h.trim());
    const expenses = [];

    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(",");
      const expense: Record<string, any> = {};
      headers.forEach((h, idx) => {
        expense[h] = values[idx]?.trim();
      });
      expenses.push(expense);
    }

    return expenses;
  }

  private parseContactCSV(csv: string): any[] {
    return this.extractExpensesFromCSV(csv); // Same format different semantics
  }

  private generateICSFromTemplate(template: string, variables: Record<string, any>): string {
    const events = (variables.events || []);
    const header = `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//Kortexa//${template}//EN\n`;
    let body = "";

    for (const event of events) {
      body += `BEGIN:VEVENT\nSUMMARY:${event.title}\nDTSTART:${event.start}\nDTEND:${event.end}\nEND:VEVENT\n`;
    }

    return header + body + "END:VCALENDAR";
  }

  private transformPayload(payload: Record<string, any>, transform: any): Record<string, any> {
    // Simple JSON transformation - in production use jolt or similar
    const result: Record<string, any> = {};

    if (transform.operations) {
      for (const op of transform.operations) {
        switch (op.type) {
          case "copy":
            result[op.to] = payload[op.from];
            break;
          case "set":
            result[op.key] = op.value;
            break;
        }
      }
    }

    return result;
  }
}