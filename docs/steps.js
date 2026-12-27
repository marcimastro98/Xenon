// The step pictures (steps.css) play once: each waits until the reader gets to it.
// Without this script they play as the page loads and stand finished.
(() => {
  if (!('IntersectionObserver' in window)) return;
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.closest('li').classList.remove('is-wait');
      seen.unobserve(target);
    }
  }, { threshold: 0.6 });
  for (const picture of document.querySelectorAll('.do .sc')) {
    picture.closest('li').classList.add('is-wait');
    seen.observe(picture);
  }
})();
