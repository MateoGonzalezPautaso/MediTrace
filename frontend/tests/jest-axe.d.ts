declare module 'jest-axe' {
  export function axe(
    context: HTMLElement | string,
    options?: import('axe-core').RunOptions,
  ): Promise<import('axe-core').AxeResults>;
}