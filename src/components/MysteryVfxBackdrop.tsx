import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  alphaDir: number;
  hue: 'amber' | 'crimson' | 'slate';
}

/**
 * Lightweight atmospheric mystery backdrop: drifting candlelit dust motes,
 * slow noir fog layers, vignette, and a subtle pointer-following lantern glow.
 */
export function MysteryVfxBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId = 0;
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];

    const createParticles = (w: number, h: number): Particle[] => {
      const count = w < 640 ? 20 : 42;
      const hues: Array<Particle['hue']> = ['amber', 'amber', 'amber', 'crimson', 'slate'];
      return Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.22,
        vy: -0.14 - Math.random() * 0.28,
        radius: 0.9 + Math.random() * 2.1,
        alpha: 0.12 + Math.random() * 0.45,
        alphaDir: (Math.random() > 0.5 ? 1 : -1) * (0.002 + Math.random() * 0.004),
        hue: hues[Math.floor(Math.random() * hues.length)],
      }));
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(width, height);
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      if (document.hidden) {
        animationFrameId = window.requestAnimationFrame(draw);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.alpha += p.alphaDir;

        if (p.alpha <= 0.08 || p.alpha >= 0.62) {
          p.alphaDir *= -1;
        }
        if (p.y < -12) {
          p.y = height + 12;
          p.x = Math.random() * width;
        }
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;

        const color =
          p.hue === 'amber'
            ? `rgba(245, 188, 92, ${p.alpha.toFixed(3)})`
            : p.hue === 'crimson'
              ? `rgba(225, 72, 72, ${(p.alpha * 0.65).toFixed(3)})`
              : `rgba(148, 163, 184, ${(p.alpha * 0.5).toFixed(3)})`;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.shadowBlur = p.hue === 'amber' ? 10 : 6;
        ctx.shadowColor = color;
        ctx.fill();
      }

      animationFrameId = window.requestAnimationFrame(draw);
    };

    animationFrameId = window.requestAnimationFrame(draw);

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !glowRef.current) return;
      glowRef.current.style.setProperty('--mx', `${e.clientX}px`);
      glowRef.current.style.setProperty('--my', `${e.clientY}px`);
      glowRef.current.style.opacity = '1';
    };

    const handlePointerLeave = () => {
      if (!glowRef.current) return;
      glowRef.current.style.opacity = '0';
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Drifting parlor fog layers */}
      <div className="vfx-fog-a absolute -top-1/4 -left-1/4 h-[70vh] w-[70vw] rounded-full bg-amber-500/[0.06] blur-[110px]" />
      <div className="vfx-fog-b absolute -right-1/4 bottom-[-15%] h-[65vh] w-[65vw] rounded-full bg-rose-700/[0.07] blur-[120px]" />

      {/* Interactive desktop lantern / detective spotlight */}
      <div
        ref={glowRef}
        className="vfx-spotlight fixed inset-0 opacity-0 transition-opacity duration-500"
      />

      {/* Embers & dust motes canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle noir vignette & film grain */}
      <div className="vfx-grain absolute inset-0 opacity-[0.035]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,rgba(4,6,10,0.72)_100%)]" />
    </div>
  );
}
