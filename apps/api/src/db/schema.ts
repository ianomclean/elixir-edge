import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Proves the database is reachable and migrated. Times are UTC ISO-8601 strings. */
export const health = sqliteTable("health", {
  id: integer("id").primaryKey(),
  checkedAt: text("checked_at").notNull(),
});
