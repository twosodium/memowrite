import { useEffect, useState } from "react";
import { api } from "../api";

interface Props {
  projectId: string;
  filename: string | null | undefined;
  alt?: string;
  className?: string;
  fallbackLabel?: string;
}

export function WikiImage({
  projectId,
  filename,
  alt,
  className,
  fallbackLabel,
}: Props) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!filename) {
      setSrc(null);
      return;
    }
    api
      .getImageDataUrl(projectId, filename)
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, filename]);

  if (!filename || !src) {
    const letter = (fallbackLabel || alt || "?").trim().charAt(0).toUpperCase() || "?";
    return (
      <div
        className={`img-placeholder initials ${className || ""}`}
        aria-hidden={!alt}
        title={alt || fallbackLabel}
      >
        {letter}
      </div>
    );
  }
  return <img src={src} alt={alt || ""} className={className} />;
}
