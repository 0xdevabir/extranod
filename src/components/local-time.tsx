"use client";

import { useSyncExternalStore } from "react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");
const never = () => () => {};

/** "5 Jan 2027, 14:05" where the reader is. The server doesn't know where that is, so it says UTC. */
export function LocalTime({ at, dateOnly = false }: { at: string; dateOnly?: boolean }) {
  const here = useSyncExternalStore(never, () => true, () => false);
  const d = new Date(at);
  const [day, month, year, hour, minute] = here
    ? [d.getDate(), d.getMonth(), d.getFullYear(), d.getHours(), d.getMinutes()]
    : [d.getUTCDate(), d.getUTCMonth(), d.getUTCFullYear(), d.getUTCHours(), d.getUTCMinutes()];
  const date = `${day} ${MONTHS[month!]} ${year}`;
  return <time dateTime={at}>{dateOnly ? date : `${date}, ${two(hour!)}:${two(minute!)}${here ? "" : " UTC"}`}</time>;
}
