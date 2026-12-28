/* Login and storage. Everything a person saves sits under users/<their id>/ in Firestore. */
window.Cloud = (() => {
  const V = 'https://www.gstatic.com/firebasejs/13.5.1/';
  const configured = () => typeof firebaseConfig !== 'undefined' && !!firebaseConfig.projectId && !!firebaseConfig.apiKey && firebaseConfig.apiKey !== 'PASTE-HERE';
  let A, S, auth, db, uid, keeps = false, onLate = () => {}, stops = [];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // Can this browser keep records on the device? (Some private windows cannot.)
  const canKeep = () => new Promise(done => {
    try {
      const q = indexedDB.open('cashbook-check');
      q.onsuccess = () => { q.result.close(); done(true); };
      q.onerror = () => done(false);
    } catch { done(false); }
    setTimeout(() => done(false), 3000);
  });
  const start = async onUser => {
    const [app, a, s] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(V + 'firebase-' + n + '.js')));
    A = a; S = s;
    const fb = app.initializeApp(firebaseConfig);
    keeps = await canKeep();
    db = S.initializeFirestore(fb, keeps ? { localCache: S.persistentLocalCache({ tabManager: S.persistentMultipleTabManager() }) } : {});
    auth = A.getAuth(fb);
    A.onAuthStateChanged(auth, u => { uid = u?.uid; onUser(u ? { email: u.email, id: u.uid } : null); });
  };
  const ref = p => S.doc(db, 'users/' + uid + '/' + p);
  const watch = (next, bad) => {
    const o = { includeMetadataChanges: true };
    stops = [
      S.onSnapshot(ref('config/main'), o, d => next.cfg(d.exists() ? d.data() : null, d.metadata.fromCache), bad),
      S.onSnapshot(S.collection(db, 'users/' + uid + '/txns'), o, q => next.rows(q.docs.map(d => [d.id, d.data()]), q.metadata.fromCache, q.metadata.hasPendingWrites), bad)
    ];
  };
  /* All changes in one call are saved together or not at all. d:null deletes.
     Resolves 'saved' once the server has it, or 'kept' when it is stored on this device and will upload later. */
  const commit = async (ops, mustReach) => {
    const b = S.writeBatch(db);
    for (const { p, d } of ops) d === null ? b.delete(ref(p)) : b.set(ref(p), d);
    let late = false;
    const done = b.commit().then(() => 'saved');
    done.catch(e => { if (late) onLate(e); });
    const r = await Promise.race([done, wait(keeps && !mustReach ? (navigator.onLine ? 5000 : 50) : 30000).then(() => 'slow')]);
    if (r === 'saved') return r;
    late = true;
    if (keeps) return 'kept';
    throw { say: 'No answer from the server yet. Check your internet connection and try again.' };
  };
  const packBill = u8 => S.Bytes.fromUint8Array(u8);
  const getBill = async id => {
    const d = await S.getDoc(ref('bills/' + id));
    return d.exists() ? { u: d.data().data.toUint8Array(), k: d.data().k } : null;
  };
  const signOut = async () => {
    const left = await Promise.race([S.waitForPendingWrites(db).then(() => false), wait(8000).then(() => true)]);
    if (left) throw { say: 'Some entries on this device have not uploaded yet. Connect to the internet, wait a moment and sign out again.' };
    stops.forEach(f => f()); stops = [];
    await A.signOut(auth);
    // Remove this person's records from the device
    try { await S.terminate(db); await S.clearIndexedDbPersistence(db); } catch { /* another tab is still open */ }
    location.reload();
  };
  return {
    configured, start, watch, commit, packBill, getBill, signOut,
    late: f => { onLate = f; },
    signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signUp: (e, p) => A.createUserWithEmailAndPassword(auth, e, p),
    reset: e => A.sendPasswordResetEmail(auth, e)
  };
})();
