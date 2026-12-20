import { useEffect, useRef, useState } from 'react';
import { Sparkles, ShieldAlert, CheckCircle2, Gavel, Search } from 'lucide-react';
import { subscribeVfx, type VfxEventType, type VfxPayload } from '../lib/vfx';

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
}

interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface BannerItem extends VfxPayload {
  id: number;
}

function paletteForType(type: VfxEventType): { primary: string; secondary: string; badgeClass: string } {
  switch (type) {
    case 'CLUE_DISCOVERED':
    case 'ABILITY_ACTIVATED':
      return {
        primary: '245, 188, 92',
        secondary: '253, 230, 138',
        badgeClass: 'border-amber-400/70 bg-[#121622]/95 text-amber-200 shadow-[0_0_45px_rgba(245,188,92,0.45)]',
      };
    case 'CLUE_VERIFIED_GENUINE':
    case 'BALLOT_LOCKED':
      return {
        primary: '52, 211, 153',
        secondary: '167, 243, 208',
        badgeClass: 'border-emerald-400/70 bg-[#0d1c19]/95 text-emerald-200 shadow-[0_0_45px_rgba(52,211,153,0.45)]',
      };
    case 'CLUE_VERIFIED_FORGED':
    case 'FORGERY_APPLIED':
    case 'ALIBI_SHATTERED':
    case 'ALIBI_WRONG':
    case 'ACCUSATION_FILED':
      return {
        primary: '244, 63, 94',
        secondary: '251, 146, 60',
        badgeClass: 'border-rose-500/75 bg-[#200d14]/95 text-rose-100 shadow-[0_0_50px_rgba(244,63,94,0.5)]',
      };
    case 'VERDICT_REVEALED':
      return {
        primary: '251, 191, 36',
        secondary: '244, 63, 94',
        badgeClass: 'border-amber-400/80 bg-[#18121f]/95 text-amber-100 shadow-[0_0_60px_rgba(251,191,36,0.55)]',
      };
  }
}

export function VfxOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<BurstParticle[]>([]);
  const ringsRef = useRef<ShockRing[]>([]);
  const [banner, setBanner] = useState<BannerItem | null>(null);
  const [flashClass, setFlashClass] = useState<string | null>(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    let rafId = 0;
    const resize = () => {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const tick = () => {
      if (ctx && canvas) {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

        const nextRings: ShockRing[] = [];
        for (const r of ringsRef.current) {
          r.radius += (r.maxRadius - r.radius) * 0.14;
          r.alpha *= 0.91;
          if (r.alpha > 0.02) {
            ctx.beginPath();
            ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${r.color}, ${r.alpha.toFixed(3)})`;
            ctx.lineWidth = 2.5;
            ctx.stroke();
            nextRings.push(r);
          }
        }
        ringsRef.current = nextRings;

        const nextParticles: BurstParticle[] = [];
        for (const p of particlesRef.current) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += p.gravity;
          p.vx *= 0.98;
          p.life += 1;
          if (p.life < p.maxLife) {
            const alpha = 1 - p.life / p.maxLife;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${p.color}, ${alpha.toFixed(3)})`;
            ctx.shadowBlur = 12;
            ctx.shadowColor = `rgba(${p.color}, ${alpha.toFixed(3)})`;
            ctx.fill();
            nextParticles.push(p);
          }
        }
        particlesRef.current = nextParticles;
      }

      if (particlesRef.current.length > 0 || ringsRef.current.length > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const ensureLoop = () => {
      if (!rafId && !reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    let bannerTimeout = 0;
    let flashTimeout = 0;

    const unsub = subscribeVfx((evt) => {
      const id = Date.now() + Math.random();
      setBanner({ ...evt, id });
      window.clearTimeout(bannerTimeout);
      bannerTimeout = window.setTimeout(() => {
        setBanner((cur) => (cur?.id === id ? null : cur));
      }, 2700);

      const palette = paletteForType(evt.type);

      if (!reducedMotion) {
        const cx = evt.x ?? window.innerWidth / 2;
        const cy = evt.y ?? window.innerHeight * 0.36;
        const count = evt.type === 'VERDICT_REVEALED' ? 95 : 46;

        ringsRef.current.push({
          x: cx,
          y: cy,
          radius: 10,
          maxRadius: evt.type === 'VERDICT_REVEALED' ? 320 : 190,
          alpha: 0.9,
          color: palette.primary,
        });

        for (let i = 0; i < count; i += 1) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
          const speed = 1.8 + Math.random() * (evt.type === 'VERDICT_REVEALED' ? 8.5 : 5.5);
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - (evt.type === 'VERDICT_REVEALED' ? 2.2 : 0.8),
            size: 1.8 + Math.random() * 2.8,
            life: 0,
            maxLife: 34 + Math.floor(Math.random() * 28),
            color: i % 3 === 0 ? palette.secondary : palette.primary,
            gravity: 0.085,
          });
        }

        if (
          evt.type === 'ALIBI_SHATTERED' ||
          evt.type === 'CLUE_VERIFIED_FORGED' ||
          evt.type === 'VERDICT_REVEALED'
        ) {
          setFlashClass(
            evt.type === 'VERDICT_REVEALED'
              ? 'vfx-screen-flash-gold'
              : 'vfx-screen-flash-crimson'
          );
          window.clearTimeout(flashTimeout);
          flashTimeout = window.setTimeout(() => setFlashClass(null), 550);
        }

        ensureLoop();
      }
    });

    return () => {
      unsub();
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(bannerTimeout);
      window.clearTimeout(flashTimeout);
    };
  }, []);

  const renderIcon = (type: VfxEventType) => {
    switch (type) {
      case 'CLUE_DISCOVERED':
        return <Search className="h-5 w-5 text-amber-300" />;
      case 'CLUE_VERIFIED_GENUINE':
      case 'BALLOT_LOCKED':
        return <CheckCircle2 className="h-5 w-5 text-emerald-300" />;
      case 'ALIBI_SHATTERED':
      case 'ACCUSATION_FILED':
      case 'VERDICT_REVEALED':
        return <Gavel className="h-5 w-5 text-amber-300" />;
      case 'CLUE_VERIFIED_FORGED':
      case 'FORGERY_APPLIED':
      case 'ALIBI_WRONG':
        return <ShieldAlert className="h-5 w-5 text-rose-300" />;
      default:
        return <Sparkles className="h-5 w-5 text-amber-300" />;
    }
  };

  return (
    <>
      {flashClass && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-40 ${flashClass}`}
        />
      )}

      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-50 h-full w-full"
      />

      {banner && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-5 z-50 flex justify-center px-4"
        >
          <div
            key={banner.id}
            className={`vfx-banner-pop flex max-w-md items-center gap-3 rounded-2xl border px-5 py-3.5 backdrop-blur-md ${
              paletteForType(banner.type).badgeClass
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/35">
              {renderIcon(banner.type)}
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-wider uppercase">
                {banner.title}
              </p>
              {banner.subtitle && (
                <p className="mt-0.5 truncate text-xs opacity-90">{banner.subtitle}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
