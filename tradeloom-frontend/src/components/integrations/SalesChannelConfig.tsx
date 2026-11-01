'use client';

import { useState, useEffect } from 'react';
import { Card, Button } from '@/components/ui';
import { shopifyApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import type { ShopifySalesChannel, ShopifyConfig } from '@/types';

interface SalesChannelConfigProps {
  connectionId: string;
}

export function SalesChannelConfig({ connectionId }: SalesChannelConfigProps) {
  const { getToken } = useAuth();
  const [channels, setChannels] = useState<ShopifySalesChannel[]>([]);
  const [config, setConfig] = useState<ShopifyConfig | null>(null);
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([]);
  const [autoPublish, setAutoPublish] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // State is set only when the answer arrives (isLoading starts true)
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    Promise.all([shopifyApi.getSalesChannels(token, connectionId), shopifyApi.getConfig(token, connectionId)])
      .then(([channelsResult, configResult]) => {
        if (cancelled) return;
        setChannels(channelsResult);
        setConfig(configResult);
        setSelectedChannelIds(configResult.salesChannelIds || []);
        setAutoPublish(configResult.autoPublishCollections);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load sales channels');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, connectionId]);


  const handleToggleChannel = (channelId: string) => {
    setSelectedChannelIds((prev) =>
      prev.includes(channelId)
        ? prev.filter((id) => id !== channelId)
        : [...prev, channelId]
    );
    setSuccessMessage(null);
  };

  const handleSelectAll = () => {
    setSelectedChannelIds(channels.map((ch) => ch.id));
    setSuccessMessage(null);
  };

  const handleDeselectAll = () => {
    setSelectedChannelIds([]);
    setSuccessMessage(null);
  };

  const handleSave = async () => {
    const token = getToken();
    if (!token) return;

    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await shopifyApi.updateConfig(token, connectionId, {
        salesChannelIds: selectedChannelIds,
        autoPublishCollections: autoPublish,
      });
      setSuccessMessage('Configuration saved successfully');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setIsSaving(false);
    }
  };

  const hasChanges =
    config &&
    (JSON.stringify(selectedChannelIds.sort()) !==
      JSON.stringify((config.salesChannelIds || []).sort()) ||
      autoPublish !== config.autoPublishCollections);

  if (isLoading) {
    return (
      <Card>
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/3"></div>
          <div className="h-10 bg-gray-200 rounded"></div>
          <div className="h-10 bg-gray-200 rounded"></div>
          <div className="h-10 bg-gray-200 rounded"></div>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg">
          {successMessage}
        </div>
      )}

      <Card>
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-medium text-gray-900">Sales Channels</h3>
            <p className="text-sm text-gray-500 mt-1">
              Select which sales channels synced collections should be published to.
            </p>
          </div>

          {channels.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <p>No sales channels found in your Shopify store.</p>
            </div>
          ) : (
            <>
              <div className="flex gap-2 mb-4">
                <Button variant="secondary" size="sm" onClick={handleSelectAll}>
                  Select All
                </Button>
                <Button variant="secondary" size="sm" onClick={handleDeselectAll}>
                  Deselect All
                </Button>
              </div>

              <div className="space-y-2">
                {channels.map((channel) => (
                  <label
                    key={channel.id}
                    className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                      selectedChannelIds.includes(channel.id)
                        ? 'border-blue-500 bg-blue-50'
                        : 'border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={selectedChannelIds.includes(channel.id)}
                        onChange={() => handleToggleChannel(channel.id)}
                        className="h-4 w-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                      />
                      <div>
                        <p className="font-medium text-gray-900">{channel.name}</p>
                        {channel.app && (
                          <p className="text-sm text-gray-500">{channel.app.title}</p>
                        )}
                      </div>
                    </div>
                    {channel.supportsFuturePublishing && (
                      <span className="text-xs text-gray-400">Supports scheduling</span>
                    )}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
      </Card>

      <Card>
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-medium text-gray-900">Auto-Publish Settings</h3>
            <p className="text-sm text-gray-500 mt-1">
              Configure automatic publishing behavior for collections.
            </p>
          </div>

          <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50">
            <div>
              <p className="font-medium text-gray-900">Auto-publish collections after sync</p>
              <p className="text-sm text-gray-500">
                When enabled, collections will automatically be published to selected sales channels
                after syncing to Shopify.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoPublish}
              onChange={(e) => {
                setAutoPublish(e.target.checked);
                setSuccessMessage(null);
              }}
              className="h-5 w-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
            />
          </label>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving || !hasChanges}>
          {isSaving ? 'Saving...' : 'Save Configuration'}
        </Button>
      </div>
    </div>
  );
}
