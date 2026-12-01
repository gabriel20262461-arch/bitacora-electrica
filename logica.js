// Reglas de la bitácora: fechas, clasificación, comparación de programado con ejecutado y KPI.
// Sin acceso a la pantalla, para poder probarlas por separado.
(function (root) {
  // [nombre corto, Nombre_Sitio, ID_Ubicacion, código para el ID de la tarea] según el Registro Maestro
  const SITIOS = [['Planta', 'Camp. Planta', 'CMP-PLA', 'PLA'], ['Mina', 'Camp. Mina', 'CMP-MI', 'MIN'], ['Cerro Rico', 'Camp. Cerro Rico', 'CMP-CRI', 'CRI'], ['Encarna', 'Camp. Encarna', 'CMP-ENC', 'ENC'],
    ['Esperanza', 'Camp. Esperanza', 'CMP-ESP', 'ESP'], ['Victoria', 'Camp. Victoria', 'CMP-VIC', 'VIC'], ['Victoria I y II', 'Camp. Victoria I y II', 'CMP-VIC12', 'C12'], ['Gertrudis', 'Camp. Gertrudis', 'CMP-GER', 'GER'],
    ['Teresa', 'Camp. Teresa', 'CMP-TER', 'TER'], ['Sol de Oro', 'Camp. Sol de oro', 'CMP-SOL', 'SOL'], ['Viviana', 'Campamento Viviana', 'CMP-VIV', 'VIV']];
  const N_SITIOS = SITIOS.length;
  const LUGARES = [...SITIOS.map(s => s[0]), 'Varios', 'Otro'];
  const TIPOS_BASE = ['Iluminación', 'Falta de energía', 'Tomacorrientes e interruptores', 'Tableros y llaves ITM', 'Duchas y calentadores', 'Equipos de cocina', 'Otro'];
  const TIPOS_REPORTE = [...TIPOS_BASE];
  const CAUSAS = ['Procedimiento inadecuado de nuestra área', 'Mal uso o intervención de otra área o usuario', 'Desgaste o fin de vida útil', 'Material o equipo defectuoso', 'Causa externa: clima o corte de suministro', 'Por determinar'];
  const POR_DETERMINAR = CAUSAS[CAUSAS.length - 1], SIN_CAUSA = 'Sin causa o sustento';
  let propios = []; // campamentos agregados por el usuario: [nombre para buscar, nombre]
  const CLASES = ['Instalación', 'Armado de tableros', 'Correctivo', 'Preventivo', 'Inspección y seguridad', 'Apoyo a TIC', 'Logística', 'Otro'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  // ---------- fechas (texto AAAA-MM-DD, sin zona horaria) ----------
  const dos = n => String(n).padStart(2, '0');
  const diasDelMes = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };
  const fechasDelMes = mes => Array.from({ length: diasDelMes(mes) }, (_, i) => `${mes}-${dos(i + 1)}`);
  const corta = f => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '');
  const nombreMes = mes => { const [a, m] = mes.split('-').map(Number); return `${MESES[m - 1]} de ${a}`; };
  const moverMes = (mes, n) => { const [a, m] = mes.split('-').map(Number); const d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`; };
  const moverDia = (f, n) => { const [a, m, d] = f.split('-').map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${dos(x.getMonth() + 1)}-${dos(x.getDate())}`; };
  const esFecha = f => { if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '')) return false; return moverDia(f, 0) === f; };

  // ---------- texto ----------
  const VACIAS = new Set('de la el en para y del los las a con por o un una al se camp campamento area avance general'.split(' '));
  const sinTildes = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const limpiar = t => sinTildes(t)
    .replace(/\bpab(ellon)?\b\.?/g, ' pabellon ').replace(/gertruidis/g, 'gertrudis').replace(/enrcarna/g, 'encarna')
    .replace(/[^a-z0-9ñ]+/g, ' ').trim();
  const raiz = p => p.endsWith('ciones') ? p.slice(0, -2) : (p.length > 4 && p.endsWith('s') ? p.slice(0, -1) : p);
  const palabras = t => [...new Set(limpiar(t).split(' ').filter(p => p && !VACIAS.has(p)).map(raiz))];
  const DE_LUGAR = new Set(['planta', 'esperanza', 'encarna', 'gertrudi', 'gertrudis', 'victoria', 'cerro', 'rico', 'viviana', 'mina', 'teresa', 'sol', 'oro', 'pabellon', 'tic']);

  // Suma a las listas fijas lo que agregó el usuario. Lo oculto sigue sirviendo para los registros antiguos.
  function usarListas(items) {
    const de = t => items.filter(x => x.tipo === t && x.nombre), visibles = xs => xs.filter(x => x.activo !== false).map(x => x.nombre), sitios = de('campamento');
    SITIOS.splice(N_SITIOS, SITIOS.length, ...sitios.map(x => [x.nombre, x.sitio || `Camp. ${x.nombre}`, x.ubicacion || '', x.codigo || 'GEN']));
    LUGARES.splice(0, LUGARES.length, ...SITIOS.slice(0, N_SITIOS).map(s => s[0]), ...visibles(sitios), 'Varios', 'Otro');
    TIPOS_REPORTE.splice(0, TIPOS_REPORTE.length, ...TIPOS_BASE.slice(0, -1), ...visibles(de('reporte')), 'Otro');
    propios = sitios.flatMap(x => [x.nombre, ...(x.antes || [])].map(n => [limpiar(n), x.nombre])).filter(x => x[0]).sort((a, b) => b[0].length - a[0].length);
  }
  // Código de 3 letras para los ID de tarea; no se repite
  function codigoSitio(nombre, usados) {
    const t = limpiar(nombre).replace(/ /g, '').toUpperCase(), base = (t + 'XXX').slice(0, 3), libre = x => x !== 'GEN' && !usados.includes(x);
    if (libre(base)) return base;
    for (const c of t.slice(3) + '23456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (libre(base.slice(0, 2) + c)) return base.slice(0, 2) + c;
    for (let n = 2; ; n++) if (libre(base + n)) return base + n;
  }
  // Un campamento agregado solo se reconoce después de «Camp.» o «Campamento», para no confundirlo con otra palabra
  function buscarPropios(t) {
    const nombres = [], usadas = [];
    for (const [n, nombre] of propios) {
      const clave = new RegExp(` camp(amento)? ${n}(?= )`, 'g');
      if (clave.test(t)) { nombres.push(nombre); usadas.push(...palabras(n)); t = t.replace(clave, ' '); }
    }
    return { t, nombres: [...new Set(nombres)], usadas };
  }

  function detectarLugar(texto) {
    const p = buscarPropios(` ${limpiar(texto)} `);
    let t = p.t; const r = p.nombres;
    if (/ victoria (i y ii|1 y 2) /.test(t)) { r.push('Victoria I y II'); t = t.replace(/ victoria (i y ii|1 y 2) /g, ' '); }
    for (const [l] of SITIOS.slice(0, N_SITIOS)) if (l !=='Victoria I y II' && t.includes(` ${sinTildes(l)} `)) r.push(l);
    if (r.length > 1) return 'Varios';
    return r[0] || (t.includes(' pabellon ') ? 'Planta' : '');
  }

  function detectarClase(tipo, desc, noProg) {
    const t = limpiar(tipo), d = limpiar(desc), tic = /\btic\b/.test(d);
    if (/levantamiento de observaciones/.test(d)) return 'Inspección y seguridad';
    if (/^apoyo/.test(t) || (tic && noProg && /^mantenimiento/.test(t))) return tic ? 'Apoyo a TIC' : 'Otro';
    for (const x of [t, d]) {
      if (/^(armado|aramado|culminacion de tablero)/.test(x)) return 'Armado de tableros';
      if (/^(reporte|correctivo|correccion|cambio|soporte|averia|atencion)/.test(x)) return 'Correctivo';
      if (/^mantenimiento/.test(x)) return noProg || /correctivo/.test(d) ? 'Correctivo' : 'Preventivo';
      if (/^(instalacion|montaje|canalizacion|cableado)/.test(x)) return 'Instalación';
      if (/^(inspeccion|etiquetado|desenergi|senal|prueba)/.test(x)) return 'Inspección y seguridad';
      if (/^(retiro|traslado|orden|limpieza)/.test(x)) return 'Logística';
    }
    return 'Otro';
  }

  // Parecido entre una actividad programada y una ejecutada: 0 (distintas) a 1 (iguales).
  function parecido(a, b) {
    const la = detectarLugar(a), lb = detectarLugar(b);
    if (la && lb && la !== lb && la !== 'Varios' && lb !== 'Varios') return 0;
    const A = palabras(a), B = palabras(b);
    if (A.includes('tic') !== B.includes('tic')) return 0;
    const ids = x => x.filter(p => /^([a-z]|\d{1,3})$/.test(p));
    const ia = ids(A), ib = ids(B);
    if (ia.length && ib.length && !ia.some(p => ib.includes(p))) return 0; // supervisión 1 ≠ supervisión 2
    const comunes = A.filter(p => B.includes(p)), nombres = [a, b].flatMap(x => buscarPropios(` ${limpiar(x)} `).usadas);
    if (comunes.length < 2 || !comunes.some(p => !DE_LUGAR.has(p) && !nombres.includes(p) &&!/^([a-z]|\d{1,3})$/.test(p))) return 0;
    return comunes.length / Math.min(A.length, B.length);
  }
  const UMBRAL = 0.5;

  // ---------- programado frente a ejecutado ----------
  // Se busca desde el día siguiente al reporte hasta la fecha programada: hacerlo antes también cuenta.
  function evaluarProgramadas(reportes, mes) {
    const porFecha = new Map(reportes.map(r => [r.fecha, r])), salida = [];
    for (const r of reportes) {
      (r.programadas || []).forEach((p, i) => {
        if (!p.fecha || p.fecha.slice(0, 7) !== mes || p.estado === 'No evaluar') return;
        const e = { desde: r.fecha, fecha: p.fecha, desc: p.desc, indice: i, manual: false, con: '', conFecha: '' };
        if (p.estado === 'Atendida' || p.estado === 'No atendida') { salida.push({ ...e, estado: p.estado, manual: true }); return; }
        let mejor = 0;
        for (let f = moverDia(r.fecha, 1), n = 0; f <= p.fecha && n < 45; f = moverDia(f, 1), n++) {
          for (const a of (porFecha.get(f)?.actividades || [])) {
            const s = parecido(p.desc, a.desc);
            if (s >= UMBRAL && s > mejor) { mejor = s; e.con = a.desc; e.conFecha = f; }
          }
        }
        // Un día que solo tiene reportes sueltos (parcial) no demuestra que algo no se atendió
        const dia = porFecha.get(p.fecha);
        salida.push({ ...e, estado: mejor ? 'Atendida' : dia && !dia.parcial ? 'No atendida' : 'Sin dato' });
      });
    }
    return salida.sort((x, y) => x.fecha.localeCompare(y.fecha));
  }

  const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const suma = (xs, f) => xs.reduce((s, x) => s + (num(f(x)) || 0), 0);
  const razon = (n, t) => (t ? n / t : null);
  const horasEntre = (a, b) => { if (!a || !b) return null; const h = (new Date(b) - new Date(a)) / 36e5; return Number.isFinite(h) && h >= 0 ? h : null; };
  const promedio = xs => { const v = xs.filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const contar = (xs, f) => { const m = new Map(); xs.forEach(x => { const k = f(x) || 'Sin indicar'; m.set(k, (m.get(k) || 0) + 1); }); return [...m].map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v || a.n.localeCompare(b.n)); };

  // Si no se escribió el total del día, las HH directas son la suma de las horas efectivas de las actividades
  function hhDirectas(r) {
    if (num(r.hhDirectas) != null) return num(r.hhDirectas);
    const xs = (r.actividades || []).map(a => num(a.horasEfectivas));
    return xs.length && xs.every(x => x != null) ? xs.reduce((a, b) => a + b, 0) : null;
  }

  // ---------- reportes atendidos ----------
  // «si», «no» o «duda»: un correctivo no programado que no dice «reporte» lo confirma el usuario
  function situacionReporte(a) {
    if (a.esReporte === 'Sí') return 'si';
    if (a.esReporte === 'No') return 'no';
    const d = limpiar(a.desc);
    if (/^reportes?\b/.test(limpiar(a.tipo)) || /^reportes?\b/.test(d) || /\b(atencion|atiende|atendio|atender)( \w+){0,2} reportes?\b/.test(d)) return 'si';
    return a.noProg && a.clase === 'Correctivo' ? 'duda' : 'no';
  }
  function sugerirTipo(a) {
    const d = limpiar(a.desc);
    const reglas = [[/\b(ausencia|falta|corte|sin)( de)? (energia|electricidad)\b/, 1], [/\bitm\b|tablero/, 3], [/\bled\b|luminaria|iluminacion|reflector|\bfocos?\b|\bsin luz\b/, 0],
      [/ducha|\btermas?\b|calentador/, 4], [/\bhornos?\b|microondas|congelador|refrigerador|licuadora/, 5], [/tomacorriente|\btomas?\b|interruptor(?! horario)|enchufe/, 2]];
    const r = reglas.find(x => x[0].test(d));
    return r ? TIPOS_BASE[r[1]] : '';
  }
  const tipoReporte = a => a.tipoReporte ?? sugerirTipo(a);
  // Una causa solo cuenta si también se escribió cómo se comprobó
  const causaConfirmada = a => (a.causa && a.causa !== POR_DETERMINAR && String(a.sustento || '').trim() ? a.causa : '');

  function resumenReportes(acts) {
    const xs = acts.filter(a => situacionReporte(a) === 'si'), con = f => xs.filter(f).length;
    const porCausa = CAUSAS.slice(0, -1).map(n => ({ n, v: con(a => causaConfirmada(a) === n) }));
    const confirmados = suma(porCausa, x => x.v), sin = xs.length - confirmados, orden = [...porCausa].sort((a, b) => b.v - a.v);
    const respuestas = xs.map(a => horasEntre(a.hSolicitud, a.hInicio)), atenciones = xs.map(a => horasEntre(a.hInicio, a.hTermino));
    return {
      xs, total: xs.length, dudas: acts.filter(a => situacionReporte(a) === 'duda'), noProg: con(a => a.noProg), cerrados: con(a => num(a.avance) === 100),
      porTipo: contar(xs, tipoReporte), porLugar: contar(xs, a => a.lugar),
      repetidos: contar(xs.filter(a => tipoReporte(a) && a.lugar && a.lugar !== 'Varios'), a => `${tipoReporte(a)} en ${a.lugar}`).filter(x => x.v > 1),
      porCausa, sin, confirmados, grafCausa: [...(confirmados ? porCausa : []), ...(sin ? [{ n: SIN_CAUSA, v: sin }] : [])],
      areas: contar(xs.filter(a => causaConfirmada(a) === CAUSAS[1] && a.areaCausa), a => a.areaCausa.trim()),
      // Solo hay causa principal si los reportes que faltan sustentar ya no pueden cambiarla
      principal: orden[0].v > orden[1].v + sin ? orden[0] : null, empate: !sin && orden[0].v ? orden.filter(x => x.v === orden[0].v) : [],
      respuesta: promedio(respuestas), atencion: promedio(atenciones), nRespuesta: respuestas.filter(x => x != null).length, nAtencion: atenciones.filter(x => x != null).length,
    };
  }

  // Texto propuesto, una idea por línea. Nunca afirma una causa sin sustento.
  function conclusionReportes(r) {
    if (!r.total) return 'No se registraron reportes este mes.';
    const l = [`Reportes registrados: ${r.total}. Fuera de la programación: ${r.noProg}. Programados: ${r.total - r.noProg}.`];
    const tipos = r.porTipo.filter(x => x.n !== 'Sin indicar'), conTipo = suma(tipos, x => x.v);
    if (tipos.length) {
      const top = tipos.filter(x => x.v === tipos[0].v).map(x => `«${x.n}»`), pre = conTipo < r.total ? `Con tipo indicado: ${conTipo} de ${r.total}. Entre ellos, ` : '';
      const t = top.length === 1 ? `el tipo más frecuente fue ${top[0]} (${tipos[0].v}).` : `los tipos más frecuentes fueron ${top.join(', ')} (${tipos[0].v} cada uno).`;
      l.push(pre ? pre + t : t[0].toUpperCase() + t.slice(1));
    }
    if (!r.confirmados) { l.push('Todavía no se puede concluir si se debieron a procedimientos de nuestra área o al mal uso de las instalaciones: ningún reporte tiene causa y sustento.'); return l.join('\n'); }
    l.push(`Con causa y sustento: ${r.confirmados} de ${r.total}. ${r.porCausa.filter((x, i) => i < 2 || x.v).map(x => `${x.n}: ${x.v}`).join('. ')}.`);
    const p = r.principal;
    if (p) {
      l.push(`La causa más frecuente fue «${p.n}»: ${p.v} de ${r.total} reportes (${Math.round((p.v / r.total) * 100)} %).${CAUSAS.indexOf(p.n) > 1 ? ' La causa principal no fue un procedimiento de nuestra área ni el mal uso de las instalaciones.' : ''}`);
      if (r.sin) l.push(`Reportes por sustentar: ${r.sin}. No cambian cuál fue la causa más frecuente.`);
    } else if (r.sin) l.push(`Todavía no se puede señalar una causa principal. Reportes por sustentar: ${r.sin}. Pueden cambiar el resultado.`);
    else l.push(`No hubo una sola causa principal. Hay empate, con ${r.empate[0].v} cada una: ${r.empate.map(x => `«${x.n}»`).join(', ')}.`);
    if (r.areas.length) l.push(`Áreas o usuarios relacionados con el mal uso o la intervención: ${r.areas.map(x => `${x.n} (${x.v})`).join(', ')}.`);
    return l.join('\n');
  }

  function kpis(D, mes, hoy) {
    const reportes = [...D.reportes].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const delMes = reportes.filter(r => r.fecha.slice(0, 7) === mes), completos = delMes.filter(r => !r.parcial);
    const fechas = fechasDelMes(mes), fin = fechas[fechas.length - 1];
    const exigibles = fechas.filter(f => f <= hoy);
    const acts = delMes.flatMap(r => (r.actividades || []).map((a, indice) => ({ ...a, fecha: r.fecha, indice })));
    const noProg = acts.filter(a => a.noProg);
    const prog = evaluarProgramadas(reportes, mes);
    const at = prog.filter(p => p.estado === 'Atendida').length, na = prog.filter(p => p.estado === 'No atendida').length;
    const correctivos = acts.filter(a => a.clase === 'Correctivo');
    const deMes = k => (D[k] || []).filter(x => x.mes === mes);
    const frentes = deMes('frentes'), preventivos = deMes('preventivos'), objetivos = deMes('objetivos'), costos = deMes('costos');
    // Pendientes tal como estaban al cierre del mes (o hoy, si el mes sigue abierto)
    const corte = fin < hoy ? fin : hoy;
    const pendientes = (D.pendientes || []).filter(p => (!p.creado || p.creado <= corte) && !(p.estado === 'Cerrado' && (!p.cerrado || p.cerrado <= corte)));
    const pruebas = delMes.flatMap(r => (r.pruebas || []).map(x => ({ ...x, fecha: r.fecha })));
    const restricciones = delMes.flatMap(r => (r.restricciones || []).map(x => ({ ...x, fecha: r.fecha })));
    const hhD = suma(delMes, hhDirectas), hhI = suma(delMes, r => r.hhIndirectas);
    const mat = new Map();
    delMes.flatMap(r => r.materiales || []).forEach(m => {
      if (!m.desc) return;
      const k = limpiar(m.desc) + '|' + limpiar(m.unidad), x = mat.get(k) || { desc: m.desc, unidad: m.unidad || '', cantidad: 0 };
      x.cantidad += num(m.cantidad) || 0; mat.set(k, x);
    });
    const semanas = [];
    for (let i = 0; i < fechas.length; i += 7) {
      const tramo = fechas.slice(i, i + 7), ps = prog.filter(p => tramo.includes(p.fecha));
      const a = ps.filter(p => p.estado === 'Atendida').length, t = a + ps.filter(p => p.estado === 'No atendida').length;
      semanas.push({ n: `${tramo[0].slice(8)}–${tramo[tramo.length - 1].slice(8)}`, v: t ? a / t : null, a, t });
    }
    return {
      mes, reportes: delMes, acts, noProg, prog, atendidas: at, noAtendidas: na, verificables: at + na, sinDato: prog.length - at - na,
      cumplimiento: razon(at, at + na), tasaNoProg: razon(noProg.length, acts.length),
      rep: resumenReportes(acts),
      dias: completos.length, diasExigibles: exigibles.length, faltan: exigibles.filter(f => !completos.some(r => r.fecha === f)),
      porDia: fechas.map(f => { const x = acts.filter(a => a.fecha === f); return { f, prog: x.filter(a => !a.noProg).length, noProg: x.filter(a => a.noProg).length }; }),
      porLugar: contar(acts, a => a.lugar), porClase: contar(acts, a => a.clase), semanas,
      correctivos, correctivosCerrados: correctivos.filter(a => num(a.avance) === 100).length,
      respuesta: promedio(correctivos.map(a => horasEntre(a.hSolicitud, a.hInicio))),
      atencion: promedio(correctivos.map(a => horasEntre(a.hInicio, a.hTermino))),
      hhD, hhI,
      frentes, frentesCerrados: frentes.filter(f => num(f.total) > 0 && num(f.ejecutado) >= num(f.total)).length,
      preventivos, preventivosHechos: preventivos.filter(p => p.estado === 'Ejecutado').length,
      objetivos, costos, costoTotal: suma(costos, c => c.monto), pendientes, vencidos: pendientes.filter(p => p.compromiso && p.compromiso < corte),
      pruebas, pruebasConformes: pruebas.filter(p => p.conforme === 'Conforme').length,
      restricciones, horasRestriccion: suma(restricciones, r => r.horas),
      materiales: [...mat.values()].sort((a, b) => a.desc.localeCompare(b.desc)),
    };
  }

  // Los 18 puntos de control: cuánto está registrado en el mes.
  function estadoInformacion(k, equipos) {
    const R = k.reportes.filter(r => !r.parcial), nR = k.diasExigibles, C = k.correctivos, hay = v => num(v) != null;
    const con = (xs, f) => xs.filter(f).length;
    const calculables = [k.cumplimiento, k.tasaNoProg, k.respuesta, k.atencion, razon(k.preventivosHechos, k.preventivos.length), razon(k.pruebasConformes, k.pruebas.length), razon(k.frentesCerrados, k.frentes.length)];
    const filas = [
      ['Actividades diarias', R.length, nR, 'días con reporte', 'Mantener el registro.'],
      ['Ubicación de los trabajos', con(k.acts, a => a.lugar && a.ambiente), k.acts.length, 'actividades con lugar y ambiente o equipo', 'Identificar ambiente y equipo específico.'],
      ['Cantidad de personal', con(R, r => hay(r.personalDisponible) && hay(r.personalAsignado)), nR, 'días con personal disponible y asignado', 'Diferenciar personal disponible y asignado.'],
      ['Avance físico', con(k.frentes, f => num(f.total) > 0 && hay(f.ejecutado)), k.frentes.length, 'frentes con cantidad total y ejecutada', 'Establecer cantidades totales y ejecutadas.'],
      ['Horas hombre', con(R, r => hay(hhDirectas(r))), nR, 'días con HH directas', 'Registrar las horas efectivas de cada actividad.'],
      ['Materiales utilizados', con(R, r => r.sinMateriales || (r.materiales || []).length), nR, 'días con consumo, o marcados sin consumo', 'Consolidar consumos mensuales.'],
      ['Evidencias fotográficas', con(R, r => (r.fotos || []).length), nR, 'días con fotos', 'Relacionarlas con cada actividad.'],
      ['Trabajos pendientes', con(k.pendientes, p => p.responsable && p.compromiso), k.pendientes.length, 'pendientes con responsable y fecha', 'Implementar registro de seguimiento.'],
      ['Restricciones operativas', con(R, r => r.sinRestricciones || ((r.restricciones || []).length && r.restricciones.every(x => hay(x.horas)))), nR, 'días con horas de impacto, o marcados sin restricciones', 'Cuantificar su impacto en horas.'],
      ['Programación diaria', con(R, r => (r.programadas || []).length), nR, 'días con actividades programadas', 'Comparar lo programado con lo ejecutado.'],
      ['Programación mensual', con(k.objetivos, o => num(o.meta) > 0), k.objetivos.length, 'objetivos con meta', 'Definir objetivos y metas mensuales.'],
      ['Mantenimiento preventivo', con(k.preventivos, p => p.fecha && p.estado), k.preventivos.length, 'preventivos con fecha y estado', 'Implementar control de cumplimiento.'],
      ['Mantenimiento correctivo', con(C, a => a.solicitante && a.lugar), C.length, 'correctivos con solicitante y lugar', 'Registrar cada reporte individualmente.'],
      ['Tiempos de atención', con(C, a => a.hSolicitud && a.hInicio && a.hTermino), C.length, 'correctivos con solicitud, inicio y término', 'Registrar hora de solicitud, inicio y término.'],
      ['Protocolos de pruebas', con(k.pruebas, p => p.resultado && p.conforme), k.pruebas.length, 'pruebas con resultado y conformidad', 'Registrar resultados y conformidad.'],
      ['Indicadores de gestión', con(calculables, v => v != null), calculables.length, 'indicadores con datos', 'Calcularlos con información verificable.'],
      ['Inventario de equipos eléctricos', con(equipos, e => e.codigo && e.lugar && e.estado && e.estado !== 'Por verificar'), equipos.length, 'equipos con código, lugar y estado verificado', 'Implementar un registro de activos.'],
      ['Costos de mantenimiento', con(k.costos, c => hay(c.monto)), k.costos.length, 'costos con monto', 'Coordinar información con administración.'],
    ];
    // En estos puntos ya hay registros aunque les falte el detalle: son parciales, no vacíos
    const conBase = { 'Ubicación de los trabajos': k.acts.some(a => a.lugar), 'Trabajos pendientes': true, 'Inventario de equipos eléctricos': true, 'Mantenimiento correctivo': true };
    // No le tocan al supervisor: no cuentan como faltantes ni salen en las recomendaciones
    const ajenos = { 'Programación mensual': 'Por acordar', 'Costos de mantenimiento': 'Administración' };
    return filas.map(([nombre, n, total, que, accion]) => ({
      nombre, n, total, que, accion, ajeno: !!ajenos[nombre], estado: ajenos[nombre] || (!total || (!n && !conBase[nombre]) ? 'Sin datos' : n >= total ? 'Registrado' : 'Parcial'),
    }));
  }

  // ---------- pendientes y ayuda memoria ----------
  const plazo = (fecha, hoy) => (!fecha ? '' : fecha < hoy ? 'Vencido' : fecha === hoy ? 'Hoy' : fecha <= moverDia(hoy, 7) ? 'Próximos 7 días' : '');
  // Primero lo abierto: por fecha, lo que no tiene fecha al final, y por prioridad si coinciden. Luego lo cerrado, del más reciente al más antiguo.
  function ordenarPendientes(xs) {
    const P = ['Alta', 'Media', 'Baja'], prioridad = x => (P.includes(x.prioridad) ? P.indexOf(x.prioridad) : 3), cerrado = x => x.estado === 'Cerrado';
    return [...xs].sort((a, b) => cerrado(a) - cerrado(b) || (cerrado(a) ? (b.cerrado || '').localeCompare(a.cerrado || '') : (a.compromiso || '9').localeCompare(b.compromiso || '9') || prioridad(a) - prioridad(b)) || (a.desc || '').localeCompare(b.desc || ''));
  }
  const ordenarNotas = xs => [...xs].sort((a, b) => !!a.hecho - !!b.hecho || (a.hecho ? (b.hechoEl || '').localeCompare(a.hechoEl || '') : (a.fecha || '9').localeCompare(b.fecha || '9')) || (b.creado || '').localeCompare(a.creado || '') || (a.texto || '').localeCompare(b.texto || ''));
  // Lo vencido y lo de hoy
  function porAtender(pendientes, notas, hoy) {
    const toca = f => ['Vencido', 'Hoy'].includes(plazo(f, hoy));
    return { pendientes: pendientes.filter(p => p.estado !== 'Cerrado' && toca(p.compromiso)), notas: notas.filter(n => !n.hecho && toca(n.fecha)) };
  }

  // ---------- panel fotográfico ----------
  // Reúne las fotos de los reportes diarios y las agregadas aparte. Cada foto se guarda una vez; el panel solo la señala.
  function fotosDelMes(reportes, aparte = []) {
    const m = new Map();
    [...reportes].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(r => (r.fotos || []).forEach(f => {
      if (f.asset && !m.has(f.asset)) m.set(f.asset, { asset: f.asset, huella: f.huella || '', fecha: r.fecha, texto: f.leyenda || (r.actividades || []).find(a => f.actividad && a.id === f.actividad)?.desc || 'Trabajo realizado', origen: 'diario' });
    }));
    aparte.forEach(f => { if (!m.has(f.asset)) m.set(f.asset, { asset: f.asset, huella: f.huella || '', _url: f._url, fecha: f.fecha || '', texto: f.leyenda || '', origen: 'aparte' }); });
    return m;
  }
  const pieFoto = f => [f.fecha && corta(f.fecha), String(f.texto || '').trim()].filter(Boolean).join(' – ');
  // Fotos elegidas, en su orden. Si una se quitó del reporte diario, se usan la fecha y el texto guardados en el panel.
  function panelFotos(elegidas, todas) {
    return elegidas.map((e, i) => {
      const o = todas.get(e.asset), base = o ? o.texto : e.texto || '';
      const f = { ref: e, n: i + 1, asset: e.asset, _url: o?._url, origen: o ? o.origen : 'quitada', fecha: (o ? o.fecha : e.fecha) || '', base, texto: String(e.pie || '').trim() || base };
      return { ...f, pie: pieFoto(f) };
    });
  }

  // ---------- lectura de las filas del PPT ----------
  function fechaCorta(texto, anio, cercaDe) {
    const m = /(\d{1,2})\s*[-/.]\s*(\d{1,2})/.exec(texto || '');
    if (!m) return '';
    let f = `${anio}-${dos(+m[2])}-${dos(+m[1])}`;
    if (cercaDe && cercaDe.slice(5, 7) === '12' && m[2].padStart(2, '0') === '01') f = `${+cercaDe.slice(0, 4) + 1}${f.slice(4)}`;
    return esFecha(f) ? f : '';
  }
  const avanceDe = t => { const m = /(\d+(?:[.,]\d+)?)/.exec(t || ''); return m ? Math.min(100, Number(m[1].replace(',', '.'))) : null; };
  const nuevaActividad = (desc, tipo, avance, noProg) => ({
    desc, tipo, avance, noProg, clase: detectarClase(tipo, desc, noProg), lugar: detectarLugar(desc),
    ambiente: '', frente: '', solicitante: '', hSolicitud: '', hInicio: '', hTermino: '',
  });

  // filas: matriz de textos de la tabla [fecha, actividad, objetivo, no programada, avance]
  function leerFilas(filas, { portada = '', archivo = '', anio }) {
    let modo = '', fecha = ''; const actividades = [], brutas = [], avisos = [], conteo = new Map();
    for (const cruda of filas) {
      const c = cruda.map(x => String(x || '').replace(/[​\s]+/g, ' ').trim()), union = sinTildes(c.join(' | '));
      if (/actividades\s+ejecutadas/.test(union)) { modo = 'E'; continue; }
      if (/actividades\s+programadas/.test(union)) { modo = 'P'; continue; }
      const [f, desc = '', tipo = '', np = '', av = ''] = c;
      if (!modo || (!desc && !np)) continue;
      if (modo === 'E') {
        const ff = fechaCorta(f, anio); if (ff) conteo.set(ff, (conteo.get(ff) || 0) + 1);
        if (desc) actividades.push(nuevaActividad(desc, tipo, avanceDe(av), false));
        if (np) actividades.push(nuevaActividad(np, desc ? '' : tipo, desc ? null : avanceDe(av), true));
        if (desc && np) avisos.push(`«${np}» no tiene avance propio en el PPT.`);
      } else brutas.push({ f, desc: desc || np, tipo, avance: avanceDe(av) });
    }
    const fPortada = fechaCorta(portada, anio), fArchivo = fechaCorta((/(\d{1,2}-\d{1,2})(?=\D*$)/.exec(archivo.replace(/\.pptx$/i, '')) || [])[1], anio);
    fecha = [...conteo].sort((a, b) => b[1] - a[1])[0]?.[0] || fArchivo || fPortada;
    if (conteo.size > 1) avisos.push(`La tabla tiene varias fechas ejecutadas: ${[...conteo.keys()].map(corta).join(', ')}.`);
    if (fPortada && fecha && fPortada !== fecha) avisos.push(`La portada dice ${corta(fPortada)} y la tabla ${corta(fecha)}. Se usó la fecha de la tabla.`);
    if (fArchivo && fecha && fArchivo !== fecha) avisos.push(`El nombre del archivo indica ${corta(fArchivo)} y la tabla ${corta(fecha)}.`);
    const programadas = [], vistos = new Set();
    for (const b of brutas) {
      const f = fechaCorta(b.f, anio, fecha) || (fecha ? moverDia(fecha, 1) : ''), k = f + '|' + limpiar(b.desc);
      if (vistos.has(k)) { avisos.push(`Actividad programada repetida el ${corta(f)}; se guardó una vez.`); continue; }
      vistos.add(k); programadas.push({ fecha: f, desc: b.desc, tipo: b.tipo, avance: b.avance, estado: 'Automático' });
      if (f && fecha && f <= fecha) avisos.push(`Una actividad programada tiene fecha ${corta(f)}, que no es posterior al reporte.`);
    }
    return { fecha, actividades, programadas, avisos };
  }

  const API = { plazo, ordenarPendientes, ordenarNotas, porAtender, fotosDelMes, pieFoto, panelFotos, N_SITIOS, TIPOS_BASE, TIPOS_REPORTE, CAUSAS, POR_DETERMINAR, SIN_CAUSA, usarListas, codigoSitio, situacionReporte, tipoReporte, causaConfirmada, resumenReportes, conclusionReportes, SITIOS, hhDirectas, LUGARES, CLASES, diasDelMes, fechasDelMes, corta, nombreMes, moverMes, moverDia, esFecha, limpiar, sinTildes, detectarLugar, detectarClase, parecido, UMBRAL, evaluarProgramadas, kpis, estadoInformacion, leerFilas, nuevaActividad, num, razon, horasEntre };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.L = API;
})(typeof window !== 'undefined' ? window : globalThis);
