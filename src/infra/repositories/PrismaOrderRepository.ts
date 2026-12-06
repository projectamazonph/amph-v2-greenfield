/**
 * PrismaOrderRepository, production adapter for IOrderRepository.
 *
 * P0-2 follow-up: orders (and the money that flows through them) were
 * previously in-process only (InMemoryOrderRepository), so every order
 * vanished on cold start / redeploy and a webhook hitting a different
 * serverless instance could never find the order it needed to mark PAID.
 * This adapter persists orders to PostgreSQL so checkout, the PayMongo
 * webhook, and refunds all observe the same order state.
 *
 * The `status` column (added in migration 20260722000000_order_status)
 * carries the domain `PaymentStatus` state machine directly. It is
 * distinct from `paymongoStatus`, which is PayMongo's own vocabulary and
 * has no "DRAFT" equivalent (an order is DRAFT before a checkout session
 * exists at all).
 */

import { PrismaClient, Prisma } from "@prisma/client";
import { Result } from "@/domain/shared/Result";
import { Order } from "@/domain/entities/Order";
import type { IOrderRepository, OrderError } from "@/ports/repositories/OrderRepository";
import { PaymentStatus } from "@/domain/values/PaymentStatus";

interface PrismaOrderRow {
  id: string;
  userId: string;
  courseId: string;
  status: string;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  paymongoPaymentId: string | null;
  paymongoCheckoutUrl: string | null;
  paymongoStatus: string | null;
  paymongoPaidAt: Date | null;
  installmentMonths: number | null;
  installmentMonthlyMinor: number | null;
  refundReason: string | null;
  refundRequestedAt: Date | null;
  refundProcessedAt: Date | null;
  refundAmountMinor: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export class PrismaOrderRepository implements IOrderRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(order: Order): Promise<Result<Order, OrderError>> {
    try {
      const row = await this.db.order.create({
        data: {
          id: order.id,
          userId: order.userId,
          courseId: order.courseId,
          status: order.status,
          subtotalMinor: order.subtotalMinor,
          discountMinor: order.discountMinor,
          totalMinor: order.totalMinor,
          currency: order.currency,
          paymongoPaymentId: order.paymongoPaymentId,
          paymongoCheckoutUrl: order.paymongoCheckoutUrl,
          paymongoStatus: order.paymongoStatus,
          paymongoPaidAt: order.paymongoPaidAt,
          installmentMonths: order.installmentMonths,
          installmentMonthlyMinor: order.installmentMonthlyMinor,
          refundReason: order.refundReason,
          refundRequestedAt: order.refundRequestedAt,
          refundProcessedAt: order.refundProcessedAt,
          refundAmountMinor: order.refundAmountMinor,
        },
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findById(id: string): Promise<Result<Order, OrderError>> {
    try {
      const row = await this.db.order.findUnique({ where: { id } });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByPaymongoPaymentId(paymongoPaymentId: string): Promise<Result<Order, OrderError>> {
    try {
      const row = await this.db.order.findUnique({ where: { paymongoPaymentId } });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByUserId(userId: string): Promise<Result<Order[], OrderError>> {
    try {
      const rows = await this.db.order.findMany({ where: { userId } });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async listAll(filters?: { status?: PaymentStatus }): Promise<Result<Order[], OrderError>> {
    try {
      const rows = await this.db.order.findMany({
        where: filters?.status ? { status: filters.status } : undefined,
        orderBy: { createdAt: "desc" },
      });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async listPaginated(filters: {
    status?: PaymentStatus;
    page?: number;
    pageSize?: number;
  }): Promise<
    Result<{ orders: readonly Order[]; total: number; page: number; pageSize: number }, OrderError>
  > {
    const page = Math.max(1, Math.floor(filters.page ?? 1));
    const rawPageSize = Math.max(1, Math.floor(filters.pageSize ?? 25));
    // Cap pageSize at 50 server-side to prevent runaway queries
    const pageSize = Math.min(rawPageSize, 50);
    const skip = (page - 1) * pageSize;

    try {
      const [rows, total] = await Promise.all([
        this.db.order.findMany({
          where: filters.status ? { status: filters.status } : undefined,
          orderBy: { createdAt: "desc" },
          take: pageSize,
          skip,
        }),
        this.db.order.count({
          where: filters.status ? { status: filters.status } : undefined,
        }),
      ]);
      return Result.ok({
        orders: rows.map((r) => this.mapRow(r)),
        total,
        page,
        pageSize,
      });
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  // STORY-062: admin list of refund requests. A refund request is any
  // order with refundRequestedAt IS NOT NULL. Filter by `status` to
  // distinguish pending (no refundProcessedAt) from processed
  // (refundProcessedAt IS NOT NULL). Cursor pagination uses a
  // compound {refundRequestedAt, id} cursor so paginating through
  // requests with identical timestamps is still stable.
  async listRefundRequests(filters: {
    status?: "pending" | "processed";
    cursor?: string;
    limit?: number;
  }): Promise<
    Result<{ orders: readonly Order[]; nextCursor: string | null; total: number }, OrderError>
  > {
    const limit = Math.min(filters.limit ?? 50, 100);

    // Build the Prisma where clause. We always require
    // refundRequestedAt: { not: null } because the entire concept of
    // a "refund request" depends on that field being set.
    const where = this.refundRequestWhere(filters.status);

    // Decode cursor: "{refundRequestedAt.toISOString()}::{id}"
    let cursorId: string | undefined;
    let cursorRequestedAt: Date | undefined;
    if (filters.cursor) {
      const sepIdx = filters.cursor.indexOf("::");
      if (sepIdx > 0) {
        const ts = filters.cursor.slice(0, sepIdx);
        cursorId = filters.cursor.slice(sepIdx + 2);
        cursorRequestedAt = new Date(ts);
      }
    }

    // Prisma's compound-cursor syntax mirrors the audit-log pattern.
    // skip: 1 is required to avoid re-returning the cursor row itself.
    // The compound-cursor field name `id_refundRequestedAt` follows the
    // same pattern used by PrismaAuditLog (`id_createdAt`) and is the
    // standard Prisma compound-cursor syntax; the Prisma type generator
    // doesn't know about cursor field combinations for non-unique
    // compound indexes, so we cast.
    const cursor =
      cursorId && cursorRequestedAt
        ? ({
            id_refundRequestedAt: {
              id: cursorId,
              refundRequestedAt: cursorRequestedAt,
            },
          } as unknown as { id: string })
        : undefined;
    const skip = cursor ? 1 : undefined;

    try {
      const [rows, total] = await Promise.all([
        this.db.order.findMany({
          where,
          orderBy: [{ refundRequestedAt: "desc" }, { id: "desc" }],
          take: limit,
          skip,
          cursor,
        }),
        this.db.order.count({ where }),
      ]);

      const orders = rows
        .filter((row): row is NonNullable<typeof row> => row !== null)
        .map((r) => this.mapRow(r));

      let nextCursor: string | null = null;
      if (rows.length === limit && rows.length > 0) {
        const last = rows[rows.length - 1];
        if (last && last.refundRequestedAt) {
          nextCursor = `${last.refundRequestedAt.toISOString()}::${last.id}`;
        }
      }

      return Result.ok({ orders, nextCursor, total });
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  /**
   * Sum the totalMinor of every PAID order, in minor units.
   *
   * The aggregation happens in the database so the caller divides by
   * 100 once, at the end, instead of accumulating floats per order.
   */
  async sumPaidTotalMinor(): Promise<Result<number, OrderError>> {
    try {
      const agg = await this.db.order.aggregate({
        where: { status: "PAID" },
        _sum: { totalMinor: true },
      });
      const total = agg._sum.totalMinor;
      return Result.ok(typeof total === "number" ? total : 0);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  /**
   * Count the refund requests, using the same filter as
   * listRefundRequests() so the two can never disagree.
   */
  async countRefundRequests(filters: {
    status?: "pending" | "processed";
  }): Promise<Result<number, OrderError>> {
    try {
      const count = await this.db.order.count({
        where: this.refundRequestWhere(filters.status),
      });
      return Result.ok(count);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  /**
   * Prisma filter for the refund-request set.
   *
   * A refund request is any order with refundRequestedAt set. The
   * status narrows it to the requests that have not been processed yet
   * ("pending") or the ones that have ("processed").
   */
  private refundRequestWhere(status?: "pending" | "processed"): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = { refundRequestedAt: { not: null } };
    if (status === "pending") {
      where.refundProcessedAt = null;
    } else if (status === "processed") {
      where.refundProcessedAt = { not: null };
    }
    return where;
  }

  async update(order: Order): Promise<Result<Order, OrderError>> {
    try {
      const row = await this.db.order.update({
        where: { id: order.id },
        data: {
          status: order.status,
          paymongoPaymentId: order.paymongoPaymentId,
          paymongoCheckoutUrl: order.paymongoCheckoutUrl,
          paymongoStatus: order.paymongoStatus,
          paymongoPaidAt: order.paymongoPaidAt,
          installmentMonths: order.installmentMonths,
          installmentMonthlyMinor: order.installmentMonthlyMinor,
          refundReason: order.refundReason,
          refundRequestedAt: order.refundRequestedAt,
          refundProcessedAt: order.refundProcessedAt,
          refundAmountMinor: order.refundAmountMinor,
        },
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findPaidForUserAndCourse(
    userId: string,
    courseId: string,
  ): Promise<Result<Order | null, OrderError>> {
    try {
      const row = await this.db.order.findFirst({
        where: { userId, courseId, status: "PAID" satisfies PaymentStatus },
      });
      return Result.ok(row ? this.mapRow(row) : null);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  private mapRow(row: PrismaOrderRow): Order {
    if (!PaymentStatus.isValid(row.status)) {
      // Caught by the surrounding try/catch in every caller and
      // turned into a db_error. A corrupt or legacy status value
      // must not silently hydrate an Order that bypasses the
      // entity's mark*() transition guards.
      throw new Error(`Order ${row.id} has an invalid persisted status: "${row.status}"`);
    }
    return Order.hydrate({
      id: row.id,
      userId: row.userId,
      courseId: row.courseId,
      status: row.status,
      subtotalMinor: row.subtotalMinor,
      discountMinor: row.discountMinor,
      totalMinor: row.totalMinor,
      currency: row.currency,
      paymongoPaymentId: row.paymongoPaymentId,
      paymongoCheckoutUrl: row.paymongoCheckoutUrl,
      paymongoStatus: row.paymongoStatus,
      paymongoPaidAt: row.paymongoPaidAt,
      installmentMonths: row.installmentMonths,
      installmentMonthlyMinor: row.installmentMonthlyMinor,
      refundReason: row.refundReason,
      refundRequestedAt: row.refundRequestedAt,
      refundProcessedAt: row.refundProcessedAt,
      refundAmountMinor: row.refundAmountMinor,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
