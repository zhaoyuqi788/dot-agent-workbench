import { createHash, randomUUID } from 'node:crypto';
import { WorkspaceError } from '../error.js';
import type { DatabaseSync } from 'node:sqlite';
import { maxPetNameLength, normalizedOwnerAddress, normalizedPetName } from './pet-name.js';

import { basicPetStyles, isPetStyle, petStyles, type PetStyle } from './pet-styles.js';

export const petId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type { PetStyle } from './pet-styles.js';
const presetStyles = { sheep: 'plush', otter: 'plush', dachshund: 'french-ink' } as const;
export const petPreset = (value: string): value is keyof typeof presetStyles =>
  Object.hasOwn(presetStyles, value);

interface Profile {
  active_id: string;
  name: string;
  owner_address: string;
  draft_id: string | null;
  welcome_done: boolean;
  enrolled: boolean;
  revision: number;
}

export interface PetDesign {
  id: string;
  owner: string;
  prompt: string;
  style: PetStyle;
  reference_id: string | null;
  phase:
    | 'queued'
    | 'drawing'
    | 'preview'
    | 'extra_queued'
    | 'extra_drawing'
    | 'complete'
    | 'base_failed'
    | 'extra_failed';
  base_file: string | null;
  extra_file: string | null;
  error: string | null;
}

export type PetPart = 'base' | 'expressions';
export interface RenderJob {
  design: PetDesign;
  token: string;
  part: PetPart;
}

function designView(d: PetDesign) {
  return {
    id: d.id,
    description: d.prompt,
    style: d.style,
    phase: d.phase,
    base: Boolean(d.base_file),
    expressions: Boolean(d.extra_file),
    error: d.error,
  };
}

function readReference(value: unknown) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.length > 1400000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value))
    throw new WorkspaceError('参考图格式或大小无效。', 400);
  const image = Buffer.from(value, 'base64');
  if (
    image.length < 20 ||
    image.toString('ascii', 0, 4) !== 'RIFF' ||
    image.toString('ascii', 8, 12) !== 'WEBP' ||
    image.readUInt32LE(4) + 8 !== image.length ||
    !['VP8 ', 'VP8L', 'VP8X'].includes(image.toString('ascii', 12, 16)) ||
    image.toString('base64') !== value
  )
    throw new WorkspaceError('参考图无法读取。', 400);
  return { encoded: value, hash: createHash('sha256').update(image).digest('hex') };
}

export class PetStudio {
  constructor(
    private db: DatabaseSync,
    private limit: number,
    private version = '1',
  ) {}

