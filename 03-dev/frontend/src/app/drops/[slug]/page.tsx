"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { FirstDropView } from "@/components/drop/FirstDropView";
import { dropService } from "@/services/dropService";
import { ApiError } from "@/types/api";
import type { DropDetailPayload } from "@/types/drop";

export default function FirstDropSlugPage() {
  const router = useRouter();
  const params = useParams<{ slug: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : "";

  const [data, setData] = useState<DropDetailPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const resolveDrop = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await dropService.getDropBySlug(slug);
      if (res.campaign.status === "ENDED" || !res.campaign.isActive) {
        const nextActive = await dropService.getActiveDrop();
        if (nextActive && nextActive.campaign.slug !== slug) {
          router.replace(`/drops/${encodeURIComponent(nextActive.campaign.slug)}`);
          return;
        }
        setData(null);
        return;
      }
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        const nextActive = await dropService.getActiveDrop().catch(() => null);
        if (nextActive && nextActive.campaign.slug !== slug) {
          router.replace(`/drops/${encodeURIComponent(nextActive.campaign.slug)}`);
          return;
        }
        setData(null);
      } else {
        setError(err instanceof Error ? err.message : "Gagal memuat halaman First-Drop.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [router, slug]);

  useEffect(() => {
    if (!slug) return;
    const t = setTimeout(() => {
      void resolveDrop();
    }, 0);
    return () => clearTimeout(t);
  }, [resolveDrop, slug]);

  return <FirstDropView data={data} isLoading={isLoading} error={error} onRetry={resolveDrop} />;
}
