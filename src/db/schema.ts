import { boolean, integer, real, text, timestamp, pgTable } from "drizzle-orm/pg-core";

export const workspaceSettings = pgTable("workspace_settings", {
  id: text("id").primaryKey(),
  userName: text("user_name").notNull().default(""),
  responseStyle: text("response_style").notNull().default("balanced"),
  activeMode: text("active_mode").notNull().default("chat"),
  selectedModelId: text("selected_model_id").notNull().default("auto"),
  temperature: real("temperature").notNull().default(0.7),
  maxTokens: integer("max_tokens").notNull().default(2048),
  codeMaxTokens: integer("code_max_tokens").notNull().default(100000),
  aspectRatio: text("aspect_ratio").notNull().default("1:1"),
  refineImagePrompt: boolean("refine_image_prompt").notNull().default(true),
  theme: text("theme").notNull().default("carbon"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  mode: text("mode").notNull().default("chat"),
  modelId: text("model_id").notNull().default(""),
  previewSnippet: text("preview_snippet").notNull().default(""),
  pinned: boolean("pinned").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  mode: text("mode").notNull().default("chat"),
  content: text("content").notNull().default(""),
  reasoning: text("reasoning").notNull().default(""),
  modelId: text("model_id").notNull().default(""),
  attachmentName: text("attachment_name"),
  attachmentData: text("attachment_data"),
  generatedImage: text("generated_image"),
  isError: boolean("is_error").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
