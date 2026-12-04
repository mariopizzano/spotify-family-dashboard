import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../../api/client";
import type { MeSummary } from "../../types";

export function useMeSummary() {
  return useQuery({
    queryKey: ["me-summary"],
    queryFn: () => apiGet<MeSummary>("/me/summary"),
  });
}
