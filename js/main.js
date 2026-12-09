'use strict';
/* =========================================================
 *  GİRİŞ NOKTASI — başlatma ve 60 FPS oyun döngüsü
 * ========================================================= */
(function boot() {
  const canvas = document.getElementById('game');
  Sprites.build();
  Render.init(canvas);
  Game.init();
  Home.init();
  View3D.init();
  Input.init(canvas);
  UI.init();
  Settings.apply();
  if (Game.fresh) Home.startInside(); // yeni oyun barakada başlar

  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05; // sekme arkaplandayken büyük sıçramaları engelle
    Input.edgeLook(dt);
    Game.update(dt);
    Render.draw();
    UI.update(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Hata ayıklama için konsoldan erişim
  window.Game = Game;
})();
