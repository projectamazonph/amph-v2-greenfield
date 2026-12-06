/**
 * IXPEventRepository — port for persisting XP events.
 *
 * STORY-028: XPService + XP display on dashboard.
 */

import { Result } from "@/domain/shared/Result";
import type { XPEvent, XPEventError } from "@/domain/entities/XPEvent";

export interface IXPEventRepository {
  /**
   * Persist an XP event. Returns the created event on success.
   */
  create(event: XPEvent): Promise<Result<XPEvent, XPEventError>>;

  /**
   * Find all XP events for a user, newest first.
   *
   * This reads every row the user ever earned. Callers that only need
   * a total must use `sumForUser`; callers that only need the last few
   * days must use `findRecentByUserId`.
   */
  findByUserId(userId: string): Promise<Result<readonly XPEvent[], XPEventError>>;

  /**
   * Sum a user's XP in the database, without reading the rows.
   *
   * @param userId - User UUID
   * @returns The total XP the user has earned, 0 when the user has no
   * XP events
   *
   * Errors: `db_error` — database failure.
   * Idempotent: Yes — reading does not mutate state.
   * Postconditions: Returns the sum of `amount` over every XP event of
   * that user. Never throws; a failed aggregate is a db_error.
   */
  sumForUser(userId: string): Promise<Result<number, XPEventError>>;

  /**
   * Find a user's XP events newer than a cutoff, newest first, capped
   * at `limit` rows.
   *
   * @param userId - User UUID
   * @param since - Inclusive lower bound on `createdAt`
   * @param limit - Maximum number of rows to return
   * @returns The matching events, newest first
   *
   * Errors: `db_error` — database failure.
   * Idempotent: Yes — reading does not mutate state.
   * Postconditions: Returns an empty array when the user has no event
   * in the window. Never returns more than `limit` rows.
   */
  findRecentByUserId(
    userId: string,
    since: Date,
    limit: number,
  ): Promise<Result<readonly XPEvent[], XPEventError>>;
}
