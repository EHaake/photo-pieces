// Carries a photo from one page into the next, using the browser's own
// page transitions. Runs in the page's head, before the first paint. The
// photograph's own page always names its photo "photo"; here the matching
// small one is given the same name just as the page is left or returned to.
(() => {
  if (!('onpagereveal' in window)) return;
  const KEY = 'carried-photo';
  let clicked = null;

  const path = (url) => (url ? new URL(url, location.href).pathname : null);
  const onScreen = (el) => {
    const box = el.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  };
  const photoFor = (url) => {
    const to = path(url);
    const links = [...document.querySelectorAll('a[data-photo]')].filter(
      (a) => path(a.href) === to,
    );
    if (clicked && links.includes(clicked)) return clicked.querySelector('img');
    return links.map((a) => a.querySelector('img')).find((img) => img && onScreen(img));
  };
  const carry = (img, transition) => {
    if (!img || !transition) return;
    img.style.viewTransitionName = 'photo';
    const clear = () => (img.style.viewTransitionName = '');
    transition.finished.then(clear, clear);
  };

  addEventListener('click', (event) => {
    clicked = event.target.closest?.('a[data-photo]') ?? null;
    const img = clicked?.querySelector('img');
    if (!img?.currentSrc) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ to: path(clicked.href), src: img.currentSrc }));
    } catch {
      /* private browsing: the page changes without the small photo behind */
    }
  });
  addEventListener('pageswap', (event) => {
    carry(photoFor(event.activation?.entry?.url), event.viewTransition);
  });
  addEventListener('pagereveal', (event) => {
    carry(photoFor(window.navigation?.activation?.from?.url), event.viewTransition);
  });
})();
