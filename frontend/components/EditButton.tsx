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
      className="-my-1 -mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-track hover:text-foreground"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19 4 20zM14 6.5l3.5 3.5" />
      </svg>
    </button>
  );
}
