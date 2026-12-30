"use client";

interface ProtectedMediaProps {
  src: string;
  type?: "video" | "image" | "pdf";
  className?: string;
  alt?: string;
  controls?: boolean;
}

export default function ProtectedMedia({
  src,
  type = "video",
  className = "",
  alt = "Protected Media",
  controls = true,
}: ProtectedMediaProps) {
  if (type === "video") {
    return (
      <video
        src={src}
        controls={controls}
        controlsList="nodownload noremoteplayback"
        disablePictureInPicture
        onContextMenu={(e) => e.preventDefault()}
        className={className}
        style={{ width: "100%", borderRadius: "12px", display: "block" }}
      />
    );
  }

  if (type === "pdf") {
    return (
      <iframe
        src={src}
        title="Protected Document"
        className={className}
        style={{ width: "100%", height: "500px", border: "none", borderRadius: "12px" }}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onContextMenu={(e) => e.preventDefault()}
      draggable={false}
      className={className}
      style={{ maxWidth: "100%", borderRadius: "12px", userSelect: "none" }}
    />
  );
}
