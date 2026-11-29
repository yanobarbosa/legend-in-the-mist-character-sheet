import {
  collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, setDoc, deleteDoc, where, limit,
} from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js';

const token = () => crypto.randomUUID().replaceAll('-', '');
const record = snapshot => snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
const records = snapshot => snapshot.docs.map(record);
let draftDatabase;

function draftStore() {
  draftDatabase ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('legend-in-the-mist-session-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); draftDatabase = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => { draftDatabase = null; throw error; });
  return draftDatabase;
}

async function accessDraft(mode, execute) {
  const db = await draftStore();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('drafts', mode);
    const request = execute(transaction.objectStore('drafts'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || new Error('Não foi possível guardar as alterações da sessão.'));
  });
}

function replica() {
  const key = 'mist:session-replica';
  let value = sessionStorage.getItem(key);
  if (!value) {
    value = token();
    sessionStorage.setItem(key, value);
  }
  return value;
}

export function connectSessions(db, uid) {
  const rooms = campaign => collection(db, 'campaigns', campaign, 'sessions');
  const room = (campaign, id) => doc(rooms(campaign), id);
  const party = campaign => doc(db, 'campaigns', campaign, 'party', 'fellowship');
  const state = ref => doc(ref, 'private', 'state');
  const member = (campaign, owner) => doc(db, 'campaigns', campaign, 'members', owner);
  const revealed = (ref, audience) => audience ? collection(ref, 'audiences', audience, 'details') : collection(ref, 'reveals');
  const declarations = ref => collection(ref, 'declarations');
  const review = (ref, owner) => doc(ref, 'reviews', owner);
  const watch = (source, draw, fail) => onSnapshot(source, { includeMetadataChanges: true }, draw, fail);
  const conflict = (message) => Object.assign(new Error(message), { code: 'mist-session-conflict' });
  const needRoom = snapshot => {
    const result = record(snapshot);
    if (!result || result.closed) throw new Error('A sessão está encerrada ou indisponível.');
    return result;
  };

  const api = {
    newOperation: token,
    list: async campaign => records(await getDocsFromServer(query(rooms(campaign), orderBy('updated', 'desc')))),
    get: async (campaign, id) => record(await getDocFromServer(room(campaign, id))),
    member: async campaign => record(await getDocFromServer(member(campaign, uid()))),
    async create(campaign, title) {
      const id = token();
      await setDoc(room(campaign, id), {
        title, scene: '', stakes: '', phase: 'estabelecer', spotlight: '', closed: false,
        revision: 0, updated: serverTimestamp(),
      });
      return id;
    },
    async update(campaign, id, revision, changes) {
      await runTransaction(db, async transaction => {
        const ref = room(campaign, id);
        const current = needRoom(await transaction.get(ref));
        if (revision !== current.revision) throw conflict('As informações da sessão mudaram. Confira os dados mais recentes.');
        transaction.update(ref, { ...changes, revision: revision + 1, updated: serverTimestamp() });
      });
    },
    async readScene(campaign, id) {
      const current = record(await getDocFromServer(state(room(campaign, id))));
      return current ? { ...current, scene: JSON.parse(current.scene) } : null;
    },
    async saveScene(campaign, id, snapshot, revision, operation) {
      const scene = JSON.stringify(snapshot);
      if (new TextEncoder().encode(scene).length > 900000) {
        throw new Error('A cena excede 900 KB. Exporte a cópia local e reduza as ilustrações incorporadas.');
      }
      return runTransaction(db, async transaction => {
        const ref = room(campaign, id);
        const session = await transaction.get(ref);
        const snapshotRef = state(ref);
        const current = record(await transaction.get(snapshotRef));
        if (current?.operation === operation) return current.revision;
        needRoom(session);
        if ((current?.revision ?? 0) !== revision) throw conflict('A cena mudou em outra janela. A cópia deste dispositivo foi preservada.');
        const nextRevision = revision + 1;
        transaction.set(snapshotRef, { scene, revision: nextRevision, operation, updated: serverTimestamp() });
        return nextRevision;
      });
    },
    watchRoom(campaign, id, draw, fail) {
      return watch(room(campaign, id), snapshot => draw(record(snapshot), snapshot.metadata.fromCache), fail);
    },
    watchMember(campaign, draw, fail) {
      return watch(member(campaign, uid()), snapshot => draw(record(snapshot), snapshot.metadata.fromCache), fail);
    },
    watchDetails(campaign, id, audience, draw, fail) {
      const source = query(revealed(room(campaign, id), audience), orderBy('created'));
      return watch(source, snapshot => draw(records(snapshot), snapshot.metadata.fromCache), fail);
    },
    async reveal(campaign, id, values, audience, operation = token()) {
      const { name, text, kind } = values;
      const ref = doc(revealed(room(campaign, id), audience), operation);
      await runTransaction(db, async transaction => {
        if ((await transaction.get(ref)).exists()) return;
        transaction.set(ref, { name, text, kind, created: serverTimestamp() });
      });
    },
    async hide(campaign, id, detail, audience) {
      await deleteDoc(doc(revealed(room(campaign, id), audience), detail));
    },
    watchDeclarations(campaign, id, narrator, draw, fail) {
      const base = declarations(room(campaign, id));
      const source = narrator ? query(base, orderBy('created', 'desc'), limit(100))
        : query(base, where('author', '==', uid()), orderBy('created', 'desc'), limit(100));
      return watch(source, snapshot => draw(records(snapshot), snapshot.metadata.fromCache), fail);
    },
    async declare(campaign, id, operation, values) {
      const author = uid();
      await runTransaction(db, async transaction => {
        const ref = room(campaign, id);
        const session = await transaction.get(ref);
        const membership = record(await transaction.get(member(campaign, author)));
        if (!membership) throw new Error('Você já não participa desta campanha.');
        const target = doc(declarations(ref), operation);
        const existing = await transaction.get(target);
        if (existing.exists()) {
          if (existing.data().author !== author) throw conflict('A declaração já existe.');
          return;
        }
        needRoom(session);
        transaction.set(target, { ...values, author, hero: membership.character, status: 'pendente', created: serverTimestamp() });
      });
    },
    async decide(campaign, id, operation, status) {
      await runTransaction(db, async transaction => {
        const ref = doc(declarations(room(campaign, id)), operation);
        const current = record(await transaction.get(ref));
        if (!current) throw new Error('A declaração está indisponível.');
        if (current.status === status) return;
        if (current.status !== 'pendente') throw conflict('A declaração já foi revisada.');
        transaction.update(ref, { status });
      });
    },
    watchReview(campaign, id, draw, fail) {
      return watch(review(room(campaign, id), uid()), snapshot => draw(record(snapshot), snapshot.metadata.fromCache), fail);
    },
    async offerReview(campaign, id, owner, hero, patch) {
      const serialized = JSON.stringify(patch);
      if (new TextEncoder().encode(serialized).length > 700000) throw new Error('A revisão excede 700 KB.');
      await runTransaction(db, async transaction => {
        const ref = review(room(campaign, id), owner);
        const previous = record(await transaction.get(ref));
        transaction.set(ref, { hero, patch: serialized, revision: (previous?.revision ?? 0) + 1, updated: serverTimestamp() });
      });
    },
    watchFellowship(campaign, draw, fail) {
      return watch(party(campaign), snapshot => draw(record(snapshot), snapshot.metadata.fromCache), fail);
    },
    async publishFellowship(campaign, values) {
      await runTransaction(db, async transaction => {
        const ref = party(campaign);
        const previous = record(await transaction.get(ref));
        transaction.set(ref, { ...values, revision: (previous?.revision ?? 0) + 1, updated: serverTimestamp() });
      });
    },
    sceneEditor(campaign, id) {
      const scope = [uid(), campaign, id];
      const key = [...scope, replica()];
      let recovered;
      const getPending = () => accessDraft('readonly', store => store.get(key));
      async function remove(operation) {
        if (!operation) return accessDraft('readwrite', store => store.delete(key));
        const db = await draftStore();
        return new Promise((resolve, reject) => {
          const transaction = db.transaction('drafts', 'readwrite');
          const store = transaction.objectStore('drafts');
          for (const source of [key, ...(recovered ? [recovered.key] : [])]) {
            const request = store.get(source);
            request.onsuccess = () => { if (request.result?.operation === operation) store.delete(source); };
          }
          transaction.oncomplete = resolve;
          transaction.onabort = () => reject(transaction.error);
        });
      }
      return {
        id,
        async read(remote = false) {
          if (!remote) {
            const pending = await getPending();
            if (pending) return { ...pending, pending: true, scene: await window.MistAssets.unpack(pending.scene) };
            const candidates = await accessDraft('readonly', store => store.getAll(
              IDBKeyRange.bound(scope, [...scope, []], false, true)));
            const latest = candidates.filter(item => item.key).sort((a, b) => b.updated - a.updated)[0];
            if (latest) {
              recovered = latest;
              return { ...latest, pending: true, recovered: true, scene: await window.MistAssets.unpack(latest.scene) };
            }
          }
          return api.readScene(campaign, id);
        },
        async save(scene, revision) {
          const packed = await window.MistAssets.pack(scene);
          const former = await getPending() || recovered;
          const operation = former && former.revision === revision &&
            JSON.stringify(former.scene) === JSON.stringify(packed) ? former.operation : token();
          await accessDraft('readwrite', store => store.put({ scene: packed, revision, operation, key, updated: Date.now() }, key));
          const next = await api.saveScene(campaign, id, scene, revision, operation);
          await remove(operation);
          if (recovered) {
            await remove(recovered.operation);
            recovered = null;
          }
          return next;
        },
        async remove() {
          await remove();
          if (recovered) {
            await remove(recovered.operation);
            recovered = null;
          }
        },
      };
    },
  };
  return api;
}
