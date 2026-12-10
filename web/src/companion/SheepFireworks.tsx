import { useEffect, useRef } from 'react';

const colors = ['#c687a4', '#dfb968', '#96b4a8', '#b8a5cf'];

export function SheepFireworks() {
  const burst = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const particles = burst.current?.querySelectorAll('i');
    if (!particles || typeof Element.prototype.animate !== 'function') return;
    const animations = Array.from(particles, (particle, index) => {
      const angle = (0.12 + ((index * 0.61803398875) % 1) * 0.76) * Math.PI;
      const speed = 95 + ((index * 37) % 70);
      const frames = Array.from({ length: 19 }, (_, frame) => {
        const time = (frame / 18) * 1.22;
        const x = Math.cos(angle) * speed * time;
        const y = -Math.sin(angle) * speed * time + 110 * time * time;
        const rotation = index * 29 + time * (index % 2 ? 280 : -240);
        return {
          transform: `translate(${x}px, ${y}px) rotate(${rotation}deg)`,
          opacity: Math.min(1, (18 - frame) / 6),
        };
      });
      return particle.animate(frames, { duration: 1220, delay: 180 + (index % 5) * 12 });
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, []);
  return (
    <span className="sheep-fireworks" aria-hidden="true" ref={burst}>
      {Array.from({ length: 36 }, (_, index) => (
        <i
          key={index}
          style={{
            background: colors[index % colors.length],
            borderRadius: index % 3 ? '1px' : '50%',
          }}
        />
      ))}
    </span>
  );
}
