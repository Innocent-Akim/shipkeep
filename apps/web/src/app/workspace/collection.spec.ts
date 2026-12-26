import { Collection } from './collection';

describe('a list loaded from the API', () => {
  it('is known once read, and stays so through a later failure', async () => {
    let answer = () => Promise.resolve<readonly string[]>([]);
    const list = new Collection<string>(() => answer());
    expect(list.known()).toBe(false);
    await list.refresh();
    expect([list.known(), list.items()]).toEqual([true, []]);
    answer = () => Promise.reject(new Error('down'));
    expect(await list.refresh()).toBe(false);
    expect([list.known(), list.state()]).toEqual([true, 'failed']);
  });

  it('forgets everything on a reset, and drops the answer on its way', async () => {
    let release: (items: readonly string[]) => void = () => undefined;
    const list = new Collection<string>(() => new Promise((resolve) => (release = resolve)));
    const first = list.refresh();
    release(['of the first']);
    await first;
    const late = list.refresh();
    list.reset();
    expect([list.items(), list.known(), list.state()]).toEqual([[], false, 'loading']);
    release(['of the first']);
    expect(await late).toBe(false);
    expect([list.items(), list.known()]).toEqual([[], false]);
  });
});
