export interface ImageCompressionOptions {
  maxDimension?: number;
  quality?: number;
  preferMimeType?: "image/webp" | "image/jpeg";
}

export interface CompressedImageResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
}

export function calculateScaledDimensions(
  width: number,
  height: number,
  maxDimension = 1280
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  const largest = Math.max(width, height);
  if (largest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function formatCompressedFileName(
  originalName: string,
  mimeType: string
): string {
  const base = originalName.replace(/\.[^.]+$/, "") || "image";
  const ext =
    mimeType === "image/webp"
      ? "webp"
      : mimeType === "image/png"
      ? "png"
      : "jpg";
  return `${base}.${ext}`;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Unable to decode image ${file.name}`));
    };
    img.src = objectUrl;
  });
}

/**
 * Resizes and compresses a browser File before uploading to Supabase Storage.
 * Falls back cleanly if the browser environment lacks canvas/encoding support.
 */
export async function compressImageFile(
  file: File,
  options: ImageCompressionOptions = {}
): Promise<CompressedImageResult> {
  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.82;
  const preferMimeType = options.preferMimeType ?? "image/webp";

  if (
    file.type === "image/svg+xml" ||
    typeof document === "undefined" ||
    typeof Image === "undefined"
  ) {
    return {
      blob: file,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      width: 0,
      height: 0,
      originalSize: file.size,
      compressedSize: file.size,
    };
  }

  try {
    const img = await loadImageElement(file);
    const target = calculateScaledDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension
    );

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable.");
    }

    ctx.drawImage(img, 0, 0, target.width, target.height);

    const encode = (mime: string) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), mime, quality);
      });

    let encoded = await encode(preferMimeType);
    let outputMime = preferMimeType;
    if (!encoded || encoded.type !== preferMimeType) {
      encoded = await encode("image/jpeg");
      outputMime = "image/jpeg";
    }

    if (!encoded) {
      throw new Error("Image compression produced null blob.");
    }

    // If an already-tiny photo actually grew after re-encoding and wasn't downscaled, keep original.
    const wasDownscaled =
      target.width < (img.naturalWidth || img.width) ||
      target.height < (img.naturalHeight || img.height);
    if (!wasDownscaled && encoded.size >= file.size) {
      return {
        blob: file,
        filename: file.name,
        mimeType: file.type || outputMime,
        width: target.width,
        height: target.height,
        originalSize: file.size,
        compressedSize: file.size,
      };
    }

    return {
      blob: encoded,
      filename: formatCompressedFileName(file.name, outputMime),
      mimeType: outputMime,
      width: target.width,
      height: target.height,
      originalSize: file.size,
      compressedSize: encoded.size,
    };
  } catch {
    return {
      blob: file,
      filename: file.name,
      mimeType: file.type || "image/jpeg",
      width: 0,
      height: 0,
      originalSize: file.size,
      compressedSize: file.size,
    };
  }
}
