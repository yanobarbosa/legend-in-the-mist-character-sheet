import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js';
import { connectAuthEmulator, getAuth } from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js';
import { connectSessions } from './mist-session-store.js';
import {
  collection, connectFirestoreEmulator, doc, documentId, getDocFromServer, getDocsFromServer,
  getFirestore, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, where, writeBatch,
} from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js';

function randomToken() {
  return crypto.randomUUID().replaceAll('-', '');
}

export function fallbackName(uid) {
  return 'Jogador ' + uid.slice(0, 6).toUpperCase();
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
  const profile = owner => doc(db, 'profiles', owner);
  const profileCampaigns = owner => collection(profile(owner), 'campaigns');
  const credit = (owner, id) => doc(profileCampaigns(owner), id);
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
  const removeMembership = async (transaction, data) => {
    if (!data.campaign) return;
    const target = need(await transaction.get(campaign(data.campaign)), 'A campanha não existe mais.');
    transaction.delete(member(data.campaign, data.owner));
    if (target.narrator !== data.owner) transaction.delete(credit(data.owner, data.campaign));
  };

  return {
    auth,
    sessions: connectSessions(db, uid),
    mine: () => list(query(collection(db, 'characters'), where('owner', '==', uid()))),
    myAggressors: () => list(aggressors(uid())),
    publicCharacters: (after, pageSize, owner) => {
      const filters = [where('visibility', '==', 'public')];
      if (owner) filters.push(where('owner', '==', owner));
      filters.push(orderBy(documentId()), limit(pageSize));
      if (after) filters.push(startAfter(after));
      return list(query(collection(db, 'characters'), ...filters));
    },
    async publicName(owner) {
      return (await get(profile(owner)))?.displayName?.trim() || fallbackName(owner);
    },
    profileCampaigns: owner => list(profileCampaigns(owner)),
    async ensureProfile(account) {
      const ref = profile(account.uid);
      return runTransaction(db, async transaction => {
        const existing = await transaction.get(ref);
        if (existing.exists()) return existing.data().displayName.trim() || fallbackName(account.uid);
        const displayName = account.displayName?.trim().slice(0, 60) || fallbackName(account.uid);
        transaction.set(ref, { displayName });
        return displayName;
      });
    },
    setPublicName: displayName => setDoc(profile(uid()), { displayName }),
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
      const narrator = uid();
      const ref = doc(collection(db, 'campaigns'));
      const batch = writeBatch(db);
      batch.set(ref, { name, narrator });
      batch.set(credit(narrator, ref.id), { name, role: 'narrator' });
      await batch.commit();
    },
    async createInvite(target) {
      const token = randomToken();
      await setDoc(invite(token), { campaign: target.id, name: target.name, created: serverTimestamp() });
      return token;
    },
    async syncSheet(local, reviewed, keepLocal) {
      const owner = uid();
      if (owner !== local.owner) throw new Error('Entre na conta da ficha.');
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
        if (!current && !local.firstUpload) throw new Error('A ficha foi removida da nuvem.');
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
    async deleteSheet(record, kind) {
      const owner = uid();
      if (owner !== record.owner) throw new Error('Entre na conta da ficha.');
      const ref = kind === 'herois' ? character(record.id) : doc(aggressors(owner), record.id);
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) return;
        const data = snapshot.data();
        if (data.owner !== owner) throw new Error('Apenas o autor pode excluir esta ficha.');
        if (data.campaign !== record.campaign) throw new Error('O vínculo com a campanha mudou. Atualize a lista de fichas.');
        await removeMembership(transaction, data);
        if (data.token) transaction.delete(share(data.token));
        transaction.delete(ref);
      });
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
        const summary = credit(owner, target.id);
        const existing = await transaction.get(summary);
        const linked = { ...data, campaign: target.id };
        if (selected) transaction.update(ref, { campaign: target.id });
        else writeCharacter(transaction, ref, linked);
        transaction.set(membership, { character: ref.id, invite: token });
        if (existing.data()?.role !== 'narrator') {
          transaction.set(summary, { name: invitation.name, role: 'player' });
        }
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
        if (data.owner !== owner) throw new Error('Entre na conta da ficha.');
        await removeMembership(transaction, data);
        transaction.update(ref, { campaign: '' });
      });
    },
    async removePlayer(id, owner) {
      const narrator = uid();
      if (owner === narrator) throw new Error('Use Sair da campanha para desvincular seu próprio Herói.');
      await runTransaction(db, async transaction => {
        const membership = member(id, owner);
        const link = await transaction.get(membership);
        if (!link.exists()) return;
        const ref = character(link.data().character);
        const hero = await transaction.get(ref);
        if (hero.exists() && hero.data().owner === owner && hero.data().campaign === id) {
          transaction.update(ref, { campaign: '' });
        }
        transaction.delete(membership);
        transaction.delete(credit(owner, id));
      });
    },
  };
}
