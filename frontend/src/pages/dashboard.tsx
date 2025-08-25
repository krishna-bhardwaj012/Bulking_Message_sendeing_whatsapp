// File: src/pages/dashboard.tsx
import { useState, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { type Company } from "@shared/schema";

import { CompanyForm } from "@/components/company-form";
import { CompanyList } from "@/components/company-list";
import { WhatsAppConnection } from "@/components/whatsapp-connection";
import { BulkMessaging } from "@/components/bulk-messaging";
import { MessagingResults } from "@/components/messaging-results";
import { useWebSocket } from "@/hooks/use-websocket";
import { Button } from "@/components/ui/button";
import { Smartphone, QrCode } from "lucide-react";
import GroupManagement from "@/components/ui/group-management";

interface WhatsAppStatus {
  connected: boolean;
  device: string | null;
  qrCode: string | null;
}

export default function Dashboard() {
  // Selections
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);

  // WA status (kept in local state and via websocket)
  const [whatsappStatus, setWhatsappStatus] = useState<WhatsAppStatus>({
    connected: false,
    device: null,
    qrCode: null,
  });

  // Companies list
  const { data: companies = [] } = useQuery<Company[]>({
    queryKey: ["/api/companies"],
  });

  // Initial WA status (REST)
  const { data: initialStatus } = useQuery<WhatsAppStatus>({
    queryKey: ["/api/whatsapp/status"],
  });

  // Sync initial status once
  useEffect(() => {
    if (initialStatus && !whatsappStatus.connected && !whatsappStatus.qrCode) {
      setWhatsappStatus(initialStatus);
    }
  }, [initialStatus, whatsappStatus.connected, whatsappStatus.qrCode]);

  // WebSocket updates
  const handleWebSocketMessage = useCallback((message: any) => {
    switch (message.type) {
      case "connection_status":
        setWhatsappStatus((prev) => ({
          ...prev,
          connected: message.data.connected,
          device: message.data.device,
          qrCode: message.data.connected ? null : prev.qrCode,
        }));
        break;
      case "qr_code":
        setWhatsappStatus((prev) => ({ ...prev, qrCode: message.data }));
        break;
      case "message_status":
        // reserved for future per-message UI updates
        break;
    }
  }, []);

  useWebSocket(handleWebSocketMessage);

  // ---------- Company selection ----------
  const handleSelectCompany = (companyId: string, selected: boolean) => {
    setSelectedCompanies((prev) =>
      selected ? [...prev, companyId] : prev.filter((id) => id !== companyId)
    );
  };

  const handleSelectAllCompanies = () => {
    setSelectedCompanies((prev) =>
      prev.length === companies.length ? [] : companies.map((c) => c.id)
    );
  };

  const handleEditCompany = (company: Company) => setEditingCompany(company);
  const handleClearForm = () => setEditingCompany(null);

  const handleUnselectCompany = (companyId: string) => {
    setSelectedCompanies((prev) => prev.filter((id) => id !== companyId));
  };

  // ---------- Group selection (GroupManagement handles fetching/CRUD) ----------
  const handleSelectGroup = (groupId: string, selected: boolean) => {
    setSelectedGroups((prev) =>
      selected ? [...prev, groupId] : prev.filter((id) => id !== groupId)
    );
  };

  // Provided to satisfy BulkMessaging prop; GroupManagement has its own "Select All" internally
  const handleSelectAllGroups = () => {};
  const handleUnselectGroup = (groupId: string) =>
    setSelectedGroups((prev) => prev.filter((id) => id !== groupId));

  // For showing chips in BulkMessaging
  const companyNames = companies.reduce((acc, c) => {
    acc[c.id] = c.name;
    return acc;
  }, {} as Record<string, string>);

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-3">
              <div className="bg-green-500 p-2 rounded-lg">
                <Smartphone className="text-white h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-gray-900">
                  WhatsApp Bulk Messenger
                </h1>
                <p className="text-sm text-gray-500">
                  Company & Group Management + Messaging
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <div
                  className={`w-3 h-3 rounded-full ${
                    whatsappStatus.connected
                      ? "bg-green-500"
                      : "bg-red-500 animate-pulse"
                  }`}
                />
                <span
                  className={`text-sm font-medium ${
                    whatsappStatus.connected ? "text-green-600" : "text-red-600"
                  }`}
                  data-testid="text-connection-status"
                >
                  {whatsappStatus.connected ? "Connected" : "Disconnected"}
                </span>
              </div>

              {!whatsappStatus.connected && (
                <Button
                  className="bg-green-500 hover:bg-green-600"
                  data-testid="button-connect-whatsapp"
                >
                  <QrCode className="mr-2 h-4 w-4" />
                  Connect WhatsApp
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left column */}
          <div className="lg:col-span-2 space-y-6">
            <CompanyForm
              editingCompany={editingCompany}
              onClearForm={handleClearForm}
            />

            <CompanyList
              selectedCompanies={selectedCompanies}
              onSelectCompany={handleSelectCompany}
              onSelectAll={handleSelectAllCompanies}
              onEditCompany={handleEditCompany}
            />

            {/* DB-backed Groups manager (fetch/create/add numbers) */}
            <GroupManagement
              selectedGroups={selectedGroups}
              onSelectGroup={handleSelectGroup}
              onSelectAll={handleSelectAllGroups} // no-op here
              onUnselectGroup={handleUnselectGroup}
            />
          </div>

          {/* Right column */}
          <div className="space-y-6">
            <WhatsAppConnection connectionStatus={whatsappStatus} />

            <BulkMessaging
              selectedCompanies={selectedCompanies}
              selectedGroups={selectedGroups}
              companyNames={companyNames}
              isConnected={whatsappStatus.connected}
              onSelectAll={handleSelectAllCompanies}
              onUnselectCompany={handleUnselectCompany}
              onUnselectGroup={handleUnselectGroup}
              onSelectAllGroups={() => {}} // no-op; GroupManagement has its own control
            />

            <MessagingResults />
          </div>
        </div>
      </main>
    </div>
  );
}
