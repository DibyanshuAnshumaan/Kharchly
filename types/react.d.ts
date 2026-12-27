// A small set of React types, so the project type-checks without extra downloads.
declare module 'react' {
  export type ReactNode = any;
  export interface SVGAttributes<T> { [attribute: string]: any; target?: T }
  export type SVGElement = any;
  export type Dispatch<T> = (value: T | ((prev: T) => T)) => void;
  export interface RefObject<T> { current: T }
  export interface Context<T> { (props: { value: T; children?: ReactNode }): any }
  export type ComponentType<P = {}> = (props: P) => any;
  export function useState<T>(init: T | (() => T)): [T, Dispatch<T>];
  export function useEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useLayoutEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useRef<T>(init: T): RefObject<T>;
  export function useRef<T>(init: T | null): RefObject<T | null>;
  export function useMemo<T>(fn: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...args: any[]) => any>(fn: T, deps: readonly unknown[]): T;
  export const Fragment: any;
  export function useId(): string;
  export function useDeferredValue<T>(value: T): T;
  export class Component<P = {}, S = {}> { constructor(props: P); props: P; state: S; render(): ReactNode }
  export function startTransition(change: () => void): void;
  export function createElement(type: any, props?: Record<string, unknown> | null, ...children: any[]): any;
  export function memo<P>(component: (props: P) => any, same?: (a: P, b: P) => boolean): (props: P & { key?: string | number }) => any;
  export function useContext<T>(ctx: Context<T>): T;
  export function createContext<T>(value: T): Context<T>;
  export function useSyncExternalStore<T>(subscribe: (cb: () => void) => () => void, get: () => T): T;
}
declare module 'react/jsx-runtime' {
  export namespace JSX {
    type Element = any;
    interface ElementChildrenAttribute { children: {} }
    interface IntrinsicAttributes { key?: string | number }
    interface IntrinsicElements { [name: string]: any }
  }
  export const jsx: any; export const jsxs: any; export const Fragment: any;
}
declare module 'react-dom/client' { export function createRoot(el: Element, options?: { onUncaughtError?: (e: unknown) => void }): { render(node: any): void } }
declare const __VERSION__: string;
/** Address of the backup server. Empty leaves Cloud Backup out of the app. */
declare const __CLOUD__: string;
