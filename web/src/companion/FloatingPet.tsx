import { ArrowLeftToLine } from 'lucide-react';
import { SheepSprite } from './SheepSprite';
import { usePetPosition } from './usePetPosition';
import { usePetName } from './usePetName';
import './floating-pet.css';

export function FloatingPet({
  owner,
  celebration,
  waiting,
  error,
  onOpen,
  onVoiceButton,
  onVoicePanel,
}: {
  owner: string;
  celebration: string | null;
  waiting: boolean;
  error: boolean;
  onOpen(): void;
  onVoiceButton(button: HTMLDivElement | null): void;
  onVoicePanel(panel: HTMLDivElement | null): void;
}) {
  const pet = usePetPosition(`dot-pet-position:${encodeURIComponent(owner)}`);
  const name = usePetName();
  return (
    <div
      className="wb-floating-companion"
      style={{ left: pet.position.x, top: pet.position.y }}
      data-side={pet.position.x > pet.viewport.left + pet.viewport.width / 2 ? 'left' : 'right'}
    >
      <button
        type="button"
        className={`wb-floating-pet${pet.dragging ? ' is-dragging' : ''}`}
        aria-label={`展开${name}对话`}
        title={`点击继续聊天 · 拖动可移动${name} · Alt + 方向键微调位置`}
        {...pet.bind}
        onClick={onOpen}
      >
        <SheepSprite
          pose={error ? 'surprised' : waiting ? 'thinking' : pet.dragging ? 'surprised' : 'awake'}
          celebration={celebration}
          followPointer={!pet.dragging}
          decorative
        />
      </button>
      <div className="wb-floating-actions">
        <button
          type="button"
          className="wb-floating-action"
          aria-label="展开左侧对话"
          aria-expanded={false}
          aria-controls="workbench-conversation"
          title="展开左侧对话"
          onClick={onOpen}
        >
          <ArrowLeftToLine size={18} aria-hidden="true" />
        </button>
        <div className="wb-floating-voice-button" ref={onVoiceButton} />
      </div>
      <div className="wb-floating-voice" ref={onVoicePanel} />
    </div>
  );
}
