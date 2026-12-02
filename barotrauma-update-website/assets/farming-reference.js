(() => {
  const select = document.querySelector('[data-mx-crop]');
  const links = document.querySelectorAll('[data-farm-jump]');
  if (!select || !links.length) return;

  function updateLinks() {
    const name = select.selectedOptions[0].textContent;
    for (const link of links) {
      const row = document.getElementById('crop-' + link.dataset.farmJump + '-' + name);
      if (!row) continue;
      link.hash = row.id;
      link.setAttribute('aria-label', name + '的' + link.textContent);
    }
  }

  select.addEventListener('change', updateLinks);
  updateLinks();
})();
