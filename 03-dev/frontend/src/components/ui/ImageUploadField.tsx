"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { Upload } from "lucide-react";
import { adminService } from "@/services/adminService";
import { resolveMediaUrl } from "@/lib/httpClient";
import { Button } from "./Button";
import { Input } from "./Input";

export interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  placeholder?: string;
}

export function ImageUploadField({
  label,
  value,
  onChange,
  placeholder = "/images/editorial/p1_w001.png",
}: ImageUploadFieldProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploadError("");
    setIsUploading(true);
    try {
      const res = await adminService.uploadImage(file);
      onChange(res.url);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Gagal mengunggah gambar.");
    } finally {
      setIsUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label={label}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
          />
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => void handleFileChange(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          isLoading={isUploading}
          onClick={() => fileRef.current?.click()}
          className="shrink-0"
        >
          <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>UNGGAH FILE</span>
        </Button>
      </div>

      {uploadError ? (
        <p role="alert" className="text-xs font-medium text-[var(--color-danger-fg)]">
          {uploadError}
        </p>
      ) : null}

      {value.trim() ? (
        <div className="relative h-28 w-24 overflow-hidden border border-[var(--color-hairline)] bg-[var(--color-surface-muted)]">
          <Image
            src={resolveMediaUrl(value)}
            alt={label}
            fill
            sizes="96px"
            className="object-cover"
          />
        </div>
      ) : null}
    </div>
  );
}
