"use client";

import { PencilSimple } from "@phosphor-icons/react";

// A pencil, with room around it for a thumb.
export default function EditButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title="Edit"
      className="-my-1 -mr-3 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-track hover:text-foreground"
    >
      <PencilSimple size={20} />
    </button>
  );
}
