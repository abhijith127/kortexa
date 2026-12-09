export interface IcsEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  location?: string;
  description?: string;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatUtcDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Event date or time is invalid.");
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let chunk = "";
  let byteLength = 0;
  for (const character of line) {
    const characterLength = encoder.encode(character).length;
    if (byteLength + characterLength > 75) {
      chunks.push(chunk);
      chunk = " ";
      byteLength = 1;
    }
    chunk += character;
    byteLength += characterLength;
  }
  chunks.push(chunk);
  return chunks.join("\r\n");
}

export function buildIcsCalendar(events: IcsEvent[], generatedAt = new Date()): string {
  if (events.length === 0) throw new Error("Add at least one event before downloading a calendar.");
  if (!Number.isFinite(generatedAt.getTime())) throw new Error("Calendar generation time is invalid.");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kortexa//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  const ids = new Set<string>();

  for (const event of events) {
    const title = event.title.trim();
    if (!title || !/^[A-Za-z0-9._-]+$/.test(event.id) || ids.has(event.id)) {
      throw new Error("Every calendar event needs a title and a safe unique ID.");
    }
    ids.add(event.id);
    const start = formatUtcDateTime(event.start);
    const end = formatUtcDateTime(event.end);
    if (new Date(event.end).getTime() <= new Date(event.start).getTime()) {
      throw new Error(`The end time for "${title}" must be after its start time.`);
    }

    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.id}@kortexa.local`,
      `DTSTAMP:${formatUtcDateTime(generatedAt.toISOString())}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${escapeIcsText(title)}`,
    );
    if (event.location?.trim()) lines.push(`LOCATION:${escapeIcsText(event.location.trim())}`);
    if (event.description?.trim()) lines.push(`DESCRIPTION:${escapeIcsText(event.description.trim())}`);
    lines.push("STATUS:CONFIRMED", "END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
