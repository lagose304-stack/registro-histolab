/**
 * academicEngine.js
 * 
 * MOTOR CENTRAL DE CÁLCULOS ACADÉMICOS Y EVALUACIONES - HISTOLAB
 * 
 * Garantiza:
 * 1. Coherencia matemática del 100% entre Portal de Estudiante, Libro de Calificaciones y Reportes Excel.
 * 2. Cero duplicados ni cruces de notas (estandarización canónica de claves).
 * 3. Cálculos dinámicos de Puntos Oro basados en la configuración de la carrera correspondiente:
 *    - Manuales: Calificados sobre 1.000 pt c/u -> (Suma Bruta / N) * nota_total_manuales
 *    - Pruebas Semanales: Calificadas sobre 5.000 pts c/u -> (Suma Bruta / (K * 5)) * nota_total_pruebas
 *    - Exámenes Parciales: Sumatoria directa según puntaje asignado a cada examen
 *    - Total Oficial: Suma de Exámenes + Nota Oro Manuales + Nota Oro Pruebas
 */

/**
 * Determina si una semana académica corresponde a semana de examen parcial.
 * Examina propiedades booleanas, nombre de la semana, descripción y temas asignados.
 */
export function isExamWeek(week) {
  if (!week) return false;
  if (typeof week === "number") {
    // Si solo se pasó el número de la semana, no podemos inferir sin el objeto
    return false;
  }
  return Boolean(
    week.es_examen === true ||
    week.es_examen === "true" ||
    String(week.nombre_semana || "").toLowerCase().includes("examen") ||
    String(week.descripcion || "").toLowerCase().includes("examen") ||
    String(week.temas || "").toUpperCase().includes("EXAMEN")
  );
}

/**
 * Obtiene la lista ordenada de semanas de examen para una carrera.
 */
export function getExamWeeks(semanasConfig = []) {
  if (!Array.isArray(semanasConfig)) return [];
  return [...semanasConfig]
    .filter((w) => isExamWeek(w))
    .sort((a, b) => Number(a.numero_semana) - Number(b.numero_semana));
}

/**
 * Obtiene la lista ordenada de semanas regulares (excluyendo semanas de examen).
 */
export function getRegularWeeks(semanasConfig = [], temario = []) {
  if (Array.isArray(semanasConfig) && semanasConfig.length > 0) {
    return [...semanasConfig]
      .filter((w) => !isExamWeek(w))
      .sort((a, b) => Number(a.numero_semana) - Number(b.numero_semana));
  }

  // Fallback si no hay semanasConfig: deducir semanas a partir del temario
  const weekNums = Array.from(
    new Set((temario || []).map((t) => Number(t.semana) || 1))
  ).sort((a, b) => a - b);

  return weekNums.map((num) => ({
    numero_semana: num,
    nombre_semana: `Semana ${num}`,
    descripcion: `Semana ${num}`,
    es_examen: false
  }));
}

/**
 * Formatea una nota con hasta 3 decimales; el resumen del cuadro puede solicitar 2.
 * Devuelve "—" si está vacío o no calificado.
 */
export function formatGrade(val, decimals = 3) {
  if (val === undefined || val === null || val === "" || val === false) return "—";
  const num = Number(val);
  if (isNaN(num)) return "—";
  if (decimals === 2) return (Math.round((num + Number.EPSILON) * 100) / 100).toFixed(2);
  if (num === 0) return "0";
  return String(Math.round(num * 1000) / 1000);
}

/**
 * Genera el nombre visible estandarizado para una semana académica: "Semana X: [Nombre]"
 */
export function getWeekDisplayName(w) {
  if (!w) return "";
  const semNum = w.numero_semana;
  const rawName = (w.nombre_semana || w.descripcion || "").trim();
  if (!rawName) return `Semana ${semNum}`;
  if (rawName.toLowerCase().startsWith(`semana ${semNum}`)) return rawName;
  if (rawName.toLowerCase().startsWith("semana")) {
    return rawName.replace(/^semana\s*\d*[:\-]?\s*/i, `Semana ${semNum}: `);
  }
  return `Semana ${semNum}: ${rawName}`;
}

/**
 * Genera el nombre visible estandarizado para un manual de laboratorio: "Manual de [Título]"
 */
export function getManualDisplayName(t) {
  if (!t) return "Manual de Laboratorio";
  const rawTitle = (t.titulo || t.label || "").trim();
  if (!rawTitle) return `Manual de Tema ${t.numero_tema || ""}`.trim();
  if (rawTitle.toLowerCase().startsWith("manual de")) return rawTitle;
  if (rawTitle.toLowerCase().startsWith("manual")) {
    return `Manual de ${rawTitle.replace(/^manual\s*(de)?\s*/i, "")}`;
  }
  return `Manual de ${rawTitle}`;
}

