import type { KeyboardEventHandler, MouseEventHandler, PointerEventHandler } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

export type PetPosition = { x: number; y: number };
export type PetViewport = { left: number; top: number; width: number; height: number };
export type PetPositionBind = {
  onPointerDown: PointerEventHandler<HTMLButtonElement>;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
  onLostPointerCapture: PointerEventHandler<HTMLButtonElement>;
  onKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  onClickCapture: MouseEventHandler<HTMLButtonElement>;
};
export type PetPositionState = {
  position: PetPosition;
  viewport: PetViewport;
  dragging: boolean;
  bind: PetPositionBind;
  resetPosition: () => void;
};

const PET_WIDTH = 88;
const PET_HEIGHT = 120;
const BOTTOM_SPACE = 70;
const DRAG_THRESHOLD = 5;

function getViewport(): PetViewport {
  if (typeof window === 'undefined') return { left: 0, top: 0, width: 1024, height: 768 };
  const visible = window.visualViewport;
  return {
    left: visible?.offsetLeft ?? 0,
    top: visible?.offsetTop ?? 0,
    width: visible?.width ?? window.innerWidth,
    height: visible?.height ?? window.innerHeight,
  };
}

function clampPosition(position: PetPosition, viewport: PetViewport): PetPosition {
  const maxX = viewport.left + Math.max(0, viewport.width - PET_WIDTH - 12);
  const minX = Math.min(viewport.left + 12, maxX);
  const maxY = viewport.top + Math.max(0, viewport.height - PET_HEIGHT - BOTTOM_SPACE);
  const minY = Math.min(viewport.top + 110, maxY);
  return {
    x: Math.min(maxX, Math.max(minX, position.x)),
    y: Math.min(maxY, Math.max(minY, position.y)),
  };
}

function defaultPosition(viewport: PetViewport): PetPosition {
  return clampPosition({ x: viewport.left + 32, y: viewport.top + viewport.height - 170 }, viewport);
}

function readPosition(viewport: PetViewport, storageKey: string): PetPosition {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (saved?.version === 1 && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      return clampPosition({ x: saved.x, y: saved.y }, viewport);
    }
  } catch {}
  return defaultPosition(viewport);
}

function savePosition(position: PetPosition, storageKey: string) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ version: 1, ...position }));
  } catch {}
}

type DragSession = {
  pointerId: number;
  target: HTMLButtonElement;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  origin: PetPosition;
  moved: boolean;
};

export function usePetPosition(storageKey: string): PetPositionState {
  const [viewport, setViewport] = useState(getViewport);
  const [position, setPosition] = useState(() => readPosition(viewport, storageKey));
  const [dragging, setDragging] = useState(false);
  const viewportRef = useRef(viewport);
  const positionRef = useRef(position);
  const session = useRef<DragSession | null>(null);
  const suppressClick = useRef(false);

  const updatePosition = useCallback(
    (next: PetPosition, persist = false) => {
      const clamped = clampPosition(next, viewportRef.current);
      positionRef.current = clamped;
      setPosition((previous) =>
        previous.x === clamped.x && previous.y === clamped.y ? previous : clamped,
      );
      if (persist) savePosition(clamped, storageKey);
      return clamped;
    },
    [storageKey],
  );

  useEffect(() => {
    updatePosition(readPosition(viewportRef.current, storageKey));
  }, [storageKey, updatePosition]);

  useEffect(() => {
    const refresh = () => {
      const next = getViewport();
      viewportRef.current = next;
      setViewport((previous) =>
        previous.left === next.left &&
        previous.top === next.top &&
        previous.width === next.width &&
        previous.height === next.height
          ? previous
          : next,
      );
      const clamped = updatePosition(positionRef.current, true);
      const current = session.current;
      if (current) {
        current.origin = clamped;
        current.startX = current.lastX;
        current.startY = current.lastY;
      }
    };
    const visible = window.visualViewport;
    window.addEventListener('resize', refresh);
    visible?.addEventListener('resize', refresh);
    visible?.addEventListener('scroll', refresh);
    refresh();
    return () => {
      window.removeEventListener('resize', refresh);
      visible?.removeEventListener('resize', refresh);
      visible?.removeEventListener('scroll', refresh);
    };
  }, [updatePosition]);

  const onPointerDown: PetPositionBind['onPointerDown'] = useCallback((event) => {
    if (!event.isPrimary || event.button !== 0 || session.current) return;
    suppressClick.current = false;
    session.current = {
      pointerId: event.pointerId,
      target: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      origin: positionRef.current,
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      session.current = null;
    }
  }, []);

  const onPointerMove: PetPositionBind['onPointerMove'] = useCallback(
    (event) => {
      const current = session.current;
      if (!current || current.pointerId !== event.pointerId) return;
      current.lastX = event.clientX;
      current.lastY = event.clientY;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (!current.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      if (!current.moved) {
        current.moved = true;
        setDragging(true);
      }
      event.preventDefault();
      updatePosition({ x: current.origin.x + dx, y: current.origin.y + dy });
    },
    [updatePosition],
  );

  const finish = useCallback(
    (pointerId: number, cancelled: boolean) => {
      const current = session.current;
      if (!current || current.pointerId !== pointerId) return;
      session.current = null;
      setDragging(false);
      suppressClick.current = current.moved && !cancelled;
      if (current.moved) savePosition(positionRef.current, storageKey);
      try {
        if (current.target.hasPointerCapture(pointerId)) current.target.releasePointerCapture(pointerId);
      } catch {}
    },
    [storageKey],
  );

  const onPointerUp: PetPositionBind['onPointerUp'] = useCallback(
    (event) => {
      finish(event.pointerId, false);
    },
    [finish],
  );
  const onPointerCancel: PetPositionBind['onPointerCancel'] = useCallback(
    (event) => {
      finish(event.pointerId, true);
    },
    [finish],
  );
  const onLostPointerCapture: PetPositionBind['onLostPointerCapture'] = useCallback(
    (event) => {
      finish(event.pointerId, true);
    },
    [finish],
  );

  const onClickCapture: PetPositionBind['onClickCapture'] = useCallback((event) => {
    const block = suppressClick.current && event.detail !== 0;
    suppressClick.current = false;
    if (block) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, []);

  const onKeyDown: PetPositionBind['onKeyDown'] = useCallback(
    (event) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || session.current) return;
      const steps: Record<string, PetPosition> = {
        ArrowLeft: { x: -16, y: 0 },
        ArrowRight: { x: 16, y: 0 },
        ArrowUp: { x: 0, y: -16 },
        ArrowDown: { x: 0, y: 16 },
      };
      const step = steps[event.key];
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick.current = false;
      updatePosition({ x: positionRef.current.x + step.x, y: positionRef.current.y + step.y }, true);
    },
    [updatePosition],
  );

  const resetPosition = useCallback(() => {
    const current = session.current;
    if (current) finish(current.pointerId, true);
    suppressClick.current = false;
    updatePosition(defaultPosition(viewportRef.current), true);
  }, [finish, updatePosition]);

  return {
    position,
    viewport,
    dragging,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
      onKeyDown,
      onClickCapture,
    },
    resetPosition,
  };
}
