// File: src/components/messaging-results.tsx
import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { type MessagingResult } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDistanceToNow } from "date-fns";
import { BarChart3, Trash2, CheckCircle, Clock, XCircle } from "lucide-react";

type Status = MessagingResult["status"]; // "delivered" | "pending" | "failed"

export function MessagingResults() {
  const queryClient = useQueryClient();

  const { data: results = [] } = useQuery<MessagingResult[]>({
    queryKey: ["/api/messaging-results"],
  });

  const clearResultsMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/messaging-results");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/messaging-results"] });
    },
  });

  const recentResults = useMemo(() => results.slice(0, 10), [results]);

  const stats = useMemo(
    () => ({
      success: results.filter((r) => r.status === "delivered").length,
      pending: results.filter((r) => r.status === "pending").length,
      failed: results.filter((r) => r.status === "failed").length,
    }),
    [results]
  );

  const getStatusIcon = (status: Status) => {
    switch (status) {
      case "delivered":
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case "pending":
        return <Clock className="h-4 w-4 text-amber-600" />;
      case "failed":
        return <XCircle className="h-4 w-4 text-red-600" />;
    }
  };

  const getStatusColor = (status: Status) => {
    switch (status) {
      case "delivered":
        return "bg-green-100 text-green-600";
      case "pending":
        return "bg-amber-100 text-amber-600";
      case "failed":
        return "bg-red-100 text-red-600";
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">
        <BarChart3 className="inline mr-3 h-6 w-6 text-purple-500" />
        Recent Results
      </h3>

      {recentResults.length === 0 ? (
        <div className="text-center py-8">
          <BarChart3 className="mx-auto h-8 w-8 text-gray-400 mb-2" />
          <p className="text-gray-500">No messaging results yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {recentResults.map((result) => (
            <div
              key={result.id}
              className="flex items-center justify-between py-3 px-4 bg-gray-50 rounded-lg"
            >
              <div className="flex items-center space-x-3">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center ${getStatusColor(
                    result.status
                  )}`}
                >
                  {getStatusIcon(result.status)}
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {result.companyName}
                  </p>
                  <p className="text-xs text-gray-500">
                    {result.timestamp
                      ? formatDistanceToNow(new Date(result.timestamp), {
                          addSuffix: true,
                        })
                      : "Just now"}
                  </p>
                </div>
              </div>
              <Badge
                variant="secondary"
                className={getStatusColor(result.status)}
              >
                {result.status.charAt(0).toUpperCase() + result.status.slice(1)}
              </Badge>
            </div>
          ))}
        </div>
      )}

      {results.length > 0 && (
        <>
          <div className="mt-4 pt-4 border-t border-gray-200">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-2xl font-bold text-green-600">
                  {stats.success}
                </div>
                <div className="text-xs text-gray-500">Delivered</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-amber-600">
                  {stats.pending}
                </div>
                <div className="text-xs text-gray-500">Pending</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-red-600">
                  {stats.failed}
                </div>
                <div className="text-xs text-gray-500">Failed</div>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => clearResultsMutation.mutate()}
              disabled={clearResultsMutation.isPending}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Clear Results
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
