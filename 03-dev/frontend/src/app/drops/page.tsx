"use client";

import { useCallback, useEffect, useState } from "react";
import { FirstDropView } from "@/components/drop/FirstDropView";
import { dropService } from "@/services/dropService";
import type { DropDetailPayload } from "@/types/drop";

export default function ActiveFirstDropPage() {
  const [data, setData] = useState<DropDetailPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadActive = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await dropService.getActiveDrop();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat halaman First-Drop.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void dropService
      .getActiveDrop()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Gagal memuat halaman First-Drop.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return <FirstDropView data={data} isLoading={isLoading} error={error} onRetry={loadActive} />;
}
