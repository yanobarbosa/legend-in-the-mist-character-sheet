import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js';
import { connectAuthEmulator, getAuth } from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js';
import {
  collection, connectFirestoreEmulator, doc, documentId, getDocFromServer, getDocsFromServer,
  getFirestore, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, where,
} from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js';

function randomToken() {
  return crypto.randomUUID().replaceAll('-', '');
}

export async function connect() {
  const preview = ['localhost', '127.0.0.1'].includes(location.hostname);
  const config = preview ? { apiKey: 'demo-key', projectId: 'demo-legend-in-the-mist' } :
    await fetch('/__/firebase/init.json').then(response => {
      if (!response.ok) throw new Error('Firebase indisponível.');
      return response.json();
    });
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (preview) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  const character = id => doc(db, 'characters', id);
  const campaign = id => doc(db, 'campaigns', id);
  const invite = token => doc(db, 'invites', token);
  const share = token => doc(db, 'shares', token);
  const member = (id, uid) => doc(db, 'campaigns', id, 'members', uid);
  const aggressors = owner => collection(db, 'owners', owner, 'aggressors');
  const get = async ref => {
    const result = await getDocFromServer(ref);
    return result.exists() ? { id: result.id, ...result.data() } : null;
  };
  const list = async ref => (await getDocsFromServer(ref)).docs.map(result => ({
    id: result.id, ...result.data(),
  }));
  const writeCharacter = (transaction, ref, data, oldToken = '') => {
    transaction.set(ref, data);
    if (oldToken && oldToken !== data.token) transaction.delete(share(oldToken));
    if (data.token) {
      const { name, owner, sheet } = data;
      transaction.set(share(data.token), { character: ref.id, name, owner, sheet });
    }
  };
  const uid = () => {
    if (!auth.currentUser) throw new Error('Entre na sua conta.');
    return auth.currentUser.uid;
  };
  const need = (snapshot, message) => {
    if (!snapshot.exists()) throw new Error(message);
    return snapshot.data();
  };

  return {
    auth,
    mine: () => list(query(collection(db, 'characters'), where('owner', '==', uid()))),
    myAggressors: () => list(aggressors(uid())),
    publicCharacters: (after, pageSize) => {
      const filters = [where('visibility', '==', 'public'), orderBy(documentId()), limit(pageSize)];
      if (after) filters.push(startAfter(after));
      return list(query(collection(db, 'characters'), ...filters));
    },
    narrated: () => list(query(collection(db, 'campaigns'), where('narrator', '==', uid()))),
    getCharacter: id => get(character(id)),
    getSheet: (kind, id) => get(kind === 'agressores' ? doc(aggressors(uid()), id) : character(id)),
    getCampaign: id => get(campaign(id)),
    getInvite: token => get(invite(token)),
    getShare: token => get(share(token)),
    roster: id => list(collection(db, 'campaigns', id, 'members')),
    campaignCharacters: (id, visibility) => list(query(collection(db, 'characters'),
      where('campaign', '==', id), where('visibility', '==', visibility))),
    async createCampaign(name) {
      await setDoc(doc(collection(db, 'campaigns')), { name, narrator: uid() });
    },
    async createInvite(target) {
      const token = randomToken();
      await setDoc(invite(token), { campaign: target.id, name: target.name, created: serverTimestamp() });
      return token;
    },
    async syncSheet(local, reviewed, keepLocal) {
      const owner = uid();
      const hero = local.kind === 'herois';
      const ref = hero ? character(local.id) : doc(aggressors(owner), local.id);
      const saved = await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot.exists() ? snapshot.data() : null;
        if (current?.sheet !== reviewed?.sheet || current?.visibility !== reviewed?.visibility ||
            current?.name !== reviewed?.name) {
          throw Object.assign(new Error('A versão na nuvem mudou. Confira a comparação atualizada.'),
            { code: 'sheet-revision-changed' });
        }
        if (!keepLocal) return current;
        const { name, sheet, visibility } = local;
        const data = { name, sheet, owner };
        if (hero) {
          Object.assign(data, { visibility, campaign: current?.campaign || '',
            token: visibility === 'link' ? current?.token || randomToken() : '' });
          writeCharacter(transaction, ref, data, current?.token);
        } else {
          transaction.set(ref, data);
        }
        return data;
      });
      return saved ? { id: ref.id, ...saved } : null;
    },
    async join(token, target, selected, newCharacter) {
      const owner = uid();
      const ref = selected ? character(selected) : doc(collection(db, 'characters'));
      return runTransaction(db, async transaction => {
        const invitation = need(await transaction.get(invite(token)), 'O convite não está disponível.');
        if (invitation.campaign !== target.id) throw new Error('O convite mudou.');
        const membership = member(target.id, owner);
        if ((await transaction.get(membership)).exists()) throw new Error('Você já participa desta campanha.');
        const data = selected ? need(await transaction.get(ref), 'A ficha não existe mais.') :
          { ...newCharacter, owner, visibility: 'private', token: '', campaign: '' };
        if (data.campaign) throw new Error('O personagem já está vinculado a uma campanha.');
        const linked = { ...data, campaign: target.id };
        if (selected) transaction.update(ref, { campaign: target.id });
        else writeCharacter(transaction, ref, linked);
        transaction.set(membership, { character: ref.id, invite: token });
        transaction.delete(invite(token));
        return { id: ref.id, ...linked };
      });
    },
    async leave(id) {
      const owner = uid();
      const ref = character(id);
      await runTransaction(db, async transaction => {
        const data = need(await transaction.get(ref), 'A ficha não existe mais.');
        if (!data.campaign) return;
        transaction.update(ref, { campaign: '' });
        transaction.delete(member(data.campaign, owner));
      });
    },
  };
}
