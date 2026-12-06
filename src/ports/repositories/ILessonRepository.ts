/**
 * ILessonRepository — port for persisting and querying lessons.
 *
 * STORY-048c. Same shape as IModuleRepository; the difference is
 * scoped at the entity level (lessons have a `type` + `content`).
 */

import type { Result } from "@/domain/shared/Result";
import type { Lesson, LessonType } from "@/domain/entities/Lesson";

export type LessonError = { kind: "not_found" } | { kind: "db_error"; message: string };

/**
 * A lesson without its `content` body. Listing surfaces (catalog
 * module cards, lesson indexes) need the id, title, type, planned
 * minutes and display order — none of the JSON lesson body, which is
 * the expensive column to read.
 */
export interface LessonSummary {
  readonly id: string;
  readonly moduleId: string;
  readonly title: string;
  readonly type: LessonType;
  /** Planned learner time in minutes. */
  readonly plannedMinutes: number;
  readonly displayOrder: number;
}

export interface ILessonRepository {
  /**
   * List all lessons for a module, sorted by displayOrder ascending.
   */
  findByModuleId(moduleId: string): Promise<Result<readonly Lesson[], LessonError>>;

  /**
   * List the lessons of several modules in one query, sorted by
   * displayOrder ascending.
   *
   * The per-module variant above costs one query per module. A page
   * that renders a whole course must use this batch method instead.
   *
   * @param moduleIds - Module UUIDs to read
   * @returns Every lesson of every given module, sorted by
   * displayOrder ascending
   *
   * Errors: `db_error` — database failure.
   * Idempotent: Yes — reading does not mutate state.
   * Postconditions: Returns an empty array for an empty input list or
   * when none of the modules have lessons. Lessons of modules that were
   * not asked for are never returned.
   */
  findByModuleIds(moduleIds: readonly string[]): Promise<Result<readonly Lesson[], LessonError>>;

  /**
   * List the lessons of several modules WITHOUT their `content` body,
   * in one query, sorted by displayOrder ascending.
   *
   * Use this for listing surfaces; use `findByModuleIds` when the
   * lesson body is actually rendered.
   *
   * @param moduleIds - Module UUIDs to read
   * @returns Lesson summaries of every given module, sorted by
   * displayOrder ascending
   *
   * Errors: `db_error` — database failure.
   * Idempotent: Yes — reading does not mutate state.
   * Postconditions: Returns an empty array for an empty input list or
   * when none of the modules have lessons. Every summary keeps its
   * moduleId so the caller can group the rows back per module.
   */
  findSummariesByModuleIds(
    moduleIds: readonly string[],
  ): Promise<Result<readonly LessonSummary[], LessonError>>;

  /**
   * Find a single lesson by its id.
   */
  findById(id: string): Promise<Result<Lesson, LessonError>>;

  /**
   * Persist a new lesson. The caller is responsible for assigning
   * a valid `displayOrder` (the use case does this based on the
   * existing lesson count + 1).
   */
  create(lesson: Lesson): Promise<Result<Lesson, LessonError>>;

  /**
   * Update an existing lesson. Returns `not_found` if the id doesn't
   * exist.
   */
  update(lesson: Lesson): Promise<Result<Lesson, LessonError>>;

  /**
   * Delete a lesson by id. Returns `not_found` if the id doesn't
   * exist. The caller is responsible for reordering the remaining
   * lessons (use `reorder()` to fix gaps).
   */
  delete(id: string): Promise<Result<void, LessonError>>;

  /**
   * Atomically reorder a module's lessons.
   *
   * Same contract as IModuleRepository.reorder: input must contain
   * exactly the current lessons for the module.
   */
  reorder(
    moduleId: string,
    lessonIds: readonly string[],
  ): Promise<Result<readonly Lesson[], LessonError>>;
}
