// Si el "Cargando…" se queda (sin señal, o no bajaron las librerías de Firebase), dice qué pasa y deja reintentar.
// Va aparte y sin módulos: main.js no llega a ejecutarse si falta alguna librería.
(function () {
  // Tamaño en el teléfono (pedido del equipo, propuesta B): todo se ve 15 % más chico. Se hace con la escala de la pantalla,
  // como si el teléfono fuera más ancho, para que letra, botones y espacios bajen parejo. Tabletas y compus quedan igual.
  // Acostado no pasa de 1000 px de ancho: desde 1024 saldría la vista de compu.
  var ESCALA = 0.85; var acostado = window.matchMedia('(orientation: landscape)');
  function escala() {
    var corto = Math.min(screen.width, screen.height); var largo = Math.max(screen.width, screen.height);
    var telefono = corto < 600 && window.matchMedia('(any-pointer: coarse)').matches;
    var e = !telefono ? 1 : Math.min(1, Math.max(ESCALA, acostado.matches ? largo / 1000 : 0));
    e = Math.ceil(e * 1000) / 1000;
    document.documentElement.classList.toggle('chico', e < 1); // la letra chica no baja con lo demás (piso en css/styles.css)
    // Ampliar con los dedos: permitido, menos en iPhone, donde quitar el tope hace que la pantalla salte al tocar un campo
    // (ahí el gesto funciona igual)
    var tope = /iP(hone|ad|od)/.test(navigator.userAgent) ? ', maximum-scale=' + e : '';
    document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=' + e + ', minimum-scale=' + e + tope;
  }
  escala(); if (acostado.addEventListener) acostado.addEventListener('change', escala);
  var desde = 0; var ESPERA = 10000;
  // Con conexión y los datos en camino no es la señal: se dice cuánto va
  function texto(d) {
    var va = window.cargaConectada && window.cargaConectada(); var t = va ? 'La conexión está lenta' : 'No se han podido traer los datos'; var b = d.querySelector('b'); if (b.textContent === t) return; b.textContent = t;
    d.querySelector('p').textContent = va ? 'Ya se conectó y los datos vienen en camino. Si no avanza, toca Reintentar.' : 'Revisa la señal o el internet. La app sigue intentando; si ya tienes conexión, toca Reintentar.';
  }
  function ayuda() {
    var c = document.querySelector('#app .loading'); if (!c) return; var ya = c.querySelector('.loading-ayuda'); if (ya) return texto(ya);
    var d = document.createElement('div'); d.className = 'loading-ayuda';
    d.innerHTML = '<b></b><p></p><button type="button" class="inst-prim">Reintentar</button>'; texto(d);
    // Con la app ya cargada, un TXT se puede graficar aunque no haya señal (js/actions/solo-graficar.js)
    if (window.puedeSoloGraficar && window.puedeSoloGraficar()) {
      d.innerHTML += '<button type="button" class="inst-prim sec">Graficar un TXT sin señal</button>';
      d.querySelectorAll('button')[1].onclick = function () { window.soloGraficar(); };
    }
    d.querySelector('button').onclick = function () { location.reload(); };
    c.appendChild(d);
  }
  window.fallaArranque = ayuda;
  setInterval(function () {
    if (!document.querySelector('#app .loading')) { desde = 0; return; }
    if (!desde) desde = Date.now(); else if (Date.now() - desde > (navigator.onLine === false ? ESPERA / 2 : ESPERA)) ayuda();
  }, 1000);
})();
