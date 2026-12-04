import { prisma } from "@asafarim/db";
import type { RunTx } from "@/lib/link-store";

/** The link store's transactions on Hub's Prisma client (platform DB). */
export const prismaTx: RunTx = (fn) =>
  prisma.$transaction((tx) =>
    fn({
      query: (sql, params) => tx.$queryRawUnsafe(sql, ...params),
      exec: (sql, params) => tx.$executeRawUnsafe(sql, ...params),
    }),
  );
