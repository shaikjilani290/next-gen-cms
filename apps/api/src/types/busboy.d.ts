/**
 * Minimal typing for the subset of `busboy` used by the media upload parser.
 * The upstream package ships no declarations; a local stub keeps `strict`
 * compilation honest without pulling an unmaintained @types package.
 *
 * busboy is a *factory function* (not a constructor), so the signature is a
 * call signature - using `export =` with a class shape emitted broken JS.
 */
declare module "busboy" {
  interface BusboyFileInfo {
    filename: string;
    encoding: string;
    mimeType: string;
  }

  interface BusboyOptions {
    headers: Record<string, string | string[] | undefined>;
    limits?: { files?: number; fileSize?: number; fields?: number; parts?: number; headerPairs?: number };
  }

  interface BusboyInstance extends NodeJS.WritableStream {
    on(event: "field", listener: (name: string, value: string) => void): this;
    on(
      event: "file",
      listener: (name: string, stream: NodeJS.ReadableStream, info: BusboyFileInfo) => void,
    ): this;
    on(event: "close" | "finish", listener: () => void): this;
    on(event: "error", listener: (error: Error) => void): this;
  }

  function busboy(options: BusboyOptions): BusboyInstance;
  export = busboy;
}
