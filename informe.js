// Informe mensual: un solo contenido (bloques) que se muestra en pantalla y se guarda en Word.
(function () {
  const { corta, nombreMes, num, razon } = L;
  const horasTxt = v => `${cant(v)} h`;
  const pct = v => (v == null ? 'Sin datos' : `${(v * 100).toFixed(1).replace('.0', '').replace('.', ',')} %`);
  const cant = v => (v == null ? '—' : String(Math.round(v * 100) / 100).replace('.', ','));
  const avance = v => (num(v) == null ? 'sin registro' : `${cant(num(v))} %`);
  const soles = v => `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function tablaKpi(k, meta) {
    const prev = razon(k.preventivosHechos, k.preventivos.length), pru = razon(k.pruebasConformes, k.pruebas.length), fr = razon(k.frentesCerrados, k.frentes.length);
    return [
      ['Cumplimiento de la programación diaria', pct(k.cumplimiento), `${k.atendidas} de ${k.verificables} programadas atendidas. Meta: ${pct(meta)}`],
      ['Registros de actividades', String(k.acts.length), `${k.acts.length - k.noProg.length} ejecutadas y ${k.noProg.length} no programadas`],
      ['Proporción de no programadas', pct(k.tasaNoProg), `${k.noProg.length} de ${k.acts.length} registros`],
      ['Días con reporte', `${k.dias} de ${k.diasExigibles}`, k.faltan.length ? `Faltan: ${k.faltan.map(corta).join(', ')}` : 'No faltan días'],
      ['Tareas culminadas', pct(fr), `${k.frentesCerrados} de ${k.frentes.length} tareas`],
      ['Reportes registrados', String(k.rep.total), `Fuera de la programación: ${k.rep.noProg}. Con causa y sustento: ${k.rep.confirmados}`],
      ['Correctivos al 100 %', pct(razon(k.correctivosCerrados, k.correctivos.length)), `${k.correctivosCerrados} de ${k.correctivos.length} registros correctivos`],
      ['Preventivo ejecutado', pct(prev), `${k.preventivosHechos} de ${k.preventivos.length} programados`],
      ['Pruebas conformes', pct(pru), `${k.pruebasConformes} de ${k.pruebas.length} pruebas`],
      ['Tiempo promedio de respuesta', k.respuesta == null ? 'Sin datos' : `${cant(k.respuesta)} h`, 'De la solicitud al inicio, en correctivos'],
      ['Tiempo promedio de atención', k.atencion == null ? 'Sin datos' : `${cant(k.atencion)} h`, 'Del inicio al término, en correctivos'],
      ['Impacto de restricciones', k.restricciones.length ? `${cant(k.horasRestriccion)} h` : 'Sin datos', `Restricciones registradas: ${k.restricciones.length}`],
      ...(k.costos.length ? [['Costo registrado', soles(k.costoTotal), `Registros de costo: ${k.costos.length}`]] : []),
    ];
  }

  function conclusiones(k, meta) {
    const c = [];
    if (k.acts.length) c.push(`Se registraron ${k.acts.length} actividades en ${k.dias} días: ${k.acts.length - k.noProg.length} ejecutadas y ${k.noProg.length} no programadas.`);
    if (k.cumplimiento != null) c.push(`El cumplimiento de la programación diaria fue de ${pct(k.cumplimiento)} (${k.atendidas} de ${k.verificables}), ${k.cumplimiento >= meta ? 'dentro de' : 'por debajo de'} la meta de ${pct(meta)}.`);
    if (k.rep.total) c.push(`Reportes registrados: ${k.rep.total}. Con causa y sustento: ${k.rep.confirmados}.`);
    if (k.frentes.length) c.push(`Tareas culminadas: ${k.frentesCerrados} de ${k.frentes.length}.`);
    if (k.pendientes.length) c.push(`Pendientes abiertos al cierre: ${k.pendientes.length}${k.vencidos.length ? `. Con la fecha vencida: ${k.vencidos.length}` : ''}.`);
    return c.join('\n');
  }
  function recomendaciones(k, info) {
    const r = [];
    const sinMotivo = k.prog.filter(x => x.estado === 'No atendida' && !x.motivo).length;
    if (sinMotivo) r.push(`Registrar el motivo de las actividades no atendidas en su fecha. Sin motivo: ${sinMotivo}.`);
    if (k.motivos.length) r.push(`Dar seguimiento al motivo de demora más frecuente: ${k.motivos.filter(x => x.v === k.motivos[0].v).map(x => x.n.toLowerCase()).join('; ')}.`);
    const [propia, terceros] = k.rep.porCausa, sinMedida = k.rep.xs.filter(a => L.causaConfirmada(a) === propia.n && !a.accion).length;
    if (propia.v) r.push(`Revisar los procedimientos de nuestra área en los reportes con esa causa (${propia.v}).${sinMedida ? ` Definir la medida que falta en ${sinMedida}.` : ''}`);
    if (terceros.v) r.push(`Coordinar el uso correcto de las instalaciones${k.rep.areas.length ? ` con: ${k.rep.areas.map(x => x.n).join(', ')}` : ' con las áreas o usuarios relacionados'}.`);
    if (k.rep.sin) r.push(`Determinar y sustentar la causa de los reportes que faltan (${k.rep.sin}).`);
    info.filter(x => !x.ajeno && x.estado !== 'Registrado').slice(0, 5).forEach(x => r.push(`${x.nombre}: ${x.accion[0].toLowerCase()}${x.accion.slice(1)}`));
    return r.join('\n');
  }

  function bloques({ k, info, empresa: e, textos, meta, fotos, evoluciones, conclusionRep }) {
    const B = [], h1 = t => B.push({ t: 'h1', v: t }), h2 = t => B.push({ t: 'h2', v: t }), p = (v, nota) => v && B.push({ t: 'p', v, nota });
    const tabla = (an, cab, filas) => B.push({ t: 'tabla', an, cab, filas }), lista = v => v.filter(Boolean).forEach(x => B.push({ t: 'li', v: x }));
    const graf = (titulo, f) => B.push({ t: 'graf', v: titulo, f });
    const lineas = t => String(t || '').split('\n').map(x => x.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean);
    let n = 0; const sec = t => h1(`${++n}. ${t}`);

    B.push({ t: 'titulo', empresa: [e.contratista, e.ruc && `RUC: ${e.ruc}`].filter(Boolean).join(' | '), v: 'INFORME MENSUAL DE MANTENIMIENTO ELÉCTRICO', sub: [nombreMes(k.mes)[0].toUpperCase() + nombreMes(k.mes).slice(1), e.unidad].filter(Boolean).join(' | ') });
    sec('Datos generales');
    tabla([30, 70], null, [['Contratista', e.contratista], ['Unidad', e.unidad], ['Área', e.area], ['Dirigido a', e.dirigido], ['Responsable', e.responsable], ['Supervisión', e.supervision]].filter(x => x[1]));
    sec('Indicadores del mes');
    tabla([38, 20, 42], ['Indicador', 'Resultado', 'Detalle'], tablaKpi(k, meta).filter(x => x[1] !== 'Sin datos'));
    const sin = tablaKpi(k, meta).filter(x => x[1] === 'Sin datos').map(x => x[0].toLowerCase());
    if (sin.length) p(`Sin datos suficientes este mes: ${sin.join(', ')}.`, true);
    p('Cada actividad programada se compara con lo ejecutado hasta su fecha. Cuenta como atendida si hubo ejecución o avance, aunque no llegue al 100 %. El responsable puede corregir el resultado.', true);
    if (k.semanas.some(s => s.v != null)) graf('Cumplimiento de la programación por semana', (w, c) => G.semanas(w, c, k.semanas, meta));
    if (k.acts.length) {
      graf('Actividades por día', (w, c) => G.porDia(w, c, k.porDia));
      graf('Registros por tipo de trabajo', (w, c) => G.barrasH(w, c, k.porClase, 'Registros por tipo de trabajo'));
      graf('Registros por lugar', (w, c) => G.barrasH(w, c, k.porLugar, 'Registros por lugar'));
    }
    if (k.porActividad.length) graf('Registros por actividad del Registro Maestro', (w, c) => G.barrasH(w, c, k.porActividad, 'Registros por actividad'));
    if (k.frentes.length) {
      sec('Control de tareas');
      graf('Cantidad ejecutada respecto del total', (w, c) => G.frentes(w, c, k.frentes));
      tabla([44, 14, 14, 14, 14], ['Tarea y lugar', 'Total', 'Ejecutado', 'Falta', 'Avance'], k.frentes.map(f => [`${f.nombre}${f.lugar ? `\n${f.lugar}` : ''}`, `${cant(num(f.total))} ${f.unidad || ''}`, cant(f.ejecutado), cant(f.saldo), pct(f.pct)]));
      const pasan = k.frentes.filter(f => f.excede);
      if (pasan.length) p(`Lo ejecutado pasa el total en: ${pasan.map(f => f.nombre).join(', ')}. Revisa las cantidades antes de presentar el informe.`, true);
      evoluciones.forEach(x => graf(`Avance diario reportado: ${x.nombre}`, (w, c) => G.evolucion(w, c, x.puntos, x.nombre)));
    }
    if (k.reportes.length) {
      sec('Control diario');
      const una = a => `${a.desc} (${avance(a.avance)})`;
      tabla([9, 37, 27, 27], ['Fecha', 'Ejecutadas y avance', 'No programadas y avance', 'Programadas para después'], k.reportes.map(r => [corta(r.fecha),
        (r.actividades || []).filter(a => !a.noProg).map(una).join('\n') || '—', (r.actividades || []).filter(a => a.noProg).map(una).join('\n') || '—',
        (r.programadas || []).map(x => `${corta(x.fecha)}: ${x.desc} (${avance(x.avance)})`).join('\n') || 'Sin registro']));
      const otros = k.reportes.filter(r => !['PPT', 'PDF'].includes(r.origen));
      if (otros.length) p(`Días sin PPT, registrados a mano o explicados por el responsable: ${otros.map(r => corta(r.fecha)).join(', ')}.`, true);
      const notas = k.reportes.filter(r => r.notas);
      if (notas.length) { h2('Notas de los reportes'); lista(notas.map(r => `${corta(r.fecha)}: ${r.notas}`)); }
    }
    const fuera = k.prog.filter(x => x.estado === 'No atendida');
    if (fuera.length) { sec('Programadas no atendidas en su fecha'); tabla([12, 53, 35], ['Fecha', 'Actividad programada', 'Motivo'], fuera.map(x => [corta(x.fecha), x.desc, x.motivo || 'Sin registro'])); }
    if (k.motivos.length) { sec('Motivos de demora'); graf('Veces que se registró cada motivo', (w, c) => G.barrasH(w, c, k.motivos, 'Motivos de demora')); p('Incluye las actividades ejecutadas con demora y las programadas no atendidas. No incluye cumplimiento normal ni adelantos.', true); }
    if (k.objetivos.length) { sec('Objetivos del mes'); tabla([52, 16, 16, 16], ['Objetivo', 'Meta', 'Logrado', 'Avance'], k.objetivos.map(o => [o.desc, `${cant(num(o.meta))} ${o.unidad || ''}`, cant(num(o.logrado)), pct(num(o.meta) && num(o.logrado) != null ? num(o.logrado) / num(o.meta) : null)])); }
    const R = k.rep;
    if (R.total) {
      sec('Reportes atendidos');
      tabla([60, 40], ['Dato', 'Resultado'], [['Reportes registrados', String(R.total)], ['Fuera de la programación', `${R.noProg} de ${R.total}`], ['Con avance del 100 %', `${R.cerrados} de ${R.total}`], ['Con causa y sustento', `${R.confirmados} de ${R.total}`],
        ...(R.nRespuesta ? [['Tiempo promedio de respuesta', `${horasTxt(R.respuesta)} (${R.nRespuesta} de ${R.total} con horas)`]] : []), ...(R.nAtencion ? [['Tiempo promedio de atención', `${horasTxt(R.atencion)} (${R.nAtencion} de ${R.total} con horas)`]] : [])]);
      p('Estos reportes también forman parte de los registros de actividades del mes. No se suman aparte.', true);
      if (R.dudas.length) p(`Trabajos por confirmar como reportes, no incluidos: ${R.dudas.length}.`, true);
      graf('Reportes por tipo', (w, c) => G.barrasH(w, c, R.porTipo, 'Reportes por tipo'));
      graf('Reportes por causa', (w, c) => G.barrasH(w, c, R.grafCausa, 'Reportes por causa'));
      if (R.repetidos.length) { h2('Se repiten en el mismo lugar'); tabla([75, 25], ['Tipo y lugar', 'Reportes'], R.repetidos.map(x => [x.n, String(x.v)])); }
      h2('Detalle de los reportes');
      tabla([9, 30, 16, 25, 20], ['Fecha', 'Reporte', 'Lugar y tipo', 'Causa y sustento', 'Medida'], R.xs.map(a => {
        const ok = L.causaConfirmada(a), otra = a.causa && a.causa !== L.POR_DETERMINAR;
        return [corta(a.fecha), [a.desc, `Avance: ${avance(a.avance)}`, a.solicitante && `Reportó: ${a.solicitante}`, k.nombres(a) && `Técnicos: ${k.nombres(a)}`].filter(Boolean).join('\n'),
          [[a.lugar, a.ambiente].filter(Boolean).join(', ') || 'Lugar sin indicar', L.tipoReporte(a) || 'Tipo sin indicar'].join('\n'),
          ok ? [a.causa, a.areaCausa, a.sustento].filter(Boolean).join('\n') : otra ? `${L.POR_DETERMINAR}\nFalta sustentar: ${a.causa}` : L.POR_DETERMINAR, a.accion || '—'];
      }));
      const cr = lineas(conclusionRep);
      if (cr.length) { h2('Conclusión de los reportes'); lista(cr); }
    }
    if (k.correctivos.length) {
      sec('Mantenimiento correctivo');
      const h = (a, b) => { const v = L.horasEntre(a, b); return v == null ? '—' : `${cant(v)} h`; };
      tabla([10, 38, 17, 11, 12, 12], ['Fecha', 'Trabajo', 'Lugar', 'Avance', 'Respuesta', 'Atención'], k.correctivos.map(a => [corta(a.fecha), a.desc, [a.lugar, a.ambiente].filter(Boolean).join(', ') || '—', avance(a.avance), h(a.hSolicitud, a.hInicio), h(a.hInicio, a.hTermino)]));
    }
    if (k.preventivos.length) { sec('Mantenimiento preventivo'); tabla([44, 22, 17, 17], ['Trabajo', 'Equipo o lugar', 'Programado', 'Estado'], k.preventivos.map(x => [x.desc, [x.equipo, x.lugar].filter(Boolean).join(', ') || '—', corta(x.fecha) || '—', x.estado || '—'])); }
    if (k.pruebas.length) { sec('Pruebas'); tabla([10, 27, 22, 25, 16], ['Fecha', 'Equipo', 'Prueba', 'Resultado', 'Conformidad'], k.pruebas.map(x => [corta(x.fecha), x.equipo, x.prueba, x.resultado, x.conforme || '—'])); }
    const personal = k.reportes.filter(r => [r.personalDisponible, r.personalAsignado, L.hhDirectas(r), r.hhIndirectas].some(v => num(v) != null));
    const H = k.reg.horas, conInd = personal.some(r => num(r.hhIndirectas) != null), w = conInd ? [20, 20, 20, 20, 20] : [25, 25, 25, 25];
    if (personal.length || H.con) {
      sec('Personal y horas hombre');
      if (personal.length) tabla(w, ['Fecha', 'Disponible', 'Asignado', 'HH directas', ...(conInd ? ['HH indirectas'] : [])], personal.map(r => [corta(r.fecha), ...[r.personalDisponible, r.personalAsignado, L.hhDirectas(r), ...(conInd ? [r.hhIndirectas] : [])].map(v => cant(num(v)))]));
      if (H.con) p(`Horas efectivas registradas: ${horasTxt(H.efec)}, en ${H.con} de ${k.acts.length} actividades.`);
    }
    if (k.tecnicos.length) { sec('Participación de los técnicos'); tabla([60, 20, 20], ['Técnico', 'Actividades', 'Días'], k.tecnicos.map(x => [x.n, String(x.v), String(x.dias)])); p(`Hay técnicos registrados en ${k.acts.filter(a => (a.tecnicos || []).length).length} de ${k.acts.length} actividades.`, true); }
    if (k.materiales.length) { sec('Materiales utilizados'); tabla([60, 20, 20], ['Material', 'Cantidad', 'Unidad'], k.materiales.map(m => [m.desc, cant(m.cantidad), m.unidad || '—'])); }
    if (k.restricciones.length) { sec('Restricciones operativas'); tabla([12, 70, 18], ['Fecha', 'Restricción', 'Horas'], k.restricciones.map(x => [corta(x.fecha), x.desc, cant(num(x.horas))])); }
    if (k.costos.length) { sec('Costos'); tabla([52, 26, 22], ['Concepto', 'Categoría', 'Monto'], [...k.costos.map(x => [x.desc, x.categoria || '—', soles(x.monto)]), ['Total', '', soles(k.costoTotal)]]); }
    if (k.pendientes.length) { sec('Pendientes al cierre'); tabla([44, 18, 20, 18], ['Pendiente', 'Lugar', 'Responsable', 'Compromiso'], k.pendientes.map(x => [x.desc, x.lugar || '—', x.responsable || 'Por asignar', corta(x.compromiso) || 'Por definir'])); }
    sec('Estado de la información');
    tabla([30, 15, 25, 30], ['Información', 'Estado', 'Registrado', 'Acción de mejora'], info.filter(x => !x.ajeno).map(x => [x.nombre, x.estado, x.total ? `${x.n} de ${x.total}` : '—', x.estado === 'Registrado' ? 'Mantener el registro.' : x.accion]));
    const con = lineas(textos.conclusiones), rec = lineas(textos.recomendaciones);
    if (con.length || rec.length) { sec('Conclusiones y recomendaciones'); if (con.length) { h2('Conclusiones'); lista(con); } if (rec.length) { h2('Recomendaciones'); lista(rec); } }
    if (fotos.length) { sec('Panel fotográfico'); B.push({ t: 'fotos', v: fotos }); }
    sec('Firmas');
    B.push({ t: 'firmas', v: [['Elaborado por', e.responsable], ['Aprobado por', e.supervision]] });
    if (k.reg.filas.length) {
      const x = v => (v === '' || v == null ? '—' : typeof v === 'number' ? cant(v) : v), f = v => corta(v) || '—';
      B.push({ t: 'horizontal' });
      h1('Anexo. Datos para el residente');
      p('Área: ELECTRICO. Hay una fila por registro diario. Con estos datos, el residente asigna sus ID y calcula las horas programadas y disponibles, el acumulado, el saldo y el porcentaje. Los datos de la última columna están por acordar con el residente.', true);
      B.push({ t: 'tabla', chica: true, an: [6, 8, 15, 9, 7, 5, 7, 6, 10, 16, 11], cab: ['Fecha y guardia', 'Sitio', 'Tarea y actividad', 'Estado', 'Inicio y fin', 'Trab.', 'Horas efectivas', 'Avance del día', 'Motivo de demora', 'Observaciones', 'Por acordar'],
        filas: k.reg.filas.map(({ v }) => [`${f(v.Fecha)}\n${x(v.Guardia)}`, x(v.Nombre_Sitio), [v.Nombre_Tarea, x(v.Actividad)].filter(Boolean).join('\n'), x(v.Estado_Actividad), `${f(v.Fecha_Inicio_Real)}\n${f(v.Fecha_Fin_Real)}`,
          x(v.Nro_Trabajadores), x(v.Horas_Efectivas), x(v.Avance_Diario), x(v.Motivo_Demora), x(v.Observaciones),
          [v.Tipo_Servicio, v.Meta_Total_Tarea != null && `Meta: ${cant(v.Meta_Total_Tarea)} ${v.Unidad}`.trim(), v.Meta_Total_Tarea == null && v.Unidad && `Unidad: ${v.Unidad}`, v.Codigo_Evidencia && `Evidencia: ${v.Codigo_Evidencia}`].filter(Boolean).join('\n') || '—']) });
    }
    return B;
  }

  // ---------- Word ----------
  const esc = t => String(t ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const AZUL = '1B365D', EMU = 9525;
  const seccion = h => `<w:sectPr><w:footerReference w:type="default" r:id="rPie"/><w:pgSz ${h ? 'w:w="16838" w:h="11906" w:orient="landscape"' : 'w:w="11906" w:h="16838"'}/><w:pgMar w:top="1020" w:right="1020" w:bottom="1020" w:left="1020" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr>`;
  const run = (t, b) => `<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const par = (t, est, o = {}) => `<w:p><w:pPr>${est ? `<w:pStyle w:val="${est}"/>` : ''}${o.junto ? '<w:keepNext/>' : ''}${o.centro ? '<w:jc w:val="center"/>' : ''}</w:pPr>${o.crudo || run(t, o.b)}</w:p>`;
  const celda = (dentro, w, fondo) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fondo}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${dentro}</w:tc>`;
  const abrir = ws => `<w:tbl><w:tblPr><w:tblW w:w="${ws.reduce((a, b) => a + b)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="A6B4C6"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="45" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="45" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;

  async function aWord(B, leerFoto, progreso = () => {}) {
    const zip = new JSZip(), rels = []; let cuerpo = '', id = 0, fallidas = 0, ANCHO = 9866, horizontal = false;
    const imagen = (datos, ext, w, h, maxW, maxH, alt) => {
      const n = ++id, s = Math.min(maxW / w, maxH / h), cx = Math.round(w * s * EMU), cy = Math.round(h * s * EMU);
      zip.file(`word/media/img${n}.${ext}`, datos); rels.push([`rImg${n}`, 'image', `media/img${n}.${ext}`]);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Imagen ${n}" descr="${esc(alt)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Imagen ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    };
    for (const b of B) {
      if (b.t === 'titulo') cuerpo += (b.empresa ? par(b.empresa, 'Empresa') : '') + par(b.v, 'Title') + par(b.sub, 'Subtitle');
      else if (b.t === 'horizontal') { cuerpo += `<w:p><w:pPr><w:pStyle w:val="Espacio"/>${seccion(false)}</w:pPr></w:p>`; ANCHO = 14798; horizontal = true; } // hoja horizontal desde aquí
      else if (b.t === 'h1') cuerpo += par(b.v, 'Heading1');
      else if (b.t === 'h2') cuerpo += par(b.v, 'Heading2');
      else if (b.t === 'p') cuerpo += par(b.v, b.nota ? 'Nota' : '');
      else if (b.t === 'li') cuerpo += par(b.v, 'ListBullet');
      else if (b.t === 'tabla') {
        const ws = b.an.map(x => Math.floor((x / 100) * ANCHO)), ch = b.chica ? 'Chica' : ''; ws[0] += ANCHO - ws.reduce((x, y) => x + y);
        cuerpo += abrir(ws);
        if (b.cab) cuerpo += `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${b.cab.map((t, i) => celda(par(t, 'TablaCab' + ch), ws[i], AZUL)).join('')}</w:tr>`;
        cuerpo += b.filas.map(f => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${f.map((t, i) => celda(String(t ?? '').split('\n').map(x => par(x, 'Tabla' + ch, { b: !b.cab && !i })).join(''), ws[i], !b.cab && !i ? 'EAF2FB' : '')).join('')}</w:tr>`).join('') + '</w:tbl>' + par('', 'Espacio');
      } else if (b.t === 'graf') {
        const g = await G.aPng(b.f);
        cuerpo += par(b.v, 'Heading2') + par('', '', { crudo: imagen(g.datos, 'png', g.w, g.h, 655, 560, b.v) });
      } else if (b.t === 'fotos') {
        const ws = [3289, 3289, 3288], listas = [];
        for (let i = 0; i < b.v.length; i++) {
          progreso(`Agregando foto ${i + 1} de ${b.v.length}…`);
          try { listas.push({ ...(await leerFoto(b.v[i])), pie: b.v[i].pie }); } catch { fallidas++; }
        }
        if (listas.length) {
          cuerpo += abrir(ws);
          for (let i = 0; i < listas.length; i += 3) cuerpo += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${[0, 1, 2].map(j => { const f = listas[i + j]; return celda(f ? par('', 'Tabla', { centro: true, junto: true, crudo: imagen(f.datos, 'jpg', f.w, f.h, 200, 215, f.pie) }) + par(f.pie, 'Tabla', { centro: true }) : par('', 'Tabla'), ws[j]); }).join('')}</w:tr>`;
          cuerpo += '</w:tbl>' + par('', 'Espacio');
        }
        if (fallidas) cuerpo += par(`No se pudieron incluir ${fallidas} fotos.`, 'Nota');
      } else if (b.t === 'firmas') {
        const ws = [4933, 4933];
        cuerpo += abrir(ws) + `<w:tr><w:trPr><w:cantSplit/></w:trPr>${b.v.map((f, i) => celda([f[0] + ':', '', '', '', '______________________________', f[1] || ''].map(t => par(t, 'Tabla', { centro: true })).join(''), ws[i])).join('')}</w:tr></w:tbl>` + par('', 'Espacio');
      }
    }
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006';
    const sz = n => `<w:sz w:val="${n}"/><w:szCs w:val="${n}"/>`;
    const est = (i, n, pp, rp = '') => `<w:style w:type="paragraph" w:styleId="${i}"><w:name w:val="${n}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>${pp}</w:pPr><w:rPr>${rp}</w:rPr></w:style>`;
    const sp = (a, d, l = 240) => `<w:spacing w:before="${a}" w:after="${d}" w:line="${l}" w:lineRule="auto"/>`;
    zip.file('[Content_Types].xml', `${X}<Types xmlns="${PR}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>${[['document', 'document.main'], ['styles', 'styles'], ['numbering', 'numbering'], ['footer1', 'footer']].map(([a, t]) => `<Override PartName="/word/${a}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`).join('')}</Types>`, { createFolders: false });
    zip.file('_rels/.rels', `${X}<Relationships xmlns="${PR}/relationships"><Relationship Id="rId1" Type="${RT}/officeDocument" Target="word/document.xml"/></Relationships>`, { createFolders: false });
    zip.file('word/document.xml', `${X}<w:document ${NS}><w:body>${cuerpo}${seccion(horizontal)}</w:body></w:document>`);
    zip.file('word/styles.xml', `${X}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>${sz(21)}<w:lang w:val="es-PE"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${sp(0, 100, 264)}</w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
      + est('Empresa', 'Empresa', sp(0, 80) + '<w:jc w:val="center"/>', `<w:b/><w:color w:val="2E6DA4"/>${sz(20)}`)
      + est('Title', 'Title', `<w:pBdr><w:top w:val="single" w:sz="4" w:space="8" w:color="${AZUL}"/><w:bottom w:val="single" w:sz="4" w:space="8" w:color="${AZUL}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${AZUL}"/>${sp(120, 160)}<w:jc w:val="center"/>`, `<w:b/><w:color w:val="FFFFFF"/>${sz(34)}`)
      + est('Subtitle', 'Subtitle', sp(120, 120) + '<w:jc w:val="center"/>', `<w:b/><w:color w:val="${AZUL}"/>${sz(22)}`)
      + est('Heading1', 'heading 1', '<w:keepNext/>' + sp(280, 100) + '<w:outlineLvl w:val="0"/>', `<w:b/><w:color w:val="${AZUL}"/>${sz(28)}`)
      + est('Heading2', 'heading 2', '<w:keepNext/>' + sp(160, 70) + '<w:outlineLvl w:val="1"/>', `<w:b/><w:color w:val="2E6DA4"/>${sz(23)}`)
      + est('ListBullet', 'List Bullet', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' + sp(0, 60, 264))
      + est('Tabla', 'Texto de tabla', sp(0, 20), sz(18)) + est('TablaCab', 'Encabezado de tabla', '<w:keepNext/>' + sp(0, 20), `<w:b/><w:color w:val="FFFFFF"/>${sz(18)}`)
      + est('TablaChica', 'Texto de tabla pequeño', sp(0, 10), sz(15)) + est('TablaCabChica', 'Encabezado de tabla pequeño', '<w:keepNext/>' + sp(0, 10), `<w:b/><w:color w:val="FFFFFF"/>${sz(15)}`)
      + est('Nota', 'Nota', sp(40, 100), `<w:color w:val="4B5563"/>${sz(18)}`) + est('Espacio', 'Separador', '<w:spacing w:before="0" w:after="0" w:line="120" w:lineRule="exact"/>', sz(8))
      + est('Footer', 'footer', sp(0, 0) + '<w:jc w:val="right"/>', `<w:color w:val="4B5563"/>${sz(17)}`) + '</w:styles>');
    zip.file('word/numbering.xml', `${X}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="400" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
    zip.file('word/footer1.xml', `${X}<w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr>${run(`${B[0].v[0]}${B[0].v.slice(1).toLowerCase()} – ${B[0].sub}  |  Página `)}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`);
    zip.file('word/_rels/document.xml.rels', `${X}<Relationships xmlns="${PR}/relationships">${[['rEst', 'styles', 'styles.xml'], ['rNum', 'numbering', 'numbering.xml'], ['rPie', 'footer', 'footer1.xml'], ...rels].map(([i, t, d]) => `<Relationship Id="${i}" Type="${RT}/${t}" Target="${d}"/>`).join('')}</Relationships>`);
    // Word rechaza a veces un archivo con entradas de carpeta
    Object.keys(zip.files).filter(n => zip.files[n].dir).forEach(n => { delete zip.files[n]; });
    progreso('Preparando el archivo…');
    return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), fallidas };
  }
  window.INF = { bloques, tablaKpi, conclusiones, recomendaciones, aWord, pct, cant, avance, soles };
})();
