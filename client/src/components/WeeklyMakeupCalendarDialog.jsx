import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Layers, RefreshCw, X } from "lucide-react";
import { api } from "../services/api";
import { getAcademicDate } from "../../../shared/academicWeek.mjs";
import {
  addScheduleDays,
  parseScheduleDate,
  scheduleTimeLabel,
  scheduleTimeMinutes,
  scheduleWeekday
} from "../../../shared/academicSchedule.mjs";
import { isExamWeek } from "../utils/academicEngine";
import { displaySectionCode, normalizeSectionCareer } from "../../../shared/sectionCode.mjs";

const CAREERS = ["Medicina", "Enfermería", "Odontología", "Microbiología", "Nutrición"];
const BLOCKS = [7, 9, 11, 13, 15].map((hour) => hour * 60);
const dayFormat = new Intl.DateTimeFormat("es-HN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const rangeFormat = new Intl.DateTimeFormat("es-HN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function getMonday(dateStr) {
  const d = parseScheduleDate(dateStr);
  if (!d) return dateStr;
  return addScheduleDays(dateStr, -((d.getUTCDay() + 6) % 7));
}

function findWeekForDate(weeks = [], dateStr = "") {
  return weeks.find(
    (w) => w.fecha_inicio && w.fecha_fin && dateStr >= w.fecha_inicio && dateStr <= w.fecha_fin
  ) || null;
}

function weekTopicLabel(week) {
  if (!week) return "";
  const num = week.numero_semana ? `Semana ${week.numero_semana}` : "";
  const raw = (week.nombre_semana || week.descripcion || "").trim();
  if (!raw || raw.toLowerCase() === num.toLowerCase()) return num;
  if (raw.toLowerCase().startsWith("semana")) return raw;
  return num ? `${num} · ${raw}` : raw;
}

export default function WeeklyMakeupCalendarDialog({ open, onClose }) {
  const currentToday = getAcademicDate();
  const currentMonday = getMonday(currentToday);
  const [weekStart, setWeekStart] = useState(currentMonday);
  const [careerFilter, setCareerFilter] = useState("TODAS");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState({ sections: [], byCareer: {} });

  useEffect(() => {
    if (open) {
      setWeekStart(getMonday(getAcademicDate()));
    }
  }, [open]);

  const loadCalendarData = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError("");
    try {
      const fromRange = weekStart;
      const toRange = addScheduleDays(weekStart, 60);

      const [secRes, ...careerResults] = await Promise.all([
        api.secciones.getAll(),
        ...CAREERS.map(async (career) => {
          const [weeksRes, agendaRes] = await Promise.all([
            api.semanas.getConfig(career),
            api.semanas.getAgenda(career, fromRange, toRange)
          ]);
          return {
            career,
            weeks: weeksRes?.data || [],
            events: agendaRes?.data || []
          };
        })
      ]);

      const byCareer = {};
      careerResults.forEach(({ career, weeks, events }) => {
        byCareer[normalizeSectionCareer(career)] = { career, weeks, events };
      });

      setData({
        sections: (secRes?.data || []).filter((s) => s.activa !== false),
        byCareer
      });
    } catch (err) {
      setError(err.message || "No pudimos cargar el calendario de la semana.");
    } finally {
      setLoading(false);
    }
  }, [open, weekStart]);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  const days = useMemo(() => {
    const base = Array.from({ length: 6 }, (_, i) => addScheduleDays(weekStart, i));
    const sunday = addScheduleDays(weekStart, 6);
    const hasSundayEvents = Object.values(data.byCareer).some((entry) =>
      entry.events.some((ev) => ev.fecha === sunday)
    ) || data.sections.some((sec) => normalizeSectionCareer(sec.dia) === "DOMINGO");
    return hasSundayEvents ? [...base, sunday] : base;
  }, [weekStart, data]);

  const calendarEntries = useMemo(() => {
    const items = [];
    const sectionsById = new Map(data.sections.map((s) => [s.id, s]));

    for (const careerName of CAREERS) {
      const normCareer = normalizeSectionCareer(careerName);
      if (careerFilter !== "TODAS" && normalizeSectionCareer(careerFilter) !== normCareer) continue;

      const careerInfo = data.byCareer[normCareer] || { weeks: [], events: [] };
      const { weeks, events } = careerInfo;
      const careerSections = data.sections.filter((s) => normalizeSectionCareer(s.carrera) === normCareer);

      for (const day of days) {
        const dayWeek = findWeekForDate(weeks, day);
        const weekday = scheduleWeekday(day);

        // 1. Prácticas habituales (omitiendo las que fueron movidas/repuestas a otro día u hora)
        if (dayWeek && !isExamWeek(dayWeek) && !dayWeek.es_receso) {
          for (const sec of careerSections) {
            if (normalizeSectionCareer(sec.dia) !== weekday) continue;
            const movedByMakeup = events.some(
              (ev) => ev.tipo === "reposicion" && ev.seccion_id === sec.id && ev.fecha_original === day
            );
            if (movedByMakeup) continue;

            items.push({
              id: `reg_${sec.id}_${day}`,
              kind: "regular",
              career: careerName,
              careerKey: normCareer,
              sectionCode: displaySectionCode(sec.codigo),
              day,
              hora_inicio: sec.hora_inicio,
              hora_fin: sec.hora_fin,
              weekLabel: weekTopicLabel(dayWeek),
              detail: ""
            });
          }
        }

        // 2. Reposiciones programadas en este día
        for (const ev of events) {
          if (ev.fecha !== day) continue;
          const sec = ev.seccion_id ? sectionsById.get(ev.seccion_id) : null;
          if (ev.tipo === "reposicion") {
            const origWeek = ev.fecha_original ? findWeekForDate(weeks, ev.fecha_original) : null;
            items.push({
              id: `rep_${ev.id}`,
              kind: "reposicion",
              career: careerName,
              careerKey: normCareer,
              sectionCode: sec ? displaySectionCode(sec.codigo) : "Sección",
              day,
              hora_inicio: ev.hora_inicio,
              hora_fin: ev.hora_fin,
              weekLabel: origWeek ? weekTopicLabel(origWeek) : "Práctica repuesta",
              detail: ev.titulo || "",
              fechaOriginal: ev.fecha_original || ""
            });
          } else if (ev.tipo === "examen") {
            const examWeek = findWeekForDate(weeks, day);
            items.push({
              id: `ex_${ev.id}`,
              kind: "examen",
              career: careerName,
              careerKey: normCareer,
              sectionCode: sec ? displaySectionCode(sec.codigo) : "Toda la carrera",
              day,
              hora_inicio: ev.hora_inicio,
              hora_fin: ev.hora_fin,
              weekLabel: examWeek ? weekTopicLabel(examWeek) : "Examen parcial",
              detail: ev.titulo || ""
            });
          }
        }
      }
    }

    return items.sort(
      (a, b) =>
        (scheduleTimeMinutes(a.hora_inicio) ?? 0) - (scheduleTimeMinutes(b.hora_inicio) ?? 0) ||
        a.career.localeCompare(b.career) ||
        a.sectionCode.localeCompare(b.sectionCode)
    );
  }, [data, days, careerFilter]);

  const rows = useMemo(() => {
    const hasCustomBlock = calendarEntries.some((item) => {
      const m = scheduleTimeMinutes(item.hora_inicio);
      return m === null || m < BLOCKS[0] || m >= BLOCKS[BLOCKS.length - 1] + 120;
    });
    return hasCustomBlock ? [...BLOCKS, null] : BLOCKS;
  }, [calendarEntries]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const item of calendarEntries) {
      const m = scheduleTimeMinutes(item.hora_inicio);
      const block = m !== null ? BLOCKS.find((b) => m >= b && m < b + 120) ?? null : null;
      const key = `${item.day}_${block}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    return map;
  }, [calendarEntries]);

  if (!open) return null;

  const weekEnd = days[days.length - 1];
  const isCurrentWeek = weekStart === currentMonday;

  return (
    <dialog open className="user-dialog user-dialog--wide makeup-week-dialog" aria-labelledby="makeup-week-title"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="user-dialog__panel makeup-week-dialog__panel">
        <header className="user-dialog__header">
          <div>
            <p className="user-directory__eyebrow"><CalendarDays size={16} aria-hidden="true" /> Vista semanal por carrera</p>
            <h3 id="makeup-week-title">Calendario semanal de prácticas y reposiciones</h3>
          </div>
          <button type="button" className="user-button user-button--icon" aria-label="Cerrar calendario" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="makeup-week-dialog__toolbar">
          <div className="makeup-week-dialog__nav">
            <button type="button" className="user-button" onClick={() => setWeekStart((w) => addScheduleDays(w, -7))}>
              <ChevronLeft size={16} aria-hidden="true" /> Anterior
            </button>
            <button type="button" className="user-button" disabled={isCurrentWeek} onClick={() => setWeekStart(currentMonday)}>
              Semana actual
            </button>
            <button type="button" className="user-button" onClick={() => setWeekStart((w) => addScheduleDays(w, 7))}>
              Siguiente <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <p className="makeup-week-dialog__range">
            {rangeFormat.format(parseScheduleDate(weekStart))} – {rangeFormat.format(parseScheduleDate(weekEnd))}
          </p>

          <label className="user-field makeup-week-dialog__filter">
            <span>Filtrar carrera</span>
            <select value={careerFilter} onChange={(e) => setCareerFilter(e.target.value)}>
              <option value="TODAS">Todas las carreras</option>
              {CAREERS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>

        <div className="makeup-week-dialog__legend">
          <span className="makeup-week-chip" data-kind="regular">Práctica habitual</span>
          <span className="makeup-week-chip" data-kind="reposicion">Reposición (indica semana y tema)</span>
          <span className="makeup-week-chip" data-kind="examen">Examen</span>
          <span className="makeup-week-dialog__note">Las prácticas movidas a otra fecha u hora dejan libre su espacio original.</span>
        </div>

        <div className="user-dialog__body makeup-week-dialog__body">
          {loading ? (
            <p className="user-directory__state" role="status">Cargando calendario semanal…</p>
          ) : error ? (
            <div className="user-directory__state" role="alert">
              <p>{error}</p>
              <button type="button" className="user-button" onClick={loadCalendarData}>
                <RefreshCw size={16} aria-hidden="true" /> Reintentar
              </button>
            </div>
          ) : (
            <div className="makeup-week-grid-wrap">
              <table className="makeup-week-grid">
                <thead>
                  <tr>
                    <th scope="col">Horario</th>
                    {days.map((day) => (
                      <th key={day} scope="col" data-today={day === currentToday}>
                        {dayFormat.format(parseScheduleDate(day))}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((block) => (
                    <tr key={block ?? "other"}>
                      <th scope="row">
                        {block === null ? "Otro" : `${scheduleTimeLabel(block)} – ${scheduleTimeLabel(block + 120)}`}
                      </th>
                      {days.map((day) => {
                        const cellItems = grouped.get(`${day}_${block}`) || [];
                        return (
                          <td key={`${day}_${block ?? "other"}`} data-empty={!cellItems.length}>
                            {!cellItems.length ? (
                              <span className="makeup-week-cell-empty">Libre</span>
                            ) : (
                              <ul className="makeup-week-cell-list">
                                {cellItems.map((item) => (
                                  <li key={item.id} className="makeup-week-item" data-kind={item.kind} data-career={item.careerKey}>
                                    <div className="makeup-week-item__top">
                                      <strong>{item.career} · {item.sectionCode}</strong>
                                      {item.kind === "reposicion" && <span className="makeup-week-badge" data-kind="reposicion">Reposición</span>}
                                      {item.kind === "examen" && <span className="makeup-week-badge" data-kind="examen">Examen</span>}
                                    </div>
                                    <small className="makeup-week-item__time">
                                      <Clock size={12} aria-hidden="true" /> {scheduleTimeLabel(scheduleTimeMinutes(item.hora_inicio))} – {scheduleTimeLabel(scheduleTimeMinutes(item.hora_fin))}
                                    </small>
                                    {item.weekLabel && (
                                      <small className="makeup-week-item__topic">
                                        <Layers size={12} aria-hidden="true" /> {item.weekLabel}
                                      </small>
                                    )}
                                    {item.kind === "reposicion" && item.fechaOriginal && (
                                      <small className="makeup-week-item__orig">
                                        De fecha: {dayFormat.format(parseScheduleDate(item.fechaOriginal))}
                                      </small>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
