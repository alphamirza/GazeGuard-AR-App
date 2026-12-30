import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";

export function useSubscription() {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: [api.subscription.get.path],
    queryFn: async () => {
      const res = await fetch(api.subscription.get.path, { credentials: "include" });
      if (res.status === 401) {
        queryClient.setQueryData(["/api/auth/user"], null);
        return null;
      }
      if (!res.ok) throw new Error("Failed to fetch subscription");
      return api.subscription.get.responses[200].parse(await res.json());
    },
  });
}
