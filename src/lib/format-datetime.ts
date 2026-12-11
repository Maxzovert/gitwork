/** Named month + clock time, so "12/1" never has to be guessed. */
export function formatDateAndTime(
  value: Date | string | number | null | undefined,
) {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return {
    iso: date.toISOString(),
    dateLabel,
    timeLabel,
  };
}
