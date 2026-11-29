import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { withFileLock, robustRename } from './fileLock.js';

const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_WRITE_BYTES = 40 * 1024 * 1024;
const SESSION_ID = /^[\w-]{1,80}$/;

/**
 * Tek sohbete dokunan değişikliği kayıt dizisine uygular. `mutateOne(şuAnki | undefined, sohbetSayısı)`
 * `{ next, result }` döndürür: `next` yeni kayıt (kimliği `id` olmalı), `null` silme, `undefined` değişiklik yok;
 * yeni kayıt başa eklenir, var olan yerinde değiştirilir. Yalnız `update` sağlayan özel depolar da bunu kullanır.
 */
export function applySession(sessions, id, mutateOne) {
  const position = sessions.findIndex(s => s.id === id);
  const current = position < 0 ? undefined : structuredClone(sessions[position]);
  const { next, result } = mutateOne(current, sessions.length);
  if (next === null) sessions.splice(position, 1);
  else if (next !== undefined) {
    if (next?.id !== id) throw new Error('Invalid session id');
    if (position < 0) sessions.unshift(next);
    else sessions[position] = next;
  }
  return result;
}

/**
 * Sohbet başına dosya düzeni:
 * - `<filePath>` (dizin, sürüm 2): yalnız kapsam → sohbet kimlikleri sırası. Yazımın tamamlanma noktasıdır.
 * - `<filePath>.sessions/<sha256(kapsam)>/<kimlik>.enc`: tek sohbetin şifreli kaydı.
 * Sürüm 1 (tek dosyada tüm sohbetler) okunur ve ilk yazımda bu düzene geçirilir; eski dosya `.v1.bak` olarak kalır.
 * Çözücüler profil anahtarını yeniden kullanır; anahtar burada dışa verilmez ya da saklanmaz.
 */
