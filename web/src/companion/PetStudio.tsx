import { basicPetStyles } from '../../../core/pets/pet-styles';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ImagePlus,
  PawPrint,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  WandSparkles,
  X,
} from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AccountSession } from '../protocol/accountSession';
import {
  defaultOwnerAddress,
  defaultPetName,
  maxPetNameLength,
  normalizedOwnerAddress,
  normalizedPetName,
} from '../../../core/pets/pet-name';
import {
  defaultPet,
  PetAppearanceContext,
  type PetStyle,
  presetIds,
  presetLabels,
  presetPet,
} from './petAppearance';
import { SheepSprite, type SheepPose } from './SheepSprite';
import { usePetStudio } from './usePetStudio';
import { petReference } from './petReference';
import './pet-studio.css';

const MenuContext = createContext<{ show: boolean; open(): void; preview: boolean }>({
  show: false,
  open: () => {},
  preview: false,
});
export const usePetMenu = () => useContext(MenuContext);
export function PetMenuButton() {
  const menu = useContext(MenuContext);
  if (!menu.show) return null;
  return (
    <button
      className="pet-menu"
      type="button"
      aria-label="我的宠物"
      title={menu.preview ? '我的宠物 · 新预览已就绪' : '我的宠物'}
      onClick={menu.open}
    >
      <SheepSprite animated={false} decorative />
      {menu.preview && <i />}
    </button>
  );
}
type Studio = ReturnType<typeof usePetStudio>;
type DialogKind = 'welcome' | 'editor';
export function PetStudioProvider({
  session,
  enabled,
  allowWelcome,
  children,
}: {
  session: AccountSession;
  enabled: boolean;
  allowWelcome: boolean;
  children: ReactNode;
}) {
  const studio = usePetStudio(session, enabled);
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const invited = useRef(false);
  const profile = studio.profile;
  useEffect(() => {
    if (enabled && allowWelcome && profile?.welcome && !invited.current) {
      invited.current = true;
      setDialog('welcome');
    }
  }, [enabled, allowWelcome, profile?.welcome]);
  useEffect(() => {
    if (profile && !profile.welcome) setDialog((value) => (value === 'welcome' ? null : value));
  }, [profile?.welcome, profile]);
  async function close() {
    if (studio.saving) return;
    if (profile?.welcome && !(await studio.apply({ action: 'dismiss' }))) return;
    setDialog(null);
  }
  return (
    <PetAppearanceContext.Provider value={profile?.active ?? defaultPet}>
      <MenuContext.Provider
        value={{
          show: enabled && Boolean(profile?.available || profile?.active.name || studio.error),
          open: () => setDialog('editor'),
          preview: profile?.draft?.phase === 'preview',
        }}
      >
        {children}
        {dialog && (
          <PetDialog
            kind={dialog}
            studio={studio}
            onClose={() => void close()}
            onCreate={() => setDialog('editor')}
            onSaved={() => setDialog(null)}
          />
        )}
      </MenuContext.Provider>
    </PetAppearanceContext.Provider>
  );
}
function PetDialog({
  kind,
  studio,
  onClose,
  onCreate,
  onSaved,
}: {
  kind: DialogKind;
  studio: Studio;
  onClose(): void;
  onCreate(): void;
  onSaved(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`pet-dialog pet-${kind}`}
      aria-labelledby="pet-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {kind === 'welcome' ? (
        <div className="pet-invite">
          <div className="pet-invite-art">
            <SheepSprite appearance={defaultPet} pose="wave" decorative />
          </div>
          <h2 id="pet-dialog-title">创建你的工作伙伴</h2>
          <p>挑一种动物，给它一点自己的样子。</p>
          <button className="pet-primary" disabled={studio.saving} onClick={onCreate}>
            <Sparkles size={16} />
            创建我的宠物
          </button>
          <button className="pet-quiet" disabled={studio.saving} onClick={onClose}>
            先用{studio.profile?.active.name ?? defaultPetName}
            <ChevronRight size={14} />
          </button>
          {studio.error && <p role="alert">{studio.error}</p>}
        </div>
      ) : (
        <PetEditor studio={studio} onClose={onClose} onSaved={onSaved} />
      )}
    </dialog>
  );
}
const previewPoses = [
  ['wave', '挥手'],
  ['thinking', '思考'],
  ['happy', '开心'],
  ['shy', '害羞'],
] as const;
const styleOptions: Record<PetStyle, { label: string; caption: string }> = {
  plush: { label: '立体毛绒', caption: '羊毛毡质感' },
  'french-ink': { label: '法国绘本', caption: '水彩与线描' },
  clay: { label: '黏土手办', caption: '哑光手工捏塑' },
  'pixel-art': { label: '复古像素', caption: '方格与限色' },
  'paper-cut': { label: '剪纸拼贴', caption: '纸纹与叠层' },
  'cel-animation': { label: '赛璐璐动画', caption: '勾线与色块' },
};
const presetDescriptions: Record<string, string> = {
  sheep: '一只奶油白的小羊，额前有一卷软毛，系着蜜桃色围巾。',
  otter: '一只焦糖色的小水獭，脸颊圆圆的，系着浅绿色围巾。',
  dachshund: '一只长耳朵的腊肠狗，身形细长，戴着蓝色蝴蝶结。',
};
const suggestions = [
  ['动物', '水獭', '垂耳兔', '小狐狸'],
  ['颜色', '奶油白', '焦糖色', '雾灰色'],
  ['配饰', '玫瑰粉围巾', '圆眼镜', '蝴蝶结'],
] as const;
function PetEditor({ studio, onClose, onSaved }: { studio: Studio; onClose(): void; onSaved(): void }) {
  const { profile, saving, error, apply } = studio;
  const savedName = profile?.active.name ?? defaultPetName;
  const [editedName, setEditedName] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const name = normalizedPetName(editedName ?? savedName);
  const changedName = editedName !== null && name !== savedName;
  const savedAddress = profile?.owner_address ?? defaultOwnerAddress;
  const [editedAddress, setEditedAddress] = useState<string | null>(null);
  const [addressSaved, setAddressSaved] = useState(false);
  const address = normalizedOwnerAddress(editedAddress ?? savedAddress);
  const changedAddress = editedAddress !== null && address !== savedAddress;
  const [selected, setSelected] = useState<string>(() => (profile?.draft ? 'draft' : 'current'));
  const [mode, setMode] = useState<'new' | 'edit'>('new');
  const [style, setStyle] = useState<PetStyle>(profile?.draft?.style ?? profile?.active.style ?? 'plush');
  const [expandedStyles, setExpandedStyles] = useState(false);
  const allowedStyles: readonly PetStyle[] = profile?.availableStyles ?? basicPetStyles;
  const secondStyle = style !== 'plush' && allowedStyles.includes(style) ? style : 'french-ink';
  const visibleStyles = expandedStyles
    ? allowedStyles
    : allowedStyles.filter((id) => id === 'plush' || id === secondStyle);
  const [prompts, setPrompts] = useState<Partial<Record<'edit' | 'new', string>>>({});
  function updateText(value: string) {
    setPrompts((prior) => ({ ...prior, [mode]: value }));
  }
  const [photo, setPhoto] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [reading, setReading] = useState(false);
  const photoVersion = useRef(0);
  async function choosePhoto(file?: File) {
    const version = ++photoVersion.current;
    setPhoto('');
    setPhotoError('');
    setReading(Boolean(file));
    if (!file) return;
    try {
      const value = await petReference(file);
      if (photoVersion.current === version) setPhoto(value);
    } catch (e) {
      if (photoVersion.current === version)
        setPhotoError(e instanceof Error ? e.message : '参考图读取失败。');
    } finally {
      if (photoVersion.current === version) setReading(false);
    }
  }

  const [pose, setPose] = useState<SheepPose>('wave');
  const operation = useRef<{ key: string; id: string } | null>(null);
  const options = [...presetIds.map((id) => ({ appearance: presetPet(id), label: presetLabels[id] }))];
  const candidate =
    selected === 'draft'
      ? (profile?.draft ?? profile?.active)
      : selected === 'current'
        ? profile?.active
        : options.find(({ appearance }) => appearance.id === selected)?.appearance;
  const canSelect = Boolean(profile?.available || candidate?.id === 'sheep');
  const drawing = !!profile?.draft && ['queued', 'drawing'].includes(profile.draft.phase);
  const view = candidate?.base ? candidate : (profile?.active ?? defaultPet);
  const initialPrompt = (candidate && (presetDescriptions[candidate.id] ?? candidate.description)) ?? '';
  const text = prompts[mode] ?? (mode === 'new' && !photo ? initialPrompt : '');
  const waiting =
    candidate && ['queued', 'drawing', 'extra_queued', 'extra_drawing'].includes(candidate.phase);
  const failed = candidate?.phase === 'base_failed' || candidate?.phase === 'extra_failed';
  const [clicked, setClicked] = useState<Partial<Record<string, string>>>({});
  const openedDraft = selected === 'draft' && profile?.draft?.base ? profile.draft : null;
  const editBase = openedDraft ?? profile?.active;
  const styleChange = mode === 'edit' && editBase && style !== editBase.style;
  const description =
    text.trim() ||
    (mode === 'new' && photo ? '根据参考图设计宠物，保留外形、花纹和配饰。' : '') ||
    (styleChange ? '保留动物、颜色和配饰，仅更换画风。' : '');
  async function saveName() {
    if (name && changedName && (await apply({ action: 'rename', name }))) {
      setEditedName(null);
      setNameSaved(true);
      setEditingName(false);
    }
  }
  async function saveAddress() {
    if (!address) return;
    if (changedAddress && !(await apply({ action: 'set_owner_address', owner_address: address }))) return;
    setEditedAddress(null);
    setAddressSaved(true);
  }
  function compose(group: string, word: string) {
    const previous = clicked[group];
    const words = text.trim().split('，').filter(Boolean);
    const previousIndex = previous ? words.indexOf(previous) : -1;
    if (previousIndex >= 0) words[previousIndex] = word;
    else words.push(word);
    updateText(words.join('，').slice(0, 500));
    setClicked({ ...clicked, [group]: word });
  }
  async function generate() {
    if (!profile) return;
    const reference = mode === 'edit' ? editBase?.id : null;
    const key = JSON.stringify([description, reference, style, mode === 'new' ? photo : '']);
    if (operation.current?.key !== key) operation.current = { key, id: crypto.randomUUID() };
    const received = await apply({
      action: 'generate',
      id: operation.current.id,
      description,
      reference,
      ...(mode === 'new' && photo ? { reference_image: photo.slice(photo.indexOf(',') + 1) } : {}),
      style,
    });
    if (received) {
      operation.current = null;
      setSelected('draft');
      setPose('wave');
    }
  }
  function chooseAppearance(id: string, nextStyle: PetStyle) {
    setSelected(id);
    setStyle(nextStyle);
    setMode('new');
    setPose('wave');
  }

  const library = [...options];
  if (profile && !library.some(({ appearance }) => appearance.id === profile.active.id)) {
    library.push({ appearance: profile.active, label: '正在使用' });
  }
  const previewLabel = library.find(({ appearance }) => appearance.id === view.id)?.label ?? '我的新设计';
  return (
    <div className="pet-editor-panel">
      <header className="ps-topbar">
        <div className="ps-heading">
          <span className="ps-brand">
            <PawPrint size={25} aria-hidden="true" />
          </span>
          <div className="ps-heading-text">
            <span className="ps-crumb">
              Master Agent <span className="ps-slash">/</span> 工作台
            </span>
            <h2 id="pet-dialog-title">我的宠物</h2>
          </div>
        </div>
        <button
          type="button"
          className="ps-close"
          aria-label="关闭宠物编辑器"
          disabled={saving}
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </header>
      <div className="ps-scroll">
        {profile && (
          <div className="ps-workspace pet-editor-body">
            <section className="ps-left" aria-label="形象预览">
              <div className="ps-preview-card">
                <figure className="ps-stage">
                  <div className="pet-preview-image">
                    <SheepSprite appearance={view} pose={pose} followPointer />
                  </div>
                  <figcaption className="ps-identity">
                    <span className="ps-stage-label">
                      <i className="ps-dot" />
                      {candidate && !candidate.base ? '当前使用的形象' : '形象预览'}
                    </span>
                    <div className="ps-name-line">
                      <strong title={name ?? savedName}>{name ?? savedName}</strong>
                      {profile.active.name !== undefined && (
                        <button
                          className="ps-edit-name"
                          aria-label="编辑宠物名字"
                          aria-expanded={editingName}
                          onClick={() => {
                            setEditingName(!editingName);
                            setNameSaved(false);
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                    </div>
                    <p className="ps-breed">{previewLabel}</p>
                    {nameSaved && (
                      <span role="status" className="ps-name-note">
                        名字已保存
                      </span>
                    )}
                  </figcaption>
                  {editingName && (
                    <form
                      className="ps-name-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveName();
                      }}
                    >
                      <label htmlFor="pet-name">宠物名字</label>
                      <input
                        id="pet-name"
                        autoFocus
                        autoComplete="off"
                        value={editedName ?? savedName}
                        disabled={saving}
                        aria-invalid={!name}
                        aria-describedby={!name ? 'pet-name-error' : undefined}
                        onChange={(e) => {
                          setEditedName(e.target.value);
                          setNameSaved(false);
                        }}
                      />
                      {!name && (
                        <span role="alert" id="pet-name-error">
                          请输入 1 至 {maxPetNameLength} 个字符的名字。
                        </span>
                      )}
                      <div>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setEditedName(null);
                            setEditingName(false);
                          }}
                        >
                          取消
                        </button>
                        <button disabled={saving || !name || !changedName}>保存名字</button>
                      </div>
                    </form>
                  )}
                </figure>
                <div className="ps-actions pet-pose-list" role="group" aria-label="动作预览">
                  <h3>动作预览</h3>
                  {previewPoses.map(([p, label]) => (
                    <button
                      type="button"
                      key={p}
                      className="ps-pose"
                      aria-pressed={pose === p}
                      onClick={() => setPose(p)}
                    >
                      <span className="ps-pose-thumb">
                        <SheepSprite appearance={view} pose={p} animated={false} decorative />
                      </span>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {waiting && (
                <p className="ps-status" role="status">
                  {candidate.base ? '正在补齐六个表情' : '正在绘制基础形象'}，可以先去工作台。
                </p>
              )}
              {failed && (
                <div className="ps-status" role="alert">
                  {candidate.error || '生成未完成。'}{' '}
                  <button
                    disabled={saving}
                    onClick={() => void apply({ action: 'retry', id: candidate.id })}
                  >
                    重试生成
                  </button>
                </div>
              )}
              <form
                className="ps-owner-address"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveAddress();
                }}
              >
                <label htmlFor="pet-owner-address">宠物怎么称呼我</label>
                <input
                  id="pet-owner-address"
                  type="text"
                  autoComplete="off"
                  placeholder={defaultOwnerAddress}
                  value={editedAddress ?? savedAddress}
                  disabled={saving}
                  aria-invalid={!address}
                  aria-describedby={!address ? 'pet-owner-address-error' : undefined}
                  onChange={(e) => {
                    setEditedAddress(e.target.value);
                    setAddressSaved(false);
                  }}
                />
                <button
                  type="submit"
                  disabled={saving || !address || editedAddress === null}
                  aria-label="保存称呼"
                >
                  {addressSaved ? '已保存' : '保存称呼'}
                </button>
                {!address && (
                  <span id="pet-owner-address-error" role="alert">
                    请输入一行、最多 {maxPetNameLength} 个字符的称呼。
                  </span>
                )}
                <span className="ps-sr-only" role="status">
                  {addressSaved ? '称呼已保存' : ''}
                </span>
              </form>
              <section className="ps-library">
                <div className="ps-library-heading">
                  <h3>形象库</h3>
                  {profile.draft && (
                    <button
                      type="button"
                      aria-pressed={candidate?.id === profile.draft.id}
                      onClick={() => chooseAppearance('draft', profile.draft!.style)}
                    >
                      我的新设计 <ChevronRight size={14} />
                    </button>
                  )}
                </div>
                {!!profile.saved_designs?.length && (
                  <label className="ps-saved-designs">
                    打开已保存的设计
                    <select
                      value={selected === 'draft' ? (profile.draft?.id ?? '') : ''}
                      disabled={saving || drawing}
                      onChange={async (event) => {
                        const design = profile.saved_designs?.find((d) => d.id === event.target.value);
                        if (design && (await apply({ action: 'open_draft', id: design.id }))) {
                          chooseAppearance('draft', design.style);
                          setPrompts({});
                          void choosePhoto();
                          setClicked({});
                        }
                      }}
                    >
                      <option value="" disabled>
                        选择设计
                      </option>
                      {profile.saved_designs.map((design) => (
                        <option key={design.id} value={design.id}>
                          {styleOptions[design.style]?.label ?? design.style} · {design.description}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="ps-library-list pet-options" role="group" aria-label="可用形象">
                  {library.map(({ appearance, label }) => (
                    <button
                      type="button"
                      className="ps-pet-tile"
                      data-kind={appearance.id}
                      key={appearance.id}
                      aria-pressed={candidate?.id === appearance.id}
                      onClick={() =>
                        chooseAppearance(
                          appearance.id === profile.active.id ? 'current' : appearance.id,
                          appearance.style,
                        )
                      }
                    >
                      {candidate?.id === appearance.id && (
                        <i className="ps-tick">
                          <Check size={11} />
                        </i>
                      )}
                      <span className="ps-library-thumb">
                        <SheepSprite appearance={appearance} animated={false} decorative />
                      </span>
                      <span className="ps-tile-label">{label}</span>
                    </button>
                  ))}
                </div>
              </section>
            </section>
            <section className="ps-inspector" aria-label="设计宠物">
              <h3>设计形象</h3>
              <div className="ps-mode-switch pet-modes" role="group" aria-label="设计方式">
                <button type="button" aria-pressed={mode === 'new'} onClick={() => setMode('new')}>
                  <WandSparkles size={16} />
                  重新设计
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'edit'}
                  onClick={() => {
                    setMode('edit');
                    setSelected(openedDraft ? 'draft' : 'current');
                    setStyle((openedDraft ?? profile.active).style);
                    setPose('wave');
                  }}
                >
                  <SlidersHorizontal size={16} />
                  {openedDraft ? '微调这份设计' : '微调当前形象'}
                </button>
              </div>
              <section className="ps-field" aria-label="生成画风">
                <div className="ps-style-heading">
                  <h4 className="ps-field-title">画风</h4>
                  {allowedStyles.length > basicPetStyles.length && (
                    <button
                      type="button"
                      className="ps-style-more"
                      aria-expanded={expandedStyles}
                      aria-controls="pet-style-options"
                      onClick={() => setExpandedStyles((open) => !open)}
                    >
                      {expandedStyles ? '收起画风' : '更多画风'} <ChevronDown size={14} />
                    </button>
                  )}
                </div>
                <div
                  className={expandedStyles ? 'ps-style-grid is-expanded' : 'ps-style-grid'}
                  id="pet-style-options"
                >
                  {visibleStyles.map((id) => {
                    const { label, caption } = styleOptions[id];
                    return (
                      <button
                        type="button"
                        key={id}
                        className="ps-style-card"
                        aria-label={label}
                        aria-pressed={style === id}
                        onClick={() => setStyle(id)}
                      >
                        <span
                          className={
                            'ps-style-preview ' +
                            (id === 'plush'
                              ? 'ps-style-plush'
                              : id === 'french-ink'
                                ? 'ps-style-ink'
                                : 'ps-style-swatch')
                          }
                          data-style={id}
                        >
                          {id === 'plush' && (
                            <SheepSprite appearance={defaultPet} animated={false} decorative />
                          )}
                        </span>
                        <span className="ps-style-copy">
                          <strong>{label}</strong>
                          <small>{caption}</small>
                        </span>
                        {style === id && (
                          <i className="ps-tick ps-style-check">
                            <Check size={11} />
                          </i>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
              <section className="ps-field">
                <label className="ps-field-title" htmlFor="pet-design-prompt">
                  {mode === 'edit' ? '想改哪里？' : '它长什么样？'}
                </label>
                <div className="ps-prompt">
                  <textarea
                    id="pet-design-prompt"
                    maxLength={500}
                    value={text}
                    onChange={(e) => updateText(e.target.value)}
                    placeholder={
                      mode === 'edit'
                        ? '比如，把围巾换成玫瑰粉'
                        : '比如，一只戴粉围巾、右耳有一撮白毛的小水獭'
                    }
                  />
                  <span className="ps-counter">{text.length} / 500</span>
                </div>
                <div className="ps-detail-menu">
                  <span>添加细节</span>
                  {suggestions.map(([group, ...words]) => (
                    <label key={group} className="ps-detail-select">
                      <span>{group}</span>
                      <ChevronDown size={12} />
                      <select
                        aria-label={'添加' + group + '细节'}
                        value=""
                        onChange={(e) => compose(group, e.target.value)}
                      >
                        <option value="" disabled>
                          {group}
                        </option>
                        {words.map((word) => (
                          <option key={word} value={word}>
                            {word}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </section>
              {mode === 'new' && (
                <section className="ps-field">
                  <h4 className="ps-field-title">
                    参考图 <span className="ps-optional">选填</span>
                  </h4>
                  <div className="ps-upload-row">
                    <label className="ps-upload-box">
                      {photo ? (
                        <img src={photo} className="ps-ref-thumb" alt="宠物参考图预览" />
                      ) : (
                        <span className="ps-upload-icon">
                          <ImagePlus size={20} />
                        </span>
                      )}
                      <span className="ps-upload-copy">
                        <strong>{reading ? '正在读取参考图…' : photo ? '更换图片' : '上传图片'}</strong>
                        <small>JPG、PNG 或 WebP，最大 12 MB</small>
                      </span>
                      <input
                        type="file"
                        aria-label="上传参考图"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={saving || drawing}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void choosePhoto(f);
                        }}
                      />
                    </label>
                    {photo && (
                      <button
                        type="button"
                        className="ps-remove"
                        disabled={saving || drawing}
                        aria-label="移除参考图"
                        onClick={() => void choosePhoto()}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                  {photoError && (
                    <small className="ps-field-error" role="alert">
                      {photoError}
                    </small>
                  )}
                </section>
              )}
              <div className="ps-gen-wrap">
                {!profile.available && <p className="ps-status">此账号目前无法生成新形象。</p>}
                <button
                  className="ps-generate pet-generate"
                  disabled={
                    saving || drawing || (mode === 'new' && reading) || !description || !profile.available
                  }
                  onClick={() => void generate()}
                >
                  <Sparkles size={17} />
                  {drawing ? '生成中' : '生成预览'}
                </button>
              </div>
            </section>
          </div>
        )}
        {!profile && !error && (
          <p className="ps-status" role="status">
            正在读取宠物形象…
          </p>
        )}
        {error && (
          <div className="ps-status ps-field-error" role="alert">
            {error} <button onClick={() => void studio.refresh()}>重新读取</button>
          </div>
        )}
      </div>
      <footer className="ps-footer">
        <button className="ps-back" onClick={onClose} disabled={saving}>
          <ArrowLeft size={16} />
          先去工作台
        </button>
        <div className="ps-apply-row">
          <p>使用后，{name ?? savedName}会出现在工作台。</p>
          <button
            className="ps-apply"
            disabled={saving || !candidate?.base || !canSelect || !name || !address}
            onClick={async () => {
              if (
                candidate &&
                (await apply({
                  action: 'select',
                  id: candidate.id,
                  ...(changedName ? { name } : {}),
                  ...(changedAddress ? { owner_address: address } : {}),
                }))
              )
                onSaved();
            }}
          >
            {changedName ? '保存名字并使用形象' : '使用这个形象'}
            <ArrowRight size={17} />
          </button>
        </div>
      </footer>
    </div>
  );
}
