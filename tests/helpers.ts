import { PartRegistry, type RegistryDef } from '../src/core';

export const tinyDef: RegistryDef = {
  id: 'tiny',
  version: 1,
  categories: [
    { id: 'look', label: 'Look' },
    { id: 'extras', label: 'Extras' },
  ],
  slots: [
    { id: 'body', label: 'Body', category: 'look', defaultPart: 'body.a', tintChannels: ['skin'] },
    { id: 'hair', label: 'Hair', category: 'look', tintChannels: ['hair'] },
    { id: 'hat', label: 'Hat', category: 'extras', optional: true },
  ],
  parts: [
    { id: 'body.a', slot: 'body', label: 'A' },
    { id: 'body.b', slot: 'body', label: 'B' },
    { id: 'hair.short', slot: 'hair', label: 'Short' },
    { id: 'hair.long', slot: 'hair', label: 'Long' },
    { id: 'hat.cap', slot: 'hat', label: 'Cap' },
  ],
  tintChannels: [
    { id: 'skin', label: 'Skin', default: '#f0c8a0', palette: ['#f0c8a0', '#8a5a3c'] },
    { id: 'hair', label: 'Hair', default: '#222222' },
  ],
};

export const tiny = () => new PartRegistry(structuredClone(tinyDef));