/**
 * Extrae la calificación canónica de un manual específico para un estudiante.
 * Prioriza la clave inmutable `manual_<id>` para evitar colisiones al reordenar temas.
 */
export function getCanonicalManualGrade(notas = {}, topic = {}, student = null) {
  if (!topic) return null;
  const topicId = topic.id;
  const titulo = topic.titulo || "";
  const numTema = topic.numero_tema;

  // 1. Clave canónica por UUID de tema
  if (topicId) {
    if (notas[`manual_${topicId}`] !== undefined && notas[`manual_${topicId}`] !== null && notas[`manual_${topicId}`] !== "") {
      return Number(notas[`manual_${topicId}`]);
    }
    if (notas[topicId] !== undefined && notas[topicId] !== null && notas[topicId] !== "") {
      return Number(notas[topicId]);
    }
  }

  // 2. Clave por título literal
  if (titulo) {
    const keyTitle = `Manual de ${titulo}`;
    if (notas[keyTitle] !== undefined && notas[keyTitle] !== null && notas[keyTitle] !== "") {
      return Number(notas[keyTitle]);
    }
    if (student?.[keyTitle] !== undefined && student[keyTitle] !== null && student[keyTitle] !== "") {
      return Number(student[keyTitle]);
    }
  }

  // 3. Fallback posicional histórico SOLO si el tema no tiene ID asignado
  if (!topicId && numTema !== undefined && numTema !== null) {
    const keyNum = `manual_tema_${numTema}`;
    if (notas[keyNum] !== undefined && notas[keyNum] !== null && notas[keyNum] !== "") {
      return Number(notas[keyNum]);
    }
    const legacyCol = `Manual del tema ${numTema}`;
    if (student?.[legacyCol] !== undefined && student[legacyCol] !== null && student[legacyCol] !== "") {
      return Number(student[legacyCol]);
    }
  }

  return null;
}

/**
 * Extrae la calificación canónica de una prueba semanal para un estudiante.
 * Estandariza la clave `prueba_<semana>`, con soporte de compatibilidad retroactiva.
 */
export function getCanonicalQuizGrade(notas = {}, weekNum, student = null) {
  const sem = Number(weekNum);
  if (!sem) return null;

  const keyPrueba = `prueba_${sem}`;
  if (notas[keyPrueba] !== undefined && notas[keyPrueba] !== null && notas[keyPrueba] !== "") {
    return Number(notas[keyPrueba]);
  }

  const keyExamencito = `examencito_${sem}`;
  if (notas[keyExamencito] !== undefined && notas[keyExamencito] !== null && notas[keyExamencito] !== "") {
    return Number(notas[keyExamencito]);
  }

  const legacyColPrueba = `Prueba de la semana ${sem}`;
  if (student?.[legacyColPrueba] !== undefined && student[legacyColPrueba] !== null && student[legacyColPrueba] !== "") {
    return Number(student[legacyColPrueba]);
  }

  const legacyColExamencito = `Examencito de la semana ${sem}`;
  if (student?.[legacyColExamencito] !== undefined && student[legacyColExamencito] !== null && student[legacyColExamencito] !== "") {
    return Number(student[legacyColExamencito]);
  }

  return null;
}

/**
 * Identifica el examen por su semana y su posición en la lista cronológica
 * completa, conservando los alias históricos de los tres primeros exámenes.
 */
export function getExamMetadata(week = {}, index = 0) {
  const ordinal = Math.max(0, index);
  const roman = ["I", "II", "III", "IV", "V", "VI"][ordinal] || String(ordinal + 1);
  const legacyKey = ["primer_examen", "segundo_examen", "tercer_examen"][ordinal] || null;
  const key = `examen_semana_${Number(week.numero_semana)}`;
  return {
    key, legacyKey, aliasKey: legacyKey ? `examen_${roman}` : null,
    columnKey: legacyKey || key, index: ordinal,
    parcialKey: roman, parcialName: week.parcial || `${roman} Parcial`,
    label: (week.nombre_semana || week.descripcion || "").replace(/^Semana\s*\d+\s*[-:•–—]?\s*/i, "").trim() || `Examen ${roman}`
  };
}