export function createAssistantHistoryStorage({ filePath, seal, open, ensureKey }) {
  let queue = Promise.resolve();
  const sessionsRoot = `${filePath}.sessions`;
  // Çözülmüş içerik, dosya kimliği (mtime+boyut+inode) değişmedikçe yeniden çözülmez.
  const cache = new Map(); // dosya yolu -> { id, data }
  // Her yazım dizini en son yazar (tamamlanma noktası): dizin kimliği değişmediyse hiçbir sohbet dosyası değişmemiştir,
  // bu yüzden kapsam sonucu dizin kimliğiyle önbelleğe alınır ve sohbet dosyaları tek tek yoklanmaz.
  const scopeCache = new Map(); // kapsam -> { indexId, sessions, lost, raws? }
  const identity = stat => `${stat.mtimeNs}:${stat.size}:${stat.ino}`;
  const sessionPath = (scope, id) =>
    path.join(sessionsRoot, crypto.createHash('sha256').update(String(scope)).digest('hex'), `${id}.enc`);

  async function readDecoded(file, validate) {
    try {
      const stat = await fs.stat(file, { bigint: true });
      if (stat.size > BigInt(MAX_FILE_BYTES)) throw new Error('History too large');
      const cached = cache.get(file);
      if (cached?.id === identity(stat)) return structuredClone(cached.data);
      const parsed = JSON.parse(await open(await fs.readFile(file, 'utf8')));
      validate(parsed);
      cache.set(file, { id: identity(stat), data: structuredClone(parsed) });
      return parsed;
    } catch (error) {
      cache.delete(file);
      throw error;
    }
  }

  async function readIndex() {
    try {
      const parsed = await readDecoded(filePath, value => {
        const known = value?.version === 1 || value?.version === 2;
        if (!known || !value.scopes || typeof value.scopes !== 'object' || Array.isArray(value.scopes))
          throw new Error('Invalid history');
      });
      // Önbellek isabetinde de anahtar eksikliği hatası korunur: dosya varken anahtar kaybolduysa hata ver.
      await ensureKey?.();
      return { index: parsed, indexId: cache.get(filePath)?.id ?? null };
    } catch (error) {
      if (error.code === 'ENOENT') return { index: { version: 2, scopes: {} }, indexId: null };
      throw error;
    }
  }

  // Okunamayan tek bir sohbet dosyası diğerlerini gizlemez; kimliği `lost` içinde izlenir.
  async function loadScope(index, indexId, scope) {
    const hit = indexId && scopeCache.get(scope);
    if (hit?.indexId === indexId) return hit;
    const entries = index.scopes[scope] || [];
    if (index.version === 1) return { indexId: null, sessions: entries, lost: [] };
    const sessions = [];
    const lost = [];
    for (const id of entries) {
      try {
        sessions.push(
          await readDecoded(sessionPath(scope, id), value => {
            if (value?.id !== id) throw new Error('Invalid session');
          })
        );
      } catch {
        lost.push(id);
      }
    }
    const loaded = { indexId, sessions, lost };
    if (indexId) scopeCache.set(scope, loaded);
    return loaded;
  }

  async function writeAtomic(target, raw) {
    if (Buffer.byteLength(raw) > MAX_WRITE_BYTES) throw new Error('History capacity exceeded');
    const encrypted = await seal(raw);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, encrypted, { mode: 0o600, flag: 'wx' });
      const written = await fs.stat(temporary, { bigint: true }); // yeniden adlandırma mtime/inode'u korur
      await robustRename(temporary, target);
      cache.set(target, { id: identity(written), data: JSON.parse(raw) });
    } finally {
      await fs.unlink(temporary).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  }

  return {
    read: async scope => {
      const { index, indexId } = await readIndex();
      return structuredClone((await loadScope(index, indexId, scope)).sessions);
    },
    update: (scope, mutate) => run(scope, mutate),
    /** Tek sohbete dokunan yazım: yalnız o sohbet kopyalanır, serileştirilir ve yazılır (kapsamın tamamı değil). */
    updateOne: (scope, id, mutateOne) => run(scope, sessions => applySession(sessions, id, mutateOne), id)
  };

  function run(scope, mutate, only) {
    const pending = queue.then(async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      return withFileLock(`${filePath}.lock`, async () => {
        const { index, indexId } = await readIndex();
        const legacy = index.version === 1;
        const loaded = await loadScope(index, indexId, scope);
        const { lost } = loaded;
        loaded.raws ??= new Map(loaded.sessions.map(s => [s?.id, JSON.stringify(s)]));
        const previous = loaded.raws;
        // Önbellekteki kopya mutate tarafından bozulmaz; tek sohbet yolunda nesneler paylaşılır, kopyalamayı mutate yapar.
        const narrow = only !== undefined && !legacy;
        const sessions = narrow ? [...loaded.sessions] : structuredClone(loaded.sessions);
        const result = mutate(sessions);
        const seen = new Set();
        for (const session of sessions) {
          if (typeof session?.id !== 'string' || !SESSION_ID.test(session.id) || seen.has(session.id))
            throw new Error('Invalid session id');
          seen.add(session.id);
        }
        const nextIndex = { version: 2, scopes: { ...index.scopes } };
        if (legacy) {
          // Eski dizin sohbetleri satır içi taşır: diğer kapsamlar da dosyalara yazılır, dizinde yalnız kimlik kalır.
          await fs.copyFile(filePath, `${filePath}.v1.bak`, fs.constants.COPYFILE_EXCL).catch(error => {
            if (error.code !== 'EEXIST') throw error;
          });
          for (const [otherScope, entries] of Object.entries(index.scopes)) {
            if (otherScope === scope) continue;
            for (const session of entries)
              await writeAtomic(sessionPath(otherScope, session.id), JSON.stringify(session));
            nextIndex.scopes[otherScope] = entries.map(session => session.id);
          }
        }
        const raws = narrow ? new Map(previous) : new Map();
        for (const session of narrow ? sessions.filter(s => s.id === only) : sessions) {
          const raw = JSON.stringify(session);
          raws.set(session.id, raw);
          if (legacy || previous.get(session.id) !== raw) await writeAtomic(sessionPath(scope, session.id), raw);
        }
        nextIndex.scopes[scope] = [...sessions.map(s => s.id), ...lost.filter(id => !seen.has(id))];
        await writeAtomic(filePath, JSON.stringify(nextIndex));
        scopeCache.set(scope, {
          indexId: cache.get(filePath).id,
          sessions: narrow ? sessions : structuredClone(sessions),
          lost: nextIndex.scopes[scope].filter(id => !seen.has(id)),
          raws
        });
        // Dizin yazıldıktan sonra kaldırılan sohbetlerin dosyaları silinir; başarısızlık yalnız artık dosya bırakır.
        for (const id of previous.keys()) {
          if (seen.has(id)) continue;
          const file = sessionPath(scope, id);
          cache.delete(file);
          raws.delete(id);
          await fs.unlink(file).catch(() => {});
        }
        return structuredClone(result);
      });
    });
    queue = pending.catch(() => {});
    return pending;
  }
}
