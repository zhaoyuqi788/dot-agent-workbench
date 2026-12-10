import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useSheepMotion } from './sheepMotion';
import { SheepFireworks } from './SheepFireworks';
import { PetAppearanceContext, petSheet, type PetAppearance } from './petAppearance';
import { defaultPetName } from '../../../core/pets/pet-name';
import './sheep.css';

export type SheepPose =
  | 'sleepy'
  | 'awake'
  | 'happy'
  | 'thinking'
  | 'shy'
  | 'wave'
  | 'blink'
  | 'sleep'
  | 'surprised'
  | 'love'
  | 'stretch'
  | 'curious';
const poses: SheepPose[] = [
  'sleepy',
  'awake',
  'happy',
  'thinking',
  'shy',
  'wave',
  'blink',
  'sleep',
  'surprised',
  'love',
  'stretch',
  'curious',
];
const poseLabels: Record<SheepPose, string> = {
  sleepy: '困困的',
  awake: '醒来的',
  happy: '开心的',
  thinking: '思考中的',
  shy: '遮住眼睛的',
  wave: '挥手的',
  blink: '眨眼的',
  sleep: '打盹的',
  surprised: '惊讶的',
  love: '被摸摸的',
  stretch: '伸懒腰的',
  curious: '好奇的',
};

export function SheepSprite({
  pose: restingPose = 'awake',
  celebration,
  className = '',
  animated = true,
  followPointer = false,
  decorative = false,
  appearance,
}: {
  pose?: SheepPose;
  celebration?: string | null;
  className?: string;
  animated?: boolean;
  followPointer?: boolean;
  decorative?: boolean;
  appearance?: PetAppearance;
}) {
  const current = useContext(PetAppearanceContext);
  const pet = appearance ?? current;
  const base = petSheet(pet, 'base');
  const extra = petSheet(pet, 'expressions');
  const ref = useRef<HTMLSpanElement>(null);
  const motion = useSheepMotion(animated);
  const pose = celebration && motion ? 'happy' : restingPose;
  const [blinking, setBlinking] = useState(false);
  useEffect(() => {
    setBlinking(false);
    if (!motion || pose !== 'awake') return;
    let timer: ReturnType<typeof setTimeout>;
    const blink = () => {
      setBlinking(true);
      timer = setTimeout(() => {
        setBlinking(false);
        timer = setTimeout(blink, 4800 + Math.random() * 2200);
      }, 150);
    };
    timer = setTimeout(blink, 3800 + Math.random() * 1700);
    return () => clearTimeout(timer);
  }, [pose, motion]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!motion || !followPointer) {
      element.style.removeProperty('--sheep-look-x');
      element.style.removeProperty('--sheep-look-y');
      return;
    }
    let frame = 0;
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = element.getBoundingClientRect();
        if (!bounds.width) return;
        const x = Math.max(-1, Math.min(1, (event.clientX - bounds.left - bounds.width / 2) / 280));
        const y = Math.max(-1, Math.min(1, (event.clientY - bounds.top - bounds.height / 2) / 280));
        element.style.setProperty('--sheep-look-x', `${x * 2}px`);
        element.style.setProperty('--sheep-look-y', `${y * 1.5}px`);
      });
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      element.style.removeProperty('--sheep-look-x');
      element.style.removeProperty('--sheep-look-y');
    };
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', reset);
    return () => {
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', reset);
      reset();
    };
  }, [followPointer, motion]);
  const requestedPose = blinking && motion && pose === 'awake' ? 'blink' : pose;
  const fallback: Partial<Record<SheepPose, SheepPose>> = {
    blink: 'awake',
    sleep: 'sleepy',
    surprised: 'thinking',
    love: 'happy',
    stretch: 'wave',
    curious: 'thinking',
  };
  const visiblePose = pet.expressions ? requestedPose : (fallback[requestedPose] ?? requestedPose);
  return (
    <span
      ref={ref}
      className={`sheep-avatar sheep-${pose} ${base ? 'sheep-custom-art' : ''} ${motion ? '' : 'sheep-still'} ${className}`}
      style={
        base
          ? ({
              '--pet-atlas': `url("${base}")`,
              '--pet-expressions': `url("${extra ?? base}")`,
            } as CSSProperties)
          : undefined
      }
      data-appearance={pet.id}
      data-style={pet.style}
      data-pose={pose}
      data-frame={visiblePose}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : poseLabels[pose] + (pet.name ?? current.name ?? defaultPetName)}
    >
      <span className="sheep-look">
        <span className="sheep-body">
          {poses.map((frame, index) => (
            <span
              key={frame}
              aria-hidden="true"
              className={`sheep-frame ${index >= 6 ? 'sheep-extra' : ''} ${frame === visiblePose ? 'is-visible' : ''}`}
              style={
                {
                  '--sprite-x': `${(index % 3) * 50}%`,
                  '--sprite-y': `${Math.floor((index % 6) / 3) * 100}%`,
                } as CSSProperties
              }
            />
          ))}
        </span>
      </span>
      <span className="sheep-ground" aria-hidden="true" />
      {celebration && motion && <SheepFireworks key={celebration} />}
      <span className="sheep-effects" aria-hidden="true">
        {pose === 'sleep' || pose === 'sleepy' ? (
          <>
            <i>z</i>
            <i>z</i>
            <i>Z</i>
          </>
        ) : pose === 'love' ? (
          <>
            <i>♥</i>
            <i>♥</i>
          </>
        ) : pose === 'happy' ? (
          <>
            <i>✦</i>
            <i>✧</i>
          </>
        ) : pose === 'thinking' ? (
          <>
            <i>·</i>
            <i>·</i>
            <i>·</i>
          </>
        ) : pose === 'curious' ? (
          <i>?</i>
        ) : pose === 'surprised' ? (
          <i>!</i>
        ) : null}
      </span>
    </span>
  );
}
