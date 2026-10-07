// Cost counter: record what each paid provider call really cost, so margins
// are measured, not estimated (see the Reelo spec, "Coûts").
import 'server-only';
import type { Prisma, PrismaClient } from '@prisma/client';

export interface UsageInput {
  userId: string | null;
  refType: 'trial' | 'video';
  refId: string;
  provider: string;
  model: string;
  units: number;
  unit: 'second' | 'image' | 'character' | 'token';
  costMicroUsd: number;
}

export async function recordUsage(
  db: PrismaClient | Prisma.TransactionClient,
  input: UsageInput,
): Promise<void> {
  await db.providerUsage.create({
    data: { ...input, costMicroUsd: Math.round(input.costMicroUsd) },
  });
}
