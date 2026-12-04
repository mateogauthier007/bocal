import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { store } from '../src/data/store';
import { todayKey } from '../src/domain/dates';
import { dayTotals } from '../src/domain/stats';

describe('stockage', () => {
  it('pré-remplit la bibliothèque au premier lancement', async () => {
    await store.init();
    const egg = store.foodList().find(f => f.name === 'Œuf');
    expect(egg?.mode).toBe('pc');
    expect(store.settings.onboarded).toBe(false);
  });

  it('ajoute à l’unité, mémorise la quantité et persiste', async () => {
    const egg = store.foodList().find(f => f.name === 'Œuf')!;
    const e = store.addEntry(todayKey(), 'pdj', egg, 2);
    const t = dayTotals(todayKey(), store.getDay(todayKey()), store.settings, todayKey());
    expect(t.kcal).toBe(140);
    expect(store.foods.get(egg.id)?.lastQty).toBe(2);
    expect(e.unit).toBe('œuf');
  });

  it('ne réécrit pas l’historique quand un aliment change', () => {
    const egg = store.foodList().find(f => f.name === 'Œuf')!;
    store.saveFood({ ...egg, kcal: 80 });
    const t = dayTotals(todayKey(), store.getDay(todayKey()), store.settings, todayKey());
    expect(t.kcal).toBe(140);
  });

  it('supprime puis restaure une ligne', () => {
    const id = store.getDay(todayKey())!.entries[0].id;
    const removed = store.removeEntry(todayKey(), id)!;
    expect(store.getDay(todayKey())).toBeUndefined();
    store.restoreEntry(todayKey(), removed);
    expect(store.getDay(todayKey())!.entries).toHaveLength(1);
  });

  it('exporte et réimporte une sauvegarde complète', async () => {
    const backup = store.exportBackup();
    const chicken = store.saveFood({ name: 'Blanc de poulet', category: 'proteines', mode: 'g', kcal: 113, prot: 23 });
    store.addEntry(todayKey(), 'dej', chicken, 150);
    const r = await store.importBackup(backup);
    expect(r.days).toBe(1);
    expect(store.foodList().some(f => f.name === 'Blanc de poulet')).toBe(false);
    await expect(store.importBackup('{"hello":1}')).rejects.toThrow('sauvegarde Bocal');
  });

  it('exporte un CSV lisible par un tableur français', () => {
    const csv = store.exportCSV();
    expect(csv.split('\n')[1]).toContain('"Œuf"');
    expect(csv).toContain('"6,3"');
  });
});

describe('synchronisation', () => {
  it('note chaque modification locale dans la file d’envoi', () => {
    const egg = store.foodList().find(f => f.name === 'Œuf')!;
    store.saveFood({ ...egg, kcal: 72 });
    expect(store.outbox['food:' + egg.id]).toBe(store.foods.get(egg.id)!.u);
    expect(store.outbox['day:' + todayKey()]).toBeGreaterThan(0);
  });

  it('garde la modification locale en attente si elle est plus récente', async () => {
    const egg = store.foodList().find(f => f.name === 'Œuf')!;
    const older = (store.outbox['food:' + egg.id] ?? 1) - 1000;
    await store.applyRemote([{ kind: 'food', id: egg.id, data: { ...egg, kcal: 999 }, deleted: false, updated_at: older }]);
    expect(store.foods.get(egg.id)!.kcal).toBe(72);
  });

  it('applique la version du cloud si elle est plus récente, suppressions comprises', async () => {
    const egg = store.foodList().find(f => f.name === 'Œuf')!;
    const later = Date.now() + 60_000;
    await store.applyRemote([{ kind: 'food', id: egg.id, data: { ...egg, kcal: 75 }, deleted: false, updated_at: later }]);
    expect(store.foods.get(egg.id)!.kcal).toBe(75);
    expect(store.outbox['food:' + egg.id]).toBeUndefined();
    await store.applyRemote([{ kind: 'day', id: '2020-01-01', data: { goal: 2000, pgoal: 100, entries: [] }, deleted: true, updated_at: later }]);
    expect(store.getDay('2020-01-01')).toBeUndefined();
  });

  it('retire de la file ce qui a été envoyé, sauf si modifié entre-temps', () => {
    const sent = { ...store.outbox };
    const k = Object.keys(sent)[0];
    store.outbox[k] = sent[k] + 5;
    store.acknowledge(sent);
    expect(Object.keys(store.outbox)).toEqual([k]);
  });
});
