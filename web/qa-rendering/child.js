const route = document.querySelector('#routeInfo');
const status = document.querySelector('#childScript');
if (route) route.textContent = `Path: ${location.pathname} · Query: ${location.search || '(none)'} · Hash: ${location.hash || '(none)'}`;
if (status) status.textContent = `Relative module loaded from ${new URL('../child.js', location.href).pathname}`;
