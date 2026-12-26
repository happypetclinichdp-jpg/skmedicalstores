import { relations } from 'drizzle-orm';
import { boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const vetProtocols = pgTable('vet_protocols', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  species: text('species').notNull(),
  category: text('category').notNull(),
  severity: text('severity').notNull(),
  symptoms: text('symptoms').notNull(),
  standardDosage: text('standard_dosage').notNull(),
  treatmentProtocol: text('treatment_protocol').notNull(),
  withdrawalPeriod: text('withdrawal_period').notNull(),
  precautions: text('precautions').notNull(),
  isBookmarked: boolean('is_bookmarked').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const pickedDriveFiles = pgTable('picked_drive_files', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  driveFileId: text('drive_file_id').notNull(),
  name: text('name').notNull(),
  mimeType: text('mime_type').notNull(),
  url: text('url').notNull(),
  iconUrl: text('icon_url'),
  sizeBytes: integer('size_bytes'),
  category: text('category').default('Clinic Record').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  vetProtocols: many(vetProtocols),
  pickedDriveFiles: many(pickedDriveFiles),
}));

export const vetProtocolsRelations = relations(vetProtocols, ({ one }) => ({
  author: one(users, {
    fields: [vetProtocols.userId],
    references: [users.id],
  }),
}));

export const pickedDriveFilesRelations = relations(pickedDriveFiles, ({ one }) => ({
  owner: one(users, {
    fields: [pickedDriveFiles.userId],
    references: [users.id],
  }),
}));

export type DbUser = typeof users.$inferSelect;
export type DbVetProtocol = typeof vetProtocols.$inferSelect;
export type DbPickedDriveFile = typeof pickedDriveFiles.$inferSelect;
