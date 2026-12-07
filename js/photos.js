// Fotoğraflar sadece telefonda (IndexedDB) saklanır, hiçbir yere gönderilmez.
(function () {
  const DB = 'hazine-avi', STORE = 'photos';
  let dbPromise = null;

  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  function tx(mode, fn) {
    return db().then(d => new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r && r.result);
      t.onerror = () => reject(t.error);
    }));
  }

  // Büyük kamera fotoğrafını ~1000px JPEG'e küçült.
  function shrink(file, max = 1000) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob(b => b ? resolve(b) : reject(new Error('toBlob')), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); }; // küçültülemezse olduğu gibi sakla
      img.src = url;
    });
  }

  window.Photos = {
    async save(stage, file) {
      let blob = file;
      try { blob = await shrink(file); } catch (e) { /* olduğu gibi kaydet */ }
      try { await tx('readwrite', s => s.put(blob, stage)); }
      catch (e) { console.warn('Foto kaydedilemedi', e); }
    },
    async get(stage) {
      try { return await tx('readonly', s => s.get(stage)); } catch (e) { return null; }
    },
    async clear() {
      try { await tx('readwrite', s => s.clear()); } catch (e) { /* yoksay */ }
    }
  };
})();
