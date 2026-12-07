"use client";

import { useEffect, useRef } from "react";

const DURATION_MS = 1_200;
const PARTICLE_COUNT = 36;
const COLORS = ["#ffd23f", "#2ee59d", "#4da3ff", "#ff4d5e"];

/** A small, canvas-only celebration for a resolved Moonshot win. */
export default function MoonshotConfetti({ burstId }: { burstId: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = canvasRef.current;
    const maybeContext = canvas?.getContext("2d");
    if (!canvas || !maybeContext) return;
    const context: CanvasRenderingContext2D = maybeContext;

    const ratio = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.scale(ratio, ratio);

    const particles = Array.from({ length: PARTICLE_COUNT }, (_, index) => {
      const angle = -Math.PI + (Math.PI * 2 * index) / PARTICLE_COUNT;
      const speed = 4 + (index % 7) * 0.55;
      return {
        x: width / 2,
        y: Math.min(height * 0.38, 300),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        rotation: index * 0.5,
        color: COLORS[index % COLORS.length],
      };
    });
    const startedAt = performance.now();
    let frame = 0;

    function draw(now: number) {
      const progress = Math.min(1, (now - startedAt) / DURATION_MS);
      context.clearRect(0, 0, width, height);
      for (const particle of particles) {
        const age = progress * 60;
        context.save();
        context.globalAlpha = 1 - progress;
        context.translate(
          particle.x + particle.vx * age,
          particle.y + particle.vy * age + age * age * 0.08,
        );
        context.rotate(particle.rotation + age * 0.12);
        context.fillStyle = particle.color;
        context.fillRect(-3, -2, 6, 4);
        context.restore();
      }
      if (progress < 1) frame = window.requestAnimationFrame(draw);
    }

    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [burstId]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 h-dvh w-full"
    />
  );
}
