declare module 'xss' {
  interface XSSOptions {
    whiteList?: Record<string, any>;
    stripIgnoreTag?: boolean;
    stripIgnoreTagBody?: string[];
  }

  function xss(input: string, options?: XSSOptions): string;

  export = xss;
}
