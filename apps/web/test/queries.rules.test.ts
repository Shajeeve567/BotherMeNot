// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { keys, useRules, useSaveRules } from "../src/lib/queries.js";
import { rulesApi, type SavedRule } from "../src/lib/rules.js";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";

const savedRule: SavedRule = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Security issues",
  enabled: true,
  position: 0,
  conditions: {
    eventTypes: ["issue_created"],
    repo: null,
    author: { kind: "any" },
    label: "security",
    text: null,
  },
  action: { type: "deliver", urgency: "high" },
  createdAt: "2026-12-28T10:00:00.000Z",
  updatedAt: "2026-12-28T10:00:00.000Z",
};

const saveBody = {
  rules: [
    {
      id: savedRule.id,
      name: savedRule.name,
      enabled: savedRule.enabled,
      conditions: savedRule.conditions,
      action: savedRule.action,
    },
  ],
};

describe("rules query cache", () => {
  it("keeps the { rules } shape after saving so a remounted Rules editor still has an array", async () => {
    const listSpy = vi.spyOn(rulesApi, "list").mockResolvedValue({ rules: [] });
    const saveSpy = vi.spyOn(rulesApi, "save").mockResolvedValue({ rules: [savedRule] });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    queryClient.setQueryData(keys.rules(PROJECT_ID), { rules: [] });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const { result } = renderHook(
      () => ({
        rulesQuery: useRules(PROJECT_ID),
        saveRules: useSaveRules(PROJECT_ID),
      }),
      { wrapper },
    );

    expect(result.current.rulesQuery.data).toEqual({ rules: [] });

    await act(async () => {
      await result.current.saveRules.mutateAsync(saveBody);
    });

    await waitFor(() => {
      expect(result.current.rulesQuery.data?.rules).toEqual([savedRule]);
    });

    const cached = queryClient.getQueryData(keys.rules(PROJECT_ID));
    expect(cached).toEqual({ rules: [savedRule] });
    expect(Array.isArray(cached)).toBe(false);
    expect(saveSpy).toHaveBeenCalledWith(PROJECT_ID, saveBody);
    expect(listSpy).not.toHaveBeenCalled();
  });
});
