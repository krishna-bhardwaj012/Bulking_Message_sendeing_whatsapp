import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { QrCode, Smartphone, CheckCircle, LogOut, RefreshCw } from "lucide-react";

interface WhatsAppStatus {
  connected: boolean;
  device: string | null;
  qrCode: string | null;
}

interface WhatsAppConnectionProps {
  connectionStatus: WhatsAppStatus;
  sessionId?: string; // Optional sessionId
}

export function WhatsAppConnection({
  connectionStatus,
  sessionId = "default",
}: WhatsAppConnectionProps) {
  const queryClient = useQueryClient();

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      // send session id via query string (your server supports this)
      await apiRequest("POST", `/api/whatsapp/disconnect?sessionId=${encodeURIComponent(sessionId)}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/whatsapp/status"] });
    },
  });

  const refreshQRMutation = useMutation({
    mutationFn: async () => {
      // trigger a refresh (disconnect -> server immediately re-initializes and pushes new QR)
      await apiRequest("POST", `/api/whatsapp/disconnect?sessionId=${encodeURIComponent(sessionId)}`);
      // small wait to allow the backend to emit the new QR over WS
      await new Promise((resolve) => setTimeout(resolve, 2000));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/whatsapp/status"] });
    },
  });

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">
        <Smartphone className="inline mr-3 h-6 w-6 text-green-500" />
        WhatsApp Connection
      </h3>

      {!connectionStatus.connected ? (
        <div className="text-center">
          {connectionStatus.qrCode ? (
            <div className="bg-gray-100 rounded-xl p-8 mb-4">
              <div className="bg-white p-4 rounded-lg shadow-sm inline-block">
                <img
                  src={`data:image/png;base64,${connectionStatus.qrCode}`}
                  alt="WhatsApp QR Code"
                  className="w-48 h-48"
                  data-testid="img-qr-code"
                />
              </div>
            </div>
          ) : (
            <div className="bg-gray-100 rounded-xl p-8 mb-4">
              <div className="bg-white p-4 rounded-lg shadow-sm inline-block">
                <div className="w-48 h-48 bg-gray-200 rounded-lg flex items-center justify-center">
                  <div className="text-center">
                    <QrCode className="mx-auto h-12 w-12 text-gray-400 mb-2" />
                    <p className="text-sm text-gray-500">QR Code</p>
                    <p className="text-xs text-gray-400 mt-1">Initializing...</p>
                  </div>
                </div>
              </div>
            </div>
          )}
          <p className="text-sm text-gray-600 mb-2">
            Scan this QR code with your WhatsApp mobile app
          </p>
          <p className="text-xs text-gray-500 mb-3">
            Open WhatsApp → Settings → Linked Devices → Link a Device
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refreshQRMutation.mutate()}
            disabled={refreshQRMutation.isPending}
            className="text-blue-600 hover:text-blue-700"
            data-testid="button-refresh-qr"
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${
                refreshQRMutation.isPending ? "animate-spin" : ""
              }`}
            />
            {refreshQRMutation.isPending ? "Refreshing..." : "Refresh QR Code"}
          </Button>
        </div>
      ) : (
        <div className="text-center">
          <div className="bg-green-50 rounded-xl p-6 mb-4">
            <CheckCircle className="mx-auto h-12 w-12 text-green-500 mb-2" />
            <h4 className="font-semibold text-green-800">Connected Successfully!</h4>
            <p className="text-sm text-green-600 mt-1" data-testid="text-connected-device">
              Device: {connectionStatus.device}
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => disconnectMutation.mutate()}
            disabled={disconnectMutation.isPending}
            className="text-red-600 hover:text-red-700 border-red-300 hover:border-red-400"
            data-testid="button-disconnect"
          >
            <LogOut className="mr-2 h-4 w-4" />
            {disconnectMutation.isPending ? "Disconnecting..." : "Disconnect"}
          </Button>
        </div>
      )}
    </div>
  );
}
