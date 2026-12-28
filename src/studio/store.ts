import type { Clip } from "./plan";

export interface SavedProject {
  width: number;
  height: number;
  clips: Clip[];
  media: number[];
  sound: boolean;
  soundVolume: number;
}

/** Proje yalnızca bu tarayıcıda, IndexedDB'de durur. "eriyik" uygulamanın eski adı; değişirse kayıtlı projeler kaybolur.
 * Dosyaların kendisi de saklanır. */
let opened: Promise<IDBDatabase> | null = null;
const database = () => (opened ??= new Promise((resolve, reject) => {
  const request = indexedDB.open("eriyik", 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("proje");
    request.result.createObjectStore("dosya");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
}));

async function write(work: (project: IDBObjectStore, files: IDBObjectStore) => void) {
  const transaction = (await database()).transaction(["proje", "dosya"], "readwrite");
  work(transaction.objectStore("proje"), transaction.objectStore("dosya"));
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });
}
const result = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const SOUND = "ses";
const stored = new Set<IDBValidKey>();
/** Depodaki müzik; değişmediyse her kayıtta yeniden yazılmaz. */
let storedSound: File | null = null;

/** Yeni dosyaları ekler, projede kalmayanları siler; hepsi tek işlemde olur. */
export async function saveProject(project: SavedProject, files: ReadonlyMap<number, File>, sound: File | null) {
  const wanted = new Set<IDBValidKey>(project.media);
  const added = project.media.filter((id) => !stored.has(id));
  await write((projects, store) => {
    for (const id of added) store.put(files.get(id)!, id);
    for (const id of stored) if (id !== SOUND && !wanted.has(id)) store.delete(id);
    if (sound && sound !== storedSound) store.put(sound, SOUND);
    else if (!sound) store.delete(SOUND);
    projects.put(project, "son");
  });
  for (const id of [...stored]) if (!wanted.has(id)) stored.delete(id);
  added.forEach((id) => stored.add(id));
  storedSound = sound;
}

/** Projeyi bu sekmeye ayırır; başka sekmede açıksa false döner. Kilit sekme kapanınca kalkar;
 * sayfa yenilenirken eskisinin bırakması için kısa süre beklenir. */
export function claimProject() {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    void navigator.locks.request("eriyik-studyo", { signal: AbortSignal.timeout(1000) }, () => {
      resolve(true);
      return new Promise<void>(() => {});
    }).catch(() => resolve(false));
  });
}

export async function loadProject() {
  const transaction = (await database()).transaction(["proje", "dosya"]);
  const store = transaction.objectStore("dosya");
  const [project, keys, values] = await Promise.all([
    result<SavedProject | undefined>(transaction.objectStore("proje").get("son")),
    result(store.getAllKeys()),
    result<File[]>(store.getAll()),
  ]);
  keys.forEach((key) => key !== SOUND && stored.add(key));
  if (!project) return null;
  // Ses ayarı eklenmeden önce kaydedilmiş projeler.
  for (const clip of project.clips) clip.volume ??= 100;
  project.soundVolume ??= 100;
  const files = new Map(keys.map((key, i) => [key, values[i]]));
  storedSound = files.get(SOUND) ?? null;
  return { project, files: files as Map<IDBValidKey, File>, sound: storedSound };
}
