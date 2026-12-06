"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "@phosphor-icons/react";
import type { NotificationActionResult, NotificationView } from "@/app/actions/notification.action";
import styles from "./NotificationBell.module.css";

const POLL_MS = 30_000;

interface BellState {
  notifications: NotificationView[];
  unreadCount: number;
}

export interface NotificationBellActions {
  list: () => Promise<
    NotificationActionResult<{ notifications: NotificationView[]; unreadCount: number }>
  >;
  markRead: (id: string) => Promise<NotificationActionResult<{ id: string }>>;
  markAllRead: () => Promise<NotificationActionResult<{ marked: number }>>;
}

interface NotificationBellProps {
  /**
   * Server-action bindings, passed down from a server parent
   * (StudentShell). Absent in unit tests and static renders: the
   * bell shows without a badge and never polls.
   */
  actions?: NotificationBellActions;
}

/**
 * NotificationBell — in-app notification bell (P3-87).
 *
 * Polls the list action every 30s. Shows the unread count as a
 * badge; clicking an item marks it read (best-effort, the dropdown
 * closes regardless). "Mark all read" zeroes the badge. Failures
 * are silent: the bell keeps the last good state and retries on
 * the next poll.
 */
export function NotificationBell({ actions }: NotificationBellProps) {
  const [state, setState] = useState<BellState>({ notifications: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  /** True once the panel has been opened, so mount does not steal focus. */
  const hasOpenedRef = useRef(false);
  /** Set when the panel closes because an item was activated, so the focus
   *  is not pulled back to the bell while the navigation is happening. */
  const skipFocusRestoreRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!actions) return;
    try {
      const result = await actions.list();
      if (result.ok) {
        setState({
          notifications: [...result.value.notifications],
          unreadCount: result.value.unreadCount,
        });
      }
    } catch {
      // Silent: keep last good state, retry on next poll.
    }
  }, [actions]);

  useEffect(() => {
    if (!actions) return;
    void refresh();
    timerRef.current = setInterval(() => {
      void refresh();
    }, POLL_MS);
    return () => {
      if (timerRef.current !== null) clearInterval(timerRef.current);
    };
  }, [actions, refresh]);

  // Dismiss the panel: Escape anywhere, or a click outside the bell.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const wrapper = wrapperRef.current;
      if (!wrapper || !(e.target instanceof Node)) return;
      if (!wrapper.contains(e.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open]);

  // Move focus into the panel on open, and back to the bell on close.
  useEffect(() => {
    if (open) {
      hasOpenedRef.current = true;
      dropdownRef.current?.focus();
      return;
    }
    if (!hasOpenedRef.current) return;
    if (skipFocusRestoreRef.current) {
      skipFocusRestoreRef.current = false;
      return;
    }
    bellRef.current?.focus();
  }, [open]);

  async function onItemClick(id: string) {
    skipFocusRestoreRef.current = true;
    setOpen(false);
    if (!actions) return;
    try {
      const result = await actions.markRead(id);
      if (result.ok) {
        setState((current) => ({
          notifications: current.notifications.map((n) =>
            n.id === id ? { ...n, readAt: new Date().toISOString() } : n,
          ),
          unreadCount: Math.max(0, current.unreadCount - 1),
        }));
      }
    } catch {
      // Silent: the server state is unchanged; next poll reconciles.
    }
  }

  async function onMarkAllRead() {
    if (!actions) return;
    try {
      const result = await actions.markAllRead();
      if (result.ok) {
        setState((current) => ({
          notifications: current.notifications.map((n) => ({
            ...n,
            readAt: n.readAt ?? new Date().toISOString(),
          })),
          unreadCount: 0,
        }));
      }
    } catch {
      // Silent: next poll reconciles.
    }
  }

  return (
    <div className={styles.wrapper} ref={wrapperRef}>
      <button
        ref={bellRef}
        type="button"
        className={styles.bell}
        aria-label={
          state.unreadCount > 0 ? `Notifications, ${state.unreadCount} unread` : "Notifications"
        }
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Bell size={20} weight="bold" aria-hidden="true" />
        {state.unreadCount > 0 ? (
          <span className={styles.badge} aria-hidden="true">
            {state.unreadCount > 9 ? "9+" : state.unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          ref={dropdownRef}
          className={styles.dropdown}
          role="dialog"
          aria-label="Notifications"
          tabIndex={-1}
        >
          <div className={styles.dropdownHead}>
            <strong>Notifications</strong>
            {state.unreadCount > 0 ? (
              <button type="button" className={styles.markAll} onClick={onMarkAllRead}>
                Mark all read
              </button>
            ) : null}
          </div>
          {state.notifications.length === 0 ? (
            <p className={styles.empty}>No notifications yet.</p>
          ) : (
            <ul className={styles.list}>
              {state.notifications.slice(0, 10).map((n) => (
                <li key={n.id} className={n.readAt === null ? styles.unread : styles.read}>
                  {n.href ? (
                    <Link
                      href={n.href}
                      className={styles.item}
                      onClick={() => void onItemClick(n.id)}
                    >
                      {n.readAt === null ? <span className="sr-only">Unread</span> : null}
                      <span className={styles.itemTitle}>{n.title}</span>
                      <span className={styles.itemBody}>{n.body}</span>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={styles.item}
                      onClick={() => void onItemClick(n.id)}
                    >
                      {n.readAt === null ? <span className="sr-only">Unread</span> : null}
                      <span className={styles.itemTitle}>{n.title}</span>
                      <span className={styles.itemBody}>{n.body}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
