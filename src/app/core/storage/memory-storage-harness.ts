import type { DeviceStorage, Kept, KeptSession } from './device-storage';

export type Disk = {
  records: Map<string, unknown>;
  open: (delay?: () => Promise<void>) => { storage: DeviceStorage; kill: () => void };
  get: <Name extends keyof Kept>(owner: string, name: Name) => Kept[Name] | undefined;
  session: () => KeptSession | undefined;
};

export const memoryDisk = (): Disk => {
  const records = new Map<string, unknown>();
  const copy = <T>(value: unknown): T | undefined => (value === undefined ? undefined : (structuredClone(value) as T));
  const session = (): KeptSession | undefined => copy<KeptSession>(records.get('session'));

  return {
    records,
    session,
    get: <Name extends keyof Kept>(owner: string, name: Name) => copy<Kept[Name]>(records.get(`${owner}/${name}`)),
    open: (delay = () => Promise.resolve()) => {
      let alive = true;
      const act = (change: () => void): Promise<void> => {
        if (!alive) {
          return new Promise(() => undefined);
        }
        change();
        return delay();
      };
      const storage: DeviceStorage = {
        session: () => Promise.resolve(alive ? session() : undefined),
        claim: (kept) =>
          act(() => {
            if (session()?.member.id !== kept.member.id) {
              records.clear();
            }
            records.set('session', structuredClone(kept));
          }),
        read: <Name extends keyof Kept>(owner: string, name: Name) =>
          Promise.resolve(alive ? copy<Kept[Name]>(records.get(`${owner}/${name}`)) : undefined),
        write: (owner, name, value) =>
          act(() => {
            if (session()?.member.id === owner) {
              records.set(`${owner}/${name}`, structuredClone(value));
            }
          }),
        wipe: () => act(() => records.clear()),
      };
      return { storage, kill: () => void (alive = false) };
    },
  };
};
