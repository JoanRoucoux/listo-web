import { memoryDisk } from './memory-storage-harness';

const ALEX = { member: { id: 'm1', firstName: 'Alex' } };
const SAM = { member: { id: 'm2', firstName: 'Sam' } };

describe('the storage in memory', () => {
  it('should keep nothing of a member other than the one claimed, as the storage of the device', async () => {
    const disk = memoryDisk();
    const { storage } = disk.open();
    await storage.claim(ALEX);
    await storage.write('m1', 'stores', []);
    await expect(storage.read('m1', 'stores')).resolves.toEqual([]);

    await storage.claim(SAM);
    await storage.write('m1', 'stores', []);

    expect([...disk.records.keys()]).toEqual(['session']);
    expect(disk.get('m2', 'stores')).toBeUndefined();
  });

  it('should answer nothing to an app that was killed, and keep nothing it writes', async () => {
    const disk = memoryDisk();
    const { storage, kill } = disk.open();
    await storage.claim(ALEX);

    kill();
    void storage.wipe();

    await expect(storage.session()).resolves.toBeUndefined();
    await expect(storage.read('m1', 'stores')).resolves.toBeUndefined();
    expect(disk.session()).toEqual(ALEX);
  });
});
