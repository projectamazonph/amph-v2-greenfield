// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom" />

/**
 * NotificationBell — dropdown dismissal and focus contract.
 *
 * The dropdown is a role="dialog" panel, so it has to be dismissable
 * (Escape, click outside) and it has to take focus on open and hand it
 * back to the bell on close.
 */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NotificationView } from "@/app/actions/notification.action";

vi.mock("server-only", () => ({}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { NotificationBell } from "../NotificationBell";

const UNREAD_NOTIFICATION: NotificationView = {
  id: "n-1",
  type: "SYSTEM",
  title: "New feedback",
  body: "Your listing audit was reviewed.",
  href: "/dashboard",
  readAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const READ_NOTIFICATION: NotificationView = {
  ...UNREAD_NOTIFICATION,
  id: "n-2",
  title: "Welcome aboard",
  readAt: "2026-01-02T00:00:00.000Z",
};

function makeActions(notifications: NotificationView[]) {
  return {
    list: vi.fn(async () => ({
      ok: true as const,
      value: {
        notifications,
        unreadCount: notifications.filter((n) => n.readAt === null).length,
      },
    })),
    markRead: vi.fn(async () => ({ ok: true as const, value: { id: "n-1" } })),
    markAllRead: vi.fn(async () => ({ ok: true as const, value: { marked: 1 } })),
  };
}

describe("NotificationBell dropdown", () => {
  afterEach(() => {
    cleanup();
  });

  it("opens, moves focus into the panel, and closes on Escape with focus back on the bell", async () => {
    const user = userEvent.setup();
    render(<NotificationBell actions={makeActions([UNREAD_NOTIFICATION])} />);

    const bell = screen.getByRole("button", { name: /Notifications/ });
    await user.click(bell);

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toHaveFocus());

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(bell).toHaveFocus();
  });

  it("closes when the user clicks outside the panel", async () => {
    const user = userEvent.setup();
    render(<NotificationBell actions={makeActions([UNREAD_NOTIFICATION])} />);

    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await screen.findByRole("dialog");

    await user.click(document.body);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("exposes the unread state as text, not only as a background colour", async () => {
    const user = userEvent.setup();
    render(<NotificationBell actions={makeActions([UNREAD_NOTIFICATION, READ_NOTIFICATION])} />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /unread/i })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: /unread/i }));
    await screen.findByRole("dialog");

    const unreadLabel = screen.getByText("Unread");
    expect(unreadLabel).toHaveClass("sr-only");
    expect(screen.getAllByText("Unread")).toHaveLength(1);
  });
});
