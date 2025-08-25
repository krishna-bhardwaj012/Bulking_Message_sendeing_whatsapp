import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { insertCompanySchema, type InsertCompany, type Company } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Building, Save, Plus } from "lucide-react";

interface CompanyFormProps {
  editingCompany?: Company | null;
  onClearForm: () => void;
}

export function CompanyForm({ editingCompany, onClearForm }: CompanyFormProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<InsertCompany>({
    resolver: zodResolver(insertCompanySchema),
    defaultValues: {
      name: editingCompany?.name || "",
      phone: editingCompany?.phone || "",
      email: editingCompany?.email || "",
      description: editingCompany?.description || "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: InsertCompany) => {
      const response = await apiRequest("POST", "/api/companies", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      form.reset();
      onClearForm();
      toast({
        title: "Success",
        description: "Company created successfully",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to create company",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: InsertCompany) => {
      const response = await apiRequest("PUT", `/api/companies/${editingCompany?.id}`, data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      form.reset();
      onClearForm();
      toast({
        title: "Success",
        description: "Company updated successfully",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to update company",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertCompany) => {
    if (editingCompany) {
      updateMutation.mutate(data);
    } else {
      createMutation.mutate(data);
    }
  };

  const isLoading = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold text-gray-900">
          <Building className="inline mr-3 h-6 w-6 text-blue-500" />
          Company Management
        </h2>
        <Button onClick={onClearForm} variant="outline" data-testid="button-clear-form">
          <Plus className="mr-2 h-4 w-4" />
          Add New
        </Button>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-2">
              Company Name *
            </Label>
            <Input
              id="name"
              {...form.register("name")}
              placeholder="Enter company name"
              data-testid="input-company-name"
            />
            {form.formState.errors.name && (
              <p className="text-sm text-red-600 mt-1">{form.formState.errors.name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-2">
              Phone Number *
            </Label>
            <Input
              id="phone"
              type="tel"
              {...form.register("phone")}
              placeholder="+1234567890"
              data-testid="input-company-phone"
            />
            {form.formState.errors.phone && (
              <p className="text-sm text-red-600 mt-1">{form.formState.errors.phone.message}</p>
            )}
          </div>
        </div>

        <div>
          <Label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
            Email Address
          </Label>
          <Input
            id="email"
            type="email"
            {...form.register("email")}
            placeholder="contact@company.com"
            data-testid="input-company-email"
          />
          {form.formState.errors.email && (
            <p className="text-sm text-red-600 mt-1">{form.formState.errors.email.message}</p>
          )}
        </div>

        <div>
          <Label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-2">
            Description
          </Label>
          <Textarea
            id="description"
            {...form.register("description")}
            rows={3}
            placeholder="Brief description about the company..."
            className="resize-none"
            data-testid="input-company-description"
          />
          {form.formState.errors.description && (
            <p className="text-sm text-red-600 mt-1">{form.formState.errors.description.message}</p>
          )}
        </div>

        <div className="flex items-center justify-end space-x-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClearForm} data-testid="button-cancel">
            Cancel
          </Button>
          <Button type="submit" disabled={isLoading} data-testid="button-save-company">
            <Save className="mr-2 h-4 w-4" />
            {editingCompany ? "Update Company" : "Save Company"}
          </Button>
        </div>
      </form>
    </div>
  );
}
