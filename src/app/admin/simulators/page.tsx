/**
 * /admin/simulators — admin simulator scenario list.
 *
 * STORY-050b. Server component.
 *
 * Search and paging are applied to the rows the list use case already
 * returned. The scenario catalogue is bounded, so the server component
 * filters and slices without asking the repository for a second query.
 */

import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { TopBar } from "@/components/admin/TopBar";
import { Card } from "@astryxdesign/core";
import type { SimulatorId, SimulatorScenario } from "@/domain/entities/SimulatorScenario";
import { AdminSimulatorsTable, type ScenarioRow } from "@/components/astryx/AdminSimulatorsTable";
import { AdminListSearchForm } from "@/components/admin/AdminListSearchForm";
import { AdminListPagination } from "@/components/admin/AdminListPagination";
import {
  DEFAULT_PAGE_SIZE,
  filterRows,
  paginateRows,
  parseListQuery,
} from "@/components/admin/adminList";
import styles from "./page.module.css";

/**
 * STORY-085: the list shows one row per scenarioKey "family" — the
 * published version if one exists, else the newest draft (listAll()
 * already excludes archived rows, so there's nothing further to filter
 * for that case).
 */
function pickRepresentative(scenarios: SimulatorScenario[]): SimulatorScenario[] {
  const families = new Map<string, SimulatorScenario[]>();
  for (const s of scenarios) {
    const group = families.get(s.scenarioKey) ?? [];
    group.push(s);
    families.set(s.scenarioKey, group);
  }
  return [...families.values()].map((group) => {
    const published = group.find((s) => s.status === "published");
    if (published) return published;
    return [...group].sort((a, b) => b.version - a.version)[0]!;
  });
}

const SIMULATOR_IDS: SimulatorId[] = [
  "bid-elevator",
  "str-triage",
  "campaign-builder",
  "listing-audit",
  "keyword-research",
];

interface PageProps {
  searchParams: Promise<{ search?: string; page?: string; simulatorId?: string }>;
}

export default async function AdminSimulatorsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  await requireAdmin();

  const { search, page } = parseListQuery(sp);
  const container = buildContainer();
  const filter: { simulatorId?: SimulatorId } = {};
  if (sp.simulatorId && SIMULATOR_IDS.includes(sp.simulatorId as SimulatorId)) {
    filter.simulatorId = sp.simulatorId as SimulatorId;
  }

  const result = await container.adminListScenarios.execute(filter);
  if (!result.ok) {
    return (
      <div>
        <TopBar title="Simulator scenarios" subtitle="Manage simulator practice content" />
        <Card padding={6}>
          <p className={styles.error}>Simulator scenarios could not be loaded. Try again.</p>
        </Card>
      </div>
    );
  }
  const scenarios = pickRepresentative(result.value.scenarios);

  // Map domain SimulatorScenario[] → ScenarioRow[]
  const allRows: ScenarioRow[] = scenarios.map((s) => ({
    id: s.id,
    scenarioKey: s.scenarioKey,
    version: s.version,
    status: s.status,
    simulatorId: s.simulatorId,
    name: s.name,
    difficulty: s.difficulty,
    estimatedMinutes: s.estimatedMinutes,
  }));

  const filtered = filterRows(allRows, search, (s) => [s.name, s.scenarioKey, s.id, s.simulatorId]);
  const paged = paginateRows(filtered, page, DEFAULT_PAGE_SIZE);

  return (
    <div>
      <TopBar
        title="Simulator scenarios"
        subtitle="Manage the scenarios used in live simulator sessions"
        actions={
          <Link href="/admin/simulators/new" className={styles.addButton}>
            + Add scenario
          </Link>
        }
      />

      <AdminListSearchForm
        action="/admin/simulators"
        search={search}
        label="Search simulator scenarios"
        placeholder="Search name, key, or id"
        preservedParams={{ simulatorId: filter.simulatorId }}
      />

      <Card padding={6}>
        {/* The table component keeps the simulator filter chips on screen
            even when the list comes up empty, so the filter stays usable
            while a search finds nothing. */}
        <AdminSimulatorsTable
          scenarios={paged.items}
          currentSimulatorId={filter.simulatorId}
          search={search}
          emptyMessage={
            allRows.length === 0
              ? "No scenarios yet. Add the first one to a simulator."
              : "No scenarios match this search."
          }
        />
      </Card>

      <AdminListPagination
        pathname="/admin/simulators"
        page={paged.page}
        pageSize={paged.pageSize}
        totalCount={paged.totalCount}
        query={{ search, simulatorId: filter.simulatorId }}
        itemLabel="scenarios"
      />
    </div>
  );
}
