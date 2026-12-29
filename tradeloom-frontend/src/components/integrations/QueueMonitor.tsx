"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslations } from "use-intl";
import { useLocaleTag } from "@/i18n/use-locale-tag";
import { SHOP_TIME_ZONE } from "@/lib/shop-time";
import { queueMonitorApi, QueueStats, JobInfo } from "@/lib/api";

const JOB_TYPES = ["failed", "waiting", "active", "completed", "delayed"] as const;

interface QueueMonitorProps {
  onError?: (error: string) => void;
}

export function QueueMonitor({ onError }: QueueMonitorProps) {
  const { getToken, user } = useAuth();
  const t = useTranslations("integrations.queues");
  const localeTag = useLocaleTag();
  // Clean / pause / resume act on queues shared by every tenant (super admin only)
  const canManageQueues = user?.role === "SUPER_ADMIN";
  const [stats, setStats] = useState<QueueStats[]>([]);
  const [selectedQueue, setSelectedQueue] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobInfo[]>([]);
  const [jobType, setJobType] = useState<string>("failed");
  // The job list is loading until the selected queue, type and reloads have answered
  const [jobsReload, setJobsReload] = useState(0);
  const jobsKey = `${selectedQueue}:${jobType}:${jobsReload}`;
  const [loadedJobsKey, setLoadedJobsKey] = useState<string | null>(null);
  const loading = !!selectedQueue && loadedJobsKey !== jobsKey;
  const reloadJobs = () => setJobsReload((count) => count + 1);
  const [refreshing, setRefreshing] = useState(false);

  // Sets state only when the answer arrives
  const loadStats = useCallback(() => {
    const token = getToken();
    if (!token) return Promise.resolve();
    return queueMonitorApi
      .getAllStats(token)
      .then(setStats)
      .catch((err: unknown) =>
        onError?.(
          err instanceof Error ? err.message : t("statsFailed"),
        ),
      );
  }, [getToken, onError, t]);

  useEffect(() => {
    loadStats();
    const interval = setInterval(loadStats, 10000); // Refresh every 10 seconds
    return () => clearInterval(interval);
  }, [loadStats]);

  useEffect(() => {
    const token = getToken();
    if (!selectedQueue || !token) return;
    // A slow answer for another queue or type must not overwrite a newer one
    let cancelled = false;
    queueMonitorApi
      .getJobs(token, selectedQueue, { type: jobType, start: 0, end: 50 })
      .then((data) => {
        if (!cancelled) setJobs(data);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          onError?.(err instanceof Error ? err.message : t("jobsFailed"));
      })
      .finally(() => {
        if (!cancelled) setLoadedJobsKey(jobsKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, selectedQueue, jobType, jobsKey, t]);

  const handleRetryJob = async (queueName: string, jobId: string) => {
    try {
      const token = getToken();
      if (!token) return;
      await queueMonitorApi.retryJob(token, queueName, jobId);
      reloadJobs();
      loadStats();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : t("retryFailed"));
    }
  };

  const handleRetryAllFailed = async (queueName: string) => {
    try {
      const token = getToken();
      if (!token) return;
      await queueMonitorApi.retryAllFailed(token, queueName);
      reloadJobs();
      loadStats();
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : t("retryAllFailed"),
      );
    }
  };

  const handlePauseResume = async (queueName: string, isPaused: boolean) => {
    try {
      const token = getToken();
      if (!token) return;
      if (isPaused) {
        await queueMonitorApi.resumeQueue(token, queueName);
      } else {
        await queueMonitorApi.pauseQueue(token, queueName);
      }
      loadStats();
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : t("pauseFailed"),
      );
    }
  };

  const handleCleanQueue = async (
    queueName: string,
    status: "completed" | "failed",
  ) => {
    try {
      const token = getToken();
      if (!token) return;
      await queueMonitorApi.cleanQueue(
        token,
        queueName,
        status,
        24 * 60 * 60 * 1000,
      ); // 24 hours
      reloadJobs();
      loadStats();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : t("cleanFailed"));
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    reloadJobs();
    await loadStats();
    setRefreshing(false);
  };

  const formatTimestamp = (ts: number) =>
    new Date(ts).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">{t("title")}</h2>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200 rounded disabled:opacity-50"
        >
          {refreshing ? t("refreshing") : t("refresh")}
        </button>
      </div>

      {/* Queue Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((queue) => (
          <div
            key={queue.name}
            role="button"
            tabIndex={0}
            aria-pressed={selectedQueue === queue.name}
            onClick={() => setSelectedQueue(queue.name)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              setSelectedQueue(queue.name);
            }}
            className={`p-4 border rounded-lg cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              selectedQueue === queue.name
                ? "border-blue-500 bg-blue-50"
                : "hover:border-gray-400"
            }`}
          >
            <div className="flex justify-between items-start mb-2">
              <h3 className="font-medium text-sm">{queue.name}</h3>
              {queue.paused && (
                <span className="px-2 py-0.5 text-xs bg-yellow-100 text-yellow-800 rounded">
                  {t("paused")}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-gray-500">{t("waiting")}</span> {queue.waiting}
              </div>
              <div>
                <span className="text-gray-500">{t("active")}</span> {queue.active}
              </div>
              <div>
                <span className="text-gray-500">{t("completed")}</span>{" "}
                {queue.completed}
              </div>
              <div className={queue.failed > 0 ? "text-red-600" : ""}>
                <span className="text-gray-500">{t("failed")}</span> {queue.failed}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Selected Queue Details */}
      {selectedQueue && (
        <div className="border rounded-lg p-4">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-medium">{t("jobsOf", { queue: selectedQueue })}</h3>
            <div className="flex gap-2">
              <select
                aria-label={t("jobType")}
                value={jobType}
                onChange={(e) => setJobType(e.target.value)}
                className="text-sm border rounded px-2 py-1"
              >
                {JOB_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`types.${type}`)}
                  </option>
                ))}
              </select>
              {jobType === "failed" && (
                <button
                  type="button"
                  onClick={() => handleRetryAllFailed(selectedQueue)}
                  className="px-3 py-1 text-sm bg-blue-500 text-white rounded hover:bg-blue-600"
                >
                  {t("retryAll")}
                </button>
              )}
              {canManageQueues && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      handleCleanQueue(
                        selectedQueue,
                        jobType === "failed" ? "failed" : "completed",
                      )
                    }
                    className="px-3 py-1 text-sm bg-gray-500 text-white rounded hover:bg-gray-600"
                  >
                    {t("cleanOld")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const queue = stats.find((q) => q.name === selectedQueue);
                      if (queue) handlePauseResume(selectedQueue, queue.paused);
                    }}
                    className="px-3 py-1 text-sm bg-yellow-500 text-white rounded hover:bg-yellow-600"
                  >
                    {stats.find((q) => q.name === selectedQueue)?.paused
                      ? t("resume")
                      : t("pause")}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Jobs List */}
          {loading ? (
            <div className="text-center py-4 text-gray-500">
              {t("loadingJobs")}
            </div>
          ) : jobs.length === 0 ? (
            <div className="text-center py-4 text-gray-500">
              {t("noJobs")}
            </div>
          ) : (
            <div className="space-y-2">
              {jobs.map((job) => (
                <div key={job.id} className="border rounded p-3 text-sm">
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium">{t("job", { id: job.id })}</span>
                        <span className="text-gray-500">{job.name}</span>
                        {job.attemptsMade > 0 && (
                          <span className="px-1.5 py-0.5 text-xs bg-orange-100 text-orange-800 rounded">
                            {t("attempts", { count: job.attemptsMade })}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500">
                        {t("createdAt", { time: formatTimestamp(job.timestamp) })}
                        {job.processedOn &&
                          ` | ${t("processedAt", { time: formatTimestamp(job.processedOn) })}`}
                        {job.finishedOn &&
                          ` | ${t("finishedAt", { time: formatTimestamp(job.finishedOn) })}`}
                      </div>
                      {job.failedReason && (
                        <div className="mt-1 text-xs text-red-600 bg-red-50 p-2 rounded">
                          {job.failedReason}
                        </div>
                      )}
                      {job.data && (
                        <details className="mt-2">
                          <summary className="text-xs text-gray-500 cursor-pointer">
                            {t("data")}
                          </summary>
                          <pre className="mt-1 text-xs bg-gray-50 p-2 rounded overflow-auto max-h-32">
                            {JSON.stringify(job.data, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                    {jobType === "failed" && (
                      <button
                        type="button"
                        onClick={() => handleRetryJob(selectedQueue, job.id)}
                        className="px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600"
                      >
                        {t("retry")}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
