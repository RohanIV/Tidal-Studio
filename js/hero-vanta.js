(function () {
  var vantaEffect = null;

  function getTheme() {
    return document.documentElement.getAttribute('data-theme') || 'dark';
  }

  function getWaveColor(theme) {
    return theme === 'light' ? 0x335070 : 0x0f0f1a;
  }

  function initVanta() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.VANTA || !window.VANTA.WAVES) return;

    if (vantaEffect) {
      vantaEffect.destroy();
      vantaEffect = null;
    }

    vantaEffect = window.VANTA.WAVES({
      el: '#hero-vanta',
      THREE: window.THREE,
      mouseControls: true,
      touchControls: true,
      gyroControls: false,
      minHeight: 200.0,
      minWidth: 200.0,
      scale: 1.0,
      scaleMobile: 1.0,
      color: getWaveColor(getTheme()),
      shininess: getTheme() === 'light' ? 45 : 35,
      waveHeight: 20,
      waveSpeed: 0.6,
      zoom: 0.85
    });
  }

  initVanta();

  window.addEventListener('themechange', function () {
    initVanta();
  });

  window.addEventListener('resize', function () {
    if (vantaEffect && vantaEffect.resize) {
      vantaEffect.resize();
    }
  });
})();
