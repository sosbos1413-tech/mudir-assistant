// حالة مشتركة صغيرة مع اشتراك، بلا مكتبات.

import { useEffect, useState } from 'preact/hooks';

export class Box<T> {
  private listeners = new Set<() => void>();
  constructor(private v: T) {}
  get value(): T {
    return this.v;
  }
  set(v: T) {
    this.v = v;
    this.listeners.forEach((l) => l());
  }
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

export function useBox<T>(b: Box<T>): T {
  const [, force] = useState(0);
  useEffect(() => b.subscribe(() => force((x) => x + 1)), [b]);
  return b.value;
}
