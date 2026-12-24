import * as FS from 'expo-file-system/legacy';

const path = (name: string) => `${FS.documentDirectory}${name}.json`;

export async function load<T>(name: string, fallback: T): Promise<T> {
  const info = await FS.getInfoAsync(path(name));
  if (!info.exists) return fallback;
  try {
    return JSON.parse(await FS.readAsStringAsync(path(name))) as T;
  } catch {
    // Keep an unreadable file instead of letting the next save write over it.
    await FS.moveAsync({ from: path(name), to: path(`${name}-damaged-${Date.now()}`) });
    return fallback;
  }
}

let queue: Promise<unknown> = Promise.resolve();
/** Writes go one at a time, to a side file first, so closing the app mid-save can't leave half a file. */
export function save(name: string, value: unknown) {
  const text = JSON.stringify(value);
  const job = queue.then(async () => {
    const tmp = path(`${name}.new`);
    await FS.writeAsStringAsync(tmp, text);
    await FS.deleteAsync(path(name), { idempotent: true });
    await FS.moveAsync({ from: tmp, to: path(name) });
  });
  queue = job.catch(() => {});
  return job;
}
