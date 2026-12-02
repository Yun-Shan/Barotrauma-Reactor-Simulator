(() => {
  const show = (root, key, value) => { root.querySelector('[data-mx-' + key + ']').textContent = value; };

  function signal(root) {
    const select = root.querySelector('select');
    const states = [
      ['第一侧 · 默认值','0','第二侧 · 固定值','50','假','第一侧未设置固定值，也未收到过读数，大于组件先按 0 比较。第二侧的阈值为 50。'],
      ['第一侧 · 有效信号','61','第二侧 · 固定值','50','真','新读数 61 大于阈值 50，本次判定为真。'],
      ['第一侧 · 上次读数','61','第二侧 · 固定值','50','真','第一侧的信号已经过期，但第二侧的固定值仍会触发比较。第一侧沿用 61，因此结果仍为真。'],
      ['第一侧 · 上次读数','61','第二侧 · 无固定值','—','不比较','两侧都没有有效期内的信号，也都没有固定值。即使还记着上次读数，这次也不会发送信号。'],
    ];
    select.addEventListener('change', () => {
      const [source,left,rightLabel,right,result,note] = states[select.selectedIndex];
      show(root,'source',source); show(root,'left',left);
      show(root,'right-label',rightLabel); show(root,'right',right);
      show(root,'result',result); show(root,'note',note);
    });
  }

  function wire(root) {
    const slider = root.querySelector('[data-mx-range]');
    function update() {
      const x = slider.valueAsNumber;
      const visible = x < 202 && x + 110 > 42;
      root.dataset.visible = String(visible);
      root.querySelector('.mx-camera').setAttribute('x', x);
      root.querySelector('.mx-camera-label').setAttribute('x', x+7);
      show(root,'anchor',x <= 42 && x+110 >= 42 ? '在画内' : '在画外');
      show(root,'visible',visible ? '与视口相交，允许绘制' : '不相交，跳过绘制');
    }
    slider.addEventListener('input',update);
    update();
  }

  function turbine(root) {
    const slider = root.querySelector('[data-mx-range]');
    const play = root.querySelector('[data-mx-play]');
    const marker = root.querySelector('[data-mx-marker]');
    let frameRequest = 0;
    function draw(frame) {
      const old = 100 * (1 - (1 - 1/60) ** frame);
      const current = 100 * (1 - (1 - 1/60) ** (2 * frame));
      const x = 37 + 327 * frame / 120;
      slider.value = frame;
      slider.setAttribute('aria-valuetext', (frame/60).toFixed(2) + ' 秒');
      marker.children[0].setAttribute('d','M' + x + ' 10V116');
      [old, current].forEach((value, i) => {
        marker.children[i+1].setAttribute('cx', x);
        marker.children[i+1].setAttribute('cy', 116 - 1.06 * value);
      });
      show(root,'time',(frame/60).toFixed(2)+' 秒');
      show(root,'old',old.toFixed(1)+'%');
      show(root,'new',current.toFixed(1)+'%');
    }
    function stop() {
      cancelAnimationFrame(frameRequest);
      frameRequest = 0;
      play.textContent = '播放 2 秒';
    }
    slider.addEventListener('input', () => { stop(); draw(slider.valueAsNumber); });
    play.addEventListener('click', () => {
      if (frameRequest) { stop(); return; }
      const start = performance.now();
      play.textContent = '暂停';
      function animate(now) {
        const frame = Math.max(0, Math.min(120, Math.floor((now - start) * 60 / 1000)));
        draw(frame);
        if (frame === 120) stop();
        else frameRequest = requestAnimationFrame(animate);
      }
      frameRequest = requestAnimationFrame(animate);
    });
    draw(slider.valueAsNumber);
    // The static curves and time slider remain available without animated playback.
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function syncMotion() { if (motion.matches) stop(); play.hidden = motion.matches; }
    syncMotion();
    motion.addEventListener('change', syncMotion);
  }

  function light(root) {
    const slider = root.querySelector('[data-mx-range]');
    const wall = root.querySelector('[data-mx-wall]');
    const stage = root.querySelector('.mx-light-stage');
    function update() {
      const distance = slider.valueAsNumber;
      const level = wall.checked ? 0 : Math.round(100 * (1 - distance / 500));
      root.dataset.blocked = String(wall.checked);
      stage.style.setProperty('--point', distance/5 + '%');
      stage.style.setProperty('--wall', distance/10 + '%');
      show(root,'distance',distance);
      show(root,'light',level);
      const tobacco = root.querySelector('[data-mx-tobacco]');
      const yeast = root.querySelector('[data-mx-yeast]');
      tobacco.dataset.qualified = String(level >= 15);
      tobacco.textContent = level >= 15 ? '光照达标' : '光照不足';
      yeast.dataset.qualified = String(level <= 5);
      yeast.textContent = level <= 5 ? '光照达标' : '光照过强';
    }
    slider.addEventListener('input',update);
    wall.addEventListener('change',update);
    update();
  }

  function attachment(root) {
    const button = root.querySelector('[data-mx-move]');
    button.addEventListener('click', () => {
      const moved = root.dataset.moved !== 'true';
      root.dataset.moved = String(moved);
      button.textContent = moved ? '回到生成时' : '让潜艇前进';
      show(root,'position',moved ? '船已右移 200 像素' : '船在生成点');
    });
  }

  function crop(root) {
    const select = root.querySelector('[data-mx-crop]');
    function update() {
      const profile = JSON.parse(select.selectedOptions[0].dataset.profile);
      show(root,'vines',profile.vines);
      show(root,'health',profile.health); show(root,'period',profile.seconds+' 秒');
      root.querySelectorAll('[data-crop-screen]').forEach(group => {
        group.hidden = group.dataset.cropScreen !== profile.id;
      });
      root.querySelectorAll('[data-mx-metric]').forEach(row => {
        const metric = row.dataset.mxMetric;
        const [low,high] = profile[metric];
        const lane = row.querySelector('i');
        lane.style.setProperty('--start',low+'%');
        lane.style.setProperty('--end',high+'%');
        row.querySelector('b').textContent = low+'–'+high+(metric === 'light' ? '' : '%');
      });
    }
    select.addEventListener('change', update);
    update();
  }

  const widgets = {signal,wire,turbine,light,attachment,crop};
  document.querySelectorAll('[data-mx]').forEach(root => {
    widgets[root.dataset.mx](root);
    root.querySelector('[data-mx-controls]').hidden = false;
  });
})();
