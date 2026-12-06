/**
 * PrismaXPEventRepository — Story 028.
 *
 * The production adapter for the IXPEventRepository port.
 */

import { PrismaClient } from "@prisma/client";
import { Result } from "@/domain/shared/Result";
import type { IXPEventRepository } from "@/ports/repositories/IXPEventRepository";
import type { XPEvent, XPEventError, XPReason } from "@/domain/entities/XPEvent";

export class PrismaXPEventRepository implements IXPEventRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(event: XPEvent): Promise<Result<XPEvent, XPEventError>> {
    try {
      const row = await this.db.xPEvent.create({
        data: {
          id: event.id,
          userId: event.userId,
          amount: event.amount,
          reason: event.reason,
          refId: event.refId ?? null,
          awardKey: `legacy:${event.id}`,
        },
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByUserId(userId: string): Promise<Result<readonly XPEvent[], XPEventError>> {
    try {
      const rows = await this.db.xPEvent.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  /**
   * Sum a user's XP in the database. The caller used to read every
   * event and add them up in JS, which loads the whole XP history of
   * the user on every dashboard render.
   */
  async sumForUser(userId: string): Promise<Result<number, XPEventError>> {
    try {
      const aggregate = await this.db.xPEvent.aggregate({
        where: { userId },
        _sum: { amount: true },
      });
      return Result.ok(aggregate._sum.amount ?? 0);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  /**
   * Read a bounded window of a user's XP events. Used for the
   * "active days" streak buckets, which only need the last few days.
   */
  async findRecentByUserId(
    userId: string,
    since: Date,
    limit: number,
  ): Promise<Result<readonly XPEvent[], XPEventError>> {
    try {
      const rows = await this.db.xPEvent.findMany({
        where: { userId, createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  // ── Private helpers ────────────────────────────────────────

  private mapRow(row: {
    id: string;
    userId: string;
    amount: number;
    reason: string;
    refId: string | null;
    createdAt: Date;
  }): XPEvent {
    return {
      id: row.id,
      userId: row.userId,
      amount: row.amount,
      reason: row.reason as XPReason,
      refId: row.refId ?? undefined,
      createdAt: row.createdAt,
    };
  }
}
