const phone = document.querySelector('.phone')
const frame = phone.querySelector('iframe')
const base = new URL('./', location.href)
const requested = new URLSearchParams(location.search).get('page') || './'
const allowedPages = new Set(['', 'index.html', 'workshop.html', 'craft.html',
  'pine-watch.html', 'ink/', 'ink/index.html', 'tea/', 'tea/index.html'])

let page = base
try {
  const target = new URL(requested, base)
  if (target.origin === base.origin && target.pathname.startsWith(base.pathname) &&
      allowedPages.has(target.pathname.slice(base.pathname.length))) page = target
} catch {
  // Open the home screen for an invalid page parameter.
}

function fit() {
  const scale = Math.min(1, (innerWidth - 24) / 402, (innerHeight - 24) / 874)
  phone.style.width = 402 * scale + 'px'
  phone.style.height = 874 * scale + 'px'
  frame.style.setProperty('--scale', scale)
}

fit()
window.addEventListener('resize', fit)
frame.src = page.href
