export const CAMPAIGN_RASTER_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

export const CAMPAIGN_RASTER_PREFIXES = [
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/webp;base64,",
] as const;

export const CAMPAIGN_RAW_UPLOAD_MAX = 10 * 1024 * 1024;
const MAX_DIMENSION = 1200;
const COMPRESS_THRESHOLD_BYTES = 140 * 1024;

export interface ProcessedCampaignImage {
    readonly dataUrl: string;
    readonly width: number;
    readonly height: number;
    readonly alt: string;
    readonly compressed: boolean;
}

function fileNameToAlt(name: string): string {
    return name
        .replace(/\.[^.]+$/, "")
        .replace(/[-_]+/g, " ")
        .trim();
}

function readAsDataUrl(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === "string") resolve(reader.result);
            else reject(new Error("Could not read image file."));
        };
        reader.onerror = () => reject(new Error("Image upload failed."));
        reader.readAsDataURL(file);
    });
}

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Could not decode image."));
        img.src = src;
    });
}

/**
 * Validates and optionally downscales/compresses an uploaded, dropped, or pasted
 * raster image so embedded base64 assets stay comfortably under Directus's 1 MB
 * `content_json` payload ceiling.
 */
export async function processCampaignImageFile(file: File): Promise<ProcessedCampaignImage> {
    if (!CAMPAIGN_RASTER_MIMES.includes(file.type as (typeof CAMPAIGN_RASTER_MIMES)[number])) {
        throw new Error("Only PNG, JPEG, or WebP images are allowed.");
    }
    if (file.size <= 0 || file.size > CAMPAIGN_RAW_UPLOAD_MAX) {
        throw new Error("File is empty or larger than 10 MB.");
    }

    const rawUrl = await readAsDataUrl(file);
    if (!CAMPAIGN_RASTER_PREFIXES.some((prefix) => rawUrl.startsWith(prefix))) {
        throw new Error("Only PNG, JPEG, or WebP images are allowed.");
    }

    const alt = fileNameToAlt(file.name) || "Campaign image";
    const img = await loadImage(rawUrl);
    const natW = img.naturalWidth || 320;
    const natH = img.naturalHeight || 200;

    const needsResize = natW > MAX_DIMENSION || natH > MAX_DIMENSION;
    const needsCompress = file.size > COMPRESS_THRESHOLD_BYTES;

    if (!needsResize && !needsCompress) {
        return { dataUrl: rawUrl, width: natW, height: natH, alt, compressed: false };
    }

    const scale = needsResize ? Math.min(1, MAX_DIMENSION / Math.max(natW, natH)) : 1;
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        return { dataUrl: rawUrl, width: natW, height: natH, alt, compressed: false };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let encoded = canvas.toDataURL("image/webp", 0.84);
    if (!encoded.startsWith("data:image/webp;base64,")) {
        encoded = canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.85);
    }

    // Keep the smaller of the two when dimensions didn't shrink.
    const useCompressed = needsResize || encoded.length < rawUrl.length;
    return {
        dataUrl: useCompressed ? encoded : rawUrl,
        width: useCompressed ? targetW : natW,
        height: useCompressed ? targetH : natH,
        alt,
        compressed: useCompressed && encoded.length < rawUrl.length,
    };
}