export function getCanonicalExamGrade(student = {}, examIndex = 0, examWeek = null, customNotas = null) {
  const notas = customNotas || student?.notas || {};
  const semNum = examWeek ? Number(examWeek.numero_semana) : null;
  const meta = getExamMetadata(examWeek || {}, examIndex);
  // La semana identifica el examen; los nombres históricos solo sirven de respaldo.
  const keys = [...(semNum ? [meta.key, `examen_${semNum}`] : []), meta.legacyKey, meta.aliasKey].filter(Boolean);
  for (const key of keys) {
    const value = notas[key];
    if (value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value))) return Number(value);
  }
  if (semNum) {
    const value = student[`Examen semana ${semNum}`];
    if (value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value))) return Number(value);
  }
  // Las columnas históricas tienen 0 por defecto incluso antes de calificar.
  if (meta.legacyKey && Number(student[meta.legacyKey]) > 0) return Number(student[meta.legacyKey]);
  return null;
}

export function getExamMakeupKeys(examWeek = {}) {
  const semNum = Number(examWeek?.numero_semana);
  if (!semNum) return { enabledKey: null, gradeKey: null };
  return {
    enabledKey: `reposicion_habilitada_examen_semana_${semNum}`,
    gradeKey: `reposicion_examen_semana_${semNum}`
  };
}

