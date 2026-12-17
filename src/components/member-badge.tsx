import type { MemberDisplay } from "@/lib/avatar";

export function MemberAvatar({
  member,
  size = "sm",
}: {
  member: Pick<MemberDisplay, "displayName" | "initials" | "avatarSrc">;
  size?: "sm" | "md";
}) {
  const dims = size === "md" ? "h-10 w-10 text-sm" : "h-7 w-7 text-xs";
  if (member.avatarSrc) {
    return (
      <img
        src={member.avatarSrc}
        alt={member.displayName}
        className={`${dims} shrink-0 rounded-full border border-border object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${dims} inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-muted font-medium text-muted-foreground`}
    >
      {member.initials}
    </span>
  );
}

export function MemberBadge({
  member,
  suffix,
}: {
  member: MemberDisplay;
  suffix?: string;
}) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2">
      <MemberAvatar member={member} />
      <span className="truncate font-medium">
        {member.displayName}
        {suffix ? ` ${suffix}` : ""}
      </span>
    </span>
  );
}
