import { useQuery } from "@tanstack/react-query";
import { apiGet, buildQuery } from "../../api/client";
import type { DashboardData, Member, Period, Settings } from "../../types";

export interface MemberQueryParams {
  q?: string;
  status?: string;
}

export function useMembers(params: MemberQueryParams = {}) {
  return useQuery({
    queryKey: ["members", params.q ?? "", params.status ?? ""],
    queryFn: () =>
      apiGet<{ members: Member[] }>(
        `/members${buildQuery({ q: params.q, status: params.status })}`,
      ),
    select: (data) => data.members,
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => apiGet<{ settings: Settings }>("/settings"),
    select: (data) => data.settings,
  });
}

export function usePeriods() {
  return useQuery({
    queryKey: ["periods"],
    queryFn: () => apiGet<{ periods: Period[] }>("/periods"),
    select: (data) => data.periods,
  });
}

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<DashboardData>("/dashboard"),
  });
}
