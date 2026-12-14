// A real mobile-size viewport keeps the existing styles and game coordinates aligned.
if (window.top === window && matchMedia('(min-width: 700px) and (hover: hover) and (pointer: fine)').matches) {
  const script = document.currentScript
  const shell = new URL('desktop.html', script.src)
  const base = new URL('.', shell)
  shell.searchParams.set('page', location.pathname.slice(base.pathname.length) + location.search + location.hash)
  location.replace(shell.href)
}
