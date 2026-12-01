// Prepara la app para abrirla sin internet y avisa si hay una versión nueva.
(async () => {
  const estado = document.getElementById('estado-app'), decir = t => { estado.textContent = t; };
  if (!('serviceWorker' in navigator)) { decir('Este navegador no permite abrir la app sin internet.'); return; }
  const nueva = () => { estado.className = 'aviso'; decir('Hay una versión nueva. Guarda tus cambios y descarga un respaldo. Después, cierra todas las ventanas de la app y vuelve a abrirla.'); };
  try {
    decir('Preparando la app para usarla sin internet…');
    const r = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    let hayNueva = false;
    const seguir = w => {
      if (!w) return;
      const revisar = () => {
        if (w.state === 'installed' && r.active && r.active !== w) { hayNueva = true; nueva(); }
        if (w.state === 'redundant' && !r.active) decir('No se pudo preparar el uso sin internet. Con buena señal, cierra la app y vuelve a abrirla.');
      };
      w.addEventListener('statechange', revisar); revisar();
    };
    r.addEventListener('updatefound', () => seguir(r.installing));
    seguir(r.installing); seguir(r.waiting);
    await navigator.serviceWorker.ready;
    if (!hayNueva) decir('Lista para usarse sin internet.');
  } catch { decir(navigator.serviceWorker.controller ? 'Lista para usarse sin internet.' : 'No se pudo preparar el uso sin internet. Con buena señal, cierra la app y vuelve a abrirla.'); }
})();
