const params = new URLSearchParams(location.search)
if (params.get('game') === 'ink') location.replace('./ink/index.html')
else location.replace('./tea/index.html' + (params.get('mode') === 'development' ? '?mode=development' : ''))
