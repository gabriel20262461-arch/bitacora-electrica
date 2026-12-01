// Datos del área ELECTRICO que el residente necesita para su Registro Maestro, y avance físico de las tareas.
// El residente pone sus ID y calcula horas programadas y disponibles, acumulado, saldo y porcentaje.
// Aquí cada tarea tiene un código interno que no cambia, para reunir sus avances.
(function (root) {
  const L = root.L || require('./logica.js');
  const { num, limpiar } = L;
  const GUARDIAS = ['DIA', 'NOCHE'];
  const ESTADOS = ['PROGRAMADA / APERTURA', 'EN EJECUCION', 'PARALIZADA / STAND-BY', 'CULMINADA'];
  const SERVICIOS = ['RUTINARIO / OPERATIVO', 'MANTENIMIENTO / PROYECTO'];
  const SIN_DEMORA = 'SIN DEMORA / CUMPLIMIENTO NORMAL', ADELANTO = 'ADELANTO DE OBRA / MAYOR RENDIMIENTO';
  const MOTIVOS = [SIN_DEMORA, 'FALTA DE PERSONAL / CUADRILLA INCOMPLETA', ADELANTO, 'BAJO RENDIMIENTO DE CUADRILLA', 'CONDICIONES CLIMATICAS ADVERSAS', 'FALTA DE MATERIALES / REPUESTOS', 'PENDIENTE LIBERACION / PERMISOS'];
  const UNIDADES = ['und', 'pto', 'ml', 'm', 'm2', 'm3', 'viaje', 'kg', 'gln'];
  const DEL_EXCEL = ['ARMADO E INSTALACION DE TABLEROS', 'ATENCION DE REPORTES ELECTRICOS', 'MANTENIMIENTO DE LUMINARIAS Y REFLECTORES', 'REPARACION DE TOMACORRIENTES E INTERRUPTORES', 'MANTENIMIENTO DE TERMAS Y CALEFACCION', 'MANTENIMIENTO DE GRUPO ELECTROGENO'];
  // Trabajos reales de noviembre que la lista del Excel no contempla
  const AGREGADAS = ['INSTALACIONES ELECTRICAS', 'INSPECCION, PRUEBAS Y SEÑALIZACION', 'APOYO A TIC', 'RETIRO DE MATERIALES Y LIMPIEZA'];
  const ACTIVIDADES = [...DEL_EXCEL, ...AGREGADAS];
  // Suma las actividades que agregó el usuario y siguen visibles
  const usarListas = items => ACTIVIDADES.splice(DEL_EXCEL.length + AGREGADAS.length, ACTIVIDADES.length, ...items.filter(x => x.tipo === 'actividad' && x.nombre && x.activo !== false).map(x => x.nombre));
  // El número de trabajadores sigue a los técnicos elegidos, salvo que se haya escrito otro
  const trabajadoresDe = (a, antes) => { const n = (a.tecnicos || []).length, t = num(a.trabajadores); return t == null || (antes > 0 && t === antes) ? n || null : t; };
  // Los mismos nombres de columna que usa el Registro Maestro
  const TUYAS = ['Fecha', 'Guardia', 'Area', 'Nombre_Sitio', 'Actividad', 'Estado_Actividad', 'Fecha_Inicio_Real', 'Fecha_Fin_Real', 'Nro_Trabajadores', 'Horas_Efectivas', 'Avance_Diario', 'Motivo_Demora', 'Observaciones'];
  const ACORDAR = ['Tipo_Servicio', 'Unidad', 'Meta_Total_Tarea', 'Codigo_Evidencia'];
  const COLUMNAS = [...TUYAS.slice(0, 4), 'Nombre_Tarea', ...TUYAS.slice(4), ...ACORDAR];
  const JORNADA = 12; // horas por turno; solo se usa para avisar si las horas parecen repetidas

  const sitio = l => L.SITIOS.find(s => s[0] === l) || [l || '', '', '', 'GEN'];
  const prefijo = l => `ELE-${sitio(l)[3]}-`;
  function nuevoId(lugar, tareas) {
    const p = prefijo(lugar);
    const n = Math.max(0, ...tareas.map(t => t.idTarea || '').filter(x => x.startsWith(p)).map(x => Number(x.slice(p.length)) || 0));
    return p + String(n + 1).padStart(3, '0');
  }

  // Los días anteriores guardaban el nombre del frente; los nuevos guardan el ID de la tarea
  const tareaDe = (a, tareas) => (a.tarea !== undefined ? tareas.find(t => a.tarea && t.idTarea === a.tarea) : tareas.find(t => a.frente && [t.frente, t.nombre].some(n => n && limpiar(n) === limpiar(a.frente)))) || null;

  function sugerirActividad(a) {
    const d = limpiar(a.desc), t = limpiar(a.tipo);
    if (a.clase === 'Armado de tableros' || /^(armado|instalacion)( y \w+)?( de| del)? tablero/.test(d)) return DEL_EXCEL[0];
    if (['Correctivo', 'Preventivo'].includes(a.clase)) {
      if (/^reporte/.test(t)) return DEL_EXCEL[1];
      if (/grupo electrogeno/.test(d)) return DEL_EXCEL[5];
      if (/tomacorriente|\btomas?\b|interruptor|\bitm\b/.test(d)) return DEL_EXCEL[3];
      if (/ducha|terma|calentador|calefaccion/.test(d)) return DEL_EXCEL[4];
      if (/tubos? led|luminaria|iluminacion|reflector/.test(d)) return DEL_EXCEL[2];
      return DEL_EXCEL[1];
    }
    return { 'Instalación': AGREGADAS[0], 'Inspección y seguridad': AGREGADAS[1], 'Apoyo a TIC': AGREGADAS[2], 'Logística': AGREGADAS[3] }[a.clase] || '';
  }
  // Valores propuestos mientras nadie los cambie
  function campos(a, tarea) {
    const av = num(a.avance), actividad = a.actividad ?? (tarea?.actividad || sugerirActividad(a));
    return {
      actividad,
      servicio: a.servicio ?? (tarea?.servicio || ''), // por acordar con el residente: no se propone
      estado: a.estado ?? (av === 100 ? ESTADOS[3] : av > 0 ? ESTADOS[1] : av === 0 ? ESTADOS[0] : ''),
    };
  }

  function registro(D, mes) {
    const tareas = D.frentes.filter(t => t.mes === mes);
    const acum = new Map(), fin = new Map(), hh = new Map(), vistas = new Set(), dias = new Map(), filas = [];
    tareas.forEach(t => acum.set(t, num(t.ejecutado) || 0));
    const reportes = D.reportes.filter(r => r.fecha.slice(0, 7) === mes).sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const r of reportes) (r.actividades || []).forEach((a, i) => {
      const t = tareaDe(a, tareas), c = campos(a, t), efec = num(a.horasEfectivas), lugar = a.lugar || t?.lugar || '';
      const unReporte = !t && c.actividad === DEL_EXCEL[1] && num(a.avance) === 100; // en el Excel, un reporte atendido vale 1 de 1
      const meta = t ? num(t.total) : num(a.meta) ?? (unReporte ? 1 : null), cant = num(a.cantidad) ?? (unReporte ? 1 : null);
      let ac = null;
      if (t) {
        vistas.add(t); hh.set(t, (hh.get(t) || 0) + (efec || 0)); dias.set(t, (dias.get(t) || new Set()).add(r.fecha));
        if (cant != null) { ac = acum.get(t) + cant; acum.set(t, ac); if (meta > 0 && ac >= meta && !fin.has(t)) fin.set(t, r.fecha); }
      } else if (cant != null) ac = cant;
      filas.push({
        r, a, t, meta, ac, motivo: a.motivo || '',
        v: {
          Fecha: r.fecha, Guardia: r.guardia || '', Area: 'ELECTRICO', Nombre_Sitio: sitio(lugar)[1] || lugar, Nombre_Tarea: t?.nombre || '', Actividad: c.actividad, Estado_Actividad: c.estado,
          Fecha_Inicio_Real: t ? t.inicio || '' : r.fecha, Fecha_Fin_Real: t ? t.fin || (fin.get(t) === r.fecha ? r.fecha : '') : c.estado === ESTADOS[3] ? r.fecha : '',
          Nro_Trabajadores: num(a.trabajadores), Horas_Efectivas: efec, Avance_Diario: cant, Motivo_Demora: a.motivo || '', Observaciones: [a.desc, a.obs].filter(Boolean).join('. '),
          Tipo_Servicio: c.servicio, Unidad: t ? t.unidad || '' : a.unidad || (unReporte ? 'pto' : ''), Meta_Total_Tarea: meta, Codigo_Evidencia: r.evidencia || '',
        },
      });
    });
    const control = tareas.map(t => {
      const total = num(t.total), hecho = acum.get(t), conAvance = num(t.ejecutado) != null || [...filas].some(f => f.t === t && num(f.a.cantidad) != null);
      const pct = total > 0 && conAvance ? hecho / total : null;
      const estado = pct >= 1 ? ESTADOS[3] : t.estado === ESTADOS[2] ? ESTADOS[2] : hecho > 0 || vistas.has(t) ? ESTADOS[1] : ESTADOS[0];
      return { ...t, ejecutado: conAvance ? hecho : null, saldo: pct == null ? null : Math.max(0, total - hecho), pct, estado, hh: hh.get(t) || 0, finCalc: t.fin || fin.get(t) || '', dias: dias.get(t)?.size || 0, excede: total > 0 && hecho > total };
    });
    const motivos = new Map(), contar = m => { if (m && m !== SIN_DEMORA && m !== ADELANTO) motivos.set(m, (motivos.get(m) || 0) + 1); };
    filas.forEach(f => contar(f.motivo));
    return {
      filas, control, motivos, contarMotivo: contar,
      horas: { efec: filas.reduce((s, f) => s + (f.v.Horas_Efectivas || 0), 0), con: filas.filter(f => f.v.Horas_Efectivas != null).length },
    };
  }

  // De dónde sale cada columna y cuántas filas la tienen completa
  const ORIGEN = { Fecha: 'PPT', Guardia: 'Tú, una vez al día', Area: 'Automático', Nombre_Sitio: 'PPT; revísalo', Actividad: 'Propuesto; revísalo', Estado_Actividad: 'Propuesto; revísalo', Fecha_Inicio_Real: 'Tú, al crear la tarea; si no hay tarea, el día', Fecha_Fin_Real: 'Tú o automático',
    Nro_Trabajadores: 'Tú o los técnicos elegidos', Horas_Efectivas: 'Tú, por actividad', Avance_Diario: 'Tú, por actividad', Motivo_Demora: 'Tú, por actividad', Observaciones: 'PPT; puedes ampliar' };
  function puntos(reg) {
    const lleno = v => v !== '' && v != null;
    return [...TUYAS, ...ACORDAR].map(nombre => {
      // La fecha de fin solo se exige cuando la actividad está culminada
      const xs = nombre === 'Fecha_Fin_Real' ? reg.filas.filter(f => f.v.Estado_Actividad === ESTADOS[3]) : reg.filas, n = xs.filter(f => lleno(f.v[nombre])).length, acordar = ACORDAR.includes(nombre);
      return { nombre, acordar, origen: ORIGEN[nombre] || 'Lo acuerdas con el residente', n, total: xs.length, estado: acordar ? 'Por acordar' : !n ? 'Sin datos' : n >= xs.length ? 'Registrado' : 'Parcial' };
    });
  }

  // Lo que falta completar en un día, en palabras simples
  function faltantes(r, D) {
    const mes = r.fecha.slice(0, 7), datos = { ...D, reportes: [...D.reportes.filter(x => x.fecha !== r.fecha), r] };
    const reg = registro(datos, mes), xs = reg.filas.filter(f => f.r === r && (f.a.desc || '').trim()), falta = [], alertas = [];
    const cuenta = (f, t) => { const n = xs.filter(f).length; if (n) falta.push(`${t} (${n})`); };
    if (!r.guardia) falta.push('Guardia');
    cuenta(f => !f.v.Nombre_Sitio, 'Lugar'); cuenta(f => !f.v.Actividad, 'Actividad del Registro Maestro'); cuenta(f => !f.v.Estado_Actividad, 'Estado');
    cuenta(f => f.v.Nro_Trabajadores == null, 'Número de trabajadores'); cuenta(f => f.v.Horas_Efectivas == null, 'Horas efectivas');
    cuenta(f => f.v.Avance_Diario == null, 'Avance del día en cantidad'); cuenta(f => !f.motivo, 'Motivo de demora');
    cuenta(f => f.t && !f.t.inicio, 'Fecha de inicio de la tarea');
    const limite = num(r.personalAsignado), efec = xs.reduce((s, f) => s + (f.v.Horas_Efectivas || 0), 0);
    if (limite != null && efec > limite * JORNADA + 0.01) alertas.push(`Las horas efectivas suman ${+efec.toFixed(2)}, pero ${limite} personas × ${JORNADA} h son ${+(limite * JORNADA).toFixed(2)}. Reparte las horas de cada persona entre sus actividades.`);
    if (xs.some(f => num(f.a.trabajadores) > 0 && limite != null && num(f.a.trabajadores) > limite)) alertas.push('Una actividad tiene más trabajadores que el personal asignado.');
    if (xs.some(f => num(f.a.trabajadores) != null && (f.a.tecnicos || []).length > num(f.a.trabajadores))) alertas.push('Una actividad tiene más técnicos elegidos que trabajadores.');
    if (xs.some(f => f.v.Nro_Trabajadores > 0 && f.v.Horas_Efectivas > f.v.Nro_Trabajadores * JORNADA + 0.01)) alertas.push(`Una actividad tiene más de ${JORNADA} horas efectivas por trabajador.`);
    const pasan = [...new Set(xs.filter(f => f.ac != null && f.meta > 0 && f.ac > f.meta).map(f => f.t ? f.t.nombre : f.a.desc))];
    if (pasan.length) alertas.push(`El avance acumulado pasa la meta en: ${pasan.join('; ')}.`);
    return { falta, alertas, reg };
  }

  // ---------- Excel ----------
  const esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const letra = n => (n >= 26 ? letra(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));
  const serie = f => Math.round((Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5);
  function hoja(cab, filas, anchos, fechas, otras) {
    const celda = (v, i, n) => {
      const ref = letra(i) + n;
      if (v === '' || v == null) return '';
      if (fechas.includes(i)) return `<c r="${ref}" s="2"><v>${serie(v)}</v></c>`;
      if (typeof v === 'number') return `<c r="${ref}"><v>${+v.toFixed(6)}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    };
    const fin = `${letra(cab.length - 1)}${filas.length + 1}`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${cab.map((t, i) => `<c r="${letra(i)}1" s="${otras.includes(i) ? 3 : 1}" t="inlineStr"><is><t>${esc(t)}</t></is></c>`).join('')}</row>${filas.map((f, k) => `<row r="${k + 2}">${f.map((v, i) => celda(v, i, k + 2)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${fin}"/></worksheet>`;
  }
  async function aExcel(reg) {
    const zip = new JSZip(), X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', P = 'http://schemas.openxmlformats.org/package/2006', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', M = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const poner = (n, t) => zip.file(n, X + t, { createFolders: false });
    poner('[Content_Types].xml', `<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${M}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${M}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${M}.styles+xml"/></Types>`);
    poner('_rels/.rels', `<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    poner('xl/workbook.xml', `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${O}"><sheets><sheet name="Datos_Electrico" sheetId="1" r:id="rId1"/></sheets></workbook>`);
    poner('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${O}/styles" Target="styles.xml"/></Relationships>`);
    poner('xl/styles.xml', '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B365D"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF7A4B00"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
    // Las columnas por acordar llevan otro color y lo dicen en el título
    const anchos = { Fecha: 12, Guardia: 10, Area: 12, Nombre_Sitio: 22, Nombre_Tarea: 38, Actividad: 46, Observaciones: 80, Motivo_Demora: 42, Tipo_Servicio: 38, Estado_Actividad: 24, Codigo_Evidencia: 34, Meta_Total_Tarea: 34 }, en = ns => ns.map(n => COLUMNAS.indexOf(n));
    zip.file('xl/worksheets/sheet1.xml', hoja(COLUMNAS.map(n => (ACORDAR.includes(n) ? `${n} (por acordar)` : n)), reg.filas.map(f => COLUMNAS.map(n => f.v[n])), COLUMNAS.map(n => anchos[n] || 24), en(['Fecha', 'Fecha_Inicio_Real', 'Fecha_Fin_Real']), en(ACORDAR)), { createFolders: false });
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  const API = { usarListas, trabajadoresDe, GUARDIAS, ESTADOS, SERVICIOS, MOTIVOS, UNIDADES, ACTIVIDADES, AGREGADAS, DEL_EXCEL, TUYAS, ACORDAR, COLUMNAS, JORNADA, sitio, nuevoId, tareaDe, campos, registro, puntos, faltantes, aExcel };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RM = API;
})(typeof window !== 'undefined' ? window : globalThis);
