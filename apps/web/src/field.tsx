import { useEffect, useRef } from "react";

export function QuantumField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const points = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00018,
      vy: (Math.random() - 0.5) * 0.00018,
    }));
    let frame = 0;
    let running = true;

    function resize() {
      if (!canvas) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * ratio);
      canvas.height = Math.floor(window.innerHeight * ratio);
      context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function draw() {
      if (!canvas || !context || !running) return;
      const width = window.innerWidth;
      const height = window.innerHeight;
      context.clearRect(0, 0, width, height);
      const glow = context.createRadialGradient(width * 0.5, height * 0.2, 0, width * 0.5, height * 0.2, width * 0.7);
      glow.addColorStop(0, "rgba(90, 70, 180, 0.18)");
      glow.addColorStop(0.45, "rgba(20, 80, 140, 0.08)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);

      for (const point of points) {
        if (!reduce) {
          point.x += point.vx;
          point.y += point.vy;
          if (point.x < 0 || point.x > 1) point.vx *= -1;
          if (point.y < 0 || point.y > 1) point.vy *= -1;
        }
      }

      for (let i = 0; i < points.length; i++) {
        const a = points[i]!;
        const ax = a.x * width;
        const ay = a.y * height;
        for (let j = i + 1; j < points.length; j++) {
          const b = points[j]!;
          const dx = (a.x - b.x) * width;
          const dy = (a.y - b.y) * height;
          const distance = Math.hypot(dx, dy);
          if (distance > 160) continue;
          context.strokeStyle = `rgba(140, 210, 255, ${0.16 * (1 - distance / 160)})`;
          context.beginPath();
          context.moveTo(ax, ay);
          context.lineTo(b.x * width, b.y * height);
          context.stroke();
        }
        context.fillStyle = "rgba(190, 230, 255, 0.85)";
        context.beginPath();
        context.arc(ax, ay, 1.4, 0, Math.PI * 2);
        context.fill();
      }

      if (!reduce) frame = window.requestAnimationFrame(draw);
    }

    resize();
    draw();
    window.addEventListener("resize", resize);
    return () => {
      running = false;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="field" aria-hidden="true" />;
}
