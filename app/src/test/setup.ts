import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// jsdom lacks matchMedia / scrollTo / ResizeObserver
if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as any;
  }
  if (!window.scrollTo) {
    window.scrollTo = (() => {}) as any;
  }
  if (!(globalThis as any).ResizeObserver) {
    (globalThis as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!(globalThis as any).HTMLMediaElement.prototype.play) {
    // jsdom defines play but throws "not implemented"; stub it.
  }
  (globalThis as any).HTMLMediaElement.prototype.play = function () {
    return Promise.resolve();
  };
  (globalThis as any).HTMLMediaElement.prototype.pause = function () {};
  (globalThis as any).HTMLMediaElement.prototype.load = function () {};
}

// In-memory Cache Storage polyfill for jsdom (exercises the same code path as browsers).
if (typeof (globalThis as any).caches === 'undefined') {
  class MemoryCache {
    store = new Map<string, Response>();
    private key(req: any): string {
      return typeof req === 'string' ? req : req.url;
    }
    async match(req: any) {
      const r = this.store.get(this.key(req));
      return r ? r.clone() : undefined;
    }
    async put(req: any, res: any) {
      this.store.set(this.key(req), res.clone ? res.clone() : res);
    }
    async delete(req: any) {
      return this.store.delete(this.key(req));
    }
  }
  const cachesMap = new Map<string, MemoryCache>();
  (globalThis as any).caches = {
    open: async (name: string) => {
      if (!cachesMap.has(name)) cachesMap.set(name, new MemoryCache());
      return cachesMap.get(name);
    },
    delete: async (name: string) => cachesMap.delete(name),
    keys: async () => Array.from(cachesMap.keys()),
  };
}

// Element scroll helpers used by auto-scroll / sheets.
if (typeof Element !== 'undefined') {
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
  (Element.prototype as any).scrollIntoView = () => {};
}
if (typeof window !== 'undefined') {
  window.scrollTo = (() => {}) as any;
  (window as any).scroll = () => {};
}
