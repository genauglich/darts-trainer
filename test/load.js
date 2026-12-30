// In der Konsole der App: await import('/test/load.js')
for (const f of ['sim', 'flow', 'rig']) await new Promise(r => { const e = document.createElement('script'); e.src = `/test/${f}.js?${Date.now()}`; e.onload = r; document.head.append(e); });
