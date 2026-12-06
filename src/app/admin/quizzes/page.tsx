/**
 * /admin/quizzes — admin quiz list.
 *
 * STORY-091 (US-006). Server component. Calls requireAdmin() first
 * (the layout also does, but the explicit call makes the page's
 * gating intent obvious). The list comes from AdminListQuizzes which
 * batch-hydrates the parent courses.
 *
 * Search and paging are applied to the rows the use case already
 * returned: the quiz bank is bounded, so the server component filters
 * and slices without asking the repository for a second query.
 */
import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { TopBar } from "@/components/admin/TopBar";
import { Card } from "@astryxdesign/core";
import { AdminQuizzesTable, type QuizRow } from "@/components/admin/AdminQuizzesTable";
import { AdminListSearchForm } from "@/components/admin/AdminListSearchForm";
import { AdminListPagination } from "@/components/admin/AdminListPagination";
import {
  DEFAULT_PAGE_SIZE,
  filterRows,
  paginateRows,
  parseListQuery,
} from "@/components/admin/adminList";
import styles from "./page.module.css";

interface PageProps {
  searchParams: Promise<{ search?: string; page?: string }>;
}

export default async function QuizzesPage({ searchParams }: PageProps) {
  await requireAdmin();

  const params = await searchParams;
  const { search, page } = parseListQuery(params);

  const container = buildContainer();
  const r = await container.adminListQuizzes.execute({});
  if (!r.ok) {
    return (
      <div>
        <TopBar title="Quizzes" subtitle="Manage quiz content for each course" />
        <Card padding={6}>
          <p className={styles.error}>Quizzes could not be loaded. Try again.</p>
        </Card>
      </div>
    );
  }
  const quizzes = r.value.quizzes;
  const courses = r.value.courses;

  // Map domain Quiz[] → QuizRow[] (plain serializable for client component)
  const allRows: QuizRow[] = quizzes.map((q) => ({
    id: q.id,
    title: q.title,
    courseId: q.courseId,
    courseTitle: courses.get(q.courseId)?.title ?? "(missing)",
    passingScore: q.passingScore,
    questionCount: q.questions.length,
  }));

  const filtered = filterRows(allRows, search, (q) => [q.title, q.courseTitle, q.courseId]);
  const paged = paginateRows(filtered, page, DEFAULT_PAGE_SIZE);

  return (
    <div>
      <TopBar
        title="Quizzes"
        subtitle="Manage quiz content for each course"
        actions={
          <Link href="/admin/quizzes/new" className={styles.addButton}>
            + Add quiz
          </Link>
        }
      />

      <AdminListSearchForm
        action="/admin/quizzes"
        search={search}
        label="Search quizzes"
        placeholder="Search title or course"
      />

      <Card padding={6}>
        {paged.items.length === 0 ? (
          <div className={styles.emptyState}>
            <p>
              {allRows.length === 0
                ? "No quizzes have been created yet."
                : "No quizzes match this search."}
            </p>
            {allRows.length === 0 ? (
              <Link href="/admin/quizzes/new" className={styles.emptyAction}>
                Create the first quiz
              </Link>
            ) : null}
          </div>
        ) : (
          <AdminQuizzesTable quizzes={paged.items} />
        )}
      </Card>

      <AdminListPagination
        pathname="/admin/quizzes"
        page={paged.page}
        pageSize={paged.pageSize}
        totalCount={paged.totalCount}
        query={{ search }}
        itemLabel="quizzes"
      />
    </div>
  );
}