  private transaction<T>(run: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = run();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  renderUsage(from: number, to: number, owner: string) {
    return this.db
      .prepare(
        `WITH records AS (
      SELECT d.owner,r.model,r.usage FROM pet_renders r JOIN pet_designs d ON d.id=r.design_id
      WHERE r.started_at>=? AND r.started_at<? AND (?='' OR d.owner=?)
    ), amounts AS (
      SELECT owner,model,CASE WHEN json_type(usage,'$.total_tokens') IN ('integer','real') AND
        json_extract(usage,'$.total_tokens')>=0 THEN json_extract(usage,'$.total_tokens') END AS tokens FROM records
    ) SELECT owner,'pet' AS source,model AS name,count(*) AS amount,count(tokens) AS known,
      coalesce(sum(tokens),0) AS tokens FROM amounts GROUP BY owner,model`,
      )
      .all(Math.ceil(from / 1000), Math.ceil(to / 1000), owner, owner);
  }
  private profile(owner: string): Profile {
    const row = this.db
      .prepare(
        'SELECT active_id,name,owner_address,draft_id,welcome_done,enrolled,revision FROM pet_profiles WHERE owner=?',
      )
      .get(owner);
    if (row) return row as unknown as Profile;
    this.db.prepare('INSERT INTO pet_profiles(owner) VALUES(?) ON CONFLICT DO NOTHING').run(owner);
    return this.profile(owner);
  }
  design(owner: string, id: string): PetDesign {
    if (!petId.test(id)) throw new WorkspaceError('找不到这款宠物。', 404);
    const d = this.db.prepare('SELECT * FROM pet_designs WHERE owner=? AND id=?').get(owner, id);
    if (!d) throw new WorkspaceError('找不到这款宠物。', 404);
    return d as unknown as PetDesign;
  }
  private styleFor(owner: string, reference: unknown, provided: unknown): PetStyle {
    if (isPetStyle(provided)) return provided;
    if (provided !== undefined) throw new WorkspaceError('请选择可用的宠物画风。', 400);
    if (typeof reference !== 'string') return 'plush';
    return petPreset(reference) ? presetStyles[reference] : this.design(owner, reference).style;
  }
  private seatsAvailable() {
    return (
      Number(this.db.prepare('SELECT count(*) AS n FROM pet_profiles WHERE enrolled=true').get()?.n) <
      this.limit
    );
  }
  private enroll(owner: string, p: Profile) {
    if (p.enrolled) return;
    if (!this.seatsAvailable()) throw new WorkspaceError('本轮体验名额已满，可以继续使用当前宠物。', 409);
    this.db.prepare('UPDATE pet_profiles SET enrolled=true WHERE owner=?').run(owner);
  }
  private activeAppearance(owner: string, id: string, name: string) {
    const appearance = petPreset(id)
      ? {
          id,
          style: presetStyles[id],
          base: true,
          expressions: true,
          description: '',
          phase: 'complete',
          error: null,
        }
      : designView(this.design(owner, id));
    return { ...appearance, name };
  }
  name(owner: string) {
    const value = this.db.prepare('SELECT name FROM pet_profiles WHERE owner=?').get(owner)?.name;
    return typeof value === 'string' ? value : undefined;
  }
  ownerAddress(owner: string) {
    const value = this.db
      .prepare('SELECT owner_address FROM pet_profiles WHERE owner=?')
      .get(owner)?.owner_address;
    return typeof value === 'string' ? value : undefined;
  }
  selected(owner: string) {
    const row = this.db.prepare('SELECT active_id,name FROM pet_profiles WHERE owner=?').get(owner);
    return typeof row?.active_id === 'string' && typeof row.name === 'string'
      ? this.activeAppearance(owner, row.active_id, row.name)
      : null;
  }
  view(owner: string, visit = false) {
    const p = this.profile(owner);
    if (visit)
      this.db
        .prepare("INSERT INTO pet_visits(owner,day) VALUES(?,date('now')) ON CONFLICT DO NOTHING")
        .run(owner);
    const available = Boolean(p.enrolled || this.seatsAvailable());
    return {
      available,
      availableStyles: available ? petStyles : basicPetStyles,

      saved_designs: this.db
        .prepare(
          'SELECT id,prompt AS description,style FROM pet_designs WHERE owner=? AND base_file IS NOT NULL ORDER BY created_at DESC,id DESC',
        )
        .all(owner),
      welcome: available && !p.welcome_done,
      revision: p.revision,
      owner_address: p.owner_address,
      active: this.activeAppearance(owner, p.active_id, p.name),
      draft: p.draft_id ? designView(this.design(owner, p.draft_id)) : null,
    };
  }
  uploadedReference(owner: string, id: string) {
    const row = this.db
      .prepare(
        'SELECT i.image AS image FROM pet_reference_images i JOIN pet_designs d ON d.id=i.design_id WHERE d.owner=? AND d.id=?',
      )
      .get(owner, id);
    if (typeof row?.image !== 'string') throw new WorkspaceError('宠物参考图暂不可用。', 409);
    return Buffer.from(row.image, 'base64');
  }
  apply(owner: string, input: Record<string, unknown>) {
    const photo = input.action === 'generate' ? readReference(input.reference_image) : null;
    if (photo && input.reference != null) throw new WorkspaceError('请选择一种参考形象。', 400);
    const reference = photo ? 'upload:' + photo.hash : (input.reference ?? null);
    this.transaction(() => {
      const p = this.profile(owner);
      const id = typeof input.id === 'string' ? input.id : '';
      const name =
        input.action === 'rename' || (input.action === 'select' && input.name !== undefined)
          ? normalizedPetName(input.name)
          : p.name;
      if (!name)
        throw new WorkspaceError(`宠物名字需要 1 至 ${maxPetNameLength} 个字符，并写在一行。`, 400);
      const address =
        input.action === 'set_owner_address' ||
        (input.action === 'select' && input.owner_address !== undefined)
          ? normalizedOwnerAddress(input.owner_address)
          : p.owner_address;
      if (!address) throw new WorkspaceError(`称呼需要 1 至 ${maxPetNameLength} 个字符，并写在一行。`, 400);
      const style =
        input.action === 'generate' ? this.styleFor(owner, input.reference, input.style) : 'plush';
      if (input.action === 'generate' && petId.test(id)) {
        const previous = this.db
          .prepare('SELECT owner,prompt,reference_id,style FROM pet_designs WHERE id=?')
          .get(id);
        if (previous) {
          if (
            previous.owner !== owner ||
            previous.prompt !== String(input.description ?? '').trim() ||
            previous.reference_id !== reference ||
            previous.style !== style
          )
            throw new WorkspaceError('创建编号与本次请求不匹配。', 409);
          return;
        }
      }
      if (input.action === 'open_draft' && petId.test(id) && p.draft_id === id) return;
      if (input.action === 'dismiss' && p.welcome_done) return;
      if (input.action === 'rename' && name === p.name) return;
      if (input.action === 'set_owner_address' && address === p.owner_address) return;
      if (
        input.action === 'select' &&
        id === p.active_id &&
        name === p.name &&
        address === p.owner_address &&
        !p.draft_id &&
        p.welcome_done
      )
        return;
      if (input.revision !== p.revision)
        throw new WorkspaceError('宠物已在另一处更新，请查看最新预览后再试。', 409);
      switch (input.action) {
        case 'open_draft': {
          const saved = this.design(owner, id);
          if (!saved.base_file) throw new WorkspaceError('这份设计尚无已生成的形象。', 409);
          if (p.draft_id && ['queued', 'drawing'].includes(this.design(owner, p.draft_id).phase))
            throw new WorkspaceError('当前设计正在生成，请等预览完成后再打开其他设计。', 409);
          const update = this.db
            .prepare('UPDATE pet_profiles SET draft_id=?,revision=revision+1 WHERE owner=? AND revision=?')
            .run(id, owner, p.revision);
          if (Number(update.changes) !== 1)
            throw new WorkspaceError('宠物已在另一处更新，请查看最新预览后再试。', 409);
          break;
        }
        case 'set_owner_address':
          this.db
            .prepare('UPDATE pet_profiles SET owner_address=?,revision=revision+1 WHERE owner=?')
            .run(address, owner);
          break;
        case 'rename':
          this.db
            .prepare('UPDATE pet_profiles SET name=?,revision=revision+1 WHERE owner=?')
            .run(name, owner);
          break;
        case 'dismiss':
          this.db
            .prepare('UPDATE pet_profiles SET welcome_done=true,revision=revision+1 WHERE owner=?')
            .run(owner);
          break;
        case 'generate': {
          const description = typeof input.description === 'string' ? input.description.trim() : '';
          if (
            !description ||
            description.length > 500 ||
            !petId.test(id) ||
            (!photo &&
              reference !== null &&
              reference !== p.active_id &&
              (reference !== p.draft_id || !p.draft_id || !this.design(owner, p.draft_id).base_file))
          )
            throw new WorkspaceError(
              '请填写 1 至 500 字的形象描述，并使用当前宠物或已打开的设计作参考。',
              400,
            );
          if (p.draft_id) {
            const draft = this.design(owner, p.draft_id);
            if (['queued', 'drawing'].includes(draft.phase)) {
              if (draft.prompt === description && draft.reference_id === reference && draft.style === style)
                return;
              throw new WorkspaceError('已有形象正在生成。', 409);
            }
          }
          if (this.version) {
            const pinned = this.db
              .prepare('INSERT INTO pet_bindings(resource,version) VALUES(?,?)')
              .run('pet:' + id, this.version);
            if (!pinned.changes) throw new WorkspaceError('宠物模块已经更新，请重新提交。', 409);
          }
          this.enroll(owner, p);
          this.db
            .prepare(
              "INSERT INTO pet_designs(id,owner,prompt,reference_id,style,phase) VALUES(?,?,?,?,?,'queued')",
            )
            .run(id, owner, description, reference as string | null, style);
          if (photo)
            this.db
              .prepare('INSERT INTO pet_reference_images(design_id,image) VALUES(?,?)')
              .run(id, photo.encoded);
          this.db
            .prepare(
              'UPDATE pet_profiles SET draft_id=?,welcome_done=true,revision=revision+1 WHERE owner=?',
            )
            .run(id, owner);
          break;
        }
        case 'select': {
          if (!petPreset(id)) {
            const d = this.design(owner, id);
            if (!d.base_file || (p.draft_id !== id && p.active_id !== id))
              throw new WorkspaceError('请先预览已生成的基础形象。', 409);
            this.db
              .prepare(
                "UPDATE pet_designs SET phase='extra_queued' WHERE owner=? AND id=? AND phase='preview'",
              )
              .run(owner, id);
          }
          if (id !== 'sheep') this.enroll(owner, p);
          this.db
            .prepare(
              "UPDATE pet_profiles SET active_id=?,name=?,owner_address=?,draft_id=NULL,welcome_done=true,revision=revision+1,first_applied_at=CASE WHEN ? <> 'sheep' THEN coalesce(first_applied_at,unixepoch()) ELSE first_applied_at END WHERE owner=?",
            )
            .run(id, name, address, id, owner);
          break;
        }
        case 'retry': {
          const d = this.design(owner, id);
          if (id !== p.draft_id && id !== p.active_id) throw new WorkspaceError('请先打开当前形象。', 409);
          if (d.phase !== 'base_failed' && d.phase !== 'extra_failed')
            throw new WorkspaceError('本次生成已经受理。', 409);
          this.db
            .prepare('UPDATE pet_designs SET phase=?,error=NULL WHERE owner=? AND id=?')
            .run(d.base_file ? 'extra_queued' : 'queued', owner, id);
          this.db.prepare('UPDATE pet_profiles SET revision=revision+1 WHERE owner=?').run(owner);
          break;
        }
        default:
          throw new WorkspaceError('无法识别这个宠物操作。', 400);
      }
    });
    return this.view(owner);
  }
  inheritedRenders() {
    return this.db
      .prepare(
        "SELECT owner,(started_at+480-unixepoch())*1000 AS remaining FROM pet_designs WHERE phase IN ('drawing','extra_drawing')" +
          (this.version
            ? " AND EXISTS (SELECT 1 FROM pet_bindings b WHERE b.resource='pet:'||id AND b.version=?)"
            : ''),
      )
      .all(...(this.version ? [this.version] : [])) as unknown as { owner: string; remaining: number }[];
  }
  claim(model: string): RenderJob | null {
    const scope = (column: 'id' | 'design_id') =>
      this.version
        ? " AND EXISTS (SELECT 1 FROM pet_bindings b WHERE b.resource='pet:'||" +
          column +
          ' AND b.version=?)'
        : '';
    const params = this.version ? [this.version] : [];
    if (
      !this.db
        .prepare(
          "SELECT id FROM pet_designs WHERE (phase IN ('queued','extra_queued') OR (phase IN ('drawing','extra_drawing') AND started_at<unixepoch()-480))" +
            scope('id') +
            ' LIMIT 1',
        )
        .get(...params)
    )
      return null;
    return this.transaction(() => {
      this.db
        .prepare(
          "UPDATE pet_renders SET finished_at=unixepoch(),outcome='unknown' WHERE finished_at IS NULL AND started_at<unixepoch()-480" +
            scope('design_id'),
        )
        .run(...params);
      this.db
        .prepare(
          "UPDATE pet_designs SET phase=CASE WHEN base_file IS NULL THEN 'base_failed' ELSE 'extra_failed' END,error='生成回执中断，请手动重试。',render_token=NULL WHERE phase IN ('drawing','extra_drawing') AND started_at<unixepoch()-480" +
            scope('id'),
        )
        .run(...params);
      const d = this.db
        .prepare(
          "SELECT * FROM pet_designs WHERE phase IN ('queued','extra_queued')" +
            scope('id') +
            ' ORDER BY created_at,id LIMIT 1',
        )
        .get(...params) as unknown as PetDesign | undefined;
      if (!d) return null;
      const part = d.phase === 'queued' ? 'base' : 'expressions';
      const token = randomUUID();
      this.db
        .prepare('UPDATE pet_designs SET phase=?,render_token=?,started_at=unixepoch() WHERE id=?')
        .run(part === 'base' ? 'drawing' : 'extra_drawing', token, d.id);
      this.db
        .prepare('INSERT INTO pet_renders(token,design_id,part,model) VALUES(?,?,?,?)')
        .run(token, d.id, part, model);
      return { design: d, part, token };
    });
  }
  finish(
    job: RenderJob,
    file: string | null,
    error: string | null,
    requestId: string | null,
    usage: unknown,
  ) {
    this.transaction(() => {
      const phase =
        job.part === 'base' ? (file ? 'preview' : 'base_failed') : file ? 'complete' : 'extra_failed';
      const column = job.part === 'base' ? 'base_file' : 'extra_file';
      const updated = this.db
        .prepare(
          `UPDATE pet_designs SET ${column}=?,phase=?,error=?,render_token=NULL WHERE id=? AND render_token=?`,
        )
        .run(file, phase, error, job.design.id, job.token);
      if (updated.changes)
        this.db
          .prepare(
            'UPDATE pet_renders SET finished_at=unixepoch(),outcome=?,provider_request_id=?,usage=? WHERE token=?',
          )
          .run(file ? 'ready' : 'failed', requestId, usage ? JSON.stringify(usage) : null, job.token);
    });
  }
  close() {
    this.db.close();
  }
}
