const MAX_AVATAR_PX = 512;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export interface MemberDisplay {
  displayName: string;
  initials: string;
  avatarSrc: string | null;
  isFormer: boolean;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function resolveMemberDisplay(
  profile: { full_name: string; email: string; avatar_url?: string | null } | undefined,
  signedAvatarUrl?: string | null
): MemberDisplay {
  if (!profile) {
    return { displayName: "Former member", initials: "FM", avatarSrc: null, isFormer: true };
  }
  const displayName = profile.full_name.trim() || profile.email.split("@")[0] || "Member";
  return {
    displayName,
    initials: getInitials(displayName),
    avatarSrc: signedAvatarUrl || profile.avatar_url || null,
    isFormer: false,
  };
}

export async function resizeAvatarToWebp(file: File): Promise<Blob> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Avatar must be PNG, JPEG, or WebP");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_AVATAR_PX / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.85)
    );
    if (!blob) throw new Error("Failed to encode WebP avatar");
    if (blob.size > MAX_AVATAR_BYTES) {
      throw new Error("Resized avatar exceeds 2MB limit");
    }
    return blob;
  } finally {
    bitmap.close();
  }
}
