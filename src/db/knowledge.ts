import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { type DbVetProtocol, users, vetProtocols } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}

export interface CreateProtocolInput {
  title: string;
  species: string;
  category: string;
  severity: string;
  symptoms: string;
  standardDosage: string;
  treatmentProtocol: string;
  withdrawalPeriod: string;
  precautions: string;
  isBookmarked?: boolean;
}

export async function listUserProtocols(uid: string): Promise<DbVetProtocol[]> {
  try {
    const rows = await db
      .select({
        id: vetProtocols.id,
        userId: vetProtocols.userId,
        title: vetProtocols.title,
        species: vetProtocols.species,
        category: vetProtocols.category,
        severity: vetProtocols.severity,
        symptoms: vetProtocols.symptoms,
        standardDosage: vetProtocols.standardDosage,
        treatmentProtocol: vetProtocols.treatmentProtocol,
        withdrawalPeriod: vetProtocols.withdrawalPeriod,
        precautions: vetProtocols.precautions,
        isBookmarked: vetProtocols.isBookmarked,
        createdAt: vetProtocols.createdAt,
        updatedAt: vetProtocols.updatedAt,
      })
      .from(vetProtocols)
      .innerJoin(users, eq(vetProtocols.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(vetProtocols.updatedAt));

    return rows;
  } catch (error) {
    console.error('Database query failed listing vet protocols:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createUserProtocol(
  uid: string,
  email: string,
  input: CreateProtocolInput
): Promise<DbVetProtocol> {
  try {
    const user = await getOrCreateUser(uid, email);
    const inserted = await db
      .insert(vetProtocols)
      .values({
        userId: user.id,
        title: input.title,
        species: input.species,
        category: input.category,
        severity: input.severity,
        symptoms: input.symptoms,
        standardDosage: input.standardDosage,
        treatmentProtocol: input.treatmentProtocol,
        withdrawalPeriod: input.withdrawalPeriod,
        precautions: input.precautions,
        isBookmarked: Boolean(input.isBookmarked),
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database insert failed creating vet protocol:', error);
    throw new Error('Unable to save protocol right now.', { cause: error });
  }
}

export async function updateUserProtocol(
  uid: string,
  protocolId: number,
  patch: Partial<CreateProtocolInput>
): Promise<DbVetProtocol | null> {
  try {
    const foundUser = await db.select().from(users).where(eq(users.uid, uid));
    const user = foundUser[0];
    if (!user) return null;

    const updated = await db
      .update(vetProtocols)
      .set({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.species !== undefined ? { species: patch.species } : {}),
        ...(patch.category !== undefined ? { category: patch.category } : {}),
        ...(patch.severity !== undefined ? { severity: patch.severity } : {}),
        ...(patch.symptoms !== undefined ? { symptoms: patch.symptoms } : {}),
        ...(patch.standardDosage !== undefined ? { standardDosage: patch.standardDosage } : {}),
        ...(patch.treatmentProtocol !== undefined ? { treatmentProtocol: patch.treatmentProtocol } : {}),
        ...(patch.withdrawalPeriod !== undefined ? { withdrawalPeriod: patch.withdrawalPeriod } : {}),
        ...(patch.precautions !== undefined ? { precautions: patch.precautions } : {}),
        ...(patch.isBookmarked !== undefined ? { isBookmarked: patch.isBookmarked } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(vetProtocols.id, protocolId), eq(vetProtocols.userId, user.id)))
      .returning();

    return updated[0] ?? null;
  } catch (error) {
    console.error('Database update failed updating vet protocol:', error);
    throw new Error('Unable to update protocol right now.', { cause: error });
  }
}

export async function deleteUserProtocol(uid: string, protocolId: number): Promise<boolean> {
  try {
    const foundUser = await db.select().from(users).where(eq(users.uid, uid));
    const user = foundUser[0];
    if (!user) return false;

    const deleted = await db
      .delete(vetProtocols)
      .where(and(eq(vetProtocols.id, protocolId), eq(vetProtocols.userId, user.id)))
      .returning();

    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed deleting vet protocol:', error);
    throw new Error('Unable to delete protocol right now.', { cause: error });
  }
}
