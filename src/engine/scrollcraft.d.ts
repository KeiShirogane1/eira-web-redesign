export interface ScrollCraftInstance {
  destroy: () => void;
}

declare global {
  interface Window {
    ScrollCraft?: {
      mount: (root?: HTMLElement | string | null, opts?: Record<string, unknown>) => ScrollCraftInstance;
      reduce?: boolean;
      instances: ScrollCraftInstance[];
    };
  }
}
