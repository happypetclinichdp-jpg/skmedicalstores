import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { getOrCreateUser } from './knowledge.ts';
import { type DbPickedDriveFile, pickedDriveFiles, users } from './schema.ts';

export interface PickedDriveFileInput {
  driveFileId: string;
  name: string;
  mimeType: string;
  url: string;
  iconUrl?: string | null;
  sizeBytes?: number | null;
  category?: string;
  notes?: string;
}

export async function listPickedDriveFiles(uid: string): Promise<DbPickedDriveFile[]> {
  try {
    const rows = await db
      .select({ file: pickedDriveFiles })
      .from(pickedDriveFiles)
      .innerJoin(users, eq(pickedDriveFiles.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(pickedDriveFiles.createdAt));

    return rows.map((row) => row.file);
  } catch (error) {
    console.error('Failed to list picked Drive files:', error);
    throw new Error('Unable to load pinned clinic files. Please try again later.', {
      cause: error,
    });
  }
}

export async function savePickedDriveFiles(
  uid: string,
  email: string,
  items: PickedDriveFileInput[]
): Promise<DbPickedDriveFile[]> {
  try {
    const user = await getOrCreateUser(uid, email);
    const saved: DbPickedDriveFile[] = [];

    for (const item of items) {
      const existing = await db
        .select()
        .from(pickedDriveFiles)
        .where(
          and(
            eq(pickedDriveFiles.userId, user.id),
            eq(pickedDriveFiles.driveFileId, item.driveFileId)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        const updated = await db
          .update(pickedDriveFiles)
          .set({
            name: item.name,
            mimeType: item.mimeType,
            url: item.url,
            iconUrl: item.iconUrl ?? existing[0].iconUrl,
            sizeBytes:
              typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes)
                ? Math.round(item.sizeBytes)
                : existing[0].sizeBytes,
          })
          .where(eq(pickedDriveFiles.id, existing[0].id))
          .returning();
        if (updated[0]) saved.push(updated[0]);
      } else {
        const inserted = await db
          .insert(pickedDriveFiles)
          .values({
            userId: user.id,
            driveFileId: item.driveFileId,
            name: item.name,
            mimeType: item.mimeType,
            url: item.url,
            iconUrl: item.iconUrl ?? null,
            sizeBytes:
              typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes)
                ? Math.round(item.sizeBytes)
                : null,
            category: item.category || 'Clinic Record',
            notes: item.notes || '',
          })
          .returning();
        if (inserted[0]) saved.push(inserted[0]);
      }
    }

    return saved;
  } catch (error) {
    console.error('Failed to save picked Drive files:', error);
    throw new Error('Unable to save selected files. Please try again later.', {
      cause: error,
    });
  }
}

export async function updatePickedDriveFile(
  uid: string,
  id: number,
  patch: { category?: string; notes?: string }
): Promise<DbPickedDriveFile | null> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return null;

    const updateValues: Partial<typeof pickedDriveFiles.$inferInsert> = {};
    if (patch.category !== undefined) updateValues.category = patch.category;
    if (patch.notes !== undefined) updateValues.notes = patch.notes;

    const updated = await db
      .update(pickedDriveFiles)
      .set(updateValues)
      .where(and(eq(pickedDriveFiles.id, id), eq(pickedDriveFiles.userId, userRows[0].id)))
      .returning();

    return updated[0] ?? null;
  } catch (error) {
    console.error('Failed to update picked Drive file:', error);
    throw new Error('Unable to update pinned file details. Please try again later.', {
      cause: error,
    });
  }
}

export async function deletePickedDriveFile(uid: string, id: number): Promise<boolean> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return false;

    const deleted = await db
      .delete(pickedDriveFiles)
      .where(and(eq(pickedDriveFiles.id, id), eq(pickedDriveFiles.userId, userRows[0].id)))
      .returning();

    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete picked Drive file:', error);
    throw new Error('Unable to remove pinned file. Please try again later.', {
      cause: error,
    });
  }
}
