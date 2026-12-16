import { ApiError, type ApiResponse } from "@/types/api";
import { tokenStorage } from "./storage";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080/api/v1";

export function getApiOrigin(): string {
  try {
    return new URL(API_BASE_URL).origin;
  } catch {
    return "";
  }
}

export function resolveMediaUrl(rawUrl?: string | null): string {
  const val = (rawUrl || "").trim();
  if (!val) return "/images/editorial/p1_w001.png";
  if (
    val.startsWith("https://") ||
    val.startsWith("http://") ||
    val.startsWith("data:") ||
    val.startsWith("blob:")
  ) {
    return val;
  }
  if (val.startsWith("/uploads/")) {
    const origin = getApiOrigin();
    return origin ? `${origin}${val}` : val;
  }
  return val;
}

const MEDIA_URL_KEYS = new Set([
  "url",
  "imageUrl",
  "imageDesktopUrl",
  "imageMobileUrl",
  "posterUrl",
  "bannerUrl",
  "coverImageUrl",
]);

function normalizeMediaFields<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeMediaFields(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      if (MEDIA_URL_KEYS.has(k) && typeof v === "string" && v.trim() !== "") {
        out[k] = resolveMediaUrl(v);
      } else {
        out[k] = normalizeMediaFields(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface HttpRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  idempotencyKey?: string;
  skipAuth?: boolean;
}

export async function httpRequest<T>(
  path: string,
  options: HttpRequestOptions = {}
): Promise<ApiResponse<T>> {
  const { body, idempotencyKey, skipAuth = false, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders);
  if (!headers.has("Content-Type") && body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (!skipAuth) {
    const token = tokenStorage.get();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  if (idempotencyKey) {
    headers.set("Idempotency-Key", idempotencyKey);
  }

  const url = path.startsWith("http")
    ? path
    : `${API_BASE_URL.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new ApiError({
      status: 502,
      message:
        err instanceof Error
          ? `Gagal terhubung ke server PUMVE (${err.message}).`
          : "Koneksi ke server PUMVE terputus.",
      errorCode: "NETWORK_UNREACHABLE",
    });
  }

  let parsed: ApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as ApiResponse<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || (parsed && parsed.success === false)) {
    const dataObj =
      parsed && typeof parsed.data === "object" && parsed.data !== null
        ? (parsed.data as Record<string, unknown>)
        : null;
    const errorCode =
      dataObj && typeof dataObj.errorCode === "string"
        ? dataObj.errorCode
        : undefined;

    throw new ApiError({
      status: response.status || 500,
      message: parsed?.message || `Terjadi kesalahan pada server (${response.status}).`,
      errorCode,
      errors: parsed?.errors ?? null,
      data: dataObj,
    });
  }

  if (!parsed) {
    throw new ApiError({
      status: response.status,
      message: "Respons server tidak valid.",
    });
  }

  return normalizeMediaFields(parsed);
}

export async function httpUpload<T>(
  path: string,
  formData: FormData
): Promise<ApiResponse<T>> {
  const headers = new Headers();
  const token = tokenStorage.get();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const url = path.startsWith("http")
    ? path
    : `${API_BASE_URL.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: formData,
    });
  } catch (err) {
    throw new ApiError({
      status: 502,
      message:
        err instanceof Error
          ? `Gagal mengunggah file ke server (${err.message}).`
          : "Koneksi upload ke server terputus.",
      errorCode: "NETWORK_UNREACHABLE",
    });
  }

  let parsed: ApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as ApiResponse<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || (parsed && parsed.success === false)) {
    const dataObj =
      parsed && typeof parsed.data === "object" && parsed.data !== null
        ? (parsed.data as Record<string, unknown>)
        : null;
    const errorCode =
      dataObj && typeof dataObj.errorCode === "string"
        ? dataObj.errorCode
        : undefined;

    throw new ApiError({
      status: response.status || 500,
      message: parsed?.message || `Gagal mengunggah file (${response.status}).`,
      errorCode,
      errors: parsed?.errors ?? null,
      data: dataObj,
    });
  }

  if (!parsed) {
    throw new ApiError({
      status: response.status,
      message: "Respons upload tidak valid.",
    });
  }

  return normalizeMediaFields(parsed);
}
