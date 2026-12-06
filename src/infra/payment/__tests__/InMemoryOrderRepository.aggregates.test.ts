/**
 * InMemoryOrderRepository.aggregates.test.ts: the database-side
 * aggregates that back the admin dashboard's "total revenue" and
 * "pending refunds" tiles.
 *
 * The fake has to honour the same postconditions as
 * PrismaOrderRepository.sumPaidTotalMinor() and
 * PrismaOrderRepository.countRefundRequests(): the revenue sum is over
 * integer minor units of paid orders only, and the refund count is not
 * capped by any list limit.
 */

import { describe, it, expect } from "vitest";
import { InMemoryOrderRepository } from "@/infra/payment/InMemoryOrderRepository";
import { Order } from "@/domain/entities/Order";

function makeOrder(id: string, userId: string, totalMinor = 1000): Order {
  return Order.create({
    id,
    userId,
    courseId: "c1",
    subtotalMinor: totalMinor,
    discountMinor: 0,
    totalMinor,
    currency: "PHP",
  });
}

function makePaidOrder(id: string, userId: string, totalMinor = 1000): Order {
  const order = makeOrder(id, userId, totalMinor);
  const pending = order.markPending(`pay_${id}`, "https://example.com/checkout");
  if (!pending.ok) throw new Error("markPending failed");
  const paid = order.markPaid();
  if (!paid.ok) throw new Error("markPaid failed");
  return order;
}

function makeRefundRequest(id: string, userId: string, totalMinor = 1000): Order {
  const order = makePaidOrder(id, userId, totalMinor);
  const requested = order.requestRefund("Changed my mind", new Date());
  if (!requested.ok) throw new Error("requestRefund failed");
  return order;
}

describe("InMemoryOrderRepository.sumPaidTotalMinor", () => {
  it("sums the totalMinor of the paid orders only", async () => {
    const repo = new InMemoryOrderRepository();
    await repo.create(makePaidOrder("o1", "u1", 50000));
    await repo.create(makePaidOrder("o2", "u1", 12500));
    // Not paid, so it must not be counted.
    await repo.create(makeOrder("o3", "u1", 99900));

    const result = await repo.sumPaidTotalMinor();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(62500);
  });

  it("returns 0 when there is no paid order", async () => {
    const repo = new InMemoryOrderRepository();
    await repo.create(makeOrder("o1", "u1"));

    const result = await repo.sumPaidTotalMinor();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(0);
  });

  it("sums integer minor units, so the caller divides by 100 once", async () => {
    const repo = new InMemoryOrderRepository();
    await repo.create(makePaidOrder("o1", "u1", 3333));
    await repo.create(makePaidOrder("o2", "u1", 3333));
    await repo.create(makePaidOrder("o3", "u1", 3333));

    const result = await repo.sumPaidTotalMinor();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(9999);
    expect(result.value / 100).toBe(99.99);
  });
});

describe("InMemoryOrderRepository.countRefundRequests", () => {
  it("counts the pending refund requests", async () => {
    const repo = new InMemoryOrderRepository();
    await repo.create(makeRefundRequest("o1", "u1"));
    await repo.create(makeRefundRequest("o2", "u2"));
    // Paid, but nobody asked for a refund.
    await repo.create(makePaidOrder("o3", "u3"));

    const result = await repo.countRefundRequests({ status: "pending" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(2);
  });

  it("counts the processed refund requests", async () => {
    const repo = new InMemoryOrderRepository();
    const processed = makeRefundRequest("o1", "u1");
    const refunded = processed.markRefunded("Approved", 1000);
    if (!refunded.ok) throw new Error("markRefunded failed");
    await repo.create(processed);
    await repo.create(makeRefundRequest("o2", "u2"));

    const result = await repo.countRefundRequests({ status: "processed" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(1);
  });

  it("counts every refund request when no status is given", async () => {
    const repo = new InMemoryOrderRepository();
    const processed = makeRefundRequest("o1", "u1");
    const refunded = processed.markRefunded("Approved", 1000);
    if (!refunded.ok) throw new Error("markRefunded failed");
    await repo.create(processed);
    await repo.create(makeRefundRequest("o2", "u2"));
    await repo.create(makePaidOrder("o3", "u3"));

    const result = await repo.countRefundRequests({});

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(2);
  });

  it("is not capped by the refund list limit (150 pending requests)", async () => {
    const repo = new InMemoryOrderRepository();
    for (let i = 0; i < 150; i++) {
      await repo.create(makeRefundRequest(`o${i}`, "u1"));
    }

    const result = await repo.countRefundRequests({ status: "pending" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(150);
  });
});
