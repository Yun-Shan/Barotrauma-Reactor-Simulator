(() => {
  const root = document.querySelector('[data-reactor-sequence]');
  if (!root) return;

  const select = root.querySelector('[data-rs-version]');
  const previous = root.querySelector('[data-rs-prev]');
  const next = root.querySelector('[data-rs-next]');
  const play = root.querySelector('[data-rs-play]');
  const releaseViews = [...root.querySelectorAll('[data-version]')];
  const meters = [...root.querySelectorAll('[data-rs-meter]')];
  const ports = [...root.querySelectorAll('[data-port]')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer = null;
  let steps = [];
  let position = 0;

  function pause() {
    clearInterval(timer);
    timer = null;
    play.textContent = position === steps.length - 1 ? '重播' : '播放';
  }

  function draw(index) {
    position = index;
    const active = steps[index];
    const values = active.dataset.values.split(',');
    const changes = index ? steps[index - 1].dataset.values.split(',') : values;
    steps.forEach((row, i) => {
      row.querySelector('button').setAttribute('aria-current', i === index ? 'step' : 'false');
      row.classList.toggle('rs-passed', i < index);
    });
    meters.forEach((meter, i) => {
      meter.querySelector('b').textContent = values[i] + '%';
      meter.style.setProperty('--value', values[i] + '%');
      meter.parentElement.classList.toggle('rs-updated', changes[i] !== values[i]);
    });
    for (const port of ports) {
      const at = steps.findIndex(row => row.dataset.signals.split(',').includes(port.dataset.port));
      const now = at === index;
      port.dataset.state = now ? 'sending' : at < index ? 'sent' : 'waiting';
      const order = active.dataset.signals.split(',').indexOf(port.dataset.port);
      port.style.setProperty('--delay', Math.max(order, 0) * 110 + 'ms');
      const temperature = port.dataset.port === 'temperature_out';
      const warning = port.dataset.port === 'meltdown_warning';
      const reading = temperature ? steps[at].dataset.temperatureOut : '0';
      port.querySelector('[data-status]').textContent = at > index ? '待发'
        : (now ? '发送' : '已发') + (temperature || warning ? ' ' + reading : '');
    }
    root.querySelector('[data-rs-count]').textContent = `${index + 1} / ${steps.length}`;
    root.querySelector('[data-rs-caption]').textContent = active.querySelector('.rs-description').textContent;
    previous.disabled = index === 0;
    next.disabled = index === steps.length - 1;
    if (next.disabled || timer === null) pause();
  }

  function selectRelease() {
    pause();
    const selected = releaseViews.find(view => view.dataset.version === select.value);
    for (const view of releaseViews) view.hidden = view !== selected;
    steps = [...selected.querySelectorAll('.rs-steps li')];
    draw(0);
  }

  for (const view of releaseViews) {
    view.querySelectorAll('.rs-steps li').forEach((row, index) => {
      const label = row.querySelector('strong');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label.textContent;
      button.setAttribute('aria-label', `第 ${index + 1} 步，${label.textContent}`);
      button.addEventListener('click', () => { pause(); draw(index); });
      label.replaceWith(button);
    });
  }
  select.addEventListener('change', selectRelease);
  previous.addEventListener('click', () => { pause(); draw(position - 1); });
  next.addEventListener('click', () => { pause(); draw(position + 1); });
  play.addEventListener('click', () => {
    if (timer !== null) { pause(); return; }
    if (next.disabled) draw(0);
    timer = setInterval(() => draw(position + 1), 1800);
    play.textContent = '暂停';
  });
  function syncMotion() {
    if (motion.matches) pause();
    play.hidden = motion.matches;
  }
  motion.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);
  root.classList.add('rs-interactive');
  root.querySelectorAll('.rs-stage, .rs-caption, .rs-tools').forEach(element => { element.hidden = false; });
  selectRelease();
  syncMotion();
})();
