// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom" />

/**
 * CommandPalette — screen reader contract for the search combobox.
 *
 * The palette keeps DOM focus in the search input, so the selected
 * result has to be announced through aria-activedescendant, and every
 * option needs a stable id for that reference to point at.
 */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

// The global setup file stubs the palette out so server-component trees
// can render in Node. This suite exercises the real component.
vi.unmock("@/components/ui/CommandPalette");

import { CommandPalette, type CommandItem } from "../CommandPalette";

const ITEMS: CommandItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/courses", label: "Courses" },
  { href: "/tools", label: "Tools" },
];

// jsdom does not implement scrollIntoView, which the palette calls to
// keep the highlighted option in view.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

async function openPalette(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard("{Meta>}k{/Meta}");
  return screen.getByRole("combobox");
}

describe("CommandPalette combobox accessibility", () => {
  afterEach(() => {
    cleanup();
    push.mockClear();
  });

  it("gives every option an id and points aria-activedescendant at the selected one", async () => {
    const user = userEvent.setup();
    render(<CommandPalette items={ITEMS} />);

    const input = await openPalette(user);
    expect(input).toHaveAttribute("aria-expanded", "true");

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(3);
    for (const option of options) {
      expect(option.id).not.toBe("");
    }
    expect(new Set(options.map((option) => option.id)).size).toBe(3);
    expect(input).toHaveAttribute("aria-activedescendant", options[0]!.id);
  });

  it("moves aria-activedescendant with the arrow keys and keeps focus in the input", async () => {
    const user = userEvent.setup();
    render(<CommandPalette items={ITEMS} />);

    const input = await openPalette(user);
    await waitFor(() => expect(input).toHaveFocus());

    const options = screen.getAllByRole("option");
    await user.keyboard("{ArrowDown}");
    expect(input).toHaveAttribute("aria-activedescendant", options[1]!.id);

    await user.keyboard("{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", options[0]!.id);
    expect(input).toHaveFocus();
  });

  it("keeps the option id stable when the result list is filtered", async () => {
    const user = userEvent.setup();
    render(<CommandPalette items={ITEMS} />);

    const input = await openPalette(user);
    await waitFor(() => expect(input).toHaveFocus());

    await user.type(input, "cou");
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]!.id).toContain("courses");
    expect(input).toHaveAttribute("aria-activedescendant", options[0]!.id);
  });
});
