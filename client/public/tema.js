// Tema (clar / fosc / automàtic) abans de pintar res, per evitar el parpelleig
(function () { try { var t = localStorage.getItem('tema') || 'auto'; var fosc = t === 'fosc' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.setAttribute('data-theme', fosc ? 'dark' : 'light'); } catch (e) {} })();
