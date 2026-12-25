import { useEffect, useState } from "react";
import { getLocalDb } from "./store";

const urls = new Map<string, string>();

/** A picture for a photo id: from this phone if it is here, otherwise from the server. */
export function usePhotoUrl(photoId: string, size: "thumb" | "full" = "thumb"): string | null {
  const [url, setUrl] = useState<string | null>(() => urls.get(photoId) ?? null);
  useEffect(() => {
    let current = true;
    if (urls.has(photoId)) return;
    getLocalDb()
      .get("photos", photoId)
      .catch(() => undefined)
      .then((photo) => {
        if (!current) return;
        if (!photo) return setUrl(`/api/photos/${photoId}${size === "thumb" ? "?size=thumb" : ""}`);
        const made = urls.get(photoId) ?? URL.createObjectURL(new Blob([photo.bytes], { type: photo.type }));
        urls.set(photoId, made);
        setUrl(made);
      });
    return () => {
      current = false;
    };
  }, [photoId, size]);
  return url;
}
