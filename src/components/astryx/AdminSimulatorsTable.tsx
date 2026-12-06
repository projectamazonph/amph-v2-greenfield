/**
 * AdminSimulatorsTable — Astryx Table for /admin/simulators.
 *
 * "use client" only because Table's renderCell prop is a function.
 */

"use client";

import Link from "next/link";
import { Table, type TableColumn, Badge } from "@astryxdesign/core";
import type { Difficulty, ScenarioStatus, SimulatorId } from "@/domain/entities/SimulatorScenario";

// Must satisfy Table's `T extends Record<string, unknown>` constraint.
export interface ScenarioRow extends Record<string, unknown> {
  id: string;
  scenarioKey: string;
  version: number;
  status: ScenarioStatus;
  simulatorId: SimulatorId;
  name: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
}

interface AdminSimulatorsTableProps {
  scenarios: ScenarioRow[];
  currentSimulatorId?: string;
  /**
   * Current search term. The simulator filter chips keep it, so a chip
   * switch narrows by simulator without dropping the search.
   */
  search?: string;
  /**
   * Copy shown when there is no scenario to list. The page passes it so
   * the chips stay on screen (an admin still has to be able to switch
   * the simulator filter while a search comes up empty).
   */
  emptyMessage?: string;
}

const SIMULATOR_IDS: SimulatorId[] = [
  "bid-elevator",
  "str-triage",
  "campaign-builder",
  "listing-audit",
  "keyword-research",
];

function difficultyVariant(d: Difficulty) {
  switch (d) {
    case "beginner":
      return "success" as const;
    case "intermediate":
      return "warning" as const;
    case "advanced":
      return "error" as const;
    default:
      return "neutral" as const;
  }
}

function statusVariant(s: ScenarioStatus) {
  switch (s) {
    case "published":
      return "success" as const;
    case "draft":
      return "neutral" as const;
    case "archived":
      return "error" as const;
    default:
      return "neutral" as const;
  }
}

// ── Column definitions ─────────────────────────────────────────────────────────

const COLUMNS: TableColumn<ScenarioRow>[] = [
  {
    key: "id",
    header: "ID",
    width: { type: "proportional", value: 1 },
    renderCell: (row) => (
      <code style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{row.id}</code>
    ),
  },
  {
    key: "simulatorId",
    header: "Simulator",
    width: { type: "proportional", value: 1 },
    renderCell: (row) => (
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 12,
          background: "var(--surface-2)",
          padding: "2px 6px",
          borderRadius: 3,
        }}
      >
        {row.simulatorId}
      </span>
    ),
  },
  {
    key: "name",
    header: "Name",
    width: { type: "proportional", value: 2 },
  },
  {
    key: "difficulty",
    header: "Difficulty",
    width: { type: "pixel", value: 110 },
    renderCell: (row) => (
      <Badge variant={difficultyVariant(row.difficulty)} label={row.difficulty} />
    ),
  },
  {
    key: "estimatedMinutes",
    header: "Est. (min)",
    width: { type: "pixel", value: 90 },
    renderCell: (row) => (
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{row.estimatedMinutes}</span>
    ),
  },
  {
    key: "status",
    header: "Status",
    width: { type: "pixel", value: 130 },
    renderCell: (row) => (
      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Badge variant={statusVariant(row.status)} label={row.status} />
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "var(--ink-500)",
          }}
        >
          v{row.version}
        </span>
      </span>
    ),
  },
  {
    key: "actions",
    header: "",
    width: { type: "pixel", value: 220 },
    align: "end",
    renderCell: (row) => (
      <span style={{ display: "flex", gap: "var(--space-3)" }}>
        <Link
          href={`/admin/simulators/${row.simulatorId}/${encodeURIComponent(row.scenarioKey)}/calibration`}
          style={{
            color: "var(--ink-700)",
            textDecoration: "none",
            fontWeight: 500,
            fontSize: "var(--text-sm)",
          }}
        >
          Calibrate
        </Link>
        <Link
          href={`/admin/simulators/${row.id}/versions`}
          style={{
            color: "var(--ink-700)",
            textDecoration: "none",
            fontWeight: 500,
            fontSize: "var(--text-sm)",
          }}
        >
          Versions
        </Link>
        <Link
          href={`/admin/simulators/${row.id}/edit`}
          style={{
            color: "var(--accent)",
            textDecoration: "none",
            fontWeight: 500,
            fontSize: "var(--text-sm)",
          }}
        >
          Edit
        </Link>
      </span>
    ),
  },
];

// ── Component ─────────────────────────────────────────────────────────────────

export function AdminSimulatorsTable({
  scenarios,
  currentSimulatorId,
  search,
  emptyMessage,
}: AdminSimulatorsTableProps) {
  // Chip links keep the search term and drop the page number, so a
  // chip switch lands back on page 1.
  const chipHref = (simulatorId?: string): string => {
    const params = new URLSearchParams();
    if (simulatorId) params.set("simulatorId", simulatorId);
    if (search) params.set("search", search);
    const query = params.toString();
    return query ? `/admin/simulators?${query}` : "/admin/simulators";
  };

  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="sr-only">Simulator scenarios</figcaption>
      {/* SimulatorId filter chips */}
      <div
        style={{
          display: "flex",
          gap: "var(--space-2)",
          marginBottom: "var(--space-4)",
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <span
          style={{
            fontSize: "var(--text-sm)",
            color: "var(--ink-700)",
            fontWeight: 500,
          }}
        >
          Filter by simulator:
        </span>
        <Link
          href={chipHref(undefined)}
          style={{
            padding: "4px 10px",
            borderRadius: "var(--radius-full)",
            fontSize: "var(--text-sm)",
            fontFamily: "var(--font-mono)",
            textDecoration: "none",
            background: !currentSimulatorId ? "var(--accent)" : "var(--surface-2)",
            color: !currentSimulatorId ? "var(--accent-ink)" : "var(--ink-900)",
            fontWeight: !currentSimulatorId ? 600 : 400,
            transition: "background 120ms",
          }}
        >
          All
        </Link>
        {SIMULATOR_IDS.map((id) => (
          <Link
            key={id}
            href={chipHref(id)}
            style={{
              padding: "4px 10px",
              borderRadius: "var(--radius-full)",
              fontSize: "var(--text-sm)",
              fontFamily: "var(--font-mono)",
              textDecoration: "none",
              background: currentSimulatorId === id ? "var(--accent)" : "var(--surface-2)",
              color: currentSimulatorId === id ? "var(--accent-ink)" : "var(--ink-900)",
              fontWeight: currentSimulatorId === id ? 600 : 400,
              transition: "background 120ms",
            }}
          >
            {id}
          </Link>
        ))}
      </div>

      {scenarios.length === 0 && emptyMessage ? (
        <p
          style={{
            padding: "var(--space-8)",
            textAlign: "center",
            color: "var(--ink-700)",
            fontSize: "var(--text-sm)",
          }}
        >
          {emptyMessage}
        </p>
      ) : (
        <Table
          data={scenarios}
          columns={COLUMNS}
          idKey="id"
          density="compact"
          dividers="rows"
          hasHover
        />
      )}
    </figure>
  );
}
