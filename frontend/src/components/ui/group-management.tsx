// File: src/components/ui/group-management.tsx
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";

export type Group = { id: string; name: string; numbers: string[] }; // not used now, kept for compat

type DbGroup = { groupId: number; groupName: string; status: string | null };
type Company = { id: string; name: string; phone: string; email?: string|null };

interface Props {
  selectedGroups: string[];
  onSelectGroup: (groupId: string, selected: boolean) => void;
  onSelectAll: () => void;
  onUnselectGroup: (groupId: string) => void;
}

export default function GroupManagement(props: Props) {
  const qc = useQueryClient();
  const [newGroup, setNewGroup] = useState("");

  const { data: groups = [] } = useQuery<DbGroup[]>({ queryKey: ["/api/db-groups"] });
  const { data: companies = [] } = useQuery<Company[]>({ queryKey: ["/api/companies"] });

  const createGroup = useMutation({
    mutationFn: async (name: string) => (await apiRequest("POST", "/api/db-groups", { name })).json(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/db-groups"] }),
  });

  const addMembers = useMutation({
    mutationFn: async (payload: { groupId: number; companyIds: number[] }) =>
      apiRequest("POST", `/api/db-groups/${payload.groupId}/members`, { companyIds: payload.companyIds }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["/api/db-groups"] });
      qc.invalidateQueries({ queryKey: [`/api/db-groups/${vars.groupId}/members`] });
    },
  });

  const groupMap = useMemo(() => {
    const m = new Map<number, DbGroup>();
    groups.forEach(g => m.set(g.groupId, g));
    return m;
  }, [groups]);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-gray-900">Groups</h3>
        <div className="flex gap-2">
          <Input placeholder="New group name" value={newGroup} onChange={e => setNewGroup(e.target.value)} />
          <Button onClick={() => newGroup && createGroup.mutate(newGroup)} disabled={!newGroup || createGroup.isPending}>
            Add Group
          </Button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="text-gray-500">No groups yet. Create one above.</div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const selected = props.selectedGroups.includes(String(g.groupId));
            return (
              <div key={g.groupId} className="rounded-lg border p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Checkbox checked={selected} onCheckedChange={(chk) => props.onSelectGroup(String(g.groupId), !!chk)} />
                    <div className="font-medium">{g.groupName}</div>
                    <Badge variant="secondary">ID: {g.groupId}</Badge>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const ids = companies.map(c => Number(c.id)); // simple: add all listed companies; adjust as needed
                      addMembers.mutate({ groupId: g.groupId, companyIds: ids });
                    }}
                    disabled={addMembers.isPending}
                  >
                    Add All Companies
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
