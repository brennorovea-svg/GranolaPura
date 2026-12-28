/*
 * Efeitos da home, adaptados da React Bits (https://reactbits.dev) para HTML puro:
 * SplitText, TiltedCard, ScrollVelocity e CircularText.
 * Copyright (c) 2026 David Haz, licença MIT + Commons Clause (efeitos.LICENSE.md).
 *
 * O site funciona inteiro sem este arquivo, e ele não faz nada para quem pede
 * menos movimento no aparelho.
 */
(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;

  // Mola amortecida, em passos curtos para não estourar quando um quadro atrasa.
  const mola = (s, alvo, rigidez, amortecimento, dt) => {
    const passos = Math.max(1, Math.ceil(dt * 240));
    const h = dt / passos;
    for (let i = 0; i < passos; i++) {
      s.v += (rigidez * (alvo - s.x) - amortecimento * s.v) * h;
      s.x += s.v * h;
    }
    if (Math.abs(alvo - s.x) < 0.001 && Math.abs(s.v) < 0.01) { s.x = alvo; s.v = 0; return false; }
    return true;
  };

  // Laço de animação que dorme quando passo() devolve false.
  const motor = (passo) => {
    let raf = 0;
    let antes = 0;
    const quadro = (agora) => {
      const dt = Math.min(0.05, Math.max(0.001, (agora - antes) / 1000));
      antes = agora;
      raf = passo(dt) ? requestAnimationFrame(quadro) : 0;
    };
    return () => {
      if (raf) return;
      antes = performance.now();
      raf = requestAnimationFrame(quadro);
    };
  };

  /* SplitText: títulos entram letra por letra quando aparecem. */
  const dividir = (titulo) => {
    const texto = titulo.textContent.trim();
    titulo.setAttribute('aria-label', texto);
    const letras = [];
    const palavras = texto.split(/\s+/).map((palavra) => {
      const p = document.createElement('span');
      p.className = 'split-palavra'; // a palavra não quebra no meio
      p.setAttribute('aria-hidden', 'true');
      [...palavra].forEach((c) => {
        const l = document.createElement('span');
        l.className = 'split-letra';
        l.textContent = c;
        p.append(l);
        letras.push(l);
      });
      return p;
    });
    titulo.replaceChildren(...palavras.flatMap((p, i) => (i ? [' ', p] : [p])));
    return letras;
  };

  const titulos = new Map([...document.querySelectorAll('h2.display, .gallery__title')].map((t) => {
    const letras = dividir(t);
    letras.forEach((l) => { l.style.opacity = 0; });
    return [t, letras];
  }));
  const vigia = new IntersectionObserver((entradas) => entradas.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    vigia.unobserve(target);
    titulos.get(target).forEach((l, i) => {
      l.style.opacity = '';
      l.animate(
        [{ opacity: 0, transform: 'translateY(.55em)' }, { opacity: 1, transform: 'none' }],
        { duration: 900, delay: i * 22, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' },
      );
    });
  }), { threshold: 0.1, rootMargin: '0px 0px -60px' });
  titulos.forEach((_, t) => vigia.observe(t));

  /* SplitText, hover "lift": as letras do PURA sobem perto do mouse. */
  const pura = document.querySelector('.hero__title');
  if (pura) {
    const letras = [...pura.children].map((el) => ({ el, x: 0, v: 0 }));
    const mouse = { dentro: false, x: 0 };
    let largura = 1;
    const acordar = motor((dt) => {
      let mexe = false;
      letras.forEach((l) => {
        const dx = (l.centro - mouse.x) / (largura * 0.2);
        const alvo = mouse.dentro ? -largura * 0.035 * Math.exp(-dx * dx * 0.5) : 0;
        mexe = mola(l, alvo, 180, 19, dt) || mexe;
        l.el.style.translate = l.x ? `0 ${l.x.toFixed(2)}px` : '';
      });
      return mexe;
    });
    pura.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (!mouse.dentro) {
        largura = pura.firstElementChild.offsetWidth * letras.length;
        letras.forEach((l) => { const b = l.el.getBoundingClientRect(); l.centro = b.left + b.width / 2; });
      }
      mouse.dentro = true;
      mouse.x = e.clientX;
      acordar();
    });
    pura.addEventListener('pointerleave', () => { mouse.dentro = false; acordar(); });
  }

  /* TiltedCard: as fotos inclinam na direção do mouse, com um brilho por cima.
     Usa a propriedade rotate, então soma com o transform que cada foto já tem. */
  document.querySelectorAll('.pola').forEach((foto) => {
    const rx = { x: 0, v: 0 };
    const ry = { x: 0, v: 0 };
    const sobe = { x: 0, v: 0 };
    let nx = 0;
    let ny = 0;
    let dentro = false;
    const acordar = motor((dt) => {
      const a = mola(rx, dentro ? -ny * 14 : 0, 90, 15, dt);
      const b = mola(ry, dentro ? nx * 14 : 0, 90, 15, dt);
      const c = mola(sobe, dentro ? 1 : 0, 90, 17, dt);
      const angulo = Math.hypot(rx.x, ry.x);
      foto.style.rotate = angulo > 0.01 ? `${rx.x / angulo} ${ry.x / angulo} 0 ${angulo}deg` : '';
      foto.style.scale = sobe.x > 0.001 ? String(1 + sobe.x * 0.05) : '';
      foto.style.setProperty('--brilho', Math.max(0, sobe.x).toFixed(3));
      foto.style.setProperty('--bx', `${50 + nx * 50}%`);
      foto.style.setProperty('--by', `${50 + ny * 50}%`);
      return a || b || c;
    });
    foto.classList.add('pola--viva');
    foto.parentElement.classList.add('tem-profundidade');
    foto.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = foto.getBoundingClientRect();
      nx = Math.min(1, Math.max(-1, ((e.clientX - r.left) / r.width) * 2 - 1));
      ny = Math.min(1, Math.max(-1, ((e.clientY - r.top) / r.height) * 2 - 1));
      dentro = true;
      acordar();
    });
    foto.addEventListener('pointerleave', () => { dentro = false; acordar(); });
  });

  /* ScrollVelocity: os letreiros aceleram e mudam de lado conforme a rolagem. */
  const letreiros = [...document.querySelectorAll('.marquee__track')].map((trilho) => {
    const volta = trilho.classList.contains('marquee__track--rev');
    const l = { trilho, base: volta ? 55 : -70, x: 0, metade: 0, visivel: false };
    trilho.classList.add('marquee__track--viva');
    new ResizeObserver(() => { l.metade = trilho.offsetWidth / 2; }).observe(trilho);
    return l;
  });
  if (letreiros.length) {
    const vel = { x: 0, v: 0 };
    let rolagem = window.scrollY;
    let lado = 1;
    const acordar = motor((dt) => {
      const bruta = (window.scrollY - rolagem) / dt;
      rolagem = window.scrollY;
      mola(vel, bruta, 400, 50, dt);
      const fator = Math.min(6, Math.abs(vel.x) / 200);
      if (Math.abs(vel.x) > 20) lado = Math.sign(vel.x);
      letreiros.forEach((l) => {
        if (!l.visivel || !l.metade) return;
        l.x += l.base * lado * (1 + fator) * dt;
        l.x = (((l.x % l.metade) + l.metade) % l.metade) - l.metade;
        l.trilho.style.transform = `translate3d(${l.x.toFixed(2)}px, 0, 0)`;
      });
      return letreiros.some((l) => l.visivel);
    });
    const olho = new IntersectionObserver((entradas) => entradas.forEach((e) => {
      letreiros.find((l) => l.trilho.parentElement === e.target).visivel = e.isIntersecting;
      if (e.isIntersecting) { rolagem = window.scrollY; acordar(); }
    }));
    letreiros.forEach((l) => olho.observe(l.trilho.parentElement));
  }

  /* CircularText, hover "speedUp": o selo gira 4 vezes mais rápido com o mouse em cima. */
  const selo = document.querySelector('.badge');
  const giro = selo?.getAnimations?.()[0];
  if (giro) {
    const ritmo = { x: 1, v: 0 };
    let alvo = 1;
    const acordar = motor((dt) => {
      const mexe = mola(ritmo, alvo, 60, 18, dt);
      giro.playbackRate = ritmo.x;
      return mexe;
    });
    selo.addEventListener('pointerenter', () => { alvo = 4; acordar(); });
    selo.addEventListener('pointerleave', () => { alvo = 1; acordar(); });
  }
})();
