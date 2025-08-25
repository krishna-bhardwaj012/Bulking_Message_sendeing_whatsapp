import { useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import { bulkMessageSchema, type BulkMessageRequest } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Send, Users, X } from "lucide-react";

interface BulkMessagingProps {
  selectedCompanies: string[];
  selectedGroups: string[];
  companyNames: Record<string, string>;
  isConnected: boolean;
  onSelectAll: () => void;
  onUnselectCompany: (companyId: string) => void;
  onUnselectGroup: (groupId: string) => void;
  onSelectAllGroups: () => void; // ✅ new
}

export function BulkMessaging({
  selectedCompanies,
  selectedGroups,
  companyNames,
  isConnected,
  onSelectAll,
  onUnselectCompany,
  onUnselectGroup,
  onSelectAllGroups, // ✅ added
}: BulkMessagingProps) {
  const [delay, setDelay] = useState([2500]);
  const { toast } = useToast();

  const form = useForm<{ message: string }>({
    defaultValues: {
      message: "",
    },
  });

  const sendBulkMutation = useMutation({
    mutationFn: async (data: BulkMessageRequest) => {
      await apiRequest("POST", "/api/whatsapp/send-bulk", data);
    },
    onSuccess: () => {
      form.reset();
      toast({
        title: "Success",
        description: "Bulk messaging started successfully",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to start bulk messaging",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (formData: { message: string }) => {
    if (!isConnected) {
      toast({
        title: "Error",
        description: "WhatsApp is not connected",
        variant: "destructive",
      });
      return;
    }

    if (selectedCompanies.length === 0 && selectedGroups.length === 0) {
      toast({
        title: "Error",
        description: "Please select at least one company or group",
        variant: "destructive",
      });
      return;
    }

    sendBulkMutation.mutate({
      companyIds: selectedCompanies,
      groupIds: selectedGroups,
      message: formData.message,
      delay: delay[0],
    } as any);
  };

  const delayInSeconds = (delay[0] / 1000).toFixed(1);

  return (
    <div className="bg-blue-100 rounded-xl shadow-sm border border-blue-600 p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">
        <Send className="inline mr-3 h-6 w-6 text-blue-500" />
        Bulk Messaging
      </h3>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {/* Message Template */}
        <div>
          <Label
            htmlFor="message"
            className="block text-sm font-medium text-gray-700 mb-2"
          >
            Message Template
          </Label>
          <Textarea
            id="message"
            {...form.register("message", { required: "Message is required" })}
            rows={4}
            placeholder="Hello {name}, &#10;&#10;We hope you're doing well! We wanted to reach out regarding..."
            className="resize-none"
            data-testid="textarea-message"
          />
          <p className="text-xs text-blue-500 mt-1">
            <span className="font-medium">💡 Tip:</span> Use {"{name}"} to
            personalize messages with company names
          </p>
          {form.formState.errors.message && (
            <p className="text-sm text-red-900 mt-1">
              {form.formState.errors.message.message}
            </p>
          )}
        </div>

        {/* Delay */}
        <div>
          <Label className="block text-sm font-medium text-gray-900 mb-2">
            Delay Between Messages
          </Label>
          <div className="flex items-center space-x-3 bg-blue-200 p-4 rounded-full">
            <Slider
              value={delay}
              onValueChange={setDelay}
              min={1000}
              max={10000}
              step={500}
              className="flex-1"
              data-testid="slider-delay"
            />
            <span
              className="text-sm font-medium text-gray-700 w-16"
              data-testid="text-delay-value"
            >
              {delayInSeconds}s
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Recommended: 2-5 seconds to avoid spam detection
          </p>
        </div>

        {/* Selected Companies */}
        <div className="bg-blue-50 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Users className="h-4 w-4 text-blue-600" />
              <span className="text-sm font-medium text-blue-800">
                Selected Companies
              </span>
              <Badge
                variant="secondary"
                className="bg-blue-200 text-blue-800"
                data-testid="badge-selected-count"
              >
                {selectedCompanies.length}
              </Badge>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onSelectAll}
              className="text-blue-600 hover:text-blue-700"
              data-testid="button-select-all-companies"
            >
              Select All
            </Button>
          </div>
          {selectedCompanies.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {selectedCompanies.map((companyId) => (
                <Badge
                  key={companyId}
                  variant="secondary"
                  className="bg-blue-200 text-blue-800 pr-1"
                  data-testid={`badge-selected-company-${companyId}`}
                >
                  {companyNames[companyId]}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onUnselectCompany(companyId)}
                    className="ml-1 h-4 w-4 p-0 text-blue-600 hover:text-blue-800"
                    data-testid={`button-unselect-${companyId}`}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </Badge>
              ))}
            </div>
          )}
        </div>

        {/* Selected Groups */}
        <div className="bg-purple-50 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Users className="h-4 w-4 text-purple-600" />
              <span className="text-sm font-medium text-purple-800">
                Selected Groups
              </span>
              <Badge
                variant="secondary"
                className="bg-purple-200 text-purple-800"
              >
                {selectedGroups.length}
              </Badge>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onSelectAllGroups}
              className="text-purple-600 hover:text-purple-700"
              data-testid="button-select-all-groups"
            >
              Select All
            </Button>
          </div>
          {selectedGroups.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {selectedGroups.map((groupId) => (
                <Badge
                  key={groupId}
                  variant="secondary"
                  className="bg-purple-200 text-purple-800 pr-1"
                >
                  {groupId}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onUnselectGroup(groupId)}
                    className="ml-1 h-4 w-4 p-0 text-purple-600 hover:text-purple-800"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </Badge>
              ))}
            </div>
          )}
        </div>

        {/* Submit */}
        <Button
          type="submit"
          className="w-full bg-green-500 hover:bg-green-600"
          disabled={
            !isConnected ||
            (selectedCompanies.length === 0 &&
              selectedGroups.length === 0) ||
            sendBulkMutation.isPending
          }
          data-testid="button-send-bulk"
        >
          <Send className="mr-2 h-4 w-4" />
          {sendBulkMutation.isPending ? "Sending..." : "Send Bulk Messages"}
        </Button>
      </form>
    </div>
  );
}
