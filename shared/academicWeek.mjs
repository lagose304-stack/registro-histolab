const academicDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Tegucigalpa",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

const academicTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Tegucigalpa",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

export function getAcademicDate(now = new Date()) {
  const parts = Object.fromEntries(academicDateFormatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getAcademicMinutes(now = new Date()) {
  const parts = Object.fromEntries(academicTimeFormatter.formatToParts(now).map(({ type, value }) => [type, value]));
  const hours = Number(parts.hour) % 24;
  const minutes = Number(parts.minute) || 0;
  return hours * 60 + minutes;
}

export function getAcademicEventStatus(event, now = new Date()) {
  const fecha = typeof event?.fecha === "string" ? event.fecha.slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return { key: "pending", label: "Pendiente de cumplir" };
  }
  const today = getAcademicDate(now);
  if (fecha < today) return { key: "completed", label: "Cumplida" };
  if (fecha > today) return { key: "pending", label: "Pendiente de cumplir" };

  const parseMin = (raw) => {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(raw || "").trim());
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };
  const startMinutes = parseMin(event?.hora_inicio);
  const endMinutes = parseMin(event?.hora_fin) ?? startMinutes;
  if (endMinutes === null) return { key: "pending", label: "Pendiente de cumplir" };

  const nowMinutes = getAcademicMinutes(now);
  if (nowMinutes >= endMinutes) return { key: "completed", label: "Cumplida" };
  if (startMinutes !== null && nowMinutes >= startMinutes) {
    return { key: "active", label: "Cumpliéndose" };
  }
  return { key: "pending", label: "Pendiente de cumplir" };
}

export function hasAcademicEventEnded(event, now = new Date()) {
  return getAcademicEventStatus(event, now).key === "completed";
}

export function getCurrentAcademicWeek(weeks, today = getAcademicDate()) {
  let current = null;
  for (const week of weeks) {
    if (!week.fecha_inicio || !week.fecha_fin || today < week.fecha_inicio || today > week.fecha_fin) continue;
    if (!current || week.fecha_inicio > current.fecha_inicio) current = week;
  }
  return current;
}