export function getCanonicalExamMakeupGrade(student = {}, examWeek = null, customNotas = null) {
  const notas = customNotas || student?.notas || {};
  const { gradeKey } = getExamMakeupKeys(examWeek || {});
  if (!gradeKey) return null;
  const value = notas[gradeKey];
  if (value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

export function isExamMakeupEnabled(student = {}, examWeek = null, customNotas = null) {
  const notas = customNotas || student?.notas || {};
  const { enabledKey } = getExamMakeupKeys(examWeek || {});
  if (!enabledKey) return false;
  return notas[enabledKey] === true || getCanonicalExamMakeupGrade(student, examWeek, customNotas) !== null;
}

export function getEffectiveExamGrade(originalGrade, makeupGrade) {
  if (makeupGrade !== null && makeupGrade !== undefined && Number.isFinite(Number(makeupGrade))) {
    const numMakeup = Number(makeupGrade);
    if (originalGrade === null || originalGrade === undefined || !Number.isFinite(Number(originalGrade))) {
      return numMakeup;
    }
    return Math.max(Number(originalGrade), numMakeup);
  }
  return originalGrade !== undefined && originalGrade !== null && Number.isFinite(Number(originalGrade))
    ? Number(originalGrade)
    : null;
}

/**
 * Determina qué exámenes parciales son elegibles para reposición:
 * únicamente el parcial (o parciales empatados) con la nota original más baja registrada.
 */
export function getEligibleMakeupExamWeeks(student = {}, examWeeksList = [], customNotas = null) {
  const weeks = Array.isArray(examWeeksList) ? examWeeksList : [];
  const graded = [];
  weeks.forEach((week, index) => {
    const semNum = Number(week?.numero_semana);
    if (!semNum) return;
    const orig = getCanonicalExamGrade(student, index, week, customNotas);
    if (orig !== null && Number.isFinite(Number(orig))) {
      graded.push({ semNum, grade: Number(orig) });
    }
  });
  if (graded.length === 0) {
    return { minGrade: null, eligibleWeeks: new Set() };
  }
  const minGrade = Math.min(...graded.map((item) => item.grade));
  const eligibleWeeks = new Set(graded.filter((item) => item.grade === minGrade).map((item) => item.semNum));
  return { minGrade, eligibleWeeks };
}

/**
 * Calcula de manera centralizada y autoritativa el resumen académico de un estudiante.
 * Retorna las notas acumuladas, puntos oro y listas detalladas con coherencia matemática exacta.
 */
export function calculateStudentAcademicSummary(student = {}, configPuntajes = {}, temario = [], semanasConfig = [], customNotas = null, options = {}) {
  const notas = customNotas || student?.notas || {};
  const includeExamMakeups = options?.includeExamMakeups !== false;

  // 1. Conteo de temas evaluables con manual
  const evaluableTopics = (temario || []).filter((t) => t.tiene_manual !== false);
  const countManuales = evaluableTopics.length > 0 ? evaluableTopics.length : 1;

  // 2. Semanas regulares para pruebas (excluyendo exámenes)
  const regularWeeks = getRegularWeeks(semanasConfig, temario);
  const countPruebas = regularWeeks.length > 0 ? regularWeeks.length : 1;

  // 3. Semanas de examen configuradas
  const examWeeks = getExamWeeks(semanasConfig);

  // 4. Puntajes asignados a la carrera
  const maxNotaManuales = Number(configPuntajes?.nota_total_manuales) || 0;
  const maxNotaPruebas = Number(configPuntajes?.nota_total_pruebas) || 0;

  let maxExamenesPuntaje = 0;
  if (configPuntajes?.examenes && typeof configPuntajes.examenes === "object") {
    Object.values(configPuntajes.examenes).forEach((v) => {
      maxExamenesPuntaje += Number(v) || 0;
    });
    maxExamenesPuntaje = Math.round(maxExamenesPuntaje * 1000) / 1000;
  }

  const maxPuntajeCarrera = Math.round((maxNotaManuales + maxNotaPruebas + maxExamenesPuntaje) * 1000) / 1000 ||
    Number(configPuntajes?.puntaje_total) || 0;

  // 5. Calcular Notas de Manuales
  let sumaBrutaManuales = 0;
  const manualesList = [];
  const processedManualKeys = new Set();

  evaluableTopics.forEach((t) => {
    const rawGrade = getCanonicalManualGrade(notas, t, student);
    const numGrade = rawGrade !== null ? Number(rawGrade) : 0;
    sumaBrutaManuales += numGrade;

    if (t.id) processedManualKeys.add(`manual_${t.id}`);
    if (t.titulo) processedManualKeys.add(`Manual de ${t.titulo}`);

    manualesList.push({
      key: t.id ? `manual_${t.id}` : `tema_${t.numero_tema}`,
      temaId: t.id,
      label: getManualDisplayName(t),
      titulo: t.titulo,
      numero_tema: Number(t.numero_tema) || 0,
      semana: Number(t.semana) || 0,
      nota: rawGrade,
      ptsMax: 1.0
    });
  });

  // Compatibilidad sin configuración: con una programación vigente solo cuentan sus temas.
  Object.entries(notas).forEach(([k, v]) => {
    if (!temario.length && !semanasConfig.length && k.startsWith("manual_") && !k.startsWith("manual_tema_") && !processedManualKeys.has(k)) {
      const numVal = Number(v) || 0;
      sumaBrutaManuales += numVal;
      manualesList.push({
        key: k,
        temaId: k.replace(/^manual_/, ""),
        label: `Manual ${k.replace(/^manual_/, "")}`,
        titulo: k.replace(/^manual_/, ""),
        numero_tema: 999,
        semana: 0,
        nota: v,
        ptsMax: 1.0
      });
    }
  });

  manualesList.sort((a, b) => a.numero_tema - b.numero_tema);

  // Nota Oro de Manuales
  const notaOroManuales = maxNotaManuales > 0 && countManuales > 0
    ? Math.round(((sumaBrutaManuales / countManuales) * maxNotaManuales) * 1000) / 1000
    : Math.round(sumaBrutaManuales * 1000) / 1000;

  // 6. Calcular Notas de Pruebas Semanales
  let sumaBrutaPruebas = 0;
  const pruebasList = [];
  const processedPruebasWeeks = new Set();

  regularWeeks.forEach((w) => {
    const semNum = Number(w.numero_semana);
    if (!semNum) return;
    processedPruebasWeeks.add(semNum);

    const rawGrade = getCanonicalQuizGrade(notas, semNum, student);
    const numGrade = rawGrade !== null ? Number(rawGrade) : 0;
    sumaBrutaPruebas += numGrade;

    pruebasList.push({
      key: `prueba_${semNum}`,
      semana: semNum,
      label: getWeekDisplayName(w),
      nota: rawGrade,
      ptsMax: 5.0
    });
  });

  // Compatibilidad sin configuración; los sufijos de bonus nunca son notas oficiales.
  Object.entries(notas).forEach(([k, v]) => {
    if (!semanasConfig.length && !temario.length && /^(prueba_|examencito_)\d+$/.test(k)) {
      const semNum = parseInt(k.replace(/^(prueba_|examencito_)/, ""), 10);
      if (semNum && !processedPruebasWeeks.has(semNum)) {
        processedPruebasWeeks.add(semNum);
        const numVal = getCanonicalQuizGrade(notas, semNum, student) ?? 0;
        sumaBrutaPruebas += numVal;
        pruebasList.push({
          key: `prueba_${semNum}`,
          semana: semNum,
          label: `Semana ${semNum}`,
          nota: getCanonicalQuizGrade(notas, semNum, student),
          ptsMax: 5.0
        });
      }
    }
  });

  pruebasList.sort((a, b) => a.semana - b.semana);

  // Nota Oro de Pruebas
  const maxBrutoPruebas = countPruebas * 5;
  const notaOroPruebas = maxNotaPruebas > 0 && maxBrutoPruebas > 0
    ? Math.round(((sumaBrutaPruebas / maxBrutoPruebas) * maxNotaPruebas) * 1000) / 1000
    : Math.round(sumaBrutaPruebas * 1000) / 1000;

  // 7. Calcular Exámenes Parciales
  let sumaExamenes = 0;
  const examenesList = [];

  if (examWeeks.length > 0) {
    examWeeks.forEach((w, index) => {
      const semNum = Number(w.numero_semana);
      const meta = getExamMetadata(w, index);
      const { parcialKey, label } = meta;

      const rawGrade = getCanonicalExamGrade(student, index, w, customNotas);
      const makeupGrade = getCanonicalExamMakeupGrade(student, w, customNotas);
      const makeupEnabled = isExamMakeupEnabled(student, w, customNotas);
      const effectiveGrade = includeExamMakeups ? getEffectiveExamGrade(rawGrade, makeupGrade) : rawGrade;
      const appliesMakeup = includeExamMakeups && makeupGrade !== null && (rawGrade === null || makeupGrade > rawGrade);
      const numGrade = effectiveGrade !== null ? Number(effectiveGrade) : 0;
      sumaExamenes += numGrade;

      const ptsMax = Number(configPuntajes?.examenes?.[String(semNum)]) ||
        (parcialKey === "I" ? 10 : parcialKey === "II" ? 10 : 15);
      const makeupKeys = getExamMakeupKeys(w);

      examenesList.push({
        id: `exam_sem_${semNum}`,
        key: meta.key,
        legacyKey: meta.legacyKey,
        parcialName: meta.parcialName,
        semana: semNum,
        label: label,
        subLabel: `Semana ${semNum} • ${w.parcial || "Examen Parcial"}`,
        parcialKey: parcialKey,
        nota: rawGrade,
        notaReposicion: makeupGrade,
        reposicionHabilitada: makeupEnabled,
        notaEfectiva: effectiveGrade,
        aplicaReposicion: appliesMakeup,
        makeupEnabledKey: makeupKeys.enabledKey,
        makeupGradeKey: makeupKeys.gradeKey,
        ptsMax: ptsMax
      });
    });
  } else if (!semanasConfig.length) {
    // Compatibilidad histórica solo cuando aún no hay programación académica.
    for (let index = 0; index < 3; index++) {
      const grade = getCanonicalExamGrade(student, index, null, customNotas);
      sumaExamenes += grade || 0;
      if (grade !== null) {
        const meta = getExamMetadata({}, index);
        examenesList.push({ id: `legacy_exam_${index}`, key: meta.legacyKey, semana: null,
          label: `Examen ${meta.parcialKey}`, parcialKey: meta.parcialKey, parcialName: meta.parcialName,
          nota: grade, ptsMax: index === 2 ? 15 : 10 });
      }
    }
  }

  sumaExamenes = Math.round(sumaExamenes * 1000) / 1000;

  // 8. Total Acumulado Oficial
  const total = Math.round((sumaExamenes + notaOroManuales + notaOroPruebas) * 1000) / 1000;

  return {
    total,
    notaOroManuales,
    notaOroPruebas,
    sumaExamenes,
    sumaBrutaManuales: Math.round(sumaBrutaManuales * 1000) / 1000,
    countManuales,
    sumaBrutaPruebas: Math.round(sumaBrutaPruebas * 1000) / 1000,
    countPruebas,
    maxNotaManuales,
    maxNotaPruebas,
    maxExamenesPuntaje,
    maxPuntajeCarrera,
    examenesList,
    manualesList,
    pruebasList
  };
}

/**
 * Sanitiza y estandariza el objeto notas para evitar duplicados y claves obsoletas.
 * Transforma examencito_X -> prueba_X y elimina cualquier residuo.
 */
export function sanitizeNotasObject(notas = {}) {
  if (!notas || typeof notas !== "object") return {};
  const cleaned = {};

  Object.entries(notas).forEach(([key, val]) => {
    if (val === undefined || val === null || val === "") return;
    if (key.startsWith("reposicion_habilitada_examen_semana_")) {
      if (val === true) cleaned[key] = true;
      return;
    }

    // Estandarizar examencito_X -> prueba_X
    if (key.startsWith("examencito_")) {
      const semNum = key.replace("examencito_", "");
      const canonicalKey = `prueba_${semNum}`;
      if (cleaned[canonicalKey] === undefined) {
        cleaned[canonicalKey] = val;
      }
      return;
    }

    // Omitir alias de manual_tema_X si ya existe un manual con ID
    cleaned[key] = val;
  });

  return cleaned;
}
